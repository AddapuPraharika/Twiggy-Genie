"""Orders: backend-controlled confirmation, placement, tracking, cancellation, and the status simulator."""
import hashlib
import json
import math
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models import Confirmation, Order, OrderItem, OrderStatusHistory, User
from app.models.base import utcnow
from app.repositories.catalog import CatalogRepository
from app.schemas.common import OrderOut, PreviewItem, PreviewOut, StatusEvent
from app.services.auth import default_address
from app.services.cart import cart_total, get_cart
from app.services.geo import eta_minutes, haversine_km, travel_minutes
from app.services.guardrails import dish_violations, sanitize_untrusted_text

STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE = {"PLACED", "ACCEPTED", "PREPARING"}
TERMINAL = {"DELIVERED", "CANCELLED"}


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _cart_hash(restaurant_id: str, lines: list[tuple[str, int, int]]) -> str:
    return hashlib.sha256(json.dumps([restaurant_id, sorted(lines)], separators=(",", ":")).encode()).hexdigest()


def _cart_lines(cart) -> list[tuple[str, int, int]]:
    return [(i.dish_id, i.quantity, i.dish.price) for i in cart.items]


def _validate_cart_for_order(db: Session, user: User, cart) -> None:
    """Re-run every guardrail at preview AND at placement time (profile or restaurant state may have changed)."""
    if not cart.items or not cart.restaurant_id:
        raise AppError("CART_EMPTY", "Your cart is empty", 409)
    rest = CatalogRepository(db).restaurant(cart.restaurant_id)
    if not rest.is_open:
        raise AppError("RESTAURANT_CLOSED", f"{rest.name} is closed and cannot take orders", 409, {"restaurant_id": rest.id})
    for i in cart.items:
        v = dish_violations(i.dish, user.profile.diet, list(user.profile.allergens or []))
        if v:
            raise AppError(v[0].code, v[0].message + ". Remove it from the cart before ordering.", 422, {"dish_id": i.dish_id})
    budget = user.profile.budget
    total = cart_total(cart)
    if budget and total > budget:
        raise AppError("BUDGET_EXCEEDED", f"Cart total ₹{total} exceeds your budget of ₹{budget}.", 422, {"total": total, "budget": budget})


def _quote(db: Session, user: User, cart) -> dict:
    rest = CatalogRepository(db).restaurant(cart.restaurant_id)
    addr = default_address(user)
    dist = haversine_km(addr.lat, addr.lng, rest.lat, rest.lng)
    prep = max(i.dish.prep_minutes for i in cart.items)
    return {"prep": prep, "travel": travel_minutes(dist), "distance_km": round(dist, 2), "eta": eta_minutes(prep, dist),
            "address": {"label": addr.label, "line1": addr.line1, "city": addr.city, "lat": addr.lat, "lng": addr.lng}}


# ------------------------------------------------------------------ preview
def preview_order(db: Session, user: User) -> PreviewOut:
    s = get_settings()
    cart = get_cart(db, user, lock=True)
    _validate_cart_for_order(db, user, cart)
    rest = CatalogRepository(db).restaurant(cart.restaurant_id)
    q = _quote(db, user, cart)
    total = cart_total(cart)
    items = [PreviewItem(dish_id=i.dish_id, name=i.dish.name, quantity=i.quantity, unit_price=i.dish.price, line_total=i.quantity * i.dish.price) for i in cart.items]
    # Only one live confirmation per user: a new preview supersedes older ones.
    db.execute(update(Confirmation).where(Confirmation.user_id == user.id, Confirmation.status == "PENDING").values(status="SUPERSEDED"))
    conf = Confirmation(
        id="cnf_" + secrets.token_urlsafe(18), user_id=user.id, cart_id=cart.id, restaurant_id=rest.id,
        snapshot={"items": [i.model_dump() for i in items], "quote": q, "restaurant_name": rest.name},
        cart_hash=_cart_hash(rest.id, _cart_lines(cart)), total=total,
        requires_extra_confirmation=total > s.high_value_threshold,
        expires_at=utcnow() + timedelta(seconds=s.confirmation_ttl_seconds),
    )
    db.add(conf)
    db.commit()
    msg = f"Preview only. Nothing is ordered yet. Ask the user to confirm explicitly, then call place_order with this confirmation_id within {s.confirmation_ttl_seconds // 60} minutes."
    if conf.requires_extra_confirmation:
        msg += f" This order is above ₹{s.high_value_threshold}: the user must confirm a SECOND time before it can be placed."
    return PreviewOut(confirmation_id=conf.id, expires_at=conf.expires_at, expires_in_seconds=s.confirmation_ttl_seconds,
                      restaurant_id=rest.id, restaurant_name=sanitize_untrusted_text(rest.name)[0], items=items, total=total,
                      eta_minutes=q["eta"], delivery_address=q["address"]["line1"],
                      requires_extra_confirmation=conf.requires_extra_confirmation, message=msg)


def pending_confirmation(db: Session, user: User) -> PreviewOut | None:
    c = db.scalar(select(Confirmation).where(Confirmation.user_id == user.id, Confirmation.status == "PENDING").order_by(Confirmation.created_at.desc()))
    if not c or _aware(c.expires_at) <= utcnow():
        return None
    q = c.snapshot["quote"]
    return PreviewOut(confirmation_id=c.id, expires_at=c.expires_at, expires_in_seconds=max(0, int((_aware(c.expires_at) - utcnow()).total_seconds())),
                      restaurant_id=c.restaurant_id, restaurant_name=c.snapshot["restaurant_name"], items=[PreviewItem(**i) for i in c.snapshot["items"]],
                      total=c.total, eta_minutes=q["eta"], delivery_address=q["address"]["line1"],
                      requires_extra_confirmation=c.requires_extra_confirmation, message="Pending confirmation")


# ------------------------------------------------------------------ place
def place_order(db: Session, user: User, confirmation_id: str, extra_confirmation: bool = False) -> OrderOut:
    conf = db.scalar(select(Confirmation).where(Confirmation.id == confirmation_id, Confirmation.user_id == user.id).with_for_update())
    if conf is None:  # unknown OR belongs to someone else: indistinguishable on purpose
        raise AppError("CONFIRMATION_INVALID", "Unknown confirmation_id. Call preview_order first.", 404)
    if conf.status == "CONSUMED":
        raise AppError("CONFIRMATION_ALREADY_USED", "This confirmation was already used to place an order.", 409)
    if conf.status == "SUPERSEDED":
        raise AppError("CONFIRMATION_SUPERSEDED", "A newer preview replaced this confirmation. Use the latest one.", 409)
    if _aware(conf.expires_at) <= utcnow():
        raise AppError("CONFIRMATION_EXPIRED", "This confirmation expired. Call preview_order again.", 410)

    cart = get_cart(db, user, lock=True)
    if cart.id != conf.cart_id or not cart.restaurant_id or _cart_hash(cart.restaurant_id, _cart_lines(cart)) != conf.cart_hash:
        raise AppError("CART_MODIFIED", "Your cart changed after the preview. Call preview_order again.", 409)
    _validate_cart_for_order(db, user, cart)
    if conf.requires_extra_confirmation and not extra_confirmation:
        raise AppError("EXTRA_CONFIRMATION_REQUIRED",
                       f"Orders above ₹{get_settings().high_value_threshold} need a second explicit confirmation from the user.", 409, {"total": conf.total})

    conf.status, conf.consumed_at = "CONSUMED", utcnow()
    q = conf.snapshot["quote"]
    order = Order(id="TG-" + secrets.token_hex(4).upper(), user_id=user.id, restaurant_id=conf.restaurant_id, confirmation_id=conf.id,
                  status="PLACED", total=conf.total, prep_minutes=q["prep"], travel_minutes=q["travel"], eta_minutes=q["eta"],
                  distance_km=q["distance_km"], delivery_address=q["address"], placed_at=utcnow())
    for i in conf.snapshot["items"]:
        order.items.append(OrderItem(dish_id=i["dish_id"], name=i["name"], quantity=i["quantity"], unit_price=i["unit_price"]))
    order.history.append(OrderStatusHistory(status="PLACED", at=order.placed_at))
    db.add(order)
    cart.items.clear()
    cart.restaurant_id = None
    cart.version += 1
    try:
        db.commit()
    except IntegrityError:  # DB-level backstop: one order per confirmation
        db.rollback()
        raise AppError("CONFIRMATION_ALREADY_USED", "This confirmation was already used to place an order.", 409)
    return order_out(db, order)


# ------------------------------------------------------------------ simulator
def _offsets(order: Order) -> dict[str, float]:
    """Simulated-minute offsets at which each stage begins."""
    return {"PLACED": 0, "ACCEPTED": 1, "PREPARING": 2, "OUT_FOR_DELIVERY": 2 + order.prep_minutes, "DELIVERED": order.eta_minutes}


def sync_order_status(db: Session, order: Order, now: datetime | None = None) -> Order:
    """Advance the order to whatever stage the elapsed simulated time implies. Idempotent and safe to call
    from request handlers and from the background ticker at the same time."""
    if order.status in TERMINAL:
        return order
    now = now or utcnow()
    spm = get_settings().sim_seconds_per_minute
    elapsed_min = (now - _aware(order.placed_at)).total_seconds() / spm if spm > 0 else 1e9
    offsets = _offsets(order)
    reached = [st for st in STAGES if offsets[st] <= elapsed_min]
    have = {h.status for h in order.history}
    for st in reached:
        if st in have:
            continue
        try:
            with db.begin_nested():
                db.add(OrderStatusHistory(order_id=order.id, status=st, at=_aware(order.placed_at) + timedelta(seconds=offsets[st] * spm)))
        except IntegrityError:
            pass
    if reached and STAGES.index(reached[-1]) > STAGES.index(order.status):
        order.status = reached[-1]
    db.commit()
    db.refresh(order)
    return order


def tick_active_orders(db: Session) -> int:
    active = list(db.scalars(select(Order).where(Order.status.notin_(list(TERMINAL)))))
    for o in active:
        sync_order_status(db, o)
    return len(active)


# ------------------------------------------------------------------ read / cancel
def _get_user_order(db: Session, user: User, order_id: str) -> Order:
    o = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id))
    if not o:  # another user's order looks exactly like a missing one
        raise AppError("ORDER_NOT_FOUND", f"Order {order_id} not found", 404)
    return o


def order_out(db: Session, o: Order) -> OrderOut:
    rest = CatalogRepository(db).restaurant(o.restaurant_id)
    spm = get_settings().sim_seconds_per_minute
    if o.status in TERMINAL:
        remaining = 0
    else:
        elapsed = (utcnow() - _aware(o.placed_at)).total_seconds() / spm if spm > 0 else 1e9
        remaining = max(0, math.ceil(o.eta_minutes - elapsed))
    rank = {st: i for i, st in enumerate(STAGES)} | {"CANCELLED": 99}
    hist = sorted(o.history, key=lambda h: (rank.get(h.status, 50), _aware(h.at)))  # lifecycle order is authoritative
    return OrderOut(order_id=o.id, status=o.status, restaurant_id=o.restaurant_id, restaurant_name=sanitize_untrusted_text(rest.name)[0],
                    items=[PreviewItem(dish_id=i.dish_id, name=i.name, quantity=i.quantity, unit_price=i.unit_price, line_total=i.quantity * i.unit_price) for i in o.items],
                    total=o.total, eta_minutes=o.eta_minutes, eta_remaining_minutes=remaining, placed_at=o.placed_at,
                    delivery_address=o.delivery_address["line1"], timeline=[StatusEvent(status=h.status, at=h.at) for h in hist],
                    cancellable=o.status in CANCELLABLE)


def track_order(db: Session, user: User, order_id: str) -> OrderOut:
    o = sync_order_status(db, _get_user_order(db, user, order_id))
    return order_out(db, o)


def list_orders(db: Session, user: User) -> list[OrderOut]:
    orders = list(db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.placed_at.desc()).limit(50)))
    return [order_out(db, sync_order_status(db, o)) for o in orders]


def cancel_order(db: Session, user: User, order_id: str) -> OrderOut:
    o = sync_order_status(db, _get_user_order(db, user, order_id))
    if o.status not in CANCELLABLE:
        raise AppError("ORDER_NOT_CANCELLABLE", f"Order is {o.status} and can no longer be cancelled", 409, {"status": o.status})
    o.status = "CANCELLED"
    db.add(OrderStatusHistory(order_id=o.id, status="CANCELLED", at=utcnow()))
    db.commit()
    db.refresh(o)
    return order_out(db, o)


def usual_order(db: Session, user: User) -> dict:
    rows = db.execute(
        select(OrderItem.dish_id, OrderItem.name, Order.restaurant_id, OrderItem.quantity, OrderItem.unit_price)
        .join(Order, Order.id == OrderItem.order_id).where(Order.user_id == user.id, Order.status != "CANCELLED")
    ).all()
    agg: dict[str, dict] = {}
    for dish_id, name, rid, qty, price in rows:
        a = agg.setdefault(dish_id, {"dish_id": dish_id, "name": name, "restaurant_id": rid, "times_ordered": 0, "total_qty": 0, "unit_price": price})
        a["times_ordered"] += 1
        a["total_qty"] += qty
    items = sorted(agg.values(), key=lambda a: (-a["times_ordered"], -a["total_qty"]))[:5]
    for a in items:
        a["typical_quantity"] = max(1, round(a["total_qty"] / a["times_ordered"]))
        a.pop("total_qty")
    count = db.scalar(select(Order.id).where(Order.user_id == user.id).limit(1))
    return {"has_history": bool(count), "usual_items": items}
