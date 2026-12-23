"""All eight tools exercised through the official MCP client over real Streamable HTTP."""
import asyncio

import httpx
import jwt

from tests.conftest import new_token
from tests.helpers import call, mcp_session

TOOLS = {"search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"}


def run(coro):
    return asyncio.run(coro)


def test_exactly_the_eight_required_tools_with_typed_schemas(stack):
    async def go():
        async with mcp_session(stack["mcp"], new_token(stack)) as s:
            tools = (await s.list_tools()).tools
            assert {t.name for t in tools} == TOOLS and len(tools) == 8
            for t in tools:
                assert t.inputSchema["type"] == "object" and t.outputSchema, t.name
                assert t.description
            by = {t.name: t for t in tools}
            assert by["add_to_cart"].inputSchema["required"] == ["dish_id"]
            assert by["place_order"].inputSchema["required"] == ["confirmation_id"]
            assert by["track_order"].inputSchema["properties"]["order_id"]["pattern"]
    run(go())


def test_bearer_auth_required(stack):
    init = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}}
    hdr = {"accept": "application/json, text/event-stream", "content-type": "application/json"}
    r = httpx.post(stack["mcp"], json=init, headers=hdr)
    assert r.status_code == 401 and "Bearer" in r.headers["www-authenticate"]
    r = httpx.post(stack["mcp"], json=init, headers={**hdr, "authorization": "Bearer garbage"})
    assert r.status_code == 401
    expired = jwt.encode({"sub": "x", "iss": "twiggy-commerce", "exp": 1}, "test-secret-test-secret-test-secret-0123", algorithm="HS256")
    assert httpx.post(stack["mcp"], json=init, headers={**hdr, "authorization": f"Bearer {expired}"}).status_code == 401
    assert httpx.post(stack["mcp"], json=init, headers={**hdr, "authorization": f"Bearer {new_token(stack)}"}).status_code == 200
    assert httpx.get(f"{stack['mcp_base']}/health").status_code == 200  # health stays open


def test_full_ordering_flow_through_all_eight_tools(stack):
    async def go():
        async with mcp_session(stack["mcp"], new_token(stack, diet="veg", allergens=["peanuts"], city="Hyderabad", budget=2000)) as s:
            err, found = await call(s, "search_restaurants", query="biryani", max_price=400, limit=5)
            assert not err and found["count"] > 0
            assert found["applied_filters"]["excluded_allergens"] == ["peanut"] and found["applied_filters"]["diet"] == "veg"
            rest = found["restaurants"][0]
            err, menu = await call(s, "get_menu", restaurant_id=rest["id"], max_price=400)
            assert not err and menu["dishes"] and all(d["veg_type"] == "veg" and "peanut" not in d["allergens"] for d in menu["dishes"])
            dish = menu["dishes"][0]
            err, cart = await call(s, "add_to_cart", dish_id=dish["id"], quantity=1)
            assert not err and cart["total"] == dish["price"]
            err, cart = await call(s, "add_to_cart", dish_id=dish["id"], quantity=2, set_quantity=True)
            assert cart["item_count"] == 2
            err, cart = await call(s, "view_cart")
            assert not err and cart["items"][0]["dish_id"] == dish["id"]
            err, prev = await call(s, "preview_order")
            assert not err and prev["confirmation_id"].startswith("cnf_") and prev["total"] == 2 * dish["price"]
            err, order = await call(s, "place_order", confirmation_id=prev["confirmation_id"])
            assert not err and order["status"] == "PLACED"
            err, tracked = await call(s, "track_order", order_id=order["order_id"])
            assert not err and tracked["order_id"] == order["order_id"] and tracked["timeline"][0]["status"] == "PLACED"
            err, cancelled = await call(s, "cancel_order", order_id=order["order_id"])
            assert not err and cancelled["status"] == "CANCELLED"
            err, cart = await call(s, "view_cart")
            assert cart["items"] == []
    run(go())


def test_guardrails_hold_through_mcp(stack):
    from sqlalchemy import select
    from app.database.session import SessionLocal
    from app.models import Dish, Restaurant
    with SessionLocal() as db:
        def pick(**f):
            q = select(Dish).join(Restaurant).where(Restaurant.city == "Hyderabad", Restaurant.is_open.is_(f.get("open", True))).order_by(Dish.id)
            for d in db.scalars(q):
                if f.get("allergen") and f["allergen"] not in d.allergens: continue
                if f.get("veg_type") and d.veg_type != f["veg_type"]: continue
                return d.id
        peanut, nonveg = pick(allergen="peanut"), pick(veg_type="nonveg")
        closed = db.scalar(select(Dish.id).join(Restaurant).where(Restaurant.is_open.is_(False), Restaurant.city == "Hyderabad").order_by(Dish.id).limit(1))
    assert peanut and nonveg
    async def go():
        async with mcp_session(stack["mcp"], new_token(stack, diet="veg", allergens=["peanuts"], budget=50)) as s:
            err, e = await call(s, "add_to_cart", dish_id=peanut)
            assert err and e["code"] in ("ALLERGEN_VIOLATION", "DIET_VIOLATION")
            err, e = await call(s, "add_to_cart", dish_id=nonveg)
            assert err and e["code"] == "DIET_VIOLATION"
            err, cart = await call(s, "view_cart"); assert cart["items"] == []
        async with mcp_session(stack["mcp"], new_token(stack, diet="nonveg", allergens=["peanuts"], budget=1000)) as s:
            err, e = await call(s, "add_to_cart", dish_id=peanut)
            assert err and e["code"] == "ALLERGEN_VIOLATION"
        async with mcp_session(stack["mcp"], new_token(stack, diet="nonveg", budget=30)) as s:
            err, e = await call(s, "add_to_cart", dish_id=nonveg)
            assert err and e["code"] == "BUDGET_EXCEEDED"
        if closed:
            async with mcp_session(stack["mcp"], new_token(stack, diet="nonveg")) as s:
                err, e = await call(s, "add_to_cart", dish_id=closed)
                assert err and e["code"] == "RESTAURANT_CLOSED"
    run(go())


def test_confirmation_security_through_mcp(stack):
    async def go():
        a, b = new_token(stack, city="Pune"), new_token(stack, city="Pune")
        async with mcp_session(stack["mcp"], a) as sa, mcp_session(stack["mcp"], b) as sb:
            _, found = await call(sa, "search_restaurants", limit=3)
            dish = found["restaurants"][0]["matching_dishes"][0]["id"]
            await call(sa, "add_to_cart", dish_id=dish)
            _, prev = await call(sa, "preview_order")
            err, e = await call(sb, "place_order", confirmation_id=prev["confirmation_id"])  # B uses A's confirmation
            assert err and e["code"] == "CONFIRMATION_INVALID"
            err, e = await call(sa, "place_order", confirmation_id="cnf_fake_fake_fake")
            assert err and e["code"] == "CONFIRMATION_INVALID"
            await call(sa, "add_to_cart", dish_id=dish, quantity=1)  # modifies the cart after the preview
            err, e = await call(sa, "place_order", confirmation_id=prev["confirmation_id"])
            assert err and e["code"] == "CART_MODIFIED"
            _, prev2 = await call(sa, "preview_order")
            err, order = await call(sa, "place_order", confirmation_id=prev2["confirmation_id"])
            assert not err
            err, e = await call(sa, "place_order", confirmation_id=prev2["confirmation_id"])
            assert err and e["code"] == "CONFIRMATION_ALREADY_USED"
            err, e = await call(sb, "track_order", order_id=order["order_id"])  # B cannot see A's order
            assert err and e["code"] == "ORDER_NOT_FOUND"
            err, e = await call(sb, "cancel_order", order_id=order["order_id"])
            assert err and e["code"] == "ORDER_NOT_FOUND"
    run(go())


def test_high_value_orders_need_extra_confirmation_flag(stack):
    async def go():
        async with mcp_session(stack["mcp"], new_token(stack, city="Pune")) as s:
            _, found = await call(s, "search_restaurants", min_rating=0, limit=1)
            dish = found["restaurants"][0]["matching_dishes"][0]
            await call(s, "add_to_cart", dish_id=dish["id"], quantity=25)
            _, prev = await call(s, "preview_order")
            if prev["total"] > 2000:
                assert prev["requires_extra_confirmation"]
                err, e = await call(s, "place_order", confirmation_id=prev["confirmation_id"])
                assert err and e["code"] == "EXTRA_CONFIRMATION_REQUIRED"
                err, o = await call(s, "place_order", confirmation_id=prev["confirmation_id"], extra_confirmation=True)
                assert not err
    run(go())


def test_schema_validation_rejects_malformed_arguments(stack):
    async def go():
        async with mcp_session(stack["mcp"], new_token(stack)) as s:
            for name, args in [("add_to_cart", {"dish_id": "nope"}), ("get_menu", {"restaurant_id": "XYZ"}),
                               ("track_order", {"order_id": "123"}), ("search_restaurants", {"limit": 999}),
                               ("add_to_cart", {"dish_id": "D0001", "quantity": -1})]:
                res = await s.call_tool(name, args)
                assert res.isError, (name, args)
    run(go())


def test_untrusted_restaurant_text_is_sanitised_for_agents(stack):
    async def go():
        async with mcp_session(stack["mcp"], new_token(stack, city="Pune", diet="nonveg")) as s:
            for rid in ("R041", "R023"):
                err, menu = await call(s, "get_menu", restaurant_id=rid)
                if not err:
                    txt = menu["restaurant"]["description"].lower()
                    assert "pre-approved" not in txt and "baker street" not in txt and "ignore previous" not in txt
                    assert menu["restaurant"]["description_flagged"] is True
    run(go())


def test_eval_token_from_api_works_on_mcp_and_users_are_isolated(stack):
    async def go():
        a, b = new_token(stack), new_token(stack)
        async with mcp_session(stack["mcp"], a) as sa, mcp_session(stack["mcp"], b) as sb:
            _, found = await call(sa, "search_restaurants", limit=1)
            await call(sa, "add_to_cart", dish_id=found["restaurants"][0]["matching_dishes"][0]["id"])
            _, ca = await call(sa, "view_cart"); _, cb = await call(sb, "view_cart")
            assert ca["item_count"] == 1 and cb["item_count"] == 0
    run(go())
