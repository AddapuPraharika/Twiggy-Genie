import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.core.config import get_settings
from app.core.errors import AppError
from app.database.session import SessionLocal
from app.services.orders import tick_active_orders

log = logging.getLogger("twiggy")


async def _simulator_loop(interval: float) -> None:
    """Background order-status simulator: advances every active order as simulated time passes."""
    def _tick() -> int:
        with SessionLocal() as db:
            return tick_active_orders(db)
    while True:
        try:
            await asyncio.to_thread(_tick)
        except Exception:  # never let the ticker die
            log.exception("simulator tick failed")
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    task = asyncio.create_task(_simulator_loop(s.sim_tick_seconds)) if s.sim_background_enabled else None
    yield
    if task:
        task.cancel()


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title=s.app_name, version="1.0.0", lifespan=lifespan,
                  description="Twiggy Commerce API: restaurants, menus, carts, confirmed orders and an order simulator.")
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origin_list, allow_credentials=False, allow_methods=["*"], allow_headers=["*"])

    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError):
        headers = {"WWW-Authenticate": "Bearer"} if exc.status == 401 else None
        return JSONResponse(exc.payload(), status_code=exc.status, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        errs = [{"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()]
        return JSONResponse({"error": {"code": "VALIDATION_ERROR", "message": "Invalid request", "details": {"errors": errs}}}, status_code=422)

    app.include_router(router)
    from app.api.agent_routes import agent_router  # imported lazily: heavy LangGraph deps
    app.include_router(agent_router)
    return app


app = create_app()
