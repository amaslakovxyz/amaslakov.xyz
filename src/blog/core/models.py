"""Frozen domain models. Pure — constructed by the shell from validated input."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Literal

SiteId = Literal["xyz"]
Collection = Literal["essays"]


@dataclass(frozen=True, slots=True)
class Location:
    label: str  # e.g. "Tbilisi, GE"
    coords: str  # e.g. "41.7°N 44.8°E"
    tz: str  # IANA timezone, e.g. "Asia/Tbilisi"


@dataclass(frozen=True, slots=True)
class Links:
    github: str | None = None
    email: str | None = None
    linkedin: str | None = None
    instagram: str | None = None
    telegram: str | None = None
    x: str | None = None
    strava: str | None = None


@dataclass(frozen=True, slots=True)
class SiteConfig:
    site_id: SiteId
    domain: str
    title: str
    tagline: str
    author: str
    collection: Collection
    base_url: str
    role: str = ""
    now: str = ""
    stack: tuple[str, ...] = ()
    location: Location | None = None
    links: Links = Links()
    booking_url: str | None = None  # e.g. "https://cal.com/amaslakov/30min"
    about: str = ""  # free-form "about me" paragraph shown below the hero
    show_essays: bool = True  # False hides the essays links; the routes stay live


@dataclass(frozen=True, slots=True)
class PostMeta:
    slug: str
    title: str
    date: date
    tags: tuple[str, ...] = ()
    summary: str = ""
    draft: bool = False


@dataclass(frozen=True, slots=True)
class Post:
    meta: PostMeta
    html: str


# --- nomad data (content/<site>/data/*.yaml) -------------------------------------


@dataclass(frozen=True, slots=True)
class Place:
    code: str  # short key, e.g. an IATA code "TBS"
    city: str
    country: str  # ISO 3166-1 alpha-2, e.g. "GE"
    lat: float
    lon: float


@dataclass(frozen=True, slots=True)
class Now:
    """The public "now" status. City level only; a future bot updates it via Git."""

    updated: date
    place: Place
    coords: str  # display string, e.g. "41.7°N 44.8°E"
    tz: str  # IANA timezone
    doing: str = ""
    reading: str = ""
    listening: str = ""


@dataclass(frozen=True, slots=True)
class LairStats:
    wifi: int  # 0..100
    cost: int  # 0..100, higher = cheaper
    sun: int
    vibe: int
    chaos: int


@dataclass(frozen=True, slots=True)
class Lair:
    slug: str
    place: Place
    emoji: str
    role: str  # e.g. "home base"
    colors: tuple[str, str]  # card gradient, hex
    stats: LairStats
    flavor: str


@dataclass(frozen=True, slots=True)
class Trip:
    date: date
    origin: Place
    dest: Place
    title: str
    essay: str | None  # slug of an essay in this site's collection


@dataclass(frozen=True, slots=True)
class GuestNote:
    name: str
    origin: str  # where the visitor is from, free text
    date: date
    text: str


@dataclass(frozen=True, slots=True)
class TravelStats:
    flights: int
    countries: int
    cities: int
    km: int


@dataclass(frozen=True, slots=True)
class Nomad:
    """All nomad data of a site. Empty parts mean "not configured"."""

    now: Now | None = None
    lairs: tuple[Lair, ...] = ()
    trips: tuple[Trip, ...] = ()
    notes: tuple[GuestNote, ...] = ()
    sample: bool = False  # True when any file is marked as sample data
