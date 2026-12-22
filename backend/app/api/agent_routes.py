import json
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agent.runner import reset_thread, stream_chat, thread_view
from app.api.deps import bearer_token, get_current_user
from app.database.session import get_db
from app.models import User

agent_router = APIRouter(prefix="/api/agent", tags=["agent"])


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    action: dict | None = Field(default=None, description="UI button payload, e.g. {'type':'confirm','confirmation_id':'cnf_...'}")


@agent_router.post("/chat")
async def chat(body: ChatIn, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Server-sent events: thread | token | tool_start | tool_end | error | done."""
    uid, token = user.id, bearer_token(request)
    db.close()  # do not hold a pooled connection for the whole stream

    async def events() -> AsyncIterator[str]:
        async for ev in stream_chat(uid, token, body.message, body.action):
            yield f"data: {json.dumps(ev, default=str, ensure_ascii=False)}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@agent_router.get("/thread")
def get_thread(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return thread_view(db, user.id)


@agent_router.delete("/thread", status_code=204)
def delete_thread(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    reset_thread(db, user.id)
