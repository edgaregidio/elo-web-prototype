# PP-19 — roteiro de validação web

## Pré-requisitos

- Web e API da release em execução, com a PP-47 publicada para testar `/profiles`.
- Contas de teste: superadministrador `pagana`, GAV Financeiro, GAV Operacional e operador parceiro.

## PP-51 — permissões na navegação

1. Como Operacional, confirme que menus, filtros, colunas e ações não autorizadas não aparecem.
2. Abra manualmente `/users` e `/partners`; a aplicação deve redirecionar sem mostrar 403.
3. Em vouchers, confirme que emissão só aparece com `canIssueVouchers`.
4. Como Financeiro, confira as ações de revisão de extrato; como Operacional, elas devem ficar ocultas.
5. Para conta sem flag financeira, confirme ausência de totais agregados.

## PP-52 — perfis-template

1. Como usuário não-Pagana, confirme que `/perfis` redireciona e que o item de menu não aparece.
2. Como `pagana`, abra **Perfis**: a lista deve mostrar tipo, quantidade de permissões e situação.
3. Crie um perfil GAV, selecione permissões e salve; confirme que volta à lista.
4. Crie/edite um perfil Parceiro: flags de escopo GAV devem estar desabilitadas.
5. Abra um perfil fixo: todos os campos e o botão Salvar devem ficar indisponíveis.
6. Arquive um perfil sem uso; para um perfil em uso, confirme a mensagem de bloqueio.
7. Em cada permissão, valide rótulo em pt-BR, canal e aviso de totais quando aplicável.

## Evidências

Registre conta/perfil, URL, resultado esperado x observado e screenshot em falhas. Nunca anexe senha, token ou dados pessoais.
