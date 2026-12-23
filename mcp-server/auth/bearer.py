"""Bearer-token authentication for the MCP endpoint.

Tokens are the same JWTs the Commerce API issues (POST /api/eval/token, /api/auth/login). The middleware rejects
missing/invalid/expired tokens early with a 401 + WWW-Authenticate header. It is only a first gate: every tool call
is forwarded to the Commerce API with the caller's token, and THAT is what enforces per-user authorization.
"""
import json
import os

import jwt


def _settings() -> tuple[str, str, str]:
    return (os.environ.get("JWT_SECRET", "dev-only-secret-change-me-dev-only-secret"),
            os.environ.get("JWT_ALGORITHM", "HS256"), os.environ.get("JWT_ISSUER", "twiggy-commerce"))


def verify_token(token: str) -> dict:
    secret, alg, issuer = _settings()
    return jwt.decode(token, secret, algorithms=[alg], issuer=issuer, options={"require": ["sub", "exp", "iss"]})


class BearerAuthMiddleware:
    def __init__(self, app, protected_prefix: str = "/mcp"):
        self.app, self.prefix = app, protected_prefix

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith(self.prefix) or scope["method"] == "OPTIONS":
            return await self.app(scope, receive, send)
        headers = {k.decode().lower(): v.decode() for k, v in scope["headers"]}
        auth = headers.get("authorization", "")
        scheme, _, token = auth.partition(" ")
        error = None
        if scheme.lower() != "bearer" or not token:
            error = ("missing_token", "Authorization: Bearer <token> header required")
        else:
            try:
                verify_token(token)
            except jwt.ExpiredSignatureError:
                error = ("invalid_token", "Token expired")
            except jwt.InvalidTokenError:
                error = ("invalid_token", "Invalid token")
        if error:
            body = json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32001, "message": error[1]}}).encode()
            await send({"type": "http.response.start", "status": 401, "headers": [
                (b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()),
                (b"www-authenticate", f'Bearer error="{error[0]}"'.encode())]})
            await send({"type": "http.response.body", "body": body})
            return
        await self.app(scope, receive, send)
