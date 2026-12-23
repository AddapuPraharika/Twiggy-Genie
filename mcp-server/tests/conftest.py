"""Integration harness: boots the REAL Commerce API and the REAL MCP server on local ports and talks to the MCP
server with the OFFICIAL MCP Python client over Streamable HTTP."""
import os
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://twiggy:twiggy@localhost:5432/twiggy_test")
os.environ["ENVIRONMENT"] = "test"
os.environ["SIM_BACKGROUND_ENABLED"] = "false"
os.environ["JWT_SECRET"] = "test-secret-test-secret-test-secret-0123"

HERE = Path(__file__).resolve().parents[1]
BACKEND = HERE.parent / "backend"
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(BACKEND))

import httpx  # noqa: E402
import pytest  # noqa: E402
import uvicorn  # noqa: E402
from sqlalchemy import text  # noqa: E402


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _serve(app, port):
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=server.run, daemon=True)
    t.start()
    for _ in range(100):
        try:
            httpx.get(f"http://127.0.0.1:{port}/health" if "mcp" in app.__class__.__module__ or True else "", timeout=0.5)
            break
        except Exception:
            time.sleep(0.1)
    return server


@pytest.fixture(scope="session")
def stack():
    from app.database.session import engine
    with engine.begin() as c:
        c.execute(text("DROP SCHEMA public CASCADE")); c.execute(text("CREATE SCHEMA public"))
    for cmd in ([sys.executable, "-m", "alembic", "upgrade", "head"], [sys.executable, "scripts/import_dataset.py"]):
        subprocess.run(cmd, cwd=BACKEND, check=True, capture_output=True, env={**os.environ})
    from app.main import app as backend_app
    bport, mport = _free_port(), _free_port()
    b = _serve(backend_app, bport)
    os.environ["COMMERCE_API_URL"] = f"http://127.0.0.1:{bport}"
    import importlib, server as mcp_server
    importlib.reload(mcp_server)
    m = _serve(mcp_server.app, mport)
    yield {"api": f"http://127.0.0.1:{bport}", "mcp": f"http://127.0.0.1:{mport}/mcp", "mcp_base": f"http://127.0.0.1:{mport}"}
    b.should_exit = m.should_exit = True


def new_token(stack, diet="nonveg", allergens=None, city="Hyderabad", budget=None) -> str:
    body = {"diet": diet, "allergens": allergens or [], "city": city, **({"budget": budget} if budget else {})}
    return httpx.post(f"{stack['api']}/api/eval/token", json=body).json()["token"]
