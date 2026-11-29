#!/usr/bin/env bash
# Ship build/lambda.zip to the live function, purge CloudFront, smoke-test.
# Used by CI (OIDC role) and locally. Infrastructure changes are not made here.
set -euo pipefail
cd "$(dirname "$0")/.."

function_name=${FUNCTION_NAME:-amaslakov-xyz}
distribution_id=${DISTRIBUTION_ID:-$(terraform -chdir=infra/terraform output -raw distribution_id)}
export AWS_REGION=${AWS_REGION:-eu-central-1}

aws lambda update-function-code --function-name "$function_name" \
  --zip-file fileb://build/lambda.zip --query LastUpdateStatus --output text
aws lambda wait function-updated-v2 --function-name "$function_name"

invalidation=$(aws cloudfront create-invalidation --distribution-id "$distribution_id" \
  --paths '/*' --query Invalidation.Id --output text)
aws cloudfront wait invalidation-completed --distribution-id "$distribution_id" --id "$invalidation"

scripts/smoke.sh
