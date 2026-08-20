bucket       = "pagana-tfstate-911526870480"
# O caminho e o que o deploy role autoriza: applications/<app>/runtime/<env>.
# Nao e "runtime" no sentido de container — e o namespace de state de uma
# aplicacao, e inventar um caminho novo aqui significaria afrouxar a
# autoridade no control plane para caber. Mais barato seguir o padrao.
key          = "applications/elo/runtime/staging.tfstate"
region       = "us-east-1"
encrypt      = true
kms_key_id   = "alias/pagana-tfstate"
use_lockfile = true
