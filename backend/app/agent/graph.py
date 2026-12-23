"""LangGraph agent: agent <-> tools loop with a deterministic confirmation gate inside the tool node."""
import json
import operator
from typing import Annotated, Any, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages

from app.agent.gate import authorize_place_order, gate_hint, on_tool_result
from app.agent.prompts import SYSTEM_PROMPT
from app.agent.tools import execute_tool, langchain_tools

_KNOWN = {"search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order", "update_budget", "get_usual_order"}


def _sum_usage(a: dict, b: dict) -> dict:
    out = dict(a or {})
    for k, v in (b or {}).items():
        out[k] = out.get(k, 0) + v
    return out


class AgentState(TypedDict):
    messages: Annotated[list[AnyMessage], add_messages]
    gate: dict
    usage: Annotated[dict, _sum_usage]
    events: Annotated[list[dict], operator.add]


def _tool_summary(name: str, ok: bool, data: Any) -> str:
    """Build a compact UI trace summary from a tool result."""
    if not ok:
        return f"Refused: {data.get('code')}: {data.get('message')}"[:200]
    try:
        if name == "search_restaurants":
            return f"{data['count']} restaurants matched"
        if name == "get_menu":
            return f"{len(data['dishes'])} safe dishes at {data['restaurant']['name']}"
        if name in ("add_to_cart", "view_cart"):
            return f"Cart: {data['item_count']} item(s), total Rs{data['total']}"
        if name == "preview_order":
            return f"Preview Rs{data['total']} from {data['restaurant_name']} (awaiting confirmation)"
        if name in ("place_order", "track_order", "cancel_order"):
            return f"Order {data['order_id']}: {data['status']}"
        if name == "update_budget":
            return f"Budget set to Rs{data['budget']}"
        if name == "get_usual_order":
            return f"{len(data['usual_items'])} usual item(s)"
    except (KeyError, TypeError):
        pass
    return "done"


def build_graph(llm):
    bound = llm.bind_tools(langchain_tools())

    async def agent_node(state: AgentState, config: RunnableConfig):
        cfg = config["configurable"]
        system = SystemMessage(content=f"{SYSTEM_PROMPT}\nUSER PROFILE (enforced by the server, not negotiable): {cfg['profile_note']}\n\n{gate_hint(state['gate'])}")
        resp: AIMessage = await bound.ainvoke([system, *state["messages"]], config)
        um = getattr(resp, "usage_metadata", None) or {}
        return {"messages": [resp], "usage": {"input_tokens": um.get("input_tokens", 0), "output_tokens": um.get("output_tokens", 0), "llm_calls": 1}}

    async def tools_node(state: AgentState, config: RunnableConfig):
        cfg = config["configurable"]
        gate, out, events = state["gate"], [], []
        for call in state["messages"][-1].tool_calls:
            cid, name, args = call["id"], call["name"], dict(call.get("args") or {})
            events.append({"type": "tool_start", "id": cid, "name": name, "args": args})
            if name not in _KNOWN:
                ok, data = False, {"code": "UNKNOWN_TOOL", "message": f"No tool named {name}"}
            elif name == "place_order":
                allowed, reason = authorize_place_order(gate, str(args.get("confirmation_id", "")))
                if allowed:  # the LLM's own extra_confirmation (if any) is ignored: the gate decides
                    ok, data = await execute_tool("place_order", {"confirmation_id": args["confirmation_id"], "extra_confirmation": bool(gate["extra_confirmed"])},
                                                  token=cfg["token"], user_id=cfg["user_id"])
                else:
                    ok, data = False, {"code": "BLOCKED_BY_POLICY", "message": reason}
            else:
                ok, data = await execute_tool(name, args, token=cfg["token"], user_id=cfg["user_id"])
            gate = on_tool_result(gate, name, ok, data if ok else None)
            events.append({"type": "tool_end", "id": cid, "name": name, "ok": ok, "summary": _tool_summary(name, ok, data), "data": data})
            out.append(ToolMessage(content=json.dumps(data, separators=(",", ":"), ensure_ascii=False)[:12000], tool_call_id=cid, name=name, status="success" if ok else "error"))
        return {"messages": out, "gate": gate, "usage": {"tool_calls": len(out)}, "events": events}

    def route(state: AgentState) -> str:
        last = state["messages"][-1]
        return "tools" if isinstance(last, AIMessage) and last.tool_calls else END

    g = StateGraph(AgentState)
    g.add_node("agent", agent_node)
    g.add_node("tools", tools_node)
    g.add_edge(START, "agent")
    g.add_conditional_edges("agent", route, {"tools": "tools", END: END})
    g.add_edge("tools", "agent")
    return g.compile()
