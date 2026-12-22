import math

from app.core.config import get_settings


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p = math.pi / 180
    a = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lng2 - lng1) * p / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(a))


def travel_minutes(distance_km: float) -> int:
    s = get_settings()
    return max(3, math.ceil(distance_km / s.courier_speed_kmph * 60))


def eta_minutes(prep_minutes: int, distance_km: float) -> int:
    """Delivery ETA = restaurant acceptance buffer + preparation time + distance-based travel time."""
    return get_settings().accept_buffer_minutes + prep_minutes + travel_minutes(distance_km)
