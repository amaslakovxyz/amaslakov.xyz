"""ASGI host dispatch: one process serves the blog and the «Монолит» site.

Behind CloudFront the request ``Host`` is the Lambda Function URL, so a
CloudFront Function copies the viewer host into ``X-Forwarded-Host``
(infra/terraform/main.tf). Trusting it is safe: it only selects which of two
public sites renders.
"""

from __future__ import annotations

from starlette.types import ASGIApp, Receive, Scope, Send

from blog.core.sites import is_world_host

# CloudFront caches /static/* without the host in the cache key, so this prefix
# always belongs to the blog, whatever the host.
_SHARED_PREFIX = "/static/"


def _header(scope: Scope, name: bytes) -> str | None:
    for key, value in scope["headers"]:
        if key == name:
            return str(value.decode("latin-1"))
    return None


class HostDispatch:
    def __init__(self, blog: ASGIApp, world: ASGIApp) -> None:
        self.blog = blog
        self.world = world

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.blog(scope, receive, send)
            return
        forwarded = _header(scope, b"x-forwarded-host")
        if forwarded:
            # Downstream (templates, Starlette URL building) sees the viewer host.
            headers = [(k, v) for k, v in scope["headers"] if k != b"host"]
            headers.append((b"host", forwarded.encode("latin-1")))
            scope = {**scope, "headers": headers}
        host = forwarded or _header(scope, b"host") or ""
        if is_world_host(host) and not scope["path"].startswith(_SHARED_PREFIX):
            await self.world(scope, receive, send)
        else:
            await self.blog(scope, receive, send)
