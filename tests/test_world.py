"""Host dispatch: world.amaslakov.xyz serves the «Монолит» static site."""

from fastapi.testclient import TestClient

from blog.shell.app import app

client = TestClient(app)
WORLD = {"host": "world.amaslakov.xyz"}


def test_world_host_serves_monolith_index() -> None:
    r = client.get("/", headers=WORLD)
    assert r.status_code == 200
    assert 'src="app.js"' in r.text


def test_world_host_serves_assets_and_content() -> None:
    assert client.get("/app.js", headers=WORLD).status_code == 200
    r = client.get("/content/characters.json", headers=WORLD)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/json")


def test_world_unknown_path_is_404() -> None:
    assert client.get("/nope.html", headers=WORLD).status_code == 404


def test_forwarded_host_selects_world() -> None:
    # Behind CloudFront the Host is the Lambda Function URL; the viewer host
    # arrives in X-Forwarded-Host.
    headers = {
        "host": "abc.lambda-url.eu-central-1.on.aws",
        "x-forwarded-host": "world.amaslakov.xyz",
    }
    r = client.get("/", headers=headers)
    assert 'src="app.js"' in r.text


def test_forwarded_host_selects_blog() -> None:
    headers = {"host": "abc.lambda-url.eu-central-1.on.aws", "x-forwarded-host": "amaslakov.xyz"}
    r = client.get("/essays/on-beginnings", headers=headers)
    assert r.status_code == 200
    assert "Every system starts empty" in r.text


def test_static_prefix_is_blog_on_every_host() -> None:
    # CloudFront caches /static/* without the host in the cache key, so both
    # hosts must return the same bytes for it.
    world = client.get("/static/base.css", headers=WORLD)
    blog = client.get("/static/base.css", headers={"host": "amaslakov.xyz"})
    assert world.status_code == blog.status_code == 200
    assert world.content == blog.content


def test_blog_host_does_not_expose_world() -> None:
    assert client.get("/app.js", headers={"host": "amaslakov.xyz"}).status_code == 404
