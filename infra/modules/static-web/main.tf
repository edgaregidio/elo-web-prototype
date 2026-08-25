# Static Web Capability (doc 02 §14.1).
#
# A APLICAÇÃO possui bucket, distribuição, OAC e registro de DNS. A Platform
# provê os defaults que não deveriam ser reinventados por front: bucket sem
# acesso público, o padrão de OAC, política de cache, cabeçalhos de segurança
# e convenção de log. Um front que montasse isso sozinho erraria em algum dos
# cinco — e o erro típico é bucket público "só para funcionar".

data "aws_ssm_parameter" "public_zone_id" {
  name = "/platform/${var.environment}/dns/public-zone-id"
}

data "aws_ssm_parameter" "public_zone_name" {
  name = "/platform/${var.environment}/dns/public-zone-name"
}

# O MESMO certificado do ALB. CloudFront exige certificado em us-east-1, e a
# conta roda em us-east-1 — então não há segunda emissão. Se a região mudar
# um dia, aqui é onde a duplicata vai precisar entrar.
data "aws_ssm_parameter" "certificate_arn" {
  name = "/platform/${var.environment}/certificates/public-arn"
}

# O baseline do CDN. Lido SEMPRE, e nao so quando var.web_acl_arn e nulo: um
# data source condicional obrigaria a aplicacao a saber que a Platform publica
# isto, que e exatamente o conhecimento que a capability existe para guardar.
#
# Se o parametro nao existir, o apply FALHA — e e o que se quer. Distribuicao
# publica sem WAF foi o estado que vigorou por engano ate 2026-08-20; que ele
# volte a acontecer deve custar uma mudanca deliberada, nao um silencio.
data "aws_ssm_parameter" "cdn_web_acl_arn" {
  name = "/platform/${var.environment}/waf/cdn-acl-arn"
}

# O certificado do hostname externo, quando houver. `count` e nao `for_each`:
# e no maximo um, e o data source so pode ser resolvido se o parametro existir.
data "aws_ssm_parameter" "external_certificate_arn" {
  count = var.external_hostname == null ? 0 : 1

  name = "/platform/${var.environment}/certificates/external/${var.external_hostname}/arn"
}

locals {
  name      = "${var.application}-${var.environment}"
  zone_name = trimsuffix(nonsensitive(data.aws_ssm_parameter.public_zone_name.value), ".")

  # O hostname do environment continua existindo como conceito, mas so vira o
  # hostname efetivo quando nao ha externo.
  zone_hostname = "${var.subdomain}.${local.zone_name}"
  hostname      = coalesce(var.external_hostname, local.zone_hostname)

  in_own_zone = var.external_hostname == null

  # UM certificado, porque CloudFront so aceita um — e ele tem de cobrir todos
  # os aliases. E por isso que o hostname externo SUBSTITUI o do environment
  # em vez de somar-se a ele.
  certificate_arn = local.in_own_zone ? nonsensitive(data.aws_ssm_parameter.certificate_arn.value) : nonsensitive(data.aws_ssm_parameter.external_certificate_arn[0].value)

  # O ACL dedicado, se a aplicacao declarou um; senao o baseline do CDN.
  web_acl_arn = coalesce(var.web_acl_arn, nonsensitive(data.aws_ssm_parameter.cdn_web_acl_arn.value))

  bucket = "${local.name}-web"
}

resource "aws_s3_bucket" "this" {
  bucket = local.bucket

  tags = { Name = local.bucket }
}

# Os quatro bloqueios, e não três: `ignore_public_acls` e
# `restrict_public_buckets` cobrem o que já existe, os outros dois recusam o
# que vier depois. Ligar só os de escrita deixa uma ACL antiga valendo.
resource "aws_s3_bucket_public_access_block" "this" {
  bucket = aws_s3_bucket.this.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "this" {
  bucket = aws_s3_bucket.this.id

  # Versionamento porque o bundle é imutável por chave, mas um deploy errado
  # sobrescreve `index.html`. Com versão, o rollback é restaurar; sem, é
  # rebuildar e torcer para o commit antigo ainda buildar igual.
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  bucket = aws_s3_bucket.this.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# OAC, e não a Origin Access Identity legada: OAI não assina requisição com
# SigV4 e não funciona com bucket cifrado por KMS — é um caminho que só
# parece equivalente até o dia em que a criptografia muda.
resource "aws_cloudfront_origin_access_control" "this" {
  name                              = local.name
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# O bucket confia na DISTRIBUIÇÃO, não no serviço CloudFront inteiro. Sem a
# condition de ARN, qualquer distribuição de qualquer conta da AWS poderia
# ler este bucket — é o furo clássico do padrão de OAC copiado pela metade.
data "aws_iam_policy_document" "bucket" {
  statement {
    sid       = "SomenteEstaDistribuicao"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.this.arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.this.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "this" {
  bucket = aws_s3_bucket.this.id
  policy = data.aws_iam_policy_document.bucket.json
}

# Cabeçalhos de segurança como política gerenciada, e não escritos no HTML: o
# front não deveria precisar lembrar deles, e um `<meta>` não substitui
# header em resposta 304.
resource "aws_cloudfront_response_headers_policy" "this" {
  name = "${local.name}-security"

  security_headers_config {
    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "DENY"
      override     = true
    }

    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }

    xss_protection {
      protection = true
      mode_block = true
      override   = true
    }
  }
}

resource "aws_cloudfront_distribution" "this" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = local.name
  default_root_object = "index.html"
  aliases             = [local.hostname]

  # Só América do Sul, Estados Unidos e Europa. PriceClass_All acrescenta
  # pontos de presença na Ásia e na Oceania que ninguém desta operação usa, e
  # cobra por eles.
  price_class = "PriceClass_100"

  origin {
    origin_id                = "s3"
    domain_name              = aws_s3_bucket.this.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.this.id
  }

  default_cache_behavior {
    target_origin_id       = "s3"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    # CachingOptimized, gerenciada pela AWS. O bundle é imutável por chave
    # (hash no nome do arquivo), então cache longo é correto — e o `index.html`
    # é o único que precisa ser curto, o que o deploy resolve no Cache-Control
    # do objeto, não aqui.
    cache_policy_id            = "658327ea-f89d-4fab-a63d-7e88639e58f6"
    response_headers_policy_id = aws_cloudfront_response_headers_policy.this.id
  }

  # SPA: qualquer rota que o S3 não conhece devolve o index, e o roteador do
  # front resolve no navegador. Sem isto, dar F5 em /vouchers devolve 403 do
  # S3 — o bug mais comum de SPA em CloudFront.
  #
  # 403 e não 404 porque o S3 com OAC responde AccessDenied para chave
  # inexistente: ele não revela se o objeto existe. Tratar só o 404 deixaria
  # o sintoma de pé.
  dynamic "custom_error_response" {
    for_each = var.spa_fallback ? [403, 404] : []

    content {
      error_code            = custom_error_response.value
      response_code         = 200
      response_page_path    = "/index.html"
      error_caching_min_ttl = 10
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn = local.certificate_arn
    ssl_support_method  = "sni-only"

    # A mesma regra da borda: uma aplicação não rebaixa a criptografia.
    minimum_protocol_version = "TLSv1.2_2021"
  }

  # O ponto de integração com WAF do doc 02 §14.1. Distribuição é global, e
  # WAF de CloudFront exige ACL de escopo CLOUDFRONT criado em us-east-1 — o
  # baseline regional do ALB não serve aqui, e por isso é parâmetro em vez de
  # herança automática.
  web_acl_id = local.web_acl_arn

  tags = { Name = local.name }
}

resource "aws_route53_record" "this" {
  # So quando a zona e nossa. Para hostname externo, o registro vive no
  # provedor do dominio-pai e e criado a mao — escrever aqui produziria um
  # registro numa zona que ninguem consulta para esse nome.
  count = local.in_own_zone ? 1 : 0

  zone_id = nonsensitive(data.aws_ssm_parameter.public_zone_id.value)
  name    = local.zone_hostname
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.this.domain_name
    zone_id                = aws_cloudfront_distribution.this.hosted_zone_id
    evaluate_target_health = false
  }
}
