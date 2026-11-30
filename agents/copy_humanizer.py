"""
Anti-AI-Slop Humanizer & Direct-Response Hook Formula Engine.

Distilled from starred repositories:
- blader/humanizer (26+ AI writing tell detection and deterministic rewrites)
- coreyhaines31/marketingskills & Jakeschincariol/*-agent-skill (scored hook
  formulas, 125-char Instagram above-the-fold cap, and direct CTA checks)
- pbakaus/impeccable (anti-generic tone & concrete specificity scoring)
"""

from __future__ import annotations

import re

# Expanded 26-pattern cliché and AI-slop ban list shared across CopyAgent,
# BandCriticEngine, and Workflow fallback copy generation.
EXPANDED_BANNED_CLICHES: tuple[str, ...] = (
    "elevate your game",
    "game-changer",
    "unleash the power",
    "in today's fast-paced world",
    "revolutionary synergy",
    "delve into",
    "let that sink in",
    "at its core",
    "in essence",
    "when all is said and done",
    "redefine the future",
    "unlock your potential",
    "next level",
    "crafted to perfection",
    "it's worth noting",
    "moreover,",
    "furthermore,",
    "tapestry of",
    "testament to",
    "seamless ecosystem",
    "holistic experience",
    "paradigm shift",
    "cutting-edge",
    "full stop.",
    "elevate your",
    "unleash",
)

# Deterministic phrase substitutions preserving sentence flow without AI tells.
_PHRASE_REPLACEMENTS: tuple[tuple[str, str], ...] = (
    ("elevate your game", "stand apart"),
    ("elevate your", "sharpen your"),
    ("game-changer", "category standout"),
    ("unleash the power", "put real performance first"),
    ("in today's fast-paced world", "every single day"),
    ("revolutionary synergy", "focused formulation"),
    ("delve into", "explore"),
    ("let that sink in", ""),
    ("at its core,", ""),
    ("at its core", ""),
    ("in essence,", ""),
    ("when all is said and done,", ""),
    ("redefine the future", "set a higher bar"),
    ("unlock your potential", "get more from every day"),
    ("take your", "bring your"),
    ("to the next level", "to a higher standard"),
    ("next level", "higher standard"),
    ("crafted to perfection", "precision-finished"),
    ("it's worth noting that", ""),
    ("it's worth noting", ""),
    ("moreover,", ""),
    ("furthermore,", ""),
    ("tapestry of", "blend of"),
    ("testament to", "proof of"),
    ("seamless ecosystem", "connected system"),
    ("holistic experience", "complete experience"),
    ("paradigm shift", "clear step forward"),
    ("cutting-edge", "modern"),
    ("full stop.", "."),
    ("unleash", "activate"),
)

_CONTRASTIVE_CRUTCH_RE = re.compile(
    r"\b(?:it(?:'s| is)\s+)?not\s+just\s+[^,.—;]+?[,—;]\s*(?:it(?:'s| is)|it)\s+",
    re.IGNORECASE,
)

_ACTIONABLE_CTA_RE = re.compile(
    r"\b(?:shop|try|claim|start|explore|order|get|book|join|see|build|discover|"
    r"request|switch|taste|hydrate|wear|upgrade|grab|experience|switch|pick)\b",
    re.IGNORECASE,
)


def clean_ai_slop(text: str) -> tuple[str, list[str]]:
    """
    Strip or deterministically rewrite AI-slop phrases and excessive em-dashes.

    Returns:
        `(cleaned_text, detected_patterns)`
    """
    if not text:
        return "", []

    cleaned = text
    detected: list[str] = []

    if _CONTRASTIVE_CRUTCH_RE.search(cleaned):
        detected.append("contrastive_not_just_crutch")
        cleaned = _CONTRASTIVE_CRUTCH_RE.sub("", cleaned)

    lower_snapshot = cleaned.lower()
    for phrase, replacement in _PHRASE_REPLACEMENTS:
        if phrase in lower_snapshot:
            if phrase not in detected:
                detected.append(phrase)
            pattern = re.compile(re.escape(phrase), re.IGNORECASE)
            cleaned = pattern.sub(replacement, cleaned)
            lower_snapshot = cleaned.lower()

    # Enforce punctuation discipline: keep at most 2 em-dashes per caption block.
    em_dash_count = cleaned.count("—")
    if em_dash_count > 2:
        detected.append("excess_em_dash")
        parts = cleaned.split("—")
        cleaned = "—".join(parts[:3]) + ", " + ", ".join(p.strip() for p in parts[3:])

    # Clean whitespace and accidental double punctuation after stripped openings.
    cleaned = re.sub(r"\s{2,}", " ", cleaned)
    cleaned = re.sub(r"\s+([,.!?])", r"\1", cleaned)
    cleaned = re.sub(r"^\s*[,;:\-]+\s*", "", cleaned).strip()
    if cleaned and cleaned[0].islower() and text.strip()[:1].isupper():
        cleaned = cleaned[0].upper() + cleaned[1:]

    return cleaned, detected


def is_instagram_fold_safe(hook: str) -> bool:
    """Return True if an Instagram opening hook fits cleanly above the 125-char fold."""
    return bool(hook and len(hook.strip()) <= 125)


def detect_hook_formula(hook: str) -> str:
    """Classify an advertising hook into one of 5 high-converting hook archetypes."""
    stripped = (hook or "").strip()
    if not stripped:
        return "Pattern Interrupt"
    lowered = stripped.lower()

    if "?" in stripped:
        return "Direct Question"
    if re.search(r"\b\d+(?:[.,]\d+)?\s*(?:%|x|mg|ml|oz|hr|hrs|min|days|seconds)?\b|\$\d+", lowered):
        return "Specific Proof"
    if re.search(r"\b(?:instead of|without|stop |never |zero |no more|unlike|vs\.?|not )\b", lowered):
        return "Contrast Hook"
    if re.search(r"\b(?:get |feel |wake |build |turn |ship |stay |keep |save |make )\b", lowered):
        return "Outcome Promise"
    return "Pattern Interrupt"


def score_human_copy(text: str, *, hook: str = "", cta: str = "") -> tuple[int, list[str]]:
    """
    Compute a deterministic 0-100 humanizer quality score across 5 checks (20 pts each).

    Returns:
        `(score, list_of_issues)`
    """
    issues: list[str] = []
    score = 100

    combined = f"{hook} {text} {cta}".strip()
    combined_lower = combined.lower()

    # 1. Anti-slop phrase scan
    has_slop = _CONTRASTIVE_CRUTCH_RE.search(combined) is not None or any(
        cliche in combined_lower for cliche in EXPANDED_BANNED_CLICHES
    )
    if has_slop:
        score -= 20
        issues.append("Contains banned AI-slop phrase or cliché")

    # 2. Em-dash punctuation discipline
    if combined.count("—") > 2:
        score -= 20
        issues.append("Excessive em-dash padding (>2)")

    # 3. Concrete specificity / length
    word_count = len(re.findall(r"\b\w+\b", text or combined))
    if word_count < 6:
        score -= 20
        issues.append("Copy lacks concrete product detail")

    # 4. Hook above-the-fold discipline (<= 125 chars)
    effective_hook = hook.strip() if hook.strip() else (text.split(".")[0].strip() if text else "")
    if not effective_hook or len(effective_hook) > 125:
        score -= 20
        issues.append("Opening hook exceeds 125-char Instagram fold limit")

    # 5. Direct, actionable CTA
    effective_cta = (cta or "").strip() or combined
    if len(effective_cta) < 4 or not _ACTIONABLE_CTA_RE.search(effective_cta):
        score -= 20
        issues.append("Missing clear actionable CTA")

    return max(0, score), issues
