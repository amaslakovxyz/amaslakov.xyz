#!/usr/bin/env bash
# Package build/lambda.zip for the arm64 python3.13 Lambda (infra/terraform).
set -euo pipefail
cd "$(dirname "$0")/.."

out=build/lambda
rm -rf "$out" build/lambda.zip
mkdir -p "$out"

# Runtime deps only; the local dev server stack is not needed under Lambda.
uv export --frozen --no-dev --no-hashes --no-header --no-emit-project \
  --no-emit-package uvicorn --no-emit-package uvloop --no-emit-package httptools \
  --no-emit-package watchfiles --no-emit-package websockets \
  -o build/requirements.txt -q
uv pip install -q -r build/requirements.txt --target "$out" \
  --python-platform aarch64-manylinux2014 --python-version 3.13 --only-binary :all:

cp -R src/blog "$out/blog"
cp -R content "$out/content"
find "$out" -name __pycache__ -type d -prune -exec rm -rf {} +

# Read by blog.shell.config.Settings (env_file); /var/task is the Lambda root.
cat > "$out/blog/build.env" <<ENV
BLOG_GIT_SHA=$(git rev-parse --short HEAD)
BLOG_DEPLOYED_AT=$(date -u +%Y-%m-%d)
BLOG_CONTENT_ROOT=/var/task/content
ENV

(cd "$out" && zip -qr ../lambda.zip .)
echo "built build/lambda.zip ($(du -h build/lambda.zip | cut -f1))"
