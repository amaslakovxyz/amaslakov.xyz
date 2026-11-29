output "function_name" {
  value = aws_lambda_function.site.function_name
}

output "function_url" {
  value = aws_lambda_function_url.site.function_url
}

output "distribution_id" {
  value = aws_cloudfront_distribution.site.id
}

output "cloudfront_domain" {
  value = aws_cloudfront_distribution.site.domain_name
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}
