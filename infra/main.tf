# Infraestrutura do front do Elo.
#
# Um bundle estático: S3 + CloudFront + OAC (doc 02 §14.1). Os recursos são
# desta aplicação; os defaults vêm da capability, vendorizada da plataforma —
# bucket sem acesso público, padrão de OAC, política de cache, cabeçalhos de
# segurança e a convenção de log.
#
# O que esta composição NÃO possui, e quem possui:
#     zona publica e certificado  -> Foundation
#     deploy role e boundary      -> control plane de bootstrap
terraform {
  required_version = "~> 1.14"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Valores vêm de env/<env>.backend.hcl no init.
  backend "s3" {}
}

variable "environment" {
  description = "Environment onde este apply roda. A conta É o environment."
  type        = string
}

variable "account_id" {
  description = "Conta esperada. O guard abaixo recusa apply na conta errada."
  type        = string
}

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      managed_by  = "terraform"
      environment = var.environment
      application = "elo"
    }
  }
}

data "aws_caller_identity" "current" {}

# Precondition e não `check`: check apenas AVISA, e um aviso não impede um
# apply apontado para a conta errada.
resource "terraform_data" "account_guard" {
  input = var.account_id

  lifecycle {
    precondition {
      condition     = data.aws_caller_identity.current.account_id == var.account_id
      error_message = "Apply apontado para a conta ${data.aws_caller_identity.current.account_id}, mas os parametros sao da ${var.account_id}."
    }
  }
}

module "web" {
  # Vendorizado de pagana-plat-infra2 @ cap-static-web-v1.0.0.
  source = "./modules/static-web"

  application = "elo"
  environment = var.environment

  # Só o rótulo: o namespace vem do contrato, então esta mesma composição
  # publica elo.stg.pagana.com.br em staging e elo.pagana.com.br em prod.
  subdomain = "elo"

  # SPA com react-router: qualquer rota tem que devolver o index para o
  # roteador resolver no navegador.
  spa_fallback = true
}

output "url" {
  value = module.web.url
}

output "bucket" {
  description = "Onde o deploy materializa o bundle."
  value       = module.web.bucket
}

output "distribution_id" {
  description = "Necessario para invalidar o cache no fim do deploy."
  value       = module.web.distribution_id
}
