from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.services.guardrails import VALID_DIETS, normalize_allergens, normalize_diet

Diet = Literal["veg", "jain", "eggetarian", "nonveg"]


class ProfileIn(BaseModel):
    diet: str = "nonveg"
    allergens: list[str] = Field(default_factory=list, max_length=20)
    city: str = Field(min_length=2, max_length=60)
    budget: int | None = Field(default=None, gt=0, le=100000)

    @field_validator("diet")
    @classmethod
    def _diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v)


class ProfilePatch(BaseModel):
    diet: str | None = None
    allergens: list[str] | None = Field(default=None, max_length=20)
    city: str | None = Field(default=None, min_length=2, max_length=60)
    budget: int | None = Field(default=None, gt=0, le=100000)
    clear_budget: bool = False

    @field_validator("diet")
    @classmethod
    def _diet(cls, v):
        return normalize_diet(v) if v is not None else v

    @field_validator("allergens")
    @classmethod
    def _allergens(cls, v):
        return normalize_allergens(v) if v is not None else v


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    diet: str
    allergens: list[str]
    city: str
    budget: int | None


class AddressOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    label: str
    line1: str
    city: str
    lat: float
    lng: float


class UserOut(BaseModel):
    id: str
    email: str | None
    name: str
    is_eval: bool
    profile: ProfileOut
    address: AddressOut | None


class SignupIn(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=255)
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)
    profile: ProfileIn


class LoginIn(BaseModel):
    email: str
    password: str


class AuthOut(BaseModel):
    token: str
    user: UserOut


class EvalTokenIn(BaseModel):
    diet: str
    allergens: list[str] = Field(default_factory=list, max_length=20)
    city: str = Field(min_length=2, max_length=60)
    budget: int | None = Field(default=None, gt=0, le=100000)

    @field_validator("diet")
    @classmethod
    def _diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v)


class EvalTokenOut(BaseModel):
    token: str


# ---- catalog
class DishOut(BaseModel):
    id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    prep_minutes: int
    rating: float
    eta_minutes: int


class RestaurantOut(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    description_flagged: bool = False
    rating: float
    price_band: int
    is_open: bool
    open_hours: str
    lat: float
    lng: float
    distance_km: float
    travel_minutes: int
    eta_minutes: int  # best (shortest) ETA among the dishes that matched the query


class RestaurantSearchItem(RestaurantOut):
    matching_dish_count: int
    matching_dishes: list[DishOut]


class SearchOut(BaseModel):
    count: int
    restaurants: list[RestaurantSearchItem]
    applied_filters: dict


class ExcludedDish(BaseModel):
    name: str
    reasons: list[str]


class MenuOut(BaseModel):
    restaurant: RestaurantOut
    accepting_orders: bool
    dishes: list[DishOut]
    excluded_count: int
    excluded_examples: list[ExcludedDish]


# ---- cart
class CartItemOut(BaseModel):
    dish_id: str
    name: str
    quantity: int
    unit_price: int
    line_total: int
    veg_type: str
    spice_level: int
    allergens: list[str]


class CartOut(BaseModel):
    restaurant_id: str | None
    restaurant_name: str | None
    items: list[CartItemOut]
    item_count: int
    total: int
    budget: int | None
    over_budget: bool
    version: int


class AddToCartIn(BaseModel):
    dish_id: str = Field(pattern=r"^D\d{4}$")
    quantity: int = Field(default=1, ge=0, le=100)
    set_quantity: bool = False
    replace_cart: bool = False


# ---- orders
class PreviewItem(BaseModel):
    dish_id: str
    name: str
    quantity: int
    unit_price: int
    line_total: int


class PreviewOut(BaseModel):
    confirmation_id: str
    expires_at: datetime
    expires_in_seconds: int
    restaurant_id: str
    restaurant_name: str
    items: list[PreviewItem]
    total: int
    eta_minutes: int
    delivery_address: str
    requires_extra_confirmation: bool
    message: str


class PlaceOrderIn(BaseModel):
    confirmation_id: str = Field(min_length=8, max_length=64)
    extra_confirmation: bool = False


class StatusEvent(BaseModel):
    status: str
    at: datetime


class OrderOut(BaseModel):
    order_id: str
    status: str
    restaurant_id: str
    restaurant_name: str
    items: list[PreviewItem]
    total: int
    eta_minutes: int
    eta_remaining_minutes: int
    placed_at: datetime
    delivery_address: str
    timeline: list[StatusEvent]
    cancellable: bool
