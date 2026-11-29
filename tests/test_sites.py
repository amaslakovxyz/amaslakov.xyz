from blog.core.sites import SITES, is_world_host, resolve_site


def test_xyz_has_identity_fields() -> None:
    site = SITES["xyz"]
    assert site.role  # non-empty "who I am" line
    assert site.now  # non-empty "what now" line
    assert site.location is not None
    assert site.location.tz == "Asia/Tbilisi"
    assert site.links.github and site.links.email
    assert site.links.linkedin and site.links.instagram and site.links.telegram
    assert site.links.x and site.links.strava


def test_resolves_known_hosts() -> None:
    assert resolve_site("amaslakov.xyz") == "xyz"
    assert resolve_site("www.amaslakov.xyz") == "xyz"


def test_strips_port_and_case() -> None:
    assert resolve_site("AMASLAKOV.XYZ:8734") == "xyz"


def test_unknown_host_falls_back_to_xyz() -> None:
    assert resolve_site("localhost") == "xyz"


def test_world_hosts() -> None:
    assert is_world_host("world.amaslakov.xyz")
    assert is_world_host("WORLD.localhost:8734")
    assert not is_world_host("amaslakov.xyz")
    assert not is_world_host("world.amaslakov.xyz.evil.example")
