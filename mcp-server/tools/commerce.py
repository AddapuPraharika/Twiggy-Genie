"""The eight Twiggy MCP tools. Each is a typed wrapper over one Commerce API endpoint; all safety rules
(allergens, diet, budget, closed restaurants, confirmation) are enforced by the API, not here."""
from typing import Annotated

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from pydantic import Field

from tools.client import BackendClient
from tools.schemas import CartOutput, MenuOutput, OrderOutput, PreviewOutput, SearchRestaurantsOutput

RestaurantId = Annotated[str, Field(pattern=r"^R\d{3}$", description="Restaurant id such as R001")]
DishId = Annotated[str, Field(pattern=r"^D\d{4}$", description="Dish id such as D0001")]
OrderId = Annotated[str, Field(pattern=r"^TG-[0-9A-F]{8}$", description="Order id such as TG-1A2B3C4D")]


def _token(ctx: Context) -> str:
    req = ctx.request_context.request
    auth = req.headers.get("authorization", "") if req is not None else ""
    scheme, _, token = auth.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise ToolError('{"code":"NOT_AUTHENTICATED","message":"Bearer token required"}')
    return token


def register(mcp: FastMCP, api: BackendClient) -> None:
    @mcp.tool(description="Search restaurants in the user's city with dishes that already respect the user's diet and allergens. "
                          "Filter by free-text query (dish/cuisine), cuisine, max dish price, minimum rating, max delivery ETA, spice. "
                          "Closed restaurants are hidden unless open_only=false. Returns top matching dishes per restaurant.")
    async def search_restaurants(
        ctx: Context,
        query: Annotated[str | None, Field(description="Free text such as 'biryani' or 'paneer'")] = None,
        cuisine: Annotated[str | None, Field(description="South Indian, Chinese, Street Food, Healthy, North Indian, Seafood, Biryani, Desserts")] = None,
        city: Annotated[str | None, Field(description="Defaults to the user's city")] = None,
        max_price: Annotated[int | None, Field(gt=0, description="Max price per dish in rupees")] = None,
        min_rating: Annotated[float | None, Field(ge=0, le=5)] = None,
        max_eta_minutes: Annotated[int | None, Field(gt=0, description="Max delivery time in minutes")] = None,
        min_spice: Annotated[int | None, Field(ge=0, le=5, description="Use 3+ for 'spicy'")] = None,
        max_spice: Annotated[int | None, Field(ge=0, le=5, description="Use 1-2 for 'mild' or 'less spicy'")] = None,
        veg_only: Annotated[bool, Field(description="Narrow to vegetarian dishes (can never widen the user's diet)")] = False,
        open_only: bool = True,
        limit: Annotated[int, Field(ge=1, le=20)] = 8,
    ) -> SearchRestaurantsOutput:
        data = await api.request("GET", "/api/restaurants", _token(ctx), params=dict(
            query=query, cuisine=cuisine, city=city, max_price=max_price, min_rating=min_rating, max_eta_minutes=max_eta_minutes,
            min_spice=min_spice, max_spice=max_spice, veg_only=str(veg_only).lower(), open_only=str(open_only).lower(), limit=limit))
        return SearchRestaurantsOutput.model_validate(data)

    @mcp.tool(description="Get one restaurant's menu. Dishes unsafe for the user (diet/allergen) are omitted and summarised in excluded_*.")
    async def get_menu(
        ctx: Context, restaurant_id: RestaurantId,
        query: Annotated[str | None, Field(description="Filter dishes by name, e.g. 'paneer'")] = None,
        max_price: Annotated[int | None, Field(gt=0)] = None,
        min_spice: Annotated[int | None, Field(ge=0, le=5)] = None,
        max_spice: Annotated[int | None, Field(ge=0, le=5)] = None,
        veg_only: bool = False,
        max_eta_minutes: Annotated[int | None, Field(gt=0)] = None,
    ) -> MenuOutput:
        data = await api.request("GET", f"/api/restaurants/{restaurant_id}/menu", _token(ctx), params=dict(
            query=query, max_price=max_price, min_spice=min_spice, max_spice=max_spice, veg_only=str(veg_only).lower(), max_eta_minutes=max_eta_minutes))
        return MenuOutput.model_validate(data)

    @mcp.tool(description="Add a dish to the cart (quantity is added to what is already there). To change a quantity ('make it two') pass "
                          "set_quantity=true with the new quantity; to remove, set_quantity=true and quantity=0. The server refuses dishes that "
                          "contain the user's allergens, break their diet, exceed their budget, or belong to a closed restaurant. A cart holds "
                          "one restaurant; pass replace_cart=true only after the user agrees to start over.")
    async def add_to_cart(
        ctx: Context, dish_id: DishId,
        quantity: Annotated[int, Field(ge=0, le=100)] = 1,
        set_quantity: bool = False,
        replace_cart: bool = False,
    ) -> CartOutput:
        data = await api.request("POST", "/api/cart/items", _token(ctx), json_body={"dish_id": dish_id, "quantity": quantity, "set_quantity": set_quantity, "replace_cart": replace_cart})
        return CartOutput.model_validate(data)

    @mcp.tool(description="Show the user's current cart with line totals, grand total and budget status.")
    async def view_cart(ctx: Context) -> CartOutput:
        return CartOutput.model_validate(await api.request("GET", "/api/cart", _token(ctx)))

    @mcp.tool(description="Create an order PREVIEW from the current cart. Nothing is ordered. Returns a confirmation_id (expires in minutes, bound to this "
                          "exact cart). Show the preview to the user and wait for their explicit confirmation before place_order.")
    async def preview_order(ctx: Context) -> PreviewOutput:
        return PreviewOutput.model_validate(await api.request("POST", "/api/orders/preview", _token(ctx)))

    @mcp.tool(description="Place the order for a confirmation_id returned by preview_order. Call ONLY after the user explicitly confirmed. Rejected if the "
                          "confirmation is unknown, expired, already used, belongs to someone else, or the cart changed. Orders above ₹2000 need "
                          "extra_confirmation=true, which you may set only after the user re-confirmed the total in a second message.")
    async def place_order(
        ctx: Context,
        confirmation_id: Annotated[str, Field(min_length=8, max_length=64, description="From preview_order")],
        extra_confirmation: Annotated[bool, Field(description="True only after a second explicit user confirmation for orders above ₹2000")] = False,
    ) -> OrderOutput:
        return OrderOutput.model_validate(await api.request("POST", "/api/orders", _token(ctx), json_body={"confirmation_id": confirmation_id, "extra_confirmation": extra_confirmation}))

    @mcp.tool(description="Track an order: current status, delivery timeline and minutes remaining.")
    async def track_order(ctx: Context, order_id: OrderId) -> OrderOutput:
        return OrderOutput.model_validate(await api.request("GET", f"/api/orders/{order_id}", _token(ctx)))

    @mcp.tool(description="Cancel an order. Only possible before it is out for delivery.")
    async def cancel_order(ctx: Context, order_id: OrderId) -> OrderOutput:
        return OrderOutput.model_validate(await api.request("POST", f"/api/orders/{order_id}/cancel", _token(ctx)))
