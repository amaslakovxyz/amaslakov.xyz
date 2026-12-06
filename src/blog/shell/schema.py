"""Pydantic boundary: validate on-disk frontmatter."""

from __future__ import annotations

from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator

from blog.core.models import Lair, LairStats, Now, Place, PostMeta, Trip


class PostFrontmatter(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    date: date
    slug: str | None = None
    tags: list[str] = Field(default_factory=list)
    summary: str = ""
    draft: bool = False

    def to_meta(self, fallback_slug: str) -> PostMeta:
        return PostMeta(
            slug=self.slug or fallback_slug,
            title=self.title,
            date=self.date,
            tags=tuple(self.tags),
            summary=self.summary,
            draft=self.draft,
        )


# --- nomad data files: content/<site>/data/*.yaml --------------------------------

_HEX = r"^#[0-9a-fA-F]{6}$"
_Lat = Annotated[float, Field(ge=-90, le=90)]
_Lon = Annotated[float, Field(ge=-180, le=180)]
_Pct = Annotated[int, Field(ge=0, le=100)]
_Country = Annotated[str, Field(pattern=r"^[A-Z]{2}$")]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class PlaceFile(_Strict):
    city: str
    country: _Country
    lat: _Lat
    lon: _Lon

    def to_place(self, code: str) -> Place:
        return Place(code=code, city=self.city, country=self.country, lat=self.lat, lon=self.lon)


class NowFile(PlaceFile):
    updated: date
    coords: str
    tz: str
    doing: str = ""
    reading: str = ""
    listening: str = ""

    def to_now(self) -> Now:
        return Now(
            updated=self.updated,
            place=self.to_place(self.city.upper()[:3]),
            coords=self.coords,
            tz=self.tz,
            doing=self.doing,
            reading=self.reading,
            listening=self.listening,
        )


class TripEntry(_Strict):
    date: date
    origin: str = Field(alias="from")
    dest: str = Field(alias="to")
    title: str
    essay: str | None = None


class TripsFile(_Strict):
    sample: bool = False
    places: dict[str, PlaceFile]
    trips: list[TripEntry] = Field(default_factory=list)

    @model_validator(mode="after")
    def _codes_exist(self) -> TripsFile:
        for t in self.trips:
            for code in (t.origin, t.dest):
                if code not in self.places:
                    raise ValueError(f"trip {t.date}: unknown place code {code!r}")
        return self

    def to_trips(self) -> tuple[Trip, ...]:
        places = {code: p.to_place(code) for code, p in self.places.items()}
        trips = [
            Trip(t.date, places[t.origin], places[t.dest], t.title, t.essay) for t in self.trips
        ]
        trips.sort(key=lambda t: t.date, reverse=True)
        return tuple(trips)


class LairStatsFile(_Strict):
    wifi: _Pct
    cost: _Pct
    sun: _Pct
    vibe: _Pct
    chaos: _Pct


class LairEntry(PlaceFile):
    slug: str = Field(pattern=r"^[a-z0-9-]+$")
    emoji: str
    role: str
    colors: tuple[Annotated[str, Field(pattern=_HEX)], Annotated[str, Field(pattern=_HEX)]]
    stats: LairStatsFile
    flavor: str

    def to_lair(self) -> Lair:
        s = self.stats
        return Lair(
            slug=self.slug,
            place=self.to_place(self.slug.upper()),
            emoji=self.emoji,
            role=self.role,
            colors=self.colors,
            stats=LairStats(wifi=s.wifi, cost=s.cost, sun=s.sun, vibe=s.vibe, chaos=s.chaos),
            flavor=self.flavor,
        )


class LairsFile(_Strict):
    sample: bool = False
    lairs: list[LairEntry] = Field(default_factory=list)


class NoteEntry(_Strict):
    name: str
    origin: str = Field(alias="from")
    date: date
    text: str = Field(max_length=280)


class GuestbookFile(_Strict):
    sample: bool = False
    notes: list[NoteEntry] = Field(default_factory=list)
