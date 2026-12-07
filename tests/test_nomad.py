from datetime import date

import pytest

from blog.core.models import Place, Trip
from blog.core.nomad import days_since, haversine_km, travel_stats

TBS = Place(code="TBS", city="Tbilisi", country="GE", lat=41.72, lon=44.79)
DPS = Place(code="DPS", city="Denpasar", country="ID", lat=-8.75, lon=115.17)
LIS = Place(code="LIS", city="Lisbon", country="PT", lat=38.77, lon=-9.13)


def trip(a: Place, b: Place, d: date) -> Trip:
    return Trip(date=d, origin=a, dest=b, title="", essay=None)


def test_haversine_known_distance() -> None:
    # Tbilisi -> Lisbon great-circle distance is about 4,500 km.
    assert haversine_km(TBS, LIS) == pytest.approx(4510, rel=0.02)


def test_haversine_zero_for_same_place() -> None:
    assert haversine_km(TBS, TBS) == 0


def test_travel_stats_counts_flights_countries_km() -> None:
    trips = (trip(TBS, DPS, date(2026, 3, 1)), trip(DPS, LIS, date(2026, 6, 1)))
    s = travel_stats(trips)
    assert s.flights == 2
    assert s.countries == 3  # GE, ID, PT — origins count too
    assert s.km == round(haversine_km(TBS, DPS) + haversine_km(DPS, LIS))
    assert s.cities == 3


def test_travel_stats_empty() -> None:
    s = travel_stats(())
    assert (s.flights, s.countries, s.km, s.cities) == (0, 0, 0, 0)


def test_days_since() -> None:
    assert days_since(date(2026, 12, 1), today=date(2026, 12, 7)) == 6
    assert days_since(date(2026, 12, 9), today=date(2026, 12, 7)) == 0  # future clamps to 0
