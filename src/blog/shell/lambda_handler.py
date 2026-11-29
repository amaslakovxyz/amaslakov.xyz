"""AWS Lambda entrypoint: Function URL events → the ASGI app via Mangum."""

from __future__ import annotations

from mangum import Mangum

from blog.shell.app import app

# No lifespan: the app keeps no startup state and Lambda freezes between calls.
handler = Mangum(app, lifespan="off")
