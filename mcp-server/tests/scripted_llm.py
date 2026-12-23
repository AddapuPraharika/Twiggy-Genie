"""A scripted stand-in for the LLM. It lets us test the real LangGraph agent, the real MCP server and the real
backend end-to-end WITHOUT calling Gemini. It does not measure LLM quality; it proves the plumbing and the safety gate."""
import json
from collections.abc import Callable
from typing import Any

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult


class ScriptedChatModel(BaseChatModel):
    responder: Any = None

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages: list[BaseMessage], stop=None, run_manager=None, **kwargs) -> ChatResult:
        return ChatResult(generations=[ChatGeneration(message=self.responder(messages))])


def call(name: str, **args) -> AIMessage:
    return AIMessage(content="", tool_calls=[{"name": name, "args": args, "id": f"call_{name}"}])


def say(text: str) -> AIMessage:
    return AIMessage(content=text)


def last_tool(messages, name) -> dict | None:
    for m in reversed(messages):
        if isinstance(m, ToolMessage) and m.name == name and m.status != "error":
            return json.loads(m.content)
    return None


def last_human(messages) -> str:
    return next(m.content for m in reversed(messages) if isinstance(m, HumanMessage))


def last_is_tool(messages, name) -> bool:
    return isinstance(messages[-1], ToolMessage) and messages[-1].name == name
