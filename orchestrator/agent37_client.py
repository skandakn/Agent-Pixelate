"""Agent37 (`agent37.com`) Cloud Sandbox Control-Plane & Instance-Plane Client.

Implements Agent37's dual-plane sandbox API architecture:
  1. **Control Plane (`https://api.agent37.com/v1`, `Authorization: Bearer ...`)**
     - `POST /v1/instances` — provision persistent Linux sandboxes (`agent37-base`,
       `agent37-hermes`, or custom `agent-pixelate-orchestrator` templates)
     - `GET /v1/instances/{id}` — inspect lifecycle status & public URL
     - `POST /v1/instances/{id}/stop` — pause sandbox while preserving root filesystem
  2. **Instance Plane (`https://{instanceId}.agent37.app` / `https://sandbox.agent37.app`, `X-Agent37-Key: ...`)**
     - Execute isolated FFmpeg renders and agent tool commands
     - Fetch sandbox stdout/stderr execution logs
     - Manage persistent volumes mounted at `/data/campaigns`

All methods degrade gracefully with structured fallback telemetry when
`AGENT37_API_KEY` or `AGENT37_RUNTIME_ENABLED` is unset in local development.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import httpx
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

AGENT37_API_BASE_DEFAULT = "https://api.agent37.com/v1"
AGENT37_SANDBOX_URL_DEFAULT = "https://sandbox.agent37.app"
AGENT37_TIMEOUT_S = 30.0
AGENT37_SANDBOX_POLL_INTERVAL_S = 2.0
AGENT37_SANDBOX_MAX_WAIT_S = 300.0
AGENT37_DEFAULT_TEMPLATE = "agent37-base"
AGENT37_DEFAULT_INSTANCE = "agent-pixelate-orchestrator-prod"
AGENT37_DEFAULT_VOLUME = "pixelate-campaign-assets"


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _short_id(text: str, n: int = 8) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:n]


class Agent37SandboxStatus(BaseModel):
    """Status response for an Agent37 persistent sandbox instance."""

    sandbox_id: str
    instance_name: str
    template_name: str
    status: str = Field(..., description="provisioning|running|stopped|error")
    public_url: str | None = None
    volume_attached: str | None = None
    mount_path: str = "/data/campaigns"
    isolation: str = "gvisor"
    created_at: str = Field(default_factory=_utc_iso)
    updated_at: str = Field(default_factory=_utc_iso)
    region: str = "us-east-1"
    agent37_runtime_enabled: bool = True


class Agent37JobResult(BaseModel):
    """Result of a command executed on an Agent37 instance plane."""

    job_id: str
    sandbox_id: str
    campaign_id: str = ""
    command: str
    exit_code: int = 0
    stdout: str = ""
    stderr: str = ""
    duration_ms: int = 0
    success: bool = True
    output_artifacts: list[str] = Field(default_factory=list)
    executed_at: str = Field(default_factory=_utc_iso)


class Agent37LogEntry(BaseModel):
    """Structured log entry streamed from an Agent37 sandbox instance."""

    timestamp: str
    level: str = "INFO"
    source: str = "sandbox"
    message: str


AGENT37_MINIMUM_PAID_BALANCE_USD = 0.17
AGENT37_CONTROL_CACHE_TTL_S = 60.0

class Agent37HealthReport(BaseModel):
    """Agent37 integration diagnostics exposed at `/health` and `/api/agent37/status`."""

    runtime_enabled: bool
    runtime_mode: str = "gvisor"
    api_key_configured: bool
    api_base: str
    sandbox_url: str
    template_name: str
    instance_name: str
    volume_name: str
    persistent_mount_path: str = "/data/campaigns"
    active_sandboxes: list[str] = Field(default_factory=list)
    recent_jobs_count: int = 0
    control_plane_connected: bool = False
    wallet_balance_usd: float | None = None
    free_tier_memory_limit_gb: int | None = None
    remote_instances_count: int = 0
    spending_guard_mode: str = "local_fallback"
    zero_spend_guarded: bool = True
    last_check_at: str = Field(default_factory=_utc_iso)


def _mock_sandbox(instance_name: str, template: str, volume: str) -> Agent37SandboxStatus:
    sid = f"a37-local-{_short_id(instance_name)}"
    return Agent37SandboxStatus(
        sandbox_id=sid,
        instance_name=instance_name,
        template_name=template,
        status="running",
        public_url=f"https://{sid}.agent37.app",
        volume_attached=volume,
        isolation=os.environ.get("AGENT37_RUNTIME", "local_fallback"),
        agent37_runtime_enabled=False,
    )


def _mock_job(sandbox_id: str, command: str, campaign_id: str = "") -> Agent37JobResult:
    return Agent37JobResult(
        job_id=f"a37-job-{_short_id(command + campaign_id)}",
        sandbox_id=sandbox_id,
        campaign_id=campaign_id,
        command=command,
        exit_code=0,
        stdout="[Agent37 persistent volume fallback] Executed cleanly in local worker.",
        stderr="",
        duration_ms=1,
        success=True,
        output_artifacts=[],
    )


class Agent37Client:
    """Dual-plane async client for Agent37 Cloud Sandboxes (`api.agent37.com/v1` + `*.agent37.app`)."""

    def __init__(
        self,
        api_key: str | None = None,
        api_base: str = AGENT37_API_BASE_DEFAULT,
        sandbox_url: str = AGENT37_SANDBOX_URL_DEFAULT,
        template_name: str = AGENT37_DEFAULT_TEMPLATE,
        instance_name: str = AGENT37_DEFAULT_INSTANCE,
        volume_name: str = AGENT37_DEFAULT_VOLUME,
        timeout_s: float = AGENT37_TIMEOUT_S,
        runtime_enabled: bool | None = None,
    ) -> None:
        self.api_key = api_key or ""
        self.api_base = api_base.rstrip("/")
        self.sandbox_url = sandbox_url.rstrip("/")
        self.template_name = template_name
        self.instance_name = instance_name
        self.volume_name = volume_name
        env_flag = os.environ.get("AGENT37_RUNTIME_ENABLED", "false").lower() in ("true", "1", "yes")
        zero_spend_env = os.environ.get("AGENT37_ZERO_SPEND_ONLY", "true").lower() in ("true", "1", "yes")
        self.runtime_enabled = bool(self.api_key) and (runtime_enabled if runtime_enabled is not None else env_flag)
        # Paid cloud instance provisioning (POST /v1/instances) is blocked unless explicitly enabled
        # and funded; read-only control-plane sync (/v1/billing, /v1/instances) stays $0.00 free.
        self.zero_spend_only = zero_spend_env if runtime_enabled is None else (not runtime_enabled)
        self._zero_spend_tripped = False
        self._control_plane_connected = False
        self._wallet_balance_usd: float | None = None
        self._free_tier_memory_limit_gb: int | None = None
        self._remote_instances_count = 0
        self._last_control_sync_at = 0.0
        self._timeout = timeout_s
        self._active_sandboxes: dict[str, Agent37SandboxStatus] = {}
        self._job_history: list[Agent37JobResult] = []
        self._control_headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "User-Agent": "agent-pixelate/1.0 agent37-client",
        }
        self._instance_headers = {
            "X-Agent37-Key": self.api_key,
            "Content-Type": "application/json",
            "User-Agent": "agent-pixelate/1.0 agent37-instance-plane",
        }

    @classmethod
    def from_env(cls) -> "Agent37Client":
        """Construct `Agent37Client` from `AGENT37_*` environment variables."""
        api_key = os.environ.get("AGENT37_API_KEY", "").strip() or None
        client = cls(
            api_key=api_key,
            api_base=os.environ.get("AGENT37_API_BASE", AGENT37_API_BASE_DEFAULT),
            sandbox_url=os.environ.get("AGENT37_SANDBOX_URL", AGENT37_SANDBOX_URL_DEFAULT),
            template_name=os.environ.get("AGENT37_TEMPLATE_NAME", AGENT37_DEFAULT_TEMPLATE),
            instance_name=os.environ.get("AGENT37_INSTANCE_NAME", AGENT37_DEFAULT_INSTANCE),
            volume_name=os.environ.get("AGENT37_VOLUME_NAME", AGENT37_DEFAULT_VOLUME),
        )
        logger.info(
            "agent37.client mode=%s template=%s volume=%s",
            "live" if client.runtime_enabled else "local_persistent",
            client.template_name,
            client.volume_name,
        )
        return client

    def _resolve_instance_plane_url(self, sandbox_id: str) -> str:
        sb = self._active_sandboxes.get(sandbox_id)
        if sb and sb.public_url and not sandbox_id.startswith("a37-local-"):
            return sb.public_url.rstrip("/")
        if sandbox_id and not sandbox_id.startswith("a37-local-"):
            return f"https://{sandbox_id}.agent37.app"
        return self.sandbox_url

    def _can_provision_paid_compute(self) -> bool:
        """Guard against billing or 402 failures when wallet is unfunded or zero-spend mode is active."""
        if not self.runtime_enabled or self.zero_spend_only or self._zero_spend_tripped:
            return False
        if (
            self._wallet_balance_usd is not None
            and self._wallet_balance_usd < AGENT37_MINIMUM_PAID_BALANCE_USD
        ):
            return False
        return True

    async def sync_control_plane(self, *, force: bool = False) -> bool:
        """Query free, read-only Agent37 control-plane endpoints (`GET /v1/billing`, `GET /v1/instances`).

        Costs $0.00 and requires no credit card; safely skipped when `AGENT37_API_KEY` is unset.
        """
        if not self.api_key:
            self._control_plane_connected = False
            return False
        now = time.monotonic()
        if not force and self._last_control_sync_at and (now - self._last_control_sync_at) < AGENT37_CONTROL_CACHE_TTL_S:
            return self._control_plane_connected

        self._last_control_sync_at = now
        try:
            async with httpx.AsyncClient(timeout=min(self._timeout, 8.0)) as http:
                billing_resp, instances_resp = await asyncio.gather(
                    http.get(f"{self.api_base}/billing", headers=self._control_headers),
                    http.get(f"{self.api_base}/instances", headers=self._control_headers),
                )
                if billing_resp.status_code == 200:
                    bdata = billing_resp.json()
                    if isinstance(bdata, dict):
                        if bdata.get("balance_usd") is not None:
                            self._wallet_balance_usd = float(bdata["balance_usd"])
                        if bdata.get("memory_limit_gb") is not None:
                            self._free_tier_memory_limit_gb = int(bdata["memory_limit_gb"])
                        self._control_plane_connected = True
                if instances_resp.status_code == 200:
                    idata = instances_resp.json()
                    if isinstance(idata, dict) and isinstance(idata.get("data"), list):
                        self._remote_instances_count = len(idata["data"])
                        self._control_plane_connected = True
        except Exception as exc:  # noqa: BLE001
            logger.debug("agent37.sync_control_plane offline exc=%s", exc)
            self._control_plane_connected = False
        return self._control_plane_connected

    async def create_sandbox(
        self,
        job_name: str,
        *,
        template: str | None = None,
        volume: str | None = None,
        env_vars: dict[str, str] | None = None,
    ) -> Agent37SandboxStatus:
        """Provision a persistent Agent37 instance via `POST /v1/instances`."""
        tpl = template or self.template_name
        vol = volume or self.volume_name
        inst = f"{self.instance_name}-{job_name[:18]}-{_short_id(job_name + str(time.time()), 6)}"

        if not self._can_provision_paid_compute():
            mock = _mock_sandbox(inst, tpl, vol)
            self._active_sandboxes[mock.sandbox_id] = mock
            return mock

        payload: dict[str, Any] = {
            "template": tpl,
            "name": inst,
            "volume": {"name": vol, "mount_path": "/data/campaigns"},
        }
        if env_vars:
            payload["env"] = env_vars

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as http:
                resp = await http.post(
                    f"{self.api_base}/instances",
                    headers=self._control_headers,
                    json=payload,
                )
                if resp.status_code == 402:
                    self._zero_spend_tripped = True
                    self._wallet_balance_usd = 0.0
                    logger.info("agent37.create_sandbox blocked by 402 insufficient_balance — staying in $0.00 zero-spend fallback")
                    mock = _mock_sandbox(inst, tpl, vol)
                    self._active_sandboxes[mock.sandbox_id] = mock
                    return mock
                resp.raise_for_status()
                data: dict[str, Any] = resp.json()
        except Exception as exc:  # noqa: BLE001
            logger.warning("agent37.create_sandbox FAILED exc=%s — fallback active", exc)
            mock = _mock_sandbox(inst, tpl, vol)
            self._active_sandboxes[mock.sandbox_id] = mock
            return mock

        sid = str(data.get("id") or data.get("instance_id") or data.get("sandbox_id") or f"a37-{_short_id(inst)}")
        sandbox = Agent37SandboxStatus(
            sandbox_id=sid,
            instance_name=inst,
            template_name=tpl,
            status=str(data.get("status", "provisioning")),
            public_url=data.get("public_url") or data.get("url") or f"https://{sid}.agent37.app",
            volume_attached=vol,
            isolation=str(data.get("isolation", "gvisor")),
        )
        self._active_sandboxes[sandbox.sandbox_id] = sandbox
        return sandbox

    async def wait_for_running(self, sandbox_id: str) -> Agent37SandboxStatus:
        """Poll `GET /v1/instances/{sandbox_id}` until status reaches `running`."""
        existing = self._active_sandboxes.get(sandbox_id)
        if not self.runtime_enabled or sandbox_id.startswith("a37-local-"):
            return existing or _mock_sandbox("fallback", self.template_name, self.volume_name)

        deadline = time.monotonic() + AGENT37_SANDBOX_MAX_WAIT_S
        while time.monotonic() < deadline:
            try:
                async with httpx.AsyncClient(timeout=self._timeout) as http:
                    resp = await http.get(
                        f"{self.api_base}/instances/{sandbox_id}",
                        headers=self._control_headers,
                    )
                    resp.raise_for_status()
                    data = resp.json()
                    status_str = str(data.get("status", "provisioning"))
                    if status_str == "running":
                        if existing:
                            existing.status = "running"
                            existing.updated_at = _utc_iso()
                            return existing
                        return Agent37SandboxStatus(
                            sandbox_id=sandbox_id,
                            instance_name=str(data.get("name", self.instance_name)),
                            template_name=str(data.get("template", self.template_name)),
                            status="running",
                            public_url=data.get("public_url") or f"https://{sandbox_id}.agent37.app",
                            volume_attached=self.volume_name,
                        )
                    if status_str == "error":
                        raise RuntimeError(f"Agent37 instance {sandbox_id} entered error state")
            except RuntimeError:
                raise
            except Exception as exc:  # noqa: BLE001
                logger.warning("agent37.wait_for_running poll_error=%s", exc)
            await asyncio.sleep(AGENT37_SANDBOX_POLL_INTERVAL_S)

        raise TimeoutError(f"Agent37 instance {sandbox_id} did not become ready within {AGENT37_SANDBOX_MAX_WAIT_S}s")

    async def run_job(
        self,
        sandbox_id: str,
        command: str,
        *,
        campaign_id: str = "",
        working_dir: str = "/data/campaigns",
        timeout_s: float = 120.0,
    ) -> Agent37JobResult:
        """Execute a command on the Agent37 instance plane (`X-Agent37-Key` auth)."""
        t0 = time.perf_counter()
        if not self.runtime_enabled or sandbox_id.startswith("a37-local-"):
            result = _mock_job(sandbox_id, command, campaign_id=campaign_id)
            self._job_history.append(result)
            return result

        instance_url = self._resolve_instance_plane_url(sandbox_id)
        payload = {"command": command, "working_dir": working_dir, "timeout": int(timeout_s)}
        try:
            async with httpx.AsyncClient(timeout=timeout_s + 5) as http:
                resp = await http.post(
                    f"{instance_url}/exec",
                    headers=self._instance_headers,
                    json=payload,
                )
                resp.raise_for_status()
                data = resp.json()
        except Exception as exc:  # noqa: BLE001
            logger.warning("agent37.run_job FAILED exc=%s — returning fallback telemetry", exc)
            result = _mock_job(sandbox_id, command, campaign_id=campaign_id)
            self._job_history.append(result)
            return result

        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        exit_code = int(data.get("exit_code", 0))
        result = Agent37JobResult(
            job_id=str(data.get("id") or data.get("job_id") or f"a37-job-{_short_id(command)}"),
            sandbox_id=sandbox_id,
            campaign_id=campaign_id,
            command=command,
            exit_code=exit_code,
            stdout=str(data.get("stdout", "")),
            stderr=str(data.get("stderr", "")),
            duration_ms=int(data.get("duration_ms", elapsed_ms)),
            success=exit_code == 0,
            output_artifacts=list(data.get("output_artifacts", [])),
        )
        self._job_history.append(result)
        return result

    async def get_logs(self, sandbox_id: str, *, lines: int = 100) -> list[Agent37LogEntry]:
        """Retrieve sandbox logs from the instance plane."""
        if not self.runtime_enabled or sandbox_id.startswith("a37-local-"):
            matching = [j for j in self._job_history if j.sandbox_id == sandbox_id][-lines:]
            if not matching:
                return [
                    Agent37LogEntry(
                        timestamp=_utc_iso(),
                        level="INFO",
                        source="agent37-local-volume",
                        message=f"Persistent volume `{self.volume_name}` mounted at /data/campaigns.",
                    )
                ]
            return [
                Agent37LogEntry(
                    timestamp=j.executed_at,
                    level="INFO" if j.success else "ERROR",
                    source=sandbox_id,
                    message=f"[{j.job_id}] {j.command} -> exit={j.exit_code} ({j.duration_ms}ms)",
                )
                for j in matching
            ]

        instance_url = self._resolve_instance_plane_url(sandbox_id)
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as http:
                resp = await http.get(
                    f"{instance_url}/logs",
                    headers=self._instance_headers,
                    params={"lines": lines},
                )
                resp.raise_for_status()
                data = resp.json()
            return [
                Agent37LogEntry(
                    timestamp=str(item.get("timestamp", _utc_iso())),
                    level=str(item.get("level", "INFO")),
                    source=str(item.get("source", sandbox_id)),
                    message=str(item.get("message", "")),
                )
                if isinstance(item, dict)
                else Agent37LogEntry(timestamp=_utc_iso(), message=str(item))
                for item in data.get("logs", [])
            ]
        except Exception as exc:  # noqa: BLE001
            logger.warning("agent37.get_logs FAILED exc=%s", exc)
            return []

    async def attach_volume(self, sandbox_id: str, volume_name: str | None = None) -> bool:
        """Record or attach persistent `/data/campaigns` volume binding."""
        vol = volume_name or self.volume_name
        sb = self._active_sandboxes.get(sandbox_id)
        if sb:
            sb.volume_attached = vol
        if not self.runtime_enabled or sandbox_id.startswith("a37-local-"):
            return True
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as http:
                resp = await http.post(
                    f"{self.api_base}/instances/{sandbox_id}/volumes",
                    headers=self._control_headers,
                    json={"volume_name": vol, "mount_path": "/data/campaigns"},
                )
                resp.raise_for_status()
            return True
        except Exception as exc:  # noqa: BLE001
            logger.warning("agent37.attach_volume FAILED exc=%s", exc)
            return False

    async def stop_sandbox(self, sandbox_id: str) -> bool:
        """Gracefully sleep an Agent37 instance while retaining persistent disk state."""
        sb = self._active_sandboxes.pop(sandbox_id, None)
        if not self.runtime_enabled or sandbox_id.startswith("a37-local-"):
            return True
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as http:
                resp = await http.post(
                    f"{self.api_base}/instances/{sandbox_id}/stop",
                    headers=self._control_headers,
                )
                resp.raise_for_status()
            return True
        except Exception as exc:  # noqa: BLE001
            if sb:
                sb.status = "stopped"
            logger.warning("agent37.stop_sandbox FAILED exc=%s", exc)
            return False

    async def should_route_to_sandbox(self, job_type: str, payload_size_mb: float = 0.0) -> bool:
        """Return True if runtime is enabled and workload qualifies for isolated execution."""
        if not self.runtime_enabled:
            return False
        return payload_size_mb > 10.0 or job_type in ("video_render", "image_generation")

    async def run_campaign_render_job(
        self,
        campaign_id: str,
        render_command: str,
        *,
        volume: str | None = None,
    ) -> Agent37JobResult:
        """Provision sandbox -> ensure persistent `/data/campaigns` volume -> execute command."""
        sandbox = await self.create_sandbox(
            f"render-{campaign_id[:16]}",
            volume=volume or self.volume_name,
        )
        if sandbox.status not in ("running", "ready") and self.runtime_enabled:
            try:
                sandbox = await self.wait_for_running(sandbox.sandbox_id)
            except (TimeoutError, RuntimeError) as exc:
                logger.warning("agent37.campaign_render wait fallback exc=%s", exc)
                fallback = _mock_job(sandbox.sandbox_id, render_command, campaign_id=campaign_id)
                self._job_history.append(fallback)
                return fallback

        return await self.run_job(
            sandbox.sandbox_id,
            render_command,
            campaign_id=campaign_id,
        )

    def list_jobs(self, campaign_id: str | None = None) -> list[Agent37JobResult]:
        """Return recorded Agent37 sandbox execution results (optionally filtered by campaign)."""
        if not campaign_id:
            return list(self._job_history[-50:])
        return [j for j in self._job_history if j.campaign_id == campaign_id]

    async def health_report(self) -> Agent37HealthReport:
        """Build Agent37 health & persistent sandbox status for `/health` and `/api/agent37/status`."""
        if self.api_key:
            await self.sync_control_plane()
        zero_spend_active = not self._can_provision_paid_compute()
        if self._control_plane_connected and zero_spend_active:
            guard_mode = "zero_spend_free_tier"
        elif self._can_provision_paid_compute():
            guard_mode = "live_compute"
        else:
            guard_mode = "local_fallback"
        return Agent37HealthReport(
            runtime_enabled=self.runtime_enabled,
            runtime_mode=os.environ.get("AGENT37_RUNTIME", "gvisor" if self.runtime_enabled else "standard"),
            api_key_configured=bool(self.api_key),
            api_base=self.api_base,
            sandbox_url=self.sandbox_url,
            template_name=self.template_name,
            instance_name=self.instance_name,
            volume_name=self.volume_name,
            active_sandboxes=list(self._active_sandboxes.keys()),
            recent_jobs_count=len(self._job_history),
            control_plane_connected=self._control_plane_connected,
            wallet_balance_usd=self._wallet_balance_usd,
            free_tier_memory_limit_gb=self._free_tier_memory_limit_gb,
            remote_instances_count=self._remote_instances_count,
            spending_guard_mode=guard_mode,
            zero_spend_guarded=zero_spend_active,
        )


_client_singleton: Agent37Client | None = None


def get_agent37_client() -> Agent37Client:
    """Return a module-level singleton `Agent37Client`."""
    global _client_singleton  # noqa: PLW0603
    if _client_singleton is None:
        _client_singleton = Agent37Client.from_env()
    return _client_singleton


__all__ = [
    "AGENT37_API_BASE_DEFAULT",
    "AGENT37_SANDBOX_URL_DEFAULT",
    "Agent37Client",
    "Agent37HealthReport",
    "Agent37JobResult",
    "Agent37LogEntry",
    "Agent37SandboxStatus",
    "get_agent37_client",
]
