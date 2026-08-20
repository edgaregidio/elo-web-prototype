bucket       = "pagana-tfstate-666601793522"
# O caminho e o que o deploy role autoriza: applications/<app>/runtime/<env>.
key          = "applications/elo/runtime/prod.tfstate"
region       = "us-east-1"
encrypt      = true
kms_key_id   = "alias/pagana-tfstate"
use_lockfile = true
