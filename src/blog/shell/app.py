"""FastAPI app for amaslakov.xyz. I/O only — logic is in core."""

from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import HTMLResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.applications import Starlette
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.routing import Mount
from starlette.templating import Jinja2Templates

from blog.core.feed import render_feed
from blog.core.models import Post, SiteConfig
from blog.core.nomad import days_since, nomad_payload, travel_stats
from blog.core.sitemap import render_sitemap
from blog.core.sites import SITES, resolve_site
from blog.shell.buildinfo import build_status
from blog.shell.config import Settings, get_settings
from blog.shell.hosts import HostDispatch
from blog.shell.loader import load_posts
from blog.shell.nomad_loader import load_nomad

_WEB = Path(__file__).resolve().parent.parent / "web"
_templates = Jinja2Templates(directory=str(_WEB / "templates"))
_WORLD = _WEB / "world"
# HEAD alongside GET: CDNs and uptime probes use it; FastAPI routes omit it.
_READ = ["GET", "HEAD"]


def _site_for(request: Request) -> SiteConfig:
    settings: Settings = request.app.state.settings
    site_id = settings.dev_site or resolve_site(request.headers.get("host", ""))
    return SITES[site_id]


def _load(request: Request, site: SiteConfig) -> tuple[Post, ...]:
    return load_posts(request.app.state.settings.content_root, site)


def _nomad_context(
    request: Request, site: SiteConfig, posts: tuple[Post, ...] | None = None
) -> dict[str, Any]:
    """Template context for the nomad widgets (now chip, lairs, travel, hello)."""
    nomad = load_nomad(request.app.state.settings.content_root, site)
    posts = _load(request, site) if posts is None else posts
    return {
        "nomad": nomad,
        "nomad_json": nomad_payload(nomad),
        "stats": travel_stats(nomad.trips),
        "essay_count": len(posts),
        "essay_slugs": {p.meta.slug for p in posts},
        "now_age": days_since(nomad.now.updated, today=date.today()) if nomad.now else None,
    }


def _filter_tag(posts: tuple[Post, ...], tag: str | None) -> tuple[Post, ...]:
    if not tag:
        return posts
    return tuple(p for p in posts if tag in p.meta.tags)


def create_app() -> FastAPI:
    app = FastAPI(title="amaslakov.xyz", docs_url=None, redoc_url=None)
    app.state.settings = get_settings()
    _templates.env.globals["build"] = build_status(app.state.settings)
    app.mount("/static", StaticFiles(directory=str(_WEB / "static")), name="static")

    @app.api_route("/", methods=_READ, response_class=HTMLResponse)
    def index(request: Request) -> Response:
        site = _site_for(request)
        posts = _load(request, site)
        ctx = {"site": site, "posts": posts[:5], **_nomad_context(request, site, posts)}
        return _templates.TemplateResponse(request, f"{site.site_id}/index.html", ctx)

    # Declared before "/{collection}" so these paths are not read as a collection.
    @app.api_route("/travel", methods=_READ, response_class=HTMLResponse)
    def travel(request: Request) -> Response:
        site = _site_for(request)
        ctx = {"site": site, **_nomad_context(request, site)}
        return _templates.TemplateResponse(request, f"{site.site_id}/travel.html", ctx)

    @app.api_route("/hello", methods=_READ, response_class=HTMLResponse)
    def hello(request: Request) -> Response:
        site = _site_for(request)
        ctx = {"site": site, **_nomad_context(request, site)}
        return _templates.TemplateResponse(request, f"{site.site_id}/hello.html", ctx)

    @app.api_route("/feed.xml", methods=_READ)
    def feed(request: Request) -> Response:
        site = _site_for(request)
        xml = render_feed(site, _load(request, site))
        return Response(content=xml, media_type="application/rss+xml")

    @app.api_route("/robots.txt", methods=_READ, response_class=PlainTextResponse)
    def robots(request: Request) -> Response:
        site = _site_for(request)
        body = f"User-agent: *\nAllow: /\nSitemap: {site.base_url}/sitemap.xml\n"
        return PlainTextResponse(body)

    @app.api_route("/sitemap.xml", methods=_READ)
    def sitemap(request: Request) -> Response:
        site = _site_for(request)
        xml = render_sitemap(site, _load(request, site))
        return Response(content=xml, media_type="application/xml")

    @app.api_route("/{collection}", methods=_READ, response_class=HTMLResponse)
    def listing(request: Request, collection: str, tag: str | None = None) -> Response:
        site = _site_for(request)
        if collection != site.collection:
            raise HTTPException(status_code=404)
        all_posts = _load(request, site)
        tags = sorted({t for post in all_posts for t in post.meta.tags})
        posts = _filter_tag(all_posts, tag)
        # HTMX tag filter returns just the list fragment; a normal nav returns the page.
        template = "shared/_items.html" if "hx-request" in request.headers else "shared/list.html"
        return _templates.TemplateResponse(
            request,
            template,
            {"site": site, "posts": posts, "active_tag": tag, "tags": tags},
        )

    @app.api_route("/{collection}/{slug}", methods=_READ, response_class=HTMLResponse)
    def detail(request: Request, collection: str, slug: str) -> Response:
        site = _site_for(request)
        if collection != site.collection:
            raise HTTPException(status_code=404)
        for post in _load(request, site):
            if post.meta.slug == slug:
                return _templates.TemplateResponse(
                    request, "shared/post.html", {"site": site, "post": post}
                )
        raise HTTPException(status_code=404)

    @app.exception_handler(StarletteHTTPException)
    async def on_http_error(request: Request, exc: StarletteHTTPException) -> Response:
        if exc.status_code == 404:
            site = _site_for(request)
            return _templates.TemplateResponse(
                request, "shared/404.html", {"site": site}, status_code=404
            )
        # Re-raising here would turn every 405/4xx into a 500.
        return await http_exception_handler(request, exc)

    return app


def create_asgi() -> HostDispatch:
    """Blog + «Монолит» behind one entrypoint, chosen per request host."""
    # Mounted in an app so a missing file is a 404 response, not a raised error.
    world = Starlette(routes=[Mount("/", StaticFiles(directory=str(_WORLD), html=True))])
    return HostDispatch(blog=create_app(), world=world)


app = create_asgi()
