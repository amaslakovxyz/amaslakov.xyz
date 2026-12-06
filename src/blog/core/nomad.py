"""Pure helpers for the nomad widgets: distances and travel counters."""

from __future__ import annotations

import math
from datetime import date

from blog.core.models import Nomad, Place, TravelStats, Trip

EARTH_RADIUS_KM = 6371.0


def haversine_km(a: Place, b: Place) -> float:
    """Great-circle distance between two places, in kilometres."""
    la1, lo1, la2, lo2 = map(math.radians, (a.lat, a.lon, b.lat, b.lon))
    h = (
        math.sin((la2 - la1) / 2) ** 2
        + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(h)))


def travel_stats(trips: tuple[Trip, ...]) -> TravelStats:
    """Counters for the "so far" panel. Origins count as visited places too."""
    places = {p.code: p for t in trips for p in (t.origin, t.dest)}
    return TravelStats(
        flights=len(trips),
        countries=len({p.country for p in places.values()}),
        cities=len({p.city for p in places.values()}),
        km=round(sum(haversine_km(t.origin, t.dest) for t in trips)),
    )


def days_since(day: date, *, today: date) -> int:
    """Whole days from ``day`` to ``today``; a future day counts as 0."""
    return max(0, (today - day).days)


def _place(p: Place) -> dict[str, object]:
    return {"code": p.code, "city": p.city, "country": p.country, "lat": p.lat, "lon": p.lon}


def nomad_payload(nomad: Nomad) -> dict[str, object]:
    """The JSON that the browser widgets read. City-level data only."""
    now = nomad.now
    return {
        "now": (
            {**_place(now.place), "tz": now.tz, "updated": now.updated.isoformat()} if now else None
        ),
        "lairs": [{**_place(lair.place), "slug": lair.slug} for lair in nomad.lairs],
        "trips": [
            {
                "date": t.date.isoformat(),
                "from": _place(t.origin),
                "to": _place(t.dest),
                "title": t.title,
            }
            for t in nomad.trips
        ],
    }
