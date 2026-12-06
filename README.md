# amaslakov.xyz

Standalone FastAPI + HTMX service for Anton Maslakov's essays and experiments,
plus the «Монолит» static showcase at `world.amaslakov.xyz`.

One ASGI app serves both hosts (`src/blog/shell/hosts.py`):

- `amaslakov.xyz` (and unknown hosts) → the blog. Content is Markdown + YAML
  frontmatter under `content/xyz/`, with no database or mutable state.
- `world.amaslakov.xyz` → static files from `src/blog/web/world/`. Its
  `content/` (characters + artwork) is a snapshot of the creative repo
  `~/workspace/art`; refresh it with `just world-sync-content` and commit.
  `/static/*` belongs to the blog on every host.

## Local dev

```sh
just install
just vendor-htmx
just dev      # blog: http://localhost:8734, world: http://world.localhost:8734
just test     # pytest + node world and fx tests
just check    # ruff + mypy + terraform fmt
```

## Blog visual effects

Each blog page has a GPU background in `src/blog/web/static/fx/`:

- `scene.js` uses Three.js `WebGPURenderer` (WebGL2 fallback), TSL node materials,
  GPU compute particles, and bloom + film grain. Templates select a preset with
  `{% block fx %}`: `hero` (home), `ambient` (default), `void` (404).
- `fx-core.js` holds the pure decisions (off, static frame, preset, particle
  budget). `?fx=off`, Save-Data, and no GPU backend turn the scene off;
  `prefers-reduced-motion` gives one static frame. `?fx=webgl` forces WebGL2.
- `motion.js` and `xyz.css` add the text scramble, holo avatar tilt, magnetic
  button, view transitions, scroll reveal, and the reading progress bar.

Three.js is vendored (no npm, no bundler). To change the version, edit `THREE`
in the `justfile` and the importmap in `templates/shared/base.html`, then run
`just vendor-three` and commit `static/vendor/three-<version>/`. The recipe deletes
the old version directory.

## Runtime (AWS, eu-central-1)

```
amaslakov.xyz, world.amaslakov.xyz
  → Route53 alias → CloudFront (ACM us-east-1, caches /static/*)
      viewer-request function: Host → X-Forwarded-Host
  → Lambda Function URL → Lambda python3.13 arm64 (FastAPI via Mangum)
```

All IaC is in `infra/terraform/` (state: `s3://amaslakov-tfstate-025772230981/amaslakov-xyz/`).
The hosted zone belongs to `ex-infra`; this stack owns only the apex and
`world` A/AAAA records, the certificate validation records, and its own resources.
Lambda errors alarm to the account-wide `ops-alerts` topic.

## Deploy

- **Code**: every push to `main` runs CI, then the `deploy` job assumes the
  OIDC role `amaslakov-xyz-deploy` (code update + CDN invalidation for this
  function/distribution only), ships `build/lambda.zip`, and smoke-tests both
  hosts. By hand: `just deploy`.
- **Infrastructure**: local and human-gated, never from CI:
  `just infra-plan`, then `just infra-apply`.

```sh
just smoke    # public checks of both hosts
just logs     # tail the Lambda log
```

Build info (git sha, deploy date) is written to `blog/build.env` inside the
package by `scripts/build-lambda.sh`.
