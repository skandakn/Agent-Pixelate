"""OAuth connections and safe organic/paused-ad publishing for Agent Pixelate.

Access tokens live only in this process and are never returned or written to
campaign files. Deployments that need durable, multi-instance connections can
replace ``ConnectionVault`` with an encrypted secret-store implementation.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import mimetypes
import secrets as random_secrets
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlparse

import httpx

from orchestrator.config import Settings
from orchestrator.security import SecretManager, mask_secret, secrets
from orchestrator.storage import CampaignStore
from shared.schemas import (
    CampaignResponse,
    IntegrationAccountStatus,
    IntegrationProvider,
    IntegrationStatusResponse,
    OAuthUrlResponse,
    PublishReceipt,
    PublishRequest,
    PublishTarget,
)

logger = logging.getLogger("agent_pixelate.publishers")

_PROVIDERS: tuple[IntegrationProvider, ...] = ("linkedin", "meta_instagram", "meta_ads", "youtube")
_TARGET_PROVIDER: dict[PublishTarget, IntegrationProvider] = {
    "linkedin": "linkedin",
    "instagram": "meta_instagram",
    "meta_ads_paused": "meta_ads",
    "youtube": "youtube",
}
_OAUTH_SCOPES: dict[IntegrationProvider, tuple[str, ...]] = {
    "linkedin": ("openid", "profile", "w_member_social"),
    "meta_instagram": (
        "instagram_basic",
        "instagram_content_publish",
        "pages_show_list",
    ),
    "meta_ads": ("ads_management", "ads_read"),
    "youtube": ("https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"),
}
_CTA_TYPES = {
    "LEARN_MORE",
    "SHOP_NOW",
    "SIGN_UP",
    "SUBSCRIBE",
    "BOOK_TRAVEL",
    "CONTACT_US",
    "DOWNLOAD",
    "GET_OFFER",
    "GET_QUOTE",
    "APPLY_NOW",
}
_MAX_UPLOAD_BYTES = 512 * 1024 * 1024


class PublishProviderError(ValueError):
    """Provider request failed; messages are sanitized before leaving the module."""


@dataclass(slots=True)
class ConnectedAccount:
    access_token: str
    expires_at: float | None
    account_id: str | None
    account_label: str | None
    scopes: list[str]
    accounts: list[dict[str, str]] = field(default_factory=list)

    @property
    def active(self) -> bool:
        return self.expires_at is None or self.expires_at > time.time()


class ConnectionVault:
    """In-memory token and one-time OAuth state store with strict expiry checks."""

    def __init__(self) -> None:
        self._connections: dict[IntegrationProvider, ConnectedAccount] = {}
        self._states: dict[str, tuple[IntegrationProvider, float]] = {}

    def issue_state(self, provider: IntegrationProvider) -> str:
        self._purge_states()
        state = random_secrets.token_urlsafe(32)
        self._states[state] = (provider, time.time() + 600)
        return state

    def consume_state(self, state: str, provider: IntegrationProvider) -> bool:
        saved = self._states.pop(state, None)
        return bool(saved and saved[0] == provider and saved[1] > time.time())

    def save(self, provider: IntegrationProvider, account: ConnectedAccount) -> None:
        self._connections[provider] = account

    def get(self, provider: IntegrationProvider) -> ConnectedAccount | None:
        account = self._connections.get(provider)
        if account and not account.active:
            self._connections.pop(provider, None)
            return None
        return account

    def delete(self, provider: IntegrationProvider) -> None:
        self._connections.pop(provider, None)

    def _purge_states(self) -> None:
        now = time.time()
        self._states = {key: item for key, item in self._states.items() if item[1] > now}


class PublisherService:
    """Shared OAuth and publishing service with injectable secret and HTTP clients."""

    def __init__(
        self,
        settings: Settings,
        store: CampaignStore,
        *,
        secret_manager: SecretManager = secrets,
        http_client_factory: Callable[..., httpx.AsyncClient] = httpx.AsyncClient,
        vault: ConnectionVault | None = None,
    ) -> None:
        self.settings = settings
        self.store = store
        self.secret_manager = secret_manager
        self.http_client_factory = http_client_factory
        self.vault = vault or ConnectionVault()

    def _client_id(self, provider: IntegrationProvider) -> str | None:
        if provider == "linkedin":
            return self.settings.linkedin_client_id
        if provider == "youtube":
            return self.settings.youtube_client_id
        return self.settings.meta_client_id

    def _client_secret(self, provider: IntegrationProvider) -> str | None:
        secret_name = {"linkedin": "LINKEDIN_CLIENT_SECRET", "youtube": "YOUTUBE_CLIENT_SECRET"}.get(provider, "META_CLIENT_SECRET")
        return self.secret_manager.get_secret(secret_name)

    def _callback_url(self, provider: IntegrationProvider) -> str:
        return (
            f"{self.settings.orchestrator_public_url.rstrip('/')}/api/integrations/"
            f"{provider}/callback"
        )

    def _configured(self, provider: IntegrationProvider) -> bool:
        return bool(self._client_id(provider) and self._client_secret(provider))

    def disconnect(self, provider: IntegrationProvider) -> IntegrationStatusResponse:
        """Remove a connected provider account and return updated integration status."""
        self.tokens.delete(provider)
        return self.status()

    def status(self) -> IntegrationStatusResponse:
        result: dict[str, IntegrationAccountStatus] = {}
        for provider in _PROVIDERS:
            connection = self.vault.get(provider)
            configured = self._configured(provider)
            account_id = connection.account_id if connection else None
            detail = None
            if not configured:
                detail = "OAuth credentials are not configured; sandbox mode is available."
            elif connection is None:
                detail = "Connect an account to enable live publishing."
            elif provider == "linkedin" and not account_id:
                detail = "LinkedIn did not return a member account identifier."
            elif provider == "meta_instagram" and not connection.accounts:
                detail = "No Instagram Business account is available for this Meta login."
            elif provider == "meta_ads" and not connection.accounts:
                detail = "No Meta ad account is available for this login."
            elif provider == "youtube" and not connection.accounts:
                detail = "No YouTube channel was found on this Google account."

            result[provider] = IntegrationAccountStatus(
                provider=provider,
                configured=configured,
                connected=bool(connection),
                mode="live" if configured and connection else "sandbox_dry_run",
                account_id=account_id,
                account_label=connection.account_label if connection else None,
                masked_token=mask_secret(connection.access_token) if connection else None,
                scopes=connection.scopes if connection else [],
                detail=detail,
            )
        return IntegrationStatusResponse(
            providers=result,
            accounts={
                provider: self.vault.get(provider).accounts
                for provider in _PROVIDERS
                if self.vault.get(provider)
            },
        )

    async def authorization_url(self, provider: IntegrationProvider) -> OAuthUrlResponse:
        if not self._configured(provider):
            return OAuthUrlResponse(
                provider=provider,
                configured=False,
                detail="OAuth client ID and secret are required for account connection.",
            )
        state = self.vault.issue_state(provider)
        client_id = self._client_id(provider)
        if provider == "linkedin":
            params = {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": self._callback_url(provider),
                "state": state,
                "scope": " ".join(_OAUTH_SCOPES[provider]),
            }
            url = f"https://www.linkedin.com/oauth/v2/authorization?{urlencode(params)}"
        elif provider == "youtube":
            params = {"client_id": client_id, "redirect_uri": self._callback_url(provider), "state": state,
                      "scope": " ".join(_OAUTH_SCOPES[provider]), "response_type": "code",
                      "access_type": "offline", "prompt": "select_account consent"}
            url = f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"
        else:
            params = {
                "client_id": client_id,
                "redirect_uri": self._callback_url(provider),
                "state": state,
                "scope": ",".join(_OAUTH_SCOPES[provider]),
                "response_type": "code",
            }
            url = (
                f"https://www.facebook.com/{self.settings.meta_graph_api_version}/dialog/oauth?"
                f"{urlencode(params)}"
            )
        return OAuthUrlResponse(
            provider=provider,
            configured=True,
            authorization_url=url,
            mode="live" if self.vault.get(provider) else "sandbox_dry_run",
        )

    async def handle_callback(
        self,
        provider: IntegrationProvider,
        *,
        code: str,
        state: str,
    ) -> ConnectedAccount:
        if not self._configured(provider):
            raise PublishProviderError("OAuth credentials are not configured.")
        if not self.vault.consume_state(state, provider):
            raise PermissionError("OAuth state is invalid, expired, or already used.")

        client_id = self._client_id(provider)
        client_secret = self._client_secret(provider)
        redirect_uri = self._callback_url(provider)
        async with self.http_client_factory(timeout=20.0) as client:
            if provider == "linkedin":
                token_payload = await self._json_request(
                    client,
                    "POST",
                    "https://www.linkedin.com/oauth/v2/accessToken",
                    data={
                        "grant_type": "authorization_code",
                        "code": code,
                        "client_id": client_id,
                        "client_secret": client_secret,
                        "redirect_uri": redirect_uri,
                    },
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                    provider_name="LinkedIn",
                )
                token = self._required_string(token_payload, "access_token", "LinkedIn")
                profile = await self._json_request(
                    client,
                    "GET",
                    "https://api.linkedin.com/v2/userinfo",
                    headers={"Authorization": f"Bearer {token}"},
                    provider_name="LinkedIn profile",
                )
                member_id = str(profile.get("sub", "")).strip()
                if not member_id:
                    raise PublishProviderError("LinkedIn profile did not include a member ID.")
                account = ConnectedAccount(
                    access_token=token,
                    expires_at=self._expiration(token_payload),
                    account_id=f"urn:li:person:{member_id}",
                    account_label=str(profile.get("name") or "LinkedIn member"),
                    scopes=list(_OAUTH_SCOPES[provider]),
                )
            elif provider == "youtube":
                token_payload = await self._json_request(client, "POST", "https://oauth2.googleapis.com/token",
                    data={"grant_type": "authorization_code", "code": code, "client_id": client_id,
                          "client_secret": client_secret, "redirect_uri": redirect_uri},
                    headers={"Content-Type": "application/x-www-form-urlencoded"}, provider_name="Google OAuth")
                token = self._required_string(token_payload, "access_token", "Google OAuth")
                channel_payload = await self._json_request(client, "GET", "https://www.googleapis.com/youtube/v3/channels",
                    params={"part": "snippet", "mine": "true"},
                    headers={"Authorization": f"Bearer {token}"}, provider_name="YouTube channels")
                accounts = [{"id": str(item["id"]), "label": str(item.get("snippet", {}).get("title") or item["id"])}
                            for item in channel_payload.get("items", []) if item.get("id")]
                account = ConnectedAccount(access_token=token, expires_at=self._expiration(token_payload),
                    account_id=accounts[0]["id"] if accounts else None,
                    account_label=accounts[0]["label"] if accounts else None,
                    scopes=list(_OAUTH_SCOPES[provider]), accounts=accounts)
            else:
                token_payload = await self._json_request(
                    client,
                    "GET",
                    f"https://graph.facebook.com/{self.settings.meta_graph_api_version}/oauth/access_token",
                    params={
                        "client_id": client_id,
                        "client_secret": client_secret,
                        "redirect_uri": redirect_uri,
                        "code": code,
                    },
                    provider_name="Meta",
                )
                token = self._required_string(token_payload, "access_token", "Meta")
                expires_at = self._expiration(token_payload)
                # Upgrade Meta's short-lived OAuth token when supported; failure keeps
                # the valid short-lived token and makes its expiry visible via status.
                try:
                    long_lived = await self._json_request(
                        client,
                        "GET",
                        f"https://graph.facebook.com/{self.settings.meta_graph_api_version}/oauth/access_token",
                        params={
                            "grant_type": "fb_exchange_token",
                            "client_id": client_id,
                            "client_secret": client_secret,
                            "fb_exchange_token": token,
                        },
                        provider_name="Meta token renewal",
                    )
                    token = str(long_lived.get("access_token") or token)
                    expires_at = self._expiration(long_lived) or expires_at
                except PublishProviderError:
                    pass

                if provider == "meta_instagram":
                    pages = await self._json_request(
                        client,
                        "GET",
                        f"https://graph.facebook.com/{self.settings.meta_graph_api_version}/me/accounts",
                        params={
                            "fields": "id,name,instagram_business_account{id,username}",
                            "access_token": token,
                        },
                        provider_name="Meta Pages",
                    )
                    accounts = []
                    for page in pages.get("data", []):
                        ig_account = page.get("instagram_business_account") or {}
                        if ig_account.get("id"):
                            accounts.append(
                                {
                                    "id": str(ig_account["id"]),
                                    "label": str(ig_account.get("username") or page.get("name") or ig_account["id"]),
                                    "page_id": str(page.get("id") or ""),
                                }
                            )
                    account = ConnectedAccount(
                        access_token=token,
                        expires_at=expires_at,
                        account_id=accounts[0]["id"] if accounts else None,
                        account_label=accounts[0]["label"] if accounts else None,
                        scopes=list(_OAUTH_SCOPES[provider]),
                        accounts=accounts,
                    )
                else:
                    ad_accounts = await self._json_request(
                        client,
                        "GET",
                        f"https://graph.facebook.com/{self.settings.meta_graph_api_version}/me/adaccounts",
                        params={
                            "fields": "id,name,account_id,business_country_code,currency",
                            "access_token": token,
                        },
                        provider_name="Meta ad accounts",
                    )
                    accounts = []
                    for item in ad_accounts.get("data", []):
                        accounts.append(
                            {
                                "id": str(item.get("id") or ""),
                                "label": str(item.get("name") or item.get("id") or "Meta ad account"),
                                "country_code": str(item.get("business_country_code") or ""),
                                "currency": str(item.get("currency") or ""),
                            }
                        )
                    account = ConnectedAccount(
                        access_token=token,
                        expires_at=expires_at,
                        account_id=accounts[0]["id"] if accounts else None,
                        account_label=accounts[0]["label"] if accounts else None,
                        scopes=list(_OAUTH_SCOPES[provider]),
                        accounts=accounts,
                    )
        self.vault.save(provider, account)
        logger.info(
            "OAuth connection established",
            extra={
                "structured_data": {
                    "provider": provider,
                    "account_id": account.account_id,
                    "token": mask_secret(account.access_token),
                }
            },
        )
        return account

    async def publish(
        self,
        campaign: CampaignResponse,
        request: PublishRequest,
        *,
        correlation_id: str,
        public_base_url: str,
    ) -> list[PublishReceipt]:
        if campaign.status.value != "completed" or campaign.copy_output is None:
            raise ValueError("Only completed campaigns with generated copy can be published.")

        live_targets = [
            target
            for target in request.targets
            if self._is_live(_TARGET_PROVIDER[target])
        ]
        if live_targets and not request.approval_confirmed:
            raise PermissionError(
                "Confirm campaign approval in the Publish drawer before live publishing."
            )

        receipts: list[PublishReceipt] = []
        for target in request.targets:
            provider = _TARGET_PROVIDER[target]
            connection = self.vault.get(provider) if self._is_live(provider) else None
            if connection is None:
                receipts.append(
                    PublishReceipt(
                        channel=target,
                        mode="sandbox_dry_run",
                        status="sandbox_simulated",
                        external_id=f"sandbox_{random_secrets.token_hex(6)}",
                        detail="OAuth credentials and a connected account are required for live delivery.",
                    )
                )
                continue
            try:
                async with self.http_client_factory(timeout=httpx.Timeout(180.0)) as client:
                    if target == "linkedin":
                        receipt = await self._publish_linkedin(client, campaign, connection)
                    elif target == "instagram":
                        receipt = await self._publish_instagram(
                            client, campaign, connection, public_base_url
                        )
                    elif target == "youtube":
                        receipt = await self._publish_youtube(client, campaign, connection, request)
                    else:
                        receipt = await self._publish_meta_ad(client, campaign, connection, request)
                receipts.append(receipt)
            except (PublishProviderError, ValueError, OSError) as exc:
                receipts.append(
                    PublishReceipt(
                        channel=target,
                        mode="live",
                        status="failed",
                        detail=str(exc),
                    )
                )
                logger.warning(
                    "Live publishing failed",
                    extra={"structured_data": {"provider": provider, "campaign_id": campaign.campaign_id}},
                )
            except Exception as exc:  # noqa: BLE001
                # Provider SDK/response changes must not turn a partial delivery
                # into a traceback that could contain request data or credentials.
                receipts.append(
                    PublishReceipt(
                        channel=target,
                        mode="live",
                        status="failed",
                        detail="The provider request could not be completed.",
                    )
                )
                logger.warning(
                    "Unexpected publishing adapter failure",
                    extra={
                        "structured_data": {
                            "provider": provider,
                            "campaign_id": campaign.campaign_id,
                            "exception_type": type(exc).__name__,
                        }
                    },
                )

        await self._persist_receipts(
            campaign,
            receipts,
            correlation_id,
            approval_confirmed=request.approval_confirmed,
        )
        return receipts

    async def _publish_youtube(self, client: httpx.AsyncClient, campaign: CampaignResponse,
                               connection: ConnectedAccount, request: PublishRequest) -> PublishReceipt:
        channel_id = request.youtube_channel_id or connection.account_id
        if not channel_id or channel_id not in {item.get("id") for item in connection.accounts}:
            raise ValueError("Choose a YouTube channel connected to this Google account.")
        assets = list(campaign.visual_output.assets if campaign.visual_output else [])
        if campaign.video_pipeline and campaign.video_pipeline.cuts:
            assets.extend(cut.asset for cut in campaign.video_pipeline.cuts if cut.asset)
        video = next((item for item in assets if item.mime_type.startswith("video/")), None)
        if video is None:
            raise ValueError("This campaign has no generated video to upload to YouTube.")
        path = self._asset_path(campaign, video)
        if path.stat().st_size > _MAX_UPLOAD_BYTES:
            raise ValueError("YouTube video exceeds the 512 MB upload limit.")
        copy = next((item for item in campaign.copy_output.platform_copies if item.platform.lower() == "youtube"), None)
        title = (copy.headline if copy else campaign.request.brand_name)[:100]
        description = (copy.body_copy if copy else campaign.request.product_description)[:5000]
        metadata = {"snippet": {"title": title, "description": description, "categoryId": "22"},
                    "status": {"privacyStatus": "public"}}
        init = await client.post("https://www.googleapis.com/upload/youtube/v3/videos",
            params={"uploadType": "resumable", "part": "snippet,status"},
            headers={"Authorization": f"Bearer {connection.access_token}",
                     "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": video.mime_type,
                     "X-Upload-Content-Length": str(path.stat().st_size)}, json=metadata)
        if init.status_code >= 400 or not init.headers.get("Location"):
            raise PublishProviderError("YouTube upload could not be initialized.")
        uploaded = await client.put(init.headers["Location"], content=path.read_bytes(),
                                    headers={"Content-Type": video.mime_type})
        if uploaded.status_code >= 400:
            raise PublishProviderError("YouTube video upload failed.")
        result = uploaded.json()
        video_id = self._required_string(result, "id", "YouTube upload")
        return PublishReceipt(channel="youtube", mode="live", status="published", external_id=video_id,
            external_url=f"https://www.youtube.com/watch?v={video_id}", detail="Video uploaded as public.")

    def _is_live(self, provider: IntegrationProvider) -> bool:
        return self._configured(provider) and self.vault.get(provider) is not None

    @staticmethod
    def _expiration(payload: dict[str, Any]) -> float | None:
        try:
            seconds = int(payload.get("expires_in", 0))
        except (TypeError, ValueError):
            seconds = 0
        return time.time() + seconds if seconds > 0 else None

    @staticmethod
    def _required_string(payload: dict[str, Any], key: str, provider: str) -> str:
        value = payload.get(key)
        if not isinstance(value, str) or not value:
            raise PublishProviderError(f"{provider} did not return {key}.")
        return value

    @staticmethod
    async def _json_request(
        client: httpx.AsyncClient,
        method: str,
        url: str,
        *,
        provider_name: str,
        **kwargs: Any,
    ) -> dict[str, Any]:
        try:
            response = await client.request(method, url, **kwargs)
        except httpx.HTTPError as exc:
            raise PublishProviderError(f"{provider_name} request failed.") from exc
        if response.is_error:
            reason = ""
            try:
                err_json = response.json()
                if isinstance(err_json, dict):
                    err_obj = err_json.get("error")
                    if isinstance(err_obj, dict):
                        reason = str(err_obj.get("message") or err_obj.get("status") or "")
                    else:
                        reason = str(err_json.get("error_description") or err_obj or "")
            except ValueError:
                reason = ""
            suffix = f": {reason[:160]}" if reason else ""
            raise PublishProviderError(
                f"{provider_name} rejected the request (HTTP {response.status_code}){suffix}."
            )
        try:
            result = response.json()
        except ValueError:
            result = {}
        if not isinstance(result, dict):
            raise PublishProviderError(f"{provider_name} returned an invalid response.")
        return result

    def _copy_for(self, campaign: CampaignResponse, name: str) -> Any:
        assert campaign.copy_output is not None
        copy = next(
            (item for item in campaign.copy_output.platform_copies if item.platform.lower() == name),
            None,
        )
        if copy is None:
            raise ValueError(f"Campaign has no generated {name} copy.")
        return copy

    @staticmethod
    def _asset_for(campaign: CampaignResponse, linked_asset_id: str | None = None) -> Any:
        assets = campaign.visual_output.assets if campaign.visual_output else []
        if not assets:
            raise ValueError("Campaign has no generated visual asset to publish.")
        if linked_asset_id:
            match = next((asset for asset in assets if asset.asset_id == linked_asset_id), None)
            if match:
                return match
        return assets[0]

    def _asset_path(self, campaign: CampaignResponse, asset: Any) -> Path:
        if not asset.file_path:
            raise ValueError("The selected generated asset is not available as an uploaded file.")
        path = self.store.resolve_asset_path(campaign.campaign_id, Path(asset.file_path).name)
        if path is None:
            raise ValueError("The selected generated asset could not be found in campaign storage.")
        if path.stat().st_size > _MAX_UPLOAD_BYTES:
            raise ValueError("The selected creative exceeds the 512 MB upload limit.")
        return path

    @staticmethod
    def _linkedin_headers(connection: ConnectedAccount, version: str) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {connection.access_token}",
            "Linkedin-Version": version,
            "X-Restli-Protocol-Version": "2.0.0",
        }

    async def _publish_linkedin(
        self,
        client: httpx.AsyncClient,
        campaign: CampaignResponse,
        connection: ConnectedAccount,
    ) -> PublishReceipt:
        copy = self._copy_for(campaign, "linkedin")
        author = connection.account_id
        if not author:
            raise ValueError("Reconnect LinkedIn so the member author ID can be loaded.")
        commentary = "\n\n".join(
            part for part in [copy.headline, copy.body_copy, copy.call_to_action, " ".join(copy.hashtags)] if part
        )
        asset = self._asset_for(campaign, copy.linked_asset_id)
        path = self._asset_path(campaign, asset)
        version = self.settings.linkedin_api_version
        media_urn = await self._upload_linkedin_media(client, path, asset.mime_type, author, connection, version)
        media_kind = "video" if asset.mime_type.startswith("video/") else "image"
        body = {
            "author": author,
            "commentary": commentary,
            "visibility": "PUBLIC",
            "distribution": {
                "feedDistribution": "MAIN_FEED",
                "targetEntities": [],
                "thirdPartyDistributionChannels": [],
            },
            "lifecycleState": "PUBLISHED",
            "isReshareDisabledByAuthor": False,
            "content": {"media": {"title": asset.title, "id": media_urn}},
        }
        response = await client.post(
            "https://api.linkedin.com/rest/posts",
            json=body,
            headers={**self._linkedin_headers(connection, version), "Content-Type": "application/json"},
        )
        if response.is_error:
            raise PublishProviderError(f"LinkedIn rejected the post (HTTP {response.status_code}).")
        try:
            payload = response.json()
        except ValueError:
            payload = {}
        post_id = response.headers.get("x-restli-id") or payload.get("id")
        if not post_id:
            raise PublishProviderError("LinkedIn accepted the request without returning a post ID.")
        return PublishReceipt(
            channel="linkedin",
            mode="live",
            status="published",
            external_id=str(post_id),
            external_url=f"https://www.linkedin.com/feed/update/{post_id}/",
            detail=f"Published with {media_kind} creative.",
        )

    async def _upload_linkedin_media(
        self,
        client: httpx.AsyncClient,
        path: Path,
        mime_type: str,
        owner: str,
        connection: ConnectedAccount,
        version: str,
    ) -> str:
        headers = self._linkedin_headers(connection, version)
        content_type = mime_type or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if not (content_type.startswith("video/") or content_type in {"image/png", "image/jpeg", "image/gif"}):
            raise ValueError("LinkedIn media must be a PNG, JPEG, GIF, or video asset.")
        if content_type.startswith("video/"):
            file_size = path.stat().st_size
            init = await self._json_request(
                client,
                "POST",
                "https://api.linkedin.com/rest/videos?action=initializeUpload",
                provider_name="LinkedIn video upload",
                headers={**headers, "Content-Type": "application/json"},
                json={
                    "initializeUploadRequest": {
                        "owner": owner,
                        "fileSizeBytes": file_size,
                        "uploadCaptions": False,
                        "uploadThumbnail": False,
                    }
                },
            )
            value = init.get("value", {})
            video_urn = self._required_string(value, "video", "LinkedIn video upload")
            instructions = value.get("uploadInstructions") or []
            if not instructions:
                raise PublishProviderError("LinkedIn did not return video upload instructions.")
            uploaded_part_ids: list[str] = []
            for instruction in instructions:
                start = int(instruction["firstByte"])
                end = int(instruction["lastByte"])
                with path.open("rb") as media_file:
                    media_file.seek(start)
                    chunk = media_file.read(end - start + 1)
                if len(chunk) != end - start + 1:
                    raise ValueError("The selected LinkedIn video could not be read completely.")
                upload = await client.put(
                    instruction["uploadUrl"],
                    content=chunk,
                    headers={
                        "Content-Type": "application/octet-stream",
                        "Content-Range": f"bytes {start}-{end}/{file_size}",
                    },
                )
                if upload.is_error:
                    raise PublishProviderError("LinkedIn video chunk upload failed.")
                etag = upload.headers.get("etag")
                if not etag:
                    raise PublishProviderError("LinkedIn did not return a video part identifier.")
                uploaded_part_ids.append(etag.strip('"'))
            finalize = await client.post(
                "https://api.linkedin.com/rest/videos?action=finalizeUpload",
                json={
                    "finalizeUploadRequest": {
                        "video": video_urn,
                        "uploadToken": value.get("uploadToken", ""),
                        "uploadedPartIds": uploaded_part_ids,
                    }
                },
                headers={**headers, "Content-Type": "application/json"},
            )
            if finalize.is_error:
                raise PublishProviderError("LinkedIn video upload finalization failed.")
            return video_urn

        init = await self._json_request(
            client,
            "POST",
            "https://api.linkedin.com/rest/images?action=initializeUpload",
            provider_name="LinkedIn image upload",
            headers={**headers, "Content-Type": "application/json"},
            json={"initializeUploadRequest": {"owner": owner}},
        )
        value = init.get("value", {})
        upload_url = self._required_string(value, "uploadUrl", "LinkedIn image upload")
        image_urn = self._required_string(value, "image", "LinkedIn image upload")
        upload = await client.put(
            upload_url,
            content=path.read_bytes(),
            headers={"Content-Type": content_type},
        )
        if upload.is_error:
            raise PublishProviderError("LinkedIn image upload failed.")
        return image_urn

    @staticmethod
    def _public_https_url(url: str) -> bool:
        try:
            parsed = urlparse(url)
            host = (parsed.hostname or "").lower()
            if host.endswith((".local", ".internal", ".localhost")):
                return False
            try:
                if not ipaddress.ip_address(host).is_global:
                    return False
            except ValueError:
                pass
            return (
                parsed.scheme == "https"
                and bool(host)
                and host not in {"localhost", "127.0.0.1", "::1"}
                and "." in host
                and parsed.username is None
                and parsed.password is None
            )
        except ValueError:
            return False

    async def _publish_instagram(
        self,
        client: httpx.AsyncClient,
        campaign: CampaignResponse,
        connection: ConnectedAccount,
        public_base_url: str,
    ) -> PublishReceipt:
        copy = self._copy_for(campaign, "instagram")
        account_id = connection.account_id
        if not account_id:
            raise ValueError("Connect an Instagram Business account before publishing.")
        asset = self._asset_for(campaign, copy.linked_asset_id)
        source_url = asset.asset_url
        if not urlparse(source_url).scheme:
            source_url = f"{public_base_url.rstrip('/')}/{source_url.lstrip('/')}"
        if not self._public_https_url(source_url):
            raise ValueError("Instagram live publishing requires a public HTTPS media URL.")
        if not (asset.mime_type.startswith("video/") or asset.mime_type in {"image/png", "image/jpeg"}):
            raise ValueError("Instagram supports PNG/JPEG images and video media.")
        caption = "\n\n".join(
            part for part in [copy.headline, copy.body_copy, copy.call_to_action, " ".join(copy.hashtags)] if part
        )
        if len(caption) > 2200:
            raise ValueError("Instagram captions must be 2,200 characters or fewer.")
        base = f"https://graph.facebook.com/{self.settings.meta_graph_api_version}"
        video = asset.mime_type.startswith("video/")
        media_params: dict[str, str] = {"caption": caption, "access_token": connection.access_token}
        if video:
            media_params.update({"media_type": "REELS", "video_url": source_url})
        else:
            media_params["image_url"] = source_url
        created = await self._json_request(
            client,
            "POST",
            f"{base}/{account_id}/media",
            data=media_params,
            provider_name="Instagram media container",
        )
        container_id = self._required_string(created, "id", "Instagram media container")

        # Instagram video processing is asynchronous. Poll a bounded interval so an
        # API request cannot hang indefinitely while media transcodes.
        if video:
            delay = 1.0
            for attempt in range(6):
                if attempt:
                    await asyncio.sleep(delay)
                    delay = min(delay * 2, 8.0)
                status_payload = await self._json_request(
                    client,
                    "GET",
                    f"{base}/{container_id}",
                    params={"fields": "status_code", "access_token": connection.access_token},
                    provider_name="Instagram media processing",
                )
                status_code = status_payload.get("status_code")
                if status_code == "FINISHED":
                    break
                if status_code in {"ERROR", "EXPIRED"}:
                    raise PublishProviderError("Instagram could not process the media container.")
            else:
                raise PublishProviderError("Instagram media processing timed out.")

        published = await self._json_request(
            client,
            "POST",
            f"{base}/{account_id}/media_publish",
            data={"creation_id": container_id, "access_token": connection.access_token},
            provider_name="Instagram publish",
        )
        media_id = self._required_string(published, "id", "Instagram publish")
        permalink = None
        try:
            media_detail = await self._json_request(
                client,
                "GET",
                f"{base}/{media_id}",
                params={"fields": "id,permalink", "access_token": connection.access_token},
                provider_name="Instagram post receipt",
            )
            permalink = media_detail.get("permalink")
        except PublishProviderError:
            pass
        return PublishReceipt(
            channel="instagram",
            mode="live",
            status="published",
            external_id=media_id,
            external_url=permalink,
        )

    async def _publish_meta_ad(
        self,
        client: httpx.AsyncClient,
        campaign: CampaignResponse,
        connection: ConnectedAccount,
        request: PublishRequest,
    ) -> PublishReceipt:
        if not request.ad_account_id or not request.ad_account_id.startswith("act_"):
            raise ValueError("Choose a Meta ad account whose ID begins with act_.")
        if not request.page_id:
            raise ValueError("Enter a Facebook Page ID for the paused ad draft.")
        if request.objective == "conversions" and not request.pixel_id:
            raise ValueError("A Pixel ID is required for the Conversions objective.")
        if request.cta not in _CTA_TYPES:
            raise ValueError("Choose a supported Meta call to action.")
        copy_variant = request.meta_ad
        if copy_variant is None:
            raise ValueError("Select a generated Meta Ad creative and copy variant.")
        headline = copy_variant.headline.strip()
        primary_text = copy_variant.primary_text.strip()
        description = copy_variant.description.strip()
        asset = self._asset_for(campaign, copy_variant.asset_id)
        path = self._asset_path(campaign, asset)
        target_url = request.destination_url or ""
        if not self._public_https_url(target_url):
            raise ValueError("Meta Ads require a public HTTPS destination URL.")
        account = next(
            (item for item in connection.accounts if item.get("id") == request.ad_account_id),
            {},
        )
        if connection.accounts and not account:
            raise ValueError("Choose an ad account connected to this Meta login.")
        country_code = str(request.country_code or account.get("country_code") or "").upper()
        if not country_code or len(country_code) != 2 or not country_code.isalpha():
            raise ValueError("Set a two-letter country code for the paused Meta Ad Set.")
        if not asset.mime_type.startswith("video/") and asset.mime_type not in {
            "image/png", "image/jpeg", "image/gif"
        }:
            raise ValueError("Meta Ads creatives must be PNG, JPEG, GIF, or video assets.")

        base = f"https://graph.facebook.com/{self.settings.meta_graph_api_version}"
        access = connection.access_token
        if asset.mime_type.startswith("video/"):
            with path.open("rb") as media_file:
                uploaded = await self._json_request(
                    client,
                    "POST",
                    f"{base}/{request.ad_account_id}/advideos",
                    data={"access_token": access},
                    files={"source": (path.name, media_file, asset.mime_type)},
                    provider_name="Meta video upload",
                )
            media_id = self._required_string(uploaded, "id", "Meta video upload")
            story = {
                "page_id": request.page_id,
                "video_data": {
                    "video_id": media_id,
                    "message": primary_text,
                    "title": headline,
                    "link_description": description,
                    "call_to_action": {"type": request.cta, "value": {"link": target_url}},
                },
            }
        else:
            with path.open("rb") as media_file:
                uploaded = await self._json_request(
                    client,
                    "POST",
                    f"{base}/{request.ad_account_id}/adimages",
                    data={"access_token": access},
                    files={"filename": (path.name, media_file, asset.mime_type)},
                    provider_name="Meta image upload",
                )
            images = uploaded.get("images") or {}
            image = next(iter(images.values()), {})
            image_hash = self._required_string(image, "hash", "Meta image upload")
            story = {
                "page_id": request.page_id,
                "link_data": {
                    "image_hash": image_hash,
                    "link": target_url,
                    "message": primary_text,
                    "name": headline,
                    "description": description,
                    "call_to_action": {"type": request.cta, "value": {"link": target_url}},
                },
            }

        creative = await self._json_request(
            client,
            "POST",
            f"{base}/{request.ad_account_id}/adcreatives",
            data={
                "name": f"{campaign.request.brand_name} campaign creative",
                "object_story_spec": json.dumps(story),
                "access_token": access,
            },
            provider_name="Meta ad creative",
        )
        creative_id = self._required_string(creative, "id", "Meta ad creative")

        objectives = {
            "traffic": ("OUTCOME_TRAFFIC", "LINK_CLICKS"),
            "leads": ("OUTCOME_LEADS", "LEAD_GENERATION"),
            "conversions": ("OUTCOME_SALES", "OFFSITE_CONVERSIONS"),
        }
        campaign_objective, optimization_goal = objectives[request.objective]
        created_campaign = await self._json_request(
            client,
            "POST",
            f"{base}/{request.ad_account_id}/campaigns",
            data={
                "name": f"{campaign.request.brand_name} — {request.objective.title()}",
                "objective": campaign_objective,
                "status": "PAUSED",
                "special_ad_categories": "[]",
                "is_adset_budget_sharing_enabled": "false",
                "access_token": access,
            },
            provider_name="Meta campaign creation",
        )
        campaign_id = self._required_string(created_campaign, "id", "Meta campaign creation")

        targeting = {"geo_locations": {"countries": [country_code]}}
        promoted_object: dict[str, str] = {"page_id": request.page_id}
        if request.objective == "conversions":
            promoted_object = {
                "pixel_id": str(request.pixel_id),
                "custom_event_type": "PURCHASE",
            }
        adset = await self._json_request(
            client,
            "POST",
            f"{base}/{request.ad_account_id}/adsets",
            data={
                "name": f"{campaign.request.brand_name} — review ad set",
                "campaign_id": campaign_id,
                "daily_budget": str(round(request.daily_budget * 100)),
                "billing_event": "IMPRESSIONS",
                "optimization_goal": optimization_goal,
                "bid_strategy": "LOWEST_COST_WITHOUT_CAP",
                "targeting": json.dumps(targeting),
                "promoted_object": json.dumps(promoted_object),
                "status": "PAUSED",
                "access_token": access,
            },
            provider_name="Meta ad set creation",
        )
        adset_id = self._required_string(adset, "id", "Meta ad set creation")
        ad = await self._json_request(
            client,
            "POST",
            f"{base}/{request.ad_account_id}/ads",
            data={
                "name": f"{campaign.request.brand_name} — paused draft",
                "adset_id": adset_id,
                "creative": json.dumps({"creative_id": creative_id}),
                "status": "PAUSED",
                "access_token": access,
            },
            provider_name="Meta paused ad creation",
        )
        ad_id = self._required_string(ad, "id", "Meta paused ad creation")
        account_number = request.ad_account_id.removeprefix("act_")
        return PublishReceipt(
            channel="meta_ads_paused",
            mode="live",
            status="paused_draft",
            external_id=ad_id,
            campaign_id=campaign_id,
            adset_id=adset_id,
            ad_id=ad_id,
            external_url=(
                "https://adsmanager.facebook.com/adsmanager/manage/campaigns"
                f"?act={account_number}&selected_campaign_ids={campaign_id}"
            ),
            detail="Campaign, ad set, and ad were created with PAUSED status for review.",
        )

    async def _persist_receipts(
        self,
        campaign: CampaignResponse,
        receipts: list[PublishReceipt],
        correlation_id: str,
        *,
        approval_confirmed: bool,
    ) -> None:
        campaign.sponsor_telemetry["publishing"] = {
            "receipts": [item.model_dump(mode="json") for item in receipts],
            "correlation_id": correlation_id,
            "approval_confirmed": approval_confirmed,
            "updated_at": time.time(),
        }
        await self.store.save_campaign(campaign)

