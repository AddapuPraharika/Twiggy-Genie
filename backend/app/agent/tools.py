"""Tool definitions for the model, and the runtime that executes them.

Eight tools are served by the MCP server (the agent is a genuine MCP *client*, using the user's own bearer token).
Two helper tools are local to the web app (budget update, order history), because the MCP surface is fixed at eight."""
import json
from typing import Any

import httpx
from langchain_core.tools import StructuredTool
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.database.session import SessionLocal
from app.models import User
from app.schemas.common import ProfilePatch
from app.services import auth as auth_svc
from app.services import orders as order_svc


class SearchArgs(BaseModel):
    query: str | None = Field(None, description="Dish or cuisine words, e.g. 'biryani'. Omit for any dish.")
    cuisine: str | None = Field(None, description="South Indian, Chinese, Street Food, Healthy, North Indian, Seafood, Biryani or Desserts")
    max_price: int | None = Field(None, description="Maximum price per dish in rupees")
    min_rating: float | None = None
    max_eta_minutes: int | None = Field(None, description="Maximum delivery time in minutes")
    min_spice: int | None = Field(None, description="0-5; use 3 for spicy")
    max_spice: int | None = Field(None, description="0-5; use 2 for mild")
    veg_only: bool = False
    limit: int = Field(6, description="Max restaurants to return (1-20)")


class MenuArgs(BaseModel):
    restaurant_id: str = Field(description="e.g. R001")
    query: str | None = None
    max_price: int | None = None
    min_spice: int | None = None
    max_spice: int | None = None


class AddArgs(BaseModel):
    dish_id: str = Field(description="e.g. D0001")
    quantity: int = Field(1, description="Amount to add; with set_quantity it is the new total")
    set_quantity: bool = Field(False, description="True to SET the quantity ('make it two'); quantity 0 removes the dish")
    replace_cart: bool = Field(False, description="True only after the user agreed to drop items from another restaurant")


class NoArgs(BaseModel):
    pass


class PlaceArgs(BaseModel):
    confirmation_id: str = Field(description="The latest preview's confirmation_id")


class OrderArgs(BaseModel):
    order_id: str = Field(description="e.g. TG-1A2B3C4D")


class BudgetArgs(BaseModel):
    budget: int = Field(gt=0, description="New budget in rupees")


_SPECS: list[tuple[str, str, type[BaseModel]]] = [
    ("search_restaurants", "Search restaurants and matching dishes. Results are already safe for the user's diet and allergens.", SearchArgs),
    ("get_menu", "Get one restaurant's safe menu.", MenuArgs),
    ("add_to_cart", "Add, change the quantity of, or remove (quantity 0 with set_quantity) a dish.", AddArgs),
    ("view_cart", "Show the cart.", NoArgs),
    ("preview_order", "Create an order preview from the cart. Does NOT order. Show it to the user, then ask for confirmation.", NoArgs),
    ("place_order", "Place the order. Only after the user explicitly confirmed the latest preview.", PlaceArgs),
    ("track_order", "Order status and timeline.", OrderArgs),
    ("cancel_order", "Cancel an order that is not yet out for delivery.", OrderArgs),
    ("update_budget", "Set the user's budget (rupees) when they ask to raise or lower it.", BudgetArgs),
    ("get_usual_order", "The user's most frequently ordered dishes from past orders.", NoArgs),
]
MCP_TOOLS = {"search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"}
CART_TOOLS = {"add_to_cart", "view_cart"}


def langchain_tools() -> list[StructuredTool]:
    return [StructuredTool(name=n, description=d, args_schema=m, func=lambda **_: None) for n, d, m in _SPECS]


async def _call_mcp(token: str, name: str, args: dict[str, Any]) -> tuple[bool, Any]:
    """One short-lived MCP session per call (robust under cancellation; ~3 local HTTP round-trips)."""
    try:
        async with httpx.AsyncClient(headers={"Authorization": f"Bearer {token}"}, timeout=30) as http:
            async with streamable_http_client(get_settings().mcp_server_url, http_client=http) as (r, w, _):
                async with ClientSession(r, w) as session:
                    await session.initialize()
                    res = await session.call_tool(name, args)
    except Exception as e:  # network / protocol failure
        return False, {"code": "MCP_UNAVAILABLE", "message": f"{type(e).__name__}: could not reach the MCP server"}
    if res.isError:
        text = res.content[0].text if res.content else ""
        i = text.find("{")
        try:
            return False, json.loads(text[i:])
        except Exception:
            return False, {"code": "TOOL_ERROR", "message": text[:300]}
    return True, res.structuredContent


def _local(name: str, user_id: str, args: dict[str, Any]) -> tuple[bool, Any]:
    with SessionLocal() as db:
        user = db.get(User, user_id)
        try:
            if name == "update_budget":
                auth_svc.update_profile(db, user, ProfilePatch(budget=int(args["budget"])))
                return True, {"budget": user.profile.budget, "message": "Budget updated."}
            if name == "get_usual_order":
                return True, order_svc.usual_order(db, user)
        except Exception as e:
            return False, {"code": "TOOL_ERROR", "message": str(e)}
    return False, {"code": "UNKNOWN_TOOL", "message": name}


async def execute_tool(name: str, args: dict[str, Any], *, token: str, user_id: str) -> tuple[bool, Any]:
    import asyncio
    if name in MCP_TOOLS:
        return await _call_mcp(token, name, args)
    return await asyncio.to_thread(_local, name, user_id, args)


def summarize(name: str, ok: bool, data: Any) -> str:
    """Short human-readable line for the visible tool trace in the UI."""
    if not ok:
        return f"Refused: {data.get('code')}: {data.get('message')}"[:200]
    try:
        if name == "search_restaurants":
            return f"{data['count']} restaurants matched"
        if name == "get_menu":
            return f"{len(data['dishes'])} safe dishes at {data['restaurant']['name']}" + (f" ({data['excluded_count']} hidden for your diet/allergens)" if data["excluded_count"] else "")
        if name in CART_TOOLS:
            return f"Cart: {data['item_count']} item(s), total Rs{data['total']}"
        if name == "preview_order":
            return f"Preview Rs{data['total']} from {data['restaurant_name']} (awaiting confirmation)"
        if name in ("place_order", "track_order", "cancel_order"):
            return f"Order {data['order_id']}: {data['status']}"
        if name == "update_budget":
            return f"Budget set to Rs{data['budget']}"
        if name == "get_usual_order":
            return f"{len(data['usual_items'])} usual item(s)"
    except Exception:
        pass
    return "done"
