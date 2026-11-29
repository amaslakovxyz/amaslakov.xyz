# 2. Serverless runtime; «Монолит» served from this app

- Status: accepted
- Date: 2026-11-29
- Area: infrastructure
- Supersedes: ex-infra ADR-004 (world site deploy) for this site
- Implements: infra/terraform/, src/blog/shell/hosts.py,
  src/blog/shell/lambda_handler.py, scripts/, .github/workflows/ci-cd.yml

## Context and problem

amaslakov.xyz ran as `blog-xyz.service` on the DigitalOcean VPS
(142.93.162.168), deployed by Ansible from a self-hosted runner on the same
host. The «Монолит» static site (`world.amaslakov.xyz`) lived in ex-infra
(`hosts/vps/sites/world`) with its own Ansible role. By 2026-11-29 the VPS
accepted no connections on 22/80/443 from anywhere: both sites, and the
runner that deployed them, were down. amaslakov.com and seccura.dev already
run as Lambda + CloudFront in this account.

## Decision

- Run the app as one Lambda (python3.13, arm64, FastAPI via Mangum) behind a
  Function URL, fronted by CloudFront with an ACM certificate — the
  seccura.dev pattern. ~$0/month at this traffic.
- Move «Монолит» into this repo and serve it from the same function, chosen by
  host. A CloudFront Function copies the viewer Host into X-Forwarded-Host
  because the Function URL needs its own Host. `/static/*` is the blog's on
  every host, so the host-less CloudFront cache key cannot mix them up.
- Snapshot the art content into the repo, so CI builds without the art repo.
- Terraform here, with state in the shared S3 bucket under its own key.
  ex-infra keeps the hosted zone and released the apex/world records with
  `removed { destroy = false }`; this stack overwrites them as aliases.
- CI deploys code only, through an OIDC role limited to updating this function
  and invalidating this distribution. Infrastructure applies stay local.

## Consequences

- No host to patch; deploys no longer depend on the VPS or a self-hosted runner.
- Cold starts (~1.5 s first request) are visible on rare visits.
- The Lambda code is outside Terraform (`ignore_changes`); `terraform apply`
  never rolls code back, and CI never changes infrastructure.
- Two owners in one zone: ex-infra (zone, mail, other records) and this stack
  (apex + world). The boundary is recorded in both repos.
