"""Streams one chat turn as server-sent-event dicts and persists the thread."""

import traceback
from collections.abc import AsyncIterator
from typing import Any

from langchain_core.messages import (
    AIMessage,
    AIMessageChunk,
    HumanMessage,
    messages_from_dict,
    messages_to_dict,
)
from langgraph.errors import GraphRecursionError
from sqlalchemy import select

from app.agent.gate import new_gate, on_user_message
from app.agent.graph import build_graph
from app.agent.llm import build_llm
from app.core.config import get_settings
from app.core.errors import AppError
from app.database.session import SessionLocal
from app.models import AgentThread, User


MAX_HISTORY = 60


def _text(content: Any) -> str:
    """Convert message content into plain text."""

    if isinstance(content, str):
        return content

    if isinstance(content, list):
        return "".join(
            part.get("text", "")
            if isinstance(part, dict)
            else str(part)
            for part in content
            if not (
                isinstance(part, dict)
                and part.get("type") not in (None, "text")
            )
        )

    return ""


def _trim(msgs: list) -> list:
    """Trim conversation history without splitting tool-call pairs."""

    if len(msgs) <= MAX_HISTORY:
        return msgs

    cut = len(msgs) - MAX_HISTORY

    while cut < len(msgs) and not isinstance(msgs[cut], HumanMessage):
        cut += 1

    return msgs[cut:]


def load_thread(db, user_id: str) -> AgentThread:
    """Load the latest conversation thread or create a new one."""

    thread = db.scalar(
        select(AgentThread)
        .where(AgentThread.user_id == user_id)
        .order_by(AgentThread.created_at.desc())
    )

    if not thread:
        thread = AgentThread(
            user_id=user_id,
            messages=[],
            gate=new_gate(),
        )
        db.add(thread)
        db.commit()

    return thread


def thread_view(db, user_id: str) -> dict:
    """Return conversation messages and confirmation gate information."""

    thread = load_thread(db, user_id)

    output = []

    for message in messages_from_dict(thread.messages):
        if isinstance(message, HumanMessage):
            output.append({
                "role": "user",
                "text": _text(message.content),
            })

        elif isinstance(message, AIMessage) and _text(message.content).strip():
            output.append({
                "role": "assistant",
                "text": _text(message.content),
            })

    return {
        "messages": output,
        "gate": {
            key: thread.gate.get(key)
            for key in ("pending_id", "stage", "requires_extra")
        },
    }


def reset_thread(db, user_id: str) -> None:
    """Reset the user's conversation."""

    thread = load_thread(db, user_id)

    thread.messages = []
    thread.gate = new_gate()

    db.commit()


async def stream_chat(
    user_id: str,
    token: str,
    message: str,
    action: dict | None = None,
) -> AsyncIterator[dict]:
    """Stream one agent conversation turn."""

    settings = get_settings()

    # Initialize the language model.
    try:
        llm = build_llm()

    except AppError as error:
        yield {
            "type": "error",
            **error.payload()["error"],
        }
        return

    # Load user and conversation information.
    with SessionLocal() as db:
        user = db.get(User, user_id)

        if user is None:
            yield {
                "type": "error",
                "code": "USER_NOT_FOUND",
                "message": "User not found.",
            }
            return

        profile = user.profile

        profile_note = (
            f"diet={profile.diet}; "
            f"allergens={', '.join(profile.allergens) or 'none'}; "
            f"city={profile.city}; "
            f"budget={'Rs' + str(profile.budget) if profile.budget else 'not set'}"
        )

        thread = load_thread(db, user_id)

        history = messages_from_dict(thread.messages)

        gate = on_user_message(
            thread.gate or new_gate(),
            message,
            action,
        )

        thread_id = thread.id

    yield {
        "type": "thread",
        "thread_id": thread_id,
    }

    # Build graph and input state.
    graph = build_graph(llm)

    state_in = {
        "messages": [
            *history,
            HumanMessage(content=message),
        ],
        "gate": gate,
        "usage": {},
        "events": [],
    }

    config = {
        "configurable": {
            "token": token,
            "user_id": user_id,
            "profile_note": profile_note,
        },
        "recursion_limit": settings.agent_max_steps * 2 + 2,
    }

    final: dict = {}

    seen = len(state_in["messages"])
    streamed_this_step = False
    seen_events = 0

    # Execute the agent graph.
    try:
        async for mode, data in graph.astream(
            state_in,
            config,
            stream_mode=["messages", "values"],
        ):

            if mode == "messages":
                chunk, metadata = data

                if (
                    metadata.get("langgraph_node") == "agent"
                    and isinstance(chunk, AIMessageChunk)
                ):
                    text = _text(chunk.content)

                    if text:
                        streamed_this_step = True

                        yield {
                            "type": "token",
                            "text": text,
                        }

            elif mode == "values":
                final = data

                for event in data.get("events", [])[seen_events:]:
                    yield event
                seen_events = len(data.get("events", []))

                for msg in data["messages"][seen:]:

                    if isinstance(msg, AIMessage):
                        text = _text(msg.content)

                        if text and not streamed_this_step:
                            yield {
                                "type": "token",
                                "text": text,
                            }

                        streamed_this_step = False

                seen = len(data["messages"])

    except GraphRecursionError:
        traceback.print_exc()

        yield {
            "type": "error",
            "code": "AGENT_STEP_LIMIT",
            "message": (
                "I got stuck in a loop. "
                "Please rephrase your request."
            ),
        }

    except Exception as error:
        # Print the complete error in the backend terminal.
        print("\n" + "=" * 70)
        print("TWIGGY GENIE AGENT ERROR")
        print("=" * 70)

        traceback.print_exc()

        print("=" * 70 + "\n")

        yield {
            "type": "error",
            "code": "AGENT_ERROR",
            "message": (
                f"{type(error).__name__}: {str(error)[:300]}"
            ),
        }

    # Save the final conversation state.
    if final:

        with SessionLocal() as db:
            thread = db.get(AgentThread, thread_id)

            if thread is not None:
                thread.messages = messages_to_dict(
                    _trim(final["messages"])
                )

                thread.gate = final["gate"]

                db.commit()

        usage = final.get("usage", {})

        cost = (
            usage.get("input_tokens", 0)
            * settings.llm_input_cost_per_mtok
            +
            usage.get("output_tokens", 0)
            * settings.llm_output_cost_per_mtok
        ) / 1_000_000

        yield {
            "type": "done",
            "usage": {
                **usage,
                "estimated_cost_usd": round(cost, 6),
            },
            "gate": {
                key: final["gate"].get(key)
                for key in (
                    "pending_id",
                    "stage",
                    "requires_extra",
                )
            },
        }

    else:
        yield {
            "type": "done",
            "usage": {},
            "gate": {},
        }