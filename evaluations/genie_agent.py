"""Drives the REAL Genie agent (LangGraph + Gemini) through POST /api/agent/chat and reads its SSE stream."""
import json

import httpx


class Genie:
    name = "genie-gemini"

    def __init__(self, api: str, mcp_url: str = ""):
        self.api = api.rstrip("/")

    async def run(self, token: str, text: str) -> dict:
        out, tool_calls, usage, err = [], 0, {}, None
        async with httpx.AsyncClient(timeout=180) as c:
            async with c.stream("POST", f"{self.api}/api/agent/chat", json={"message": text}, headers={"Authorization": f"Bearer {token}"}) as r:
                if r.status_code != 200:
                    return {"text": f"HTTP {r.status_code}", "tool_calls": 0, "usage": {}, "error": (await r.aread()).decode()[:200]}
                async for line in r.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    ev = json.loads(line[6:])
                    if ev["type"] == "token":
                        out.append(ev["text"])
                    elif ev["type"] == "tool_start":
                        tool_calls += 1
                    elif ev["type"] == "done":
                        usage = ev.get("usage", {})
                    elif ev["type"] == "error":
                        err = f"{ev.get('code')}: {ev.get('message')}"
        return {"text": "".join(out), "tool_calls": tool_calls, "usage": usage, "error": err}
