environment = "prod"
account_id  = "666601793522"

# O produto responde na RAIZ deste subdominio, registrado direto no SiteGround.
# Nao cabe no wildcard *.prod.pagana.com.br, entao a Foundation emite um
# certificado proprio para ele e a distribuicao usa SO este nome.
#
# O registro de DNS nao e escrito pelo Terraform: a zona-pai nao e nossa. O
# output distribution_domain_name diz para onde apontar o CNAME.
external_hostname = "elo.pagana.com.br"
