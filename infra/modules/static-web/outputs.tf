output "bucket" {
  description = "Bucket onde o deploy materializa o bundle (doc 04 §7)."
  value       = aws_s3_bucket.this.id
}

output "distribution_id" {
  description = "Necessário para invalidar o cache no fim do deploy."
  value       = aws_cloudfront_distribution.this.id
}

output "hostname" {
  value = local.hostname
}

output "url" {
  value = "https://${local.hostname}"
}

output "distribution_domain_name" {
  description = <<-EOT
    O nome que o CloudFront atribuiu à distribuição (`dxxxx.cloudfront.net`).

    Só serve para um caso, e é o que justifica publicá-lo: quando o hostname é
    externo, é este o valor que o operador aponta no provedor do domínio-pai.
    Na zona própria ninguém precisa dele — o registro alias já foi escrito.
  EOT
  value       = aws_cloudfront_distribution.this.domain_name
}
