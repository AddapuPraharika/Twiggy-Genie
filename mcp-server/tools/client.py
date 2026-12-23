"""Thin async client for the Twiggy Commerce API. The caller's bearer token is forwarded on every call."""
import json
import os
from typing import Any

import httpx
from mcp.server.fastmcp.exceptions import ToolError


class BackendClient:
    def __init__(self, base_url: str | None = None, transport: httpx.AsyncBaseTransport | None = None):
        self.base_url = (base_url or os.environ.get("COMMERCE_API_URL", "http://localhost:8000")).rstrip("/")
        self.transport = transport

    async def request(self, method: str, path: str, token: str, *, params: dict | None = None, json_body: Any = None) -> dict:
        params = {k: v for k, v in (params or {}).items() if v is not None}
        try:
            async with httpx.AsyncClient(base_url=self.base_url, transport=self.transport, timeout=20) as c:
                r = await c.request(method, path, params=params, json=json_body, headers={"Authorization": f"Bearer {token}"})
        except httpx.HTTPError as e:
            raise ToolError(json.dumps({"code": "BACKEND_UNAVAILABLE", "message": f"Commerce API unreachable: {type(e).__name__}"}))
        if r.status_code >= 400:
            try:
                err = r.json()["error"]
            except Exception:
                err = {"code": "BACKEND_ERROR", "message": r.text[:200]}
            raise ToolError(json.dumps(err, ensure_ascii=False))
        return r.json()
