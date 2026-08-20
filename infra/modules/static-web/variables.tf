variable "application" {
  type = string
}

variable "environment" {
  type = string
  validation {
    condition     = contains(["staging", "prod"], var.environment)
    error_message = "environment deve ser staging ou prod."
  }
}

variable "subdomain" {
  description = "O rótulo à esquerda do namespace do environment. Só o rótulo — o namespace vem do contrato, então a mesma composição publica nos dois environments."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?$", var.subdomain))
    error_message = "subdomain deve ser um rotulo DNS: minusculas, digitos e hifen, sem ponto."
  }
}

variable "spa_fallback" {
  description = <<-EOT
    Devolve `index.html` com 200 para 403 e 404, para o roteador do front
    resolver a rota no navegador.

    Ligado por padrão porque é o comportamento de qualquer SPA, e desligado
    silenciosamente é o bug mais comum do par CloudFront+S3: dar F5 numa rota
    interna devolve 403. Um site de páginas reais (onde 404 deve ser 404)
    desliga explicitamente.
  EOT
  type        = bool
  default     = true
}

variable "web_acl_arn" {
  description = <<-EOT
    WAF da distribuição (doc 02 §14.1, "WAF integration point"). Nulo = sem WAF.

    Não herda o baseline do ALB de propósito: aquele é de escopo REGIONAL, e
    CloudFront exige ACL de escopo CLOUDFRONT criado em us-east-1. Herdar
    automaticamente falharia no apply com uma mensagem que não explica isso.
  EOT
  type        = string
  default     = null
}

variable "external_hostname" {
  description = <<-EOT
    Hostname FQDN fora do namespace deste environment. Nulo = a distribuição
    responde em `<subdomain>.<zona do environment>`, que é o caso normal.

    Quando presente, ele SUBSTITUI o hostname do environment, não se soma a
    ele: CloudFront aceita um único `viewer_certificate` e ele precisa cobrir
    todos os aliases — o wildcard do environment não cobre um domínio de fora,
    então os dois nomes na mesma distribuição não têm certificado possível.

    O registro de DNS também não é escrito: a zona-pai vive noutro provedor.
    O `hostname` de saída continua dizendo a verdade sobre onde a distribuição
    responde, e é isso que o deploy usa.
  EOT
  type        = string
  default     = null

  validation {
    condition     = var.external_hostname == null || can(regex("^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$", var.external_hostname))
    error_message = "external_hostname deve ser um FQDN em minusculas, sem esquema e sem barra final."
  }
}
