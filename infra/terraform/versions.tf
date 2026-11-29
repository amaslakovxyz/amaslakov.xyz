terraform {
  required_version = ">= 1.7"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Shared state bucket and lock table, bootstrapped by ex-infra
  # (infra/terraform/aws/README.md). This stack has its own key.
  backend "s3" {
    bucket         = "amaslakov-tfstate-025772230981"
    key            = "amaslakov-xyz/terraform.tfstate"
    region         = "eu-central-1"
    dynamodb_table = "terraform-locks"
    encrypt        = true
  }
}

provider "aws" {
  region = "eu-central-1"
}

# CloudFront certificates must live in us-east-1.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
}
