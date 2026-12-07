import json
import re
import shutil
from pathlib import Path

from fastapi.testclient import TestClient

from blog.shell.app import create_app

client = TestClient(create_app())
XYZ = {"host": "amaslakov.xyz"}


def test_host_routing_picks_xyz() -> None:
    r = client.get("/", headers=XYZ)
    assert r.status_code == 200
    assert "amaslakov.xyz" in r.text


def test_com_host_does_not_select_com_site() -> None:
    r = client.get("/essays/on-beginnings", headers={"host": "amaslakov.com"})
    assert r.status_code == 200
    assert "Every system starts empty" in r.text


def test_unknown_host_defaults_to_xyz() -> None:
    r = client.get("/", headers={"host": "localhost"})
    assert r.status_code == 200
    assert "amaslakov.xyz" in r.text


def test_blog_collection_is_404() -> None:
    assert client.get("/blog", headers=XYZ).status_code == 404


def test_essays_detail_renders() -> None:
    r = client.get("/essays/on-beginnings", headers=XYZ)
    assert r.status_code == 200


def test_missing_post_is_404() -> None:
    assert client.get("/essays/nope", headers=XYZ).status_code == 404


def test_robots_and_sitemap() -> None:
    robots = client.get("/robots.txt", headers=XYZ)
    assert robots.status_code == 200
    assert "text/plain" in robots.headers["content-type"]
    assert "Sitemap: https://amaslakov.xyz/sitemap.xml" in robots.text
    sm = client.get("/sitemap.xml", headers=XYZ)
    assert sm.status_code == 200
    assert "application/xml" in sm.headers["content-type"]
    assert "/essays/on-beginnings" in sm.text


def test_404_is_styled_html() -> None:
    r = client.get("/essays/nope", headers=XYZ)
    assert r.status_code == 404
    assert "text/html" in r.headers["content-type"]
    assert "404" in r.text
    assert "amaslakov.xyz" in r.text  # site chrome present


def test_head_has_og_and_canonical() -> None:
    r = client.get("/", headers=XYZ)
    assert 'property="og:title"' in r.text
    assert 'name="twitter:card"' in r.text
    assert '<link rel="canonical"' in r.text
    assert 'rel="icon"' in r.text


def test_favicon_served() -> None:
    assert client.get("/static/favicon.svg").status_code == 200


def test_home_renders_hero() -> None:
    r = client.get("/", headers=XYZ)
    assert r.status_code == 200
    assert "whoami" in r.text
    assert "Anton Maslakov" in r.text
    assert "Asia/Tbilisi" in r.text  # tz handed to the live clock
    assert "anton-pixel.png" in r.text  # pixel-art avatar
    assert "t.me/amaslakovxyz" in r.text  # telegram social link
    assert "x.com/amaslak0v" in r.text  # X social link
    assert "strava.com/athletes" in r.text  # strava social link
    assert ">rss<" not in r.text  # rss not surfaced yet
    assert ">location<" in r.text  # loc row renamed to "location"
    assert "cat about.md" not in r.text  # about hidden while empty
    assert "FDE / DevSecOps" not in r.text  # role/now moved off xyz (→ com)


def test_home_has_booking_button() -> None:
    r = client.get("/", headers=XYZ)
    assert "book-btn" in r.text  # booking button rendered (booking_url set)
    assert "cal.com/anton-maslakov" in r.text
    assert "travelmap" not in r.text  # map removed


def test_feed_served() -> None:
    r = client.get("/feed.xml", headers=XYZ)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/rss+xml")


def test_cv_is_404() -> None:
    assert client.get("/cv", headers=XYZ).status_code == 404


def test_head_requests_succeed() -> None:
    # CDNs and uptime checks probe with HEAD; FastAPI routes are GET-only by default.
    for path in ("/", "/essays", "/essays/on-beginnings", "/feed.xml"):
        assert client.head(path, headers=XYZ).status_code == 200, path


def test_wrong_method_is_405_not_500() -> None:
    r = TestClient(create_app(), raise_server_exceptions=False).post("/", headers=XYZ)
    assert r.status_code == 405


def test_fx_modules_resolve() -> None:
    # A broken importmap path or a missing vendored sibling silently means no 3D in production.
    text = client.get("/", headers=XYZ).text
    m = re.search(r'<script type="importmap">(.*?)</script>', text, re.S)
    assert m, "importmap missing"
    imports: dict[str, str] = json.loads(m.group(1))["imports"]
    addons = imports["three/addons/"]
    # three.webgpu.js imports ./three.core.js, which the importmap does not name.
    build_dir = imports["three/webgpu"].rsplit("/", 1)[0]
    urls = [u for u in imports.values() if not u.endswith("/")]
    urls += re.findall(r'src="(/static/fx/[^"]+)"', text)
    urls += [
        f"{addons}tsl/display/BloomNode.js",
        f"{addons}tsl/display/FilmNode.js",
        f"{build_dir}/three.core.js",
    ]
    assert len(urls) >= 8
    for url in urls:
        r = client.get(url)
        assert r.status_code == 200, url
        assert "javascript" in r.headers["content-type"], url


def _nomad_json(text: str) -> dict[str, object]:
    m = re.search(r'<script type="application/json" id="nomad-data">(.*?)</script>', text, re.S)
    assert m, "nomad data block missing"
    data: dict[str, object] = json.loads(m.group(1))
    return data


def test_home_has_now_chip_and_travel_teaser() -> None:
    r = client.get("/", headers=XYZ)
    assert 'class="now-chip"' in r.text
    assert "shipping amaslakov.xyz" in r.text  # now.yaml "doing"
    assert "updated" in r.text  # freshness is visible (stale "now" = dead site)
    assert 'href="/travel"' in r.text
    assert 'class="lair-card"' not in r.text  # lairs live on /travel
    assert "~ ls" not in r.text  # plain section headings, no shell prompts


def test_home_hides_essays_hello_and_about() -> None:
    r = client.get("/", headers=XYZ)
    assert 'href="/essays"' not in r.text
    assert 'href="/hello"' not in r.text
    assert "coming soon" not in r.text


def test_travel_page_renders_widgets() -> None:
    r = client.get("/travel", headers=XYZ)
    assert r.status_code == 200
    assert r.text.count('class="lair-card"') >= 3
    assert 'id="globe"' in r.text
    assert 'class="stamps"' in r.text
    assert 'class="bpass"' not in r.text  # boarding passes removed
    assert "~ ls" not in r.text
    assert "sample data" in r.text  # sample files are flagged on the page
    data = _nomad_json(r.text)
    trips = data["trips"]
    assert isinstance(trips, list) and trips
    assert {"from", "to", "date"} <= set(trips[0])
    assert "/static/nomad/land.js" in r.text


def test_hello_page_renders_guestbook_and_distance() -> None:
    r = client.get("/hello", headers=XYZ)
    assert r.status_code == 200
    assert 'id="distance"' in r.text
    assert "Leave a note" in r.text
    data = _nomad_json(r.text)
    assert data["now"] and data["now"]["tz"] == "Asia/Tbilisi"  # type: ignore[index]


def test_nomad_pages_load_no_external_scripts() -> None:
    for path in ("/", "/travel", "/hello"):
        text = client.get(path, headers=XYZ).text
        assert not re.search(r'<script[^>]+src="https?://', text), path
        for src in re.findall(r'src="(/static/nomad/[^"]+)"', text):
            assert client.get(src).status_code == 200, src


def test_nomad_pages_answer_head() -> None:
    for path in ("/travel", "/hello"):
        assert client.head(path, headers=XYZ).status_code == 200, path


def test_stamp_links_to_its_essay(tmp_path: Path) -> None:
    content = tmp_path / "content"
    shutil.copytree(Path(__file__).resolve().parents[1] / "content", content)
    trips = content / "xyz" / "data" / "trips.yaml"
    trips.write_text(
        trips.read_text(encoding="utf-8").replace(
            'title: "Bali, after the hype"}', 'title: "Bali, after the hype", essay: on-beginnings}'
        ),
        encoding="utf-8",
    )
    app = create_app()
    app.state.settings.content_root = content
    text = TestClient(app).get("/travel", headers=XYZ).text
    assert 'href="/essays/on-beginnings"' in text
