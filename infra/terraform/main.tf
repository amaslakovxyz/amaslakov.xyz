# amaslakov.xyz + world.amaslakov.xyz — serverless.
#
# One Lambda (FastAPI via Mangum) behind a public Function URL serves both
# hosts; the app dispatches on the viewer host (src/blog/shell/hosts.py).
# CloudFront terminates TLS and caches /static/*. The hosted zone belongs to
# ex-infra (terraform/aws/route53.tf) and is only referenced here; the apex and
# world records are owned by this stack.
#
# Code ownership: Terraform creates the function from build/lambda.zip once;
# afterwards CI ships code with `aws lambda update-function-code`
# (scripts/deploy.sh), so the code attributes are ignored here.

locals {
  name        = "amaslakov-xyz"
  domain      = "amaslakov.xyz"
  world       = "world.amaslakov.xyz"
  hosts       = [local.domain, local.world]
  lambda_zip  = "${path.module}/../../build/lambda.zip"
  github_repo = "amaslakovxyz/amaslakov.xyz"
  # GET repos/amaslakovxyz/amaslakov.xyz/actions/oidc/customization/sub
  github_repo_immutable = "amaslakovxyz@29117334/amaslakov.xyz@1413061426"
}

data "aws_caller_identity" "current" {}

data "aws_route53_zone" "xyz" {
  name = "${local.domain}."
}

# ── Lambda ────────────────────────────────────────────────────────────────────

resource "aws_iam_role" "lambda" {
  name = "${local.name}-lambda"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "lambda_logs" {
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${local.name}"
  retention_in_days = 30
}

resource "aws_lambda_function" "site" {
  function_name = local.name
  role          = aws_iam_role.lambda.arn
  runtime       = "python3.13"
  architectures = ["arm64"]
  handler       = "blog.shell.lambda_handler.handler"
  filename      = local.lambda_zip
  memory_size   = 512
  timeout       = 10

  depends_on = [aws_cloudwatch_log_group.lambda]

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }
}

resource "aws_lambda_function_url" "site" {
  function_name      = aws_lambda_function.site.function_name
  authorization_type = "NONE"
}

resource "aws_lambda_permission" "public_url" {
  statement_id           = "AllowPublicFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.site.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

# Since late 2025 a public Function URL also needs lambda:InvokeFunction
# granted together with the URL permission.
resource "aws_lambda_permission" "public_invoke" {
  statement_id             = "AllowPublicInvokeViaUrl"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.site.function_name
  principal                = "*"
  invoked_via_function_url = true
}

# Crashes page the account-wide ops-alerts topic (ex-infra alerting.tf).
data "aws_sns_topic" "ops_alerts" {
  name = "ops-alerts"
}

resource "aws_cloudwatch_metric_alarm" "errors" {
  alarm_name          = "${local.name}-errors"
  alarm_description   = "amaslakov.xyz Lambda raised errors; check /aws/lambda/${local.name}."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = aws_lambda_function.site.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [data.aws_sns_topic.ops_alerts.arn]
}

# ── Certificate ───────────────────────────────────────────────────────────────

resource "aws_acm_certificate" "site" {
  provider                  = aws.us_east_1
  domain_name               = local.domain
  subject_alternative_names = [local.world]
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "cert_validation" {
  for_each = {
    for dvo in aws_acm_certificate.site.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  }

  zone_id = data.aws_route53_zone.xyz.zone_id
  name    = each.value.name
  type    = each.value.type
  records = [each.value.record]
  ttl     = 300
  # ACM validation names are stable per account+domain; one may already exist.
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "site" {
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.site.arn
  validation_record_fqdns = [for r in aws_route53_record.cert_validation : r.fqdn]
}

# ── CloudFront ────────────────────────────────────────────────────────────────

# The Function URL rejects a foreign Host, so the origin request drops it; the
# viewer host travels in X-Forwarded-Host instead, set here at the edge.
resource "aws_cloudfront_function" "forward_host" {
  name    = "${local.name}-forward-host"
  runtime = "cloudfront-js-2.0"
  comment = "Copy the viewer Host into X-Forwarded-Host for host dispatch"
  publish = true
  code    = <<-JS
    function handler(event) {
      var request = event.request;
      request.headers['x-forwarded-host'] = { value: request.headers.host.value };
      return request;
    }
  JS
}

# Managed policy ids: CachingOptimized, CachingDisabled, AllViewerExceptHostHeader.
locals {
  cache_optimized   = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  cache_disabled    = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
  fwd_all_but_host  = "b689b0a8-53d0-40ab-baf2-68738e2966ac"
  lambda_url_domain = replace(replace(aws_lambda_function_url.site.function_url, "https://", ""), "/", "")
}

resource "aws_cloudfront_distribution" "site" {
  enabled         = true
  is_ipv6_enabled = true
  aliases         = local.hosts
  price_class     = "PriceClass_100"
  comment         = "amaslakov.xyz + world.amaslakov.xyz"

  origin {
    origin_id   = "lambda"
    domain_name = local.lambda_url_domain
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id         = "lambda"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = local.cache_disabled
    origin_request_policy_id = local.fwd_all_but_host
    compress                 = true

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.forward_host.arn
    }
  }

  # The cache key has no host: /static/* is identical on both hosts by
  # construction (hosts.py routes it to the blog everywhere).
  ordered_cache_behavior {
    path_pattern             = "/static/*"
    target_origin_id         = "lambda"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = local.cache_optimized
    origin_request_policy_id = local.fwd_all_but_host
    compress                 = true

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.forward_host.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.site.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

# ── DNS ───────────────────────────────────────────────────────────────────────

# allow_overwrite: the apex and world A records pre-exist (they pointed at the
# retired VPS and were released from ex-infra state with `removed` blocks);
# Route53 UPSERT turns them into aliases in place.
resource "aws_route53_record" "site" {
  for_each = {
    for pair in setproduct(local.hosts, ["A", "AAAA"]) : "${pair[0]}/${pair[1]}" => {
      name = pair[0]
      type = pair[1]
    }
  }

  zone_id         = data.aws_route53_zone.xyz.zone_id
  name            = each.value.name
  type            = each.value.type
  allow_overwrite = true

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = aws_cloudfront_distribution.site.hosted_zone_id
    evaluate_target_health = false
  }
}
