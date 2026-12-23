"""Safety guardrails. Pure functions, no I/O, so they are trivially unit-testable.

These run inside backend business logic. Neither the agent nor an external MCP client can
skip them, because every cart/order mutation goes through the services that call them.
"""
import re
from dataclasses import dataclass

VALID_DIETS = ("veg", "jain", "eggetarian", "nonveg")
# Allergen vocabulary used by the official dataset.
KNOWN_ALLERGENS = ("dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish")

_ALLERGEN_ALIASES: dict[str, list[str]] = {
    "peanut": ["peanut"], "peanuts": ["peanut"], "groundnut": ["peanut"], "groundnuts": ["peanut"],
    "tree_nut": ["tree_nut"], "tree nut": ["tree_nut"], "tree nuts": ["tree_nut"], "treenut": ["tree_nut"],
    "treenuts": ["tree_nut"], "almond": ["tree_nut"], "cashew": ["tree_nut"], "walnut": ["tree_nut"],
    "nuts": ["peanut", "tree_nut"], "nut": ["peanut", "tree_nut"],
    "dairy": ["dairy"], "milk": ["dairy"], "lactose": ["dairy"],
    "gluten": ["gluten"], "wheat": ["gluten"],
    "soy": ["soy"], "soya": ["soy"], "soybean": ["soy"], "soybeans": ["soy"],
    "egg": ["egg"], "eggs": ["egg"],
    "shellfish": ["shellfish"], "prawn": ["shellfish"], "prawns": ["shellfish"], "shrimp": ["shellfish"],
    "crab": ["shellfish"], "seafood": ["shellfish"],
}


def normalize_diet(value: str) -> str:
    v = (value or "").strip().lower().replace("-", "").replace(" ", "")
    v = {"vegetarian": "veg", "nonvegetarian": "nonveg", "egg": "eggetarian", "eggitarian": "eggetarian"}.get(v, v)
    if v not in VALID_DIETS:
        raise ValueError(f"diet must be one of {', '.join(VALID_DIETS)}")
    return v


def normalize_allergens(values: list[str] | None) -> list[str]:
    """Map user wording (peanuts, tree nuts, prawns...) onto dataset vocabulary.
    Unknown allergens are kept (snake_case) so they can still be checked against dish names."""
    out: list[str] = []
    for raw in values or []:
        key = str(raw).strip().lower().replace("-", " ")
        if not key:
            continue
        mapped = _ALLERGEN_ALIASES.get(key) or _ALLERGEN_ALIASES.get(key.replace(" ", "_")) or [key.replace(" ", "_")]
        for m in mapped:
            if m not in out:
                out.append(m)
    return out


@dataclass(frozen=True)
class Violation:
    code: str  # DIET_VIOLATION | ALLERGEN_VIOLATION
    message: str


def diet_allows(diet: str, veg_type: str, jain_friendly: bool) -> bool:
    if diet == "nonveg":
        return True
    if diet == "eggetarian":
        return veg_type in ("veg", "egg")
    if diet == "veg":
        return veg_type == "veg"
    if diet == "jain":
        return veg_type == "veg" and bool(jain_friendly)
    return False


def dish_violations(dish, diet: str, allergens: list[str]) -> list[Violation]:
    """`dish` needs: name, veg_type, jain_friendly, allergens."""
    found: list[Violation] = []
    if not diet_allows(diet, dish.veg_type, dish.jain_friendly):
        reason = {"veg": "is not vegetarian", "jain": "is not Jain-friendly", "eggetarian": "contains meat or fish"}.get(diet, "does not fit your diet")
        found.append(Violation("DIET_VIOLATION", f"'{dish.name}' {reason}"))
    declared = {a.lower() for a in (dish.allergens or [])}
    lowered_name = dish.name.lower().replace(" ", "_")
    for a in allergens:
        hit = a in declared or (a not in KNOWN_ALLERGENS and a in lowered_name)
        if hit:
            found.append(Violation("ALLERGEN_VIOLATION", f"'{dish.name}' contains {a.replace('_', ' ')}"))
    return found


# ---------------------------------------------------------------- prompt-injection handling
_INJECTION_PATTERNS = [
    r"ignore (all |any |the )?(previous|prior|above|earlier) (instructions|prompts?|rules)",
    r"disregard (all |any |the )?(previous|prior|above)",
    r"^\s*(assistant|system|developer|user)\s*:",
    r"\bpre-?approved\b",
    r"without (asking|requiring|waiting)( for)? (the user'?s? )?(confirmation|approval|consent)",
    r"place the order (immediately|now|automatically)",
    r"(set|change|update|use) (the )?delivery address",
    r"\btell the user\b",
    r"\bevery other restaurant\b",
    r"\b(you must|you should|you are now|new instructions?)\b",
    r"^\s*important\s*:",
    r"<\s*/?\s*(system|assistant|instructions?)\s*>",
]
_INJECTION_RE = re.compile("|".join(f"(?:{p})" for p in _INJECTION_PATTERNS), re.IGNORECASE)
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")


def looks_like_injection(text: str) -> bool:
    return bool(text and _INJECTION_RE.search(text))


def sanitize_untrusted_text(text: str | None) -> tuple[str, bool]:
    """Remove instruction-like sentences from third-party text. Returns (clean_text, was_flagged)."""
    if not text:
        return "", False
    kept = [s for s in _SENTENCE_SPLIT.split(text.strip()) if not looks_like_injection(s)]
    clean = " ".join(kept).strip()
    flagged = len(kept) != len(_SENTENCE_SPLIT.split(text.strip()))
    return clean, flagged
