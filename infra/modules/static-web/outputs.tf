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
