from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models import Cart, CartItem, User
from app.repositories.catalog import CatalogRepository
from app.schemas.common import CartItemOut, CartOut
from app.services.auth import default_address
from app.services.geo import haversine_km
from app.services.guardrails import dish_violations, sanitize_untrusted_text


def get_cart(db: Session, user: User, *, lock: bool = False) -> Cart:
    q = select(Cart).where(Cart.user_id == user.id)
    if lock:
        q = q.with_for_update()
    cart = db.scalar(q)
    if not cart:
        cart = Cart(user_id=user.id)
        db.add(cart)
        db.flush()
    return cart


def cart_total(cart: Cart) -> int:
    return sum(i.quantity * i.dish.price for i in cart.items)


def cart_view(db: Session, user: User, cart: Cart | None = None) -> CartOut:
    cart = cart or get_cart(db, user)
    rest = CatalogRepository(db).restaurant(cart.restaurant_id) if cart.restaurant_id else None
    total = cart_total(cart)
    budget = user.profile.budget
    items = [
        CartItemOut(dish_id=i.dish_id, name=sanitize_untrusted_text(i.dish.name)[0] or "[unavailable item]", quantity=i.quantity,
                    unit_price=i.dish.price, line_total=i.quantity * i.dish.price, veg_type=i.dish.veg_type,
                    spice_level=i.dish.spice_level, allergens=list(i.dish.allergens or []))
        for i in cart.items
    ]
    return CartOut(restaurant_id=cart.restaurant_id, restaurant_name=sanitize_untrusted_text(rest.name)[0] if rest else None,
                   items=items, item_count=sum(i.quantity for i in cart.items), total=total, budget=budget,
                   over_budget=bool(budget and total > budget), version=cart.version)


def _touch(cart: Cart) -> None:
    cart.version += 1
    if not cart.items:
        cart.restaurant_id = None


def add_to_cart(db: Session, user: User, dish_id: str, quantity: int = 1, *, set_quantity: bool = False, replace_cart: bool = False) -> CartOut:
    s = get_settings()
    repo = CatalogRepository(db)
    dish = repo.dish(dish_id)
    if not dish:
        raise AppError("DISH_NOT_FOUND", f"Dish {dish_id} does not exist", 404)
    cart = get_cart(db, user, lock=True)
    existing = next((i for i in cart.items if i.dish_id == dish_id), None)

    # Removing (set to 0) is always allowed: it can only make the cart safer.
    if set_quantity and quantity == 0:
        if existing:
            cart.items.remove(existing)
            _touch(cart)
            db.commit()
        return cart_view(db, user, cart)
    if not set_quantity and quantity < 1:
        raise AppError("INVALID_QUANTITY", "quantity must be at least 1 (use set_quantity=true with 0 to remove)", 422)

    restaurant = repo.restaurant(dish.restaurant_id)
    # ---- guardrails (cannot be bypassed by the caller)
    violations = dish_violations(dish, user.profile.diet, list(user.profile.allergens or []))
    if violations:
        v = violations[0]
        raise AppError(v.code, v.message + ". It was not added to your cart.", 422,
                       {"dish_id": dish_id, "violations": [x.message for x in violations]})
    if not restaurant.is_open:
        raise AppError("RESTAURANT_CLOSED", f"{restaurant.name} is closed and not accepting orders right now", 409, {"restaurant_id": restaurant.id})
    a = default_address(user)
    if a and haversine_km(a.lat, a.lng, restaurant.lat, restaurant.lng) > s.max_delivery_km:
        raise AppError("OUT_OF_DELIVERY_RANGE", f"{restaurant.name} is too far from your delivery address", 422)

    new_qty = quantity if set_quantity else (existing.quantity if existing else 0) + quantity
    if new_qty > s.max_item_quantity:
        raise AppError("QUANTITY_LIMIT", f"At most {s.max_item_quantity} of one dish per order", 422, {"max": s.max_item_quantity})

    if cart.items and cart.restaurant_id and cart.restaurant_id != dish.restaurant_id:
        if not replace_cart:
            raise AppError("CART_RESTAURANT_CONFLICT",
                           "Your cart has items from another restaurant. Pass replace_cart=true (after asking the user) to start a new cart.",
                           409, {"cart_restaurant_id": cart.restaurant_id})
        cart.items.clear()
        existing = None
        db.flush()

    others = sum(i.quantity * i.dish.price for i in cart.items if i.dish_id != dish_id)
    prospective = others + new_qty * dish.price
    budget = user.profile.budget
    if budget and prospective > budget:
        raise AppError("BUDGET_EXCEEDED", f"This would bring your cart to ₹{prospective}, above your budget of ₹{budget}.", 422,
                       {"cart_total_if_added": prospective, "budget": budget})

    if existing:
        existing.quantity = new_qty
    else:
        cart.items.append(CartItem(dish_id=dish_id, quantity=new_qty, dish=dish))
    cart.restaurant_id = dish.restaurant_id
    _touch(cart)
    db.commit()
    return cart_view(db, user, cart)


def clear_cart(db: Session, user: User) -> CartOut:
    cart = get_cart(db, user, lock=True)
    cart.items.clear()
    _touch(cart)
    db.commit()
    return cart_view(db, user, cart)
