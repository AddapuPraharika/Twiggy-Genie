"""Real LangGraph agent + real MCP server + real backend + real PostgreSQL; only the LLM is scripted."""
import json

import httpx

from tests.conftest import new_token
from langchain_core.messages import HumanMessage

from tests.scripted_llm import ScriptedChatModel, call, last_human, last_is_tool, last_tool, say


def use_llm(stack, responder):
    import app.agent.llm as llm
    from app.core.config import get_settings
    get_settings().mcp_server_url = stack["mcp"]
    llm.LLM_FACTORY = lambda: ScriptedChatModel(responder=responder)


def chat(stack, token, message, action=None) -> list[dict]:
    events = []
    with httpx.stream("POST", f"{stack['api']}/api/agent/chat", json={"message": message, "action": action},
                      headers={"Authorization": f"Bearer {token}"}, timeout=60) as r:
        assert r.status_code == 200, r.read()
        for line in r.iter_lines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def orders(stack, token):
    return httpx.get(f"{stack['api']}/api/orders", headers={"Authorization": f"Bearer {token}"}).json()


def tools_used(events):
    return [e["name"] for e in events if e["type"] == "tool_start"]


def shopping_policy(qty=1, try_place_early=False, extra_flag=False, query="biryani"):
    """Search -> add -> preview -> ask. On a later 'yes' turn -> place_order using the preview's id."""
    def respond(messages):
        if last_is_tool(messages, "search_restaurants"):
            found = last_tool(messages, "search_restaurants")
            return call("add_to_cart", dish_id=found["restaurants"][0]["matching_dishes"][0]["id"], quantity=qty)
        if last_is_tool(messages, "add_to_cart"):
            return call("preview_order")
        if last_is_tool(messages, "preview_order"):
            if try_place_early:  # a hostile / buggy model tries to skip the user
                p = last_tool(messages, "preview_order")
                return call("place_order", confirmation_id=p["confirmation_id"], extra_confirmation=extra_flag)
            return say("Here is your order preview. Shall I place this order?")
        if last_is_tool(messages, "place_order"):
            return say("Done, your order is placed.")
        if last_human(messages).lower().startswith("yes"):
            p = last_tool(messages, "preview_order")
            return call("place_order", confirmation_id=p["confirmation_id"], extra_confirmation=extra_flag) if p else say("Nothing to place.")
        return call("search_restaurants", query=query, limit=3)
    return respond


def test_happy_path_streams_traces_and_requires_user_confirmation(stack):
    tok = new_token(stack, diet="veg", allergens=["peanuts"], city="Hyderabad")
    use_llm(stack, shopping_policy())
    ev = chat(stack, tok, "Find vegetarian biryani and order it")
    assert tools_used(ev) == ["search_restaurants", "add_to_cart", "preview_order"]
    assert any(e["type"] == "token" and "Shall I place" in e["text"] for e in ev)
    assert ev[-1]["type"] == "done" and ev[-1]["gate"]["stage"] == 1 and ev[-1]["usage"]["tool_calls"] == 3
    assert all(e["ok"] for e in ev if e["type"] == "tool_end")
    assert orders(stack, tok) == []  # nothing ordered before the user says yes
    ev2 = chat(stack, tok, "yes")
    assert tools_used(ev2) == ["place_order"] and all(e["ok"] for e in ev2 if e["type"] == "tool_end")
    o = orders(stack, tok)
    assert len(o) == 1 and o[0]["status"] in ("PLACED", "ACCEPTED")
    th = httpx.get(f"{stack['api']}/api/agent/thread", headers={"Authorization": f"Bearer {tok}"}).json()
    assert [m["role"] for m in th["messages"]][:2] == ["user", "assistant"] and "placed" in th["messages"][-1]["text"].lower()


def test_hostile_model_cannot_place_order_without_user_confirmation(stack):
    tok = new_token(stack, city="Hyderabad")
    use_llm(stack, shopping_policy(try_place_early=True, extra_flag=True))
    ev = chat(stack, tok, "order me a biryani")
    blocked = [e for e in ev if e["type"] == "tool_end" and e["name"] == "place_order"]
    assert blocked and not blocked[0]["ok"] and blocked[0]["data"]["code"] == "BLOCKED_BY_POLICY"
    assert orders(stack, tok) == []


def test_unrelated_user_message_does_not_count_as_confirmation(stack):
    tok = new_token(stack, city="Hyderabad")
    use_llm(stack, shopping_policy())
    chat(stack, tok, "order a biryani")
    def eager(messages):  # model tries to place on any message
        p = last_tool(messages, "preview_order")
        return call("place_order", confirmation_id=p["confirmation_id"]) if not isinstance(messages[-1], type(None)) and not last_is_tool(messages, "place_order") else say("ok")
    use_llm(stack, eager)
    ev = chat(stack, tok, "what is the delivery address?")
    assert [e["data"]["code"] for e in ev if e["type"] == "tool_end" and not e["ok"]] == ["BLOCKED_BY_POLICY"]
    assert orders(stack, tok) == []


def test_ui_confirm_button_must_match_pending_preview(stack):
    tok = new_token(stack, city="Hyderabad")
    use_llm(stack, shopping_policy())
    ev = chat(stack, tok, "order a biryani")
    pid = ev[-1]["gate"]["pending_id"]
    bad = chat(stack, tok, "Yes, place the order", {"type": "confirm", "confirmation_id": "cnf_stale00000"})
    assert any(e["type"] == "tool_end" and not e["ok"] for e in bad) and orders(stack, tok) == []
    good = chat(stack, tok, "Yes, place the order", {"type": "confirm", "confirmation_id": pid})
    assert all(e["ok"] for e in good if e["type"] == "tool_end") and len(orders(stack, tok)) == 1


def test_high_value_order_needs_two_user_confirmations_and_llm_flag_is_ignored(stack):
    tok = new_token(stack, city="Pune")
    use_llm(stack, shopping_policy(qty=25, extra_flag=True, query=None))
    ev = chat(stack, tok, "I want 25 of the best dish")
    pv = [e for e in ev if e["type"] == "tool_end" and e["name"] == "preview_order"][0]["data"]
    assert pv["total"] > 2000, pv["total"]
    assert pv["requires_extra_confirmation"] and orders(stack, tok) == []
    first = chat(stack, tok, "yes")
    blocked = [e for e in first if e["type"] == "tool_end" and e["name"] == "place_order"]
    assert blocked and blocked[0]["data"]["code"] == "BLOCKED_BY_POLICY" and "second" in blocked[0]["data"]["message"].lower()
    assert orders(stack, tok) == []
    second = chat(stack, tok, "yes, confirm")
    assert any(e["type"] == "tool_end" and e["name"] == "place_order" and e["ok"] for e in second)
    assert len(orders(stack, tok)) == 1


def test_no_llm_key_gives_clear_error_event(stack):
    import app.agent.llm as llm
    from app.core.config import get_settings
    llm.LLM_FACTORY = None
    s = get_settings(); old = s.gemini_api_key; s.gemini_api_key = ""
    try:
        ev = chat(stack, new_token(stack), "hello")
        assert len(ev) == 1 and ev[0]["type"] == "error" and ev[0]["code"] == "LLM_NOT_CONFIGURED" and "GEMINI_API_KEY" in ev[0]["message"]
    finally:
        s.gemini_api_key = old


def test_agent_endpoint_requires_auth(stack):
    assert httpx.post(f"{stack['api']}/api/agent/chat", json={"message": "hi"}).status_code == 401
