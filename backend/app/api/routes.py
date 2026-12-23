from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models import User
from app.schemas import common as S
from app.services import auth as auth_svc
from app.services import cart as cart_svc
from app.services import catalog as catalog_svc
from app.services import orders as order_svc

router = APIRouter(prefix="/api")


@router.get("/health", tags=["meta"])
def health():
    return {"status": "ok"}


# ------------------------------------------------------------------ auth & profile
@router.post("/auth/signup", response_model=S.AuthOut, tags=["auth"], status_code=201)
def signup(body: S.SignupIn, db: Session = Depends(get_db)):
    token, user = auth_svc.signup(db, body)
    return S.AuthOut(token=token, user=auth_svc.user_out(user))


@router.post("/auth/login", response_model=S.AuthOut, tags=["auth"])
def login(body: S.LoginIn, db: Session = Depends(get_db)):
    token, user = auth_svc.login(db, body.email, body.password)
    return S.AuthOut(token=token, user=auth_svc.user_out(user))


@router.post("/eval/token", response_model=S.EvalTokenOut, tags=["auth"])
def eval_token(body: S.EvalTokenIn, db: Session = Depends(get_db)):
    """Creates a FRESH user for every call and returns a bearer token that also works on the MCP server."""
    return S.EvalTokenOut(token=auth_svc.create_eval_user(db, body))


@router.get("/me", response_model=S.UserOut, tags=["profile"])
def me(user: User = Depends(get_current_user)):
    return auth_svc.user_out(user)


@router.patch("/me/profile", response_model=S.UserOut, tags=["profile"])
def patch_profile(body: S.ProfilePatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return auth_svc.user_out(auth_svc.update_profile(db, user, body))


@router.get("/me/usual", tags=["profile"])
def usual(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_svc.usual_order(db, user)


# ------------------------------------------------------------------ catalog
@router.get("/restaurants", response_model=S.SearchOut, tags=["catalog"])
def restaurants(query: str | None = None, cuisine: str | None = None, city: str | None = None,
                max_price: int | None = Query(None, gt=0), min_rating: float | None = Query(None, ge=0, le=5),
                max_eta_minutes: int | None = Query(None, gt=0), min_spice: int | None = Query(None, ge=0, le=5),
                max_spice: int | None = Query(None, ge=0, le=5), veg_only: bool = False, open_only: bool = True,
                limit: int = Query(8, ge=1, le=20), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return catalog_svc.search_restaurants(db, user, query=query, cuisine=cuisine, city=city, max_price=max_price, min_rating=min_rating,
                                          max_eta_minutes=max_eta_minutes, min_spice=min_spice, max_spice=max_spice,
                                          veg_only=veg_only, open_only=open_only, limit=limit)


@router.get("/restaurants/{restaurant_id}", response_model=S.RestaurantOut, tags=["catalog"])
def restaurant(restaurant_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return catalog_svc.restaurant_detail(db, user, restaurant_id)


@router.get("/restaurants/{restaurant_id}/menu", response_model=S.MenuOut, tags=["catalog"])
def menu(restaurant_id: str, query: str | None = None, max_price: int | None = Query(None, gt=0),
         min_spice: int | None = Query(None, ge=0, le=5), max_spice: int | None = Query(None, ge=0, le=5),
         veg_only: bool = False, max_eta_minutes: int | None = Query(None, gt=0),
         user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return catalog_svc.get_menu(db, user, restaurant_id, query=query, max_price=max_price, min_spice=min_spice,
                                max_spice=max_spice, veg_only=veg_only, max_eta_minutes=max_eta_minutes)


# ------------------------------------------------------------------ cart
@router.get("/cart", response_model=S.CartOut, tags=["cart"])
def cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return cart_svc.cart_view(db, user)


@router.post("/cart/items", response_model=S.CartOut, tags=["cart"])
def add_item(body: S.AddToCartIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return cart_svc.add_to_cart(db, user, body.dish_id, body.quantity, set_quantity=body.set_quantity, replace_cart=body.replace_cart)


@router.delete("/cart", response_model=S.CartOut, tags=["cart"])
def clear(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return cart_svc.clear_cart(db, user)


# ------------------------------------------------------------------ orders
@router.post("/orders/preview", response_model=S.PreviewOut, tags=["orders"])
def preview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_svc.preview_order(db, user)


@router.get("/confirmations/pending", response_model=S.PreviewOut | None, tags=["orders"])
def pending(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_svc.pending_confirmation(db, user)


@router.post("/orders", response_model=S.OrderOut, tags=["orders"], status_code=201)
def place(body: S.PlaceOrderIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_svc.place_order(db, user, body.confirmation_id, body.extra_confirmation)


@router.get("/orders", response_model=list[S.OrderOut], tags=["orders"])
def orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_svc.list_orders(db, user)


@router.get("/orders/{order_id}", response_model=S.OrderOut, tags=["orders"])
def order(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_svc.track_order(db, user, order_id)


@router.post("/orders/{order_id}/cancel", response_model=S.OrderOut, tags=["orders"])
def cancel(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_svc.cancel_order(db, user, order_id)
