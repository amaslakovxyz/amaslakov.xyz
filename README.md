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
just test     # pytest + node world tests
just check    # ruff + mypy + terraform fmt
```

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
