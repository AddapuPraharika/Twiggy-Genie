import json
from contextlib import asynccontextmanager

from mcp import ClientSession
import httpx
from mcp.client.streamable_http import streamable_http_client


@asynccontextmanager
async def mcp_session(url: str, token: str):
    async with httpx.AsyncClient(headers={"Authorization": f"Bearer {token}"}, timeout=30) as http:
        async with streamable_http_client(url, http_client=http) as (r, w, _):
            async with ClientSession(r, w) as s:
                await s.initialize()
                yield s


async def call(s, name: str, **args):
    """Returns (is_error, payload). payload = structuredContent for success, parsed error JSON for failure."""
    res = await s.call_tool(name, args)
    if res.isError:
        text = res.content[0].text
        start = text.find("{")
        try:
            return True, json.loads(text[start:])
        except Exception:
            return True, {"code": "UNPARSEABLE", "message": text}
    return False, res.structuredContent
