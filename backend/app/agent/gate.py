"""Deterministic confirmation gate. Pure functions over a small dict, so it is unit-testable without any LLM.

The LLM never decides whether the user confirmed. The gate decides, from the user's literal message (or a UI button
that carries the confirmation_id), and the tool node refuses to execute `place_order` otherwise. Orders above the
high-value threshold require TWO separate affirmative user messages.

gate = {pending_id, requires_extra, stage, user_confirmed, extra_confirmed, shown}
   stage 0: nothing pending | 1: preview shown, awaiting confirmation | 2: first confirmation given (high value), awaiting second
"""
import re
from typing import Any

_CORE = (r"(?:yes|yep|yeah|yup|y|sure|ok|okay|confirm(?:ed)?|i confirm|confirm (?:it|order|the order|again|my order)|"
         r"(?:please )?(?:go ahead|do it|proceed|place (?:it|the order|my order|order)|order it|book it|sounds good|"
         r"that'?s? (?:fine|good|correct|right)|looks good))")
_AFFIRM = re.compile(rf"^\s*(?:(?:yes|yep|yeah|yup|ok|okay|sure)[, ]+)?{_CORE}(?:[ ,]+(?:please|thanks|thank you|now))?\s*[.!]*\s*$", re.I)
_NEGATE = re.compile(r"\b(no|not|don'?t|do not|cancel|stop|wait|hold on|change|instead|actually)\b", re.I)


def new_gate() -> dict[str, Any]:
    return {"pending_id": None, "requires_extra": False, "stage": 0, "user_confirmed": False, "extra_confirmed": False, "shown": []}


def is_affirmation(text: str) -> bool:
    return bool(text) and bool(_AFFIRM.match(text)) and not _NEGATE.search(text)


def on_user_message(gate: dict, text: str, action: dict | None = None) -> dict:
    g = {**new_gate(), **gate, "user_confirmed": False, "extra_confirmed": False}
    if not g["pending_id"]:
        return g
    affirm = is_affirmation(text)
    if action and action.get("type") == "confirm":
        affirm = action.get("confirmation_id") == g["pending_id"]  # a button only counts for the preview it was rendered on
    if not affirm:
        g["stage"] = 1  # anything else (a change request, a question) resets progress toward confirmation
        return g
    if g["requires_extra"] and g["stage"] == 1:
        g["stage"] = 2  # first of two confirmations; the agent must now ask again
    else:
        g["user_confirmed"] = True
        g["extra_confirmed"] = bool(g["requires_extra"])
    return g


def on_tool_result(gate: dict, tool: str, ok: bool, payload: dict | None) -> dict:
    g = dict(gate)
    if not ok or not isinstance(payload, dict):
        return g
    if tool == "preview_order":
        g.update(pending_id=payload.get("confirmation_id"), requires_extra=bool(payload.get("requires_extra_confirmation")), stage=1, user_confirmed=False, extra_confirmed=False)
    elif tool in ("add_to_cart", "update_budget"):
        g.update(pending_id=None, requires_extra=False, stage=0, user_confirmed=False, extra_confirmed=False)  # any change invalidates the preview
    elif tool == "place_order":
        g.update(pending_id=None, requires_extra=False, stage=0, user_confirmed=False, extra_confirmed=False)
    elif tool == "search_restaurants":
        g["shown"] = [{"id": d["id"], "name": d["name"], "price": d["price"], "restaurant": r["name"], "restaurant_id": r["id"]}
                      for r in payload.get("restaurants", []) for d in r.get("matching_dishes", [])]
    elif tool == "get_menu":
        r = payload.get("restaurant", {})
        g["shown"] = [{"id": d["id"], "name": d["name"], "price": d["price"], "restaurant": r.get("name"), "restaurant_id": r.get("id")} for d in payload.get("dishes", [])]
    return g


def authorize_place_order(gate: dict, confirmation_id: str) -> tuple[bool, str]:
    if not gate.get("pending_id") or confirmation_id != gate["pending_id"]:
        return False, "BLOCKED: no matching order preview is pending. Call preview_order and show it to the user first."
    if not gate.get("user_confirmed"):
        if gate.get("stage") == 2:
            return False, "BLOCKED: this order is above the high-value limit. The user confirmed once; ask them to confirm a second time, restating the total."
        return False, "BLOCKED: the user has not explicitly confirmed this preview. Show it and ask 'Shall I place this order?' then wait for their reply."
    return True, "ok"


def gate_hint(gate: dict) -> str:
    lines = []
    if gate.get("shown"):
        lines.append("Dishes most recently shown to the user, numbered as they appeared (use for 'the second one' etc.):")
        lines += [f"  {i}. {d['id']} {d['name']} - Rs{d['price']} ({d['restaurant']}, {d['restaurant_id']})" for i, d in enumerate(gate["shown"][:12], 1)]
    if gate.get("pending_id"):
        s = gate.get("stage")
        if gate.get("user_confirmed"):
            lines.append(f"CONFIRMATION STATE: the user explicitly confirmed preview {gate['pending_id']}. You may now call place_order with exactly this confirmation_id.")
        elif s == 2:
            lines.append("CONFIRMATION STATE: high-value order. The user confirmed once. Ask them to confirm a SECOND time, restating the total. Do not call place_order yet.")
        else:
            lines.append(f"CONFIRMATION STATE: preview {gate['pending_id']} is waiting for the user's explicit confirmation. Do NOT call place_order in this turn.")
    else:
        lines.append("CONFIRMATION STATE: no order preview is pending; place_order is unavailable.")
    return "\n".join(lines)
