default:
    @just --list

install:
    uv sync

# Blog at http://localhost:8734, «Монолит» at http://world.localhost:8734
dev:
    uv run uvicorn blog.shell.app:app --reload --port 8734

run:
    uv run uvicorn blog.shell.app:app --host 127.0.0.1 --port 8734

test:
    uv run pytest -q
    node tests/world/cursor.test.js
    node tests/fx/fx-core.test.js

check:
    uv run ruff check .
    uv run mypy
    terraform -chdir=infra/terraform fmt -check -recursive

vendor-htmx:
    curl -fsSL https://unpkg.com/htmx.org@2.0.3/dist/htmx.min.js \
        -o src/blog/web/static/htmx.min.js

THREE := "0.187.0"

# Vendor Three.js (WebGPU build + TSL + two post FX addons). Bump THREE here AND the importmap in templates/shared/base.html.
# Upstream ships only unminified builds; jsDelivr's `.min.js` is its own Terser output of the same file.
# Saved under the upstream names because the builds import each other as ./three.core.js and ./three.tsl.js.
# The jsDelivr source-map comment points to /sm/… on our host, so it is removed.
vendor-three:
    rm -rf src/blog/web/static/vendor/three-*
    mkdir -p src/blog/web/static/vendor/three-{{THREE}}/addons/tsl/display
    for f in core tsl webgpu; do out=src/blog/web/static/vendor/three-{{THREE}}/three.$f.js; curl -fsSL https://cdn.jsdelivr.net/npm/three@{{THREE}}/build/three.$f.min.js -o $out && sed -i.bak '/^\/\/# sourceMappingURL=/d' $out && rm $out.bak || exit 1; done
    for f in BloomNode FilmNode; do curl -fsSL https://cdn.jsdelivr.net/npm/three@{{THREE}}/examples/jsm/tsl/display/$f.js -o src/blog/web/static/vendor/three-{{THREE}}/addons/tsl/display/$f.js; done
    curl -fsSL https://cdn.jsdelivr.net/npm/three@{{THREE}}/LICENSE -o src/blog/web/static/vendor/three-{{THREE}}/LICENSE

# Regenerate the travel-globe land dots (Natural Earth 110m via world-atlas, public domain / ISC).
vendor-land:
    curl -fsSL https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json -o build/land-110m.json
    python3 scripts/gen-land-dots.py build/land-110m.json > src/blog/web/static/nomad/land.js

ART_REPO := env_var_or_default("ART_REPO", env_var("HOME") + "/workspace/art")

# Refresh the «Монолит» content snapshot from the art repo (then commit it)
world-sync-content:
    rm -rf src/blog/web/world/content
    mkdir -p src/blog/web/world/content
    cp {{ART_REPO}}/content/characters.json src/blog/web/world/content/
    cp -R {{ART_REPO}}/content/img src/blog/web/world/content/img
    git -C {{ART_REPO}} rev-parse --short HEAD > src/blog/web/world/content/SOURCE

# Package build/lambda.zip (arm64, python3.13)
build-lambda:
    scripts/build-lambda.sh

infra-init:
    terraform -chdir=infra/terraform init

infra-plan: build-lambda
    terraform -chdir=infra/terraform plan

# Infrastructure changes — local and human-gated; CI never applies.
infra-apply: build-lambda
    terraform -chdir=infra/terraform apply

# Ship code by hand (CI does this on every push to main)
deploy: test build-lambda
    scripts/deploy.sh

smoke:
    scripts/smoke.sh

logs:
    aws logs tail /aws/lambda/amaslakov-xyz --region eu-central-1 --follow
