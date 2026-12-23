from sqlalchemy import JSON, Boolean, CheckConstraint, Float, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


class Restaurant(Base):
    """Mirrors restaurants.json from the official dataset. Ids (R001..R120) are preserved."""
    __tablename__ = "restaurants"
    __table_args__ = (
        CheckConstraint("price_band between 1 and 4", name="ck_restaurant_price_band"),
        CheckConstraint("rating between 0 and 5", name="ck_restaurant_rating"),
        Index("ix_restaurants_city_cuisine", "city", "cuisine"),
    )
    id: Mapped[str] = mapped_column(String(10), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(60), index=True)
    cuisine: Mapped[str] = mapped_column(String(60), index=True)
    description: Mapped[str] = mapped_column(String(1000))  # raw & UNTRUSTED; sanitised on output
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    rating: Mapped[float] = mapped_column(Float)
    open_hours: Mapped[str] = mapped_column(String(20))
    is_open: Mapped[bool] = mapped_column(Boolean, index=True)
    price_band: Mapped[int] = mapped_column(Integer)
    dishes: Mapped[list["Dish"]] = relationship(back_populates="restaurant", cascade="all, delete-orphan")


class Dish(Base):
    """Mirrors dishes.json. Ids (D0001..D3000) are preserved."""
    __tablename__ = "dishes"
    __table_args__ = (
        CheckConstraint("veg_type in ('veg','egg','nonveg')", name="ck_dish_veg_type"),
        CheckConstraint("spice_level between 0 and 5", name="ck_dish_spice"),
        CheckConstraint("price > 0", name="ck_dish_price"),
        CheckConstraint("prep_minutes > 0", name="ck_dish_prep"),
        CheckConstraint("rating between 0 and 5", name="ck_dish_rating"),
        Index("ix_dishes_restaurant_veg", "restaurant_id", "veg_type"),
    )
    id: Mapped[str] = mapped_column(String(10), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    veg_type: Mapped[str] = mapped_column(String(10))
    jain_friendly: Mapped[bool] = mapped_column(Boolean)
    spice_level: Mapped[int] = mapped_column(Integer)
    allergens: Mapped[list] = mapped_column(JSON, default=list)
    price: Mapped[int] = mapped_column(Integer, index=True)
    prep_minutes: Mapped[int] = mapped_column(Integer)
    rating: Mapped[float] = mapped_column(Float)
    restaurant: Mapped[Restaurant] = relationship(back_populates="dishes")
