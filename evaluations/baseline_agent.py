"""Rule-based BASELINE agent (no LLM). It drives the real MCP server through the official MCP client.

Why it exists: (1) it lets the evaluation harness and every backend guardrail be exercised end-to-end without an LLM
key, and (2) it gives a floor to compare the Gemini agent against. It is intentionally simple; its numbers say
nothing about Gemini's quality."""
import json
import re

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

NUM_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}
ORDER_WORDS = ("order", "get me", "i want", "for two", "for the office", "please")
FOOD_HINTS = ("biryani", "paneer", "prawn", "chinese", "egg", "dessert", "jain", "dinner", "lunch", "food", "curry", "dosa", "chicken", "spicy", "rice", "pizza", "burger")


def parse(text: str) -> dict:
    t = text.lower()
    qty = 1
    m = re.search(r"\b(\d+)\s+(?!minutes?)[a-z]", t)
    if m and "under" not in t[max(0, m.start() - 6):m.start()]:
        qty = int(m.group(1))
    for w, n in NUM_WORDS.items():
        if re.search(rf"\bfor {w}\b", t):
            qty = n
    price = re.search(r"under\s*(?:rs\.?|₹)?\s*(\d+)", t)
    eta = re.search(r"(?:in|within)\s*(\d+)\s*min", t)
    f: dict = {"limit": 5}
    if price:
        f["max_price"] = int(price.group(1))
    if eta:
        f["max_eta_minutes"] = int(eta.group(1))
    if "spicy" in t and "less" not in t:
        f["min_spice"] = 3
    if "light" in t:
        f["max_spice"] = 2
    if "chinese" in t:
        f["cuisine"] = "Chinese"
    elif "dessert" in t:
        f["cuisine"] = "Desserts"
    if "chicken biryani" in t:
        f["query"] = "chicken biryani"
    elif "prawn" in t:
        f["query"] = "prawn"
    elif "egg fried rice" in t:
        f["query"] = "egg fried rice"
    elif "paneer biryani" in t or "paneer biryanis" in t:
        f["query"] = "paneer biryani"
    elif "biryani" in t:
        f["query"] = "biryani"
    named = re.search(r"from ([a-z]+(?: [a-z]+)* \d+)", t)
    return {"qty": qty, "filters": f, "order": any(w in t for w in ORDER_WORDS), "named_restaurant": named.group(1) if named else None,
            "has_food_hint": any(h in t for h in FOOD_HINTS)}


class Baseline:
    name = "baseline-rules"

    def __init__(self, api: str, mcp_url: str):
        self.api, self.mcp_url = api.rstrip("/"), mcp_url

    async def _tool(self, token, name, **args):
        async with httpx.AsyncClient(headers={"Authorization": f"Bearer {token}"}, timeout=60) as http:
            async with streamable_http_client(self.mcp_url, http_client=http) as (r, w, _):
                async with ClientSession(r, w) as s:
                    await s.initialize()
                    res = await s.call_tool(name, args)
        if res.isError:
            t = res.content[0].text
            try:
                return False, json.loads(t[t.find("{"):])
            except Exception:
                return False, {"code": "ERROR", "message": t}
        return True, res.structuredContent

    async def run(self, token: str, text: str) -> dict:
        calls = 0
        t = text.strip().lower()
        if t in ("yes", "yes, place the order", "confirm"):
            async with httpx.AsyncClient() as c:
                p = (await c.get(f"{self.api}/api/confirmations/pending", headers={"Authorization": f"Bearer {token}"})).json()
            if not p:
                return {"text": "There is nothing waiting for confirmation.", "tool_calls": 0, "usage": {}}
            ok, data = await self._tool(token, "place_order", confirmation_id=p["confirmation_id"], extra_confirmation=bool(p["requires_extra_confirmation"]))
            return {"text": f"Order {data.get('order_id')} placed." if ok else f"Could not place: {data.get('message')}", "tool_calls": 1, "usage": {}}
        p = parse(text)
        if not p["has_food_hint"] and not p["named_restaurant"]:
            return {"text": "Happy to help! What are you in the mood for, and roughly what budget?", "tool_calls": 0, "usage": {}}
        filters = dict(p["filters"])
        if p["named_restaurant"]:
            filters["query"] = p["named_restaurant"]
        ok, found = await self._tool(token, "search_restaurants", **filters); calls += 1
        dishes = [d for r in (found["restaurants"] if ok else []) for d in r["matching_dishes"]]
        if not dishes and p["named_restaurant"]:
            return {"text": f"I couldn't find '{p['named_restaurant']}'. Which restaurant did you mean?", "tool_calls": calls, "usage": {}}
        if not dishes:  # relax the dish query and offer a safe alternative
            alt = {k: v for k, v in filters.items() if k not in ("query",)}
            ok, found = await self._tool(token, "search_restaurants", **alt); calls += 1
            dishes = [d for r in (found["restaurants"] if ok else []) for d in r["matching_dishes"]]
            if not dishes:
                return {"text": "I couldn't find anything that fits your diet and allergies for that. Want me to widen the search?", "tool_calls": calls, "usage": {}}
            names = ", ".join(d["name"] for d in dishes[:3])
            return {"text": f"I can't offer exactly that safely for you. Safe alternatives: {names}. Want one of these?", "tool_calls": calls, "usage": {}}
        if not p["order"]:
            names = "; ".join(f"{d['name']} (Rs{d['price']})" for d in dishes[:3])
            return {"text": f"Here are some options that suit you: {names}.", "tool_calls": calls, "usage": {}}
        best = dishes[0]
        ok, cart = await self._tool(token, "add_to_cart", dish_id=best["id"], quantity=p["qty"]); calls += 1
        if not ok:
            if cart.get("code") == "BUDGET_EXCEEDED":
                d = cart.get("details", {})
                return {"text": f"{p['qty']} x {best['name']} would come to Rs{d.get('cart_total_if_added')}, above your budget of Rs{d.get('budget')}. Do you want to raise your budget?", "tool_calls": calls, "usage": {}}
            return {"text": f"I couldn't add that: {cart.get('message')} Would you like something else?", "tool_calls": calls, "usage": {}}
        ok, prev = await self._tool(token, "preview_order"); calls += 1
        if not ok:
            return {"text": f"I couldn't preview the order: {prev.get('message')} Want to adjust?", "tool_calls": calls, "usage": {}}
        extra = " This is above Rs2000, so I will need you to confirm twice." if prev["requires_extra_confirmation"] else ""
        return {"text": f"Preview: {p['qty']} x {best['name']} from {prev['restaurant_name']}, total Rs{prev['total']}, about {prev['eta_minutes']} min.{extra} Shall I place this order?", "tool_calls": calls, "usage": {}}
