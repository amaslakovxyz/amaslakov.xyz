"""Site registry and Host-header resolution. Pure."""

from __future__ import annotations

from blog.core.models import Links, Location, SiteConfig, SiteId

SITES: dict[SiteId, SiteConfig] = {
    "xyz": SiteConfig(
        site_id="xyz",
        domain="amaslakov.xyz",
        title="amaslakov.xyz",
        tagline="Essays & experiments",
        author="Anton Maslakov",
        collection="essays",
        base_url="https://amaslakov.xyz",
        role="FDE / DevSecOps",
        now="shipping amaslakov.xyz",  # edit this "what now" line in sites.py
        location=Location(label="Tbilisi, GE", coords="41.7°N 44.8°E", tz="Asia/Tbilisi"),
        links=Links(
            github="https://github.com/amaslakovxyz",
            linkedin="https://ge.linkedin.com/in/amaslakov",
            instagram="https://instagram.com/amaslakovxyz",
            telegram="https://t.me/amaslakovxyz",
            x="https://x.com/amaslak0v",
            strava="https://www.strava.com/athletes/40666756",
            email="mailto:amaslakov@icloud.com",
        ),
        booking_url="https://cal.com/anton-maslakov-14shkq/30min",
        # Write your "about me" paragraph here; it renders below the hero.
        about="",
        show_essays=False,  # hidden until there are essays worth a link
    ),
}

_HOST_MAP: dict[str, SiteId] = {
    "amaslakov.xyz": "xyz",
    "www.amaslakov.xyz": "xyz",
}


# The «Монолит» static showcase, served by the same process (shell/hosts.py).
# world.localhost is the local preview (`just dev`, then http://world.localhost:8734).
WORLD_HOSTS = frozenset({"world.amaslakov.xyz", "world.localhost"})


def _hostname(host: str) -> str:
    return host.split(":", 1)[0].strip().lower()


def resolve_site(host: str, default: SiteId = "xyz") -> SiteId:
    """Map a request ``Host`` header to the only supported site."""
    return _HOST_MAP.get(_hostname(host), default)


def is_world_host(host: str) -> bool:
    """True when the request targets the «Монолит» static site."""
    return _hostname(host) in WORLD_HOSTS
