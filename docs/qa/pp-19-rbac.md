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

1. Como usuário não-Pagana, confirme que `/profiles` redireciona e que o item de menu não aparece.
2. Como `pagana`, abra **Perfis**: a lista deve mostrar tipo, quantidade de permissões e situação.
3. Crie um perfil GAV, selecione permissões e salve; confirme que volta à lista.
4. Crie/edite um perfil Parceiro: flags de escopo GAV devem estar desabilitadas.
5. Abra um perfil fixo: todos os campos e o botão Salvar devem ficar indisponíveis.
6. Arquive um perfil sem uso; para um perfil em uso, confirme a mensagem de bloqueio.
7. Em cada permissão, valide rótulo em pt-BR, canal e aviso de totais quando aplicável.

## Integração da stack

- Sem permissões de rota: `/no-access`, sem loop; menu e rotas usam os mesmos requisitos.
- Parceiro: perfis `PARTNER_ADMIN` e `PARTNER_OPERATOR`; aplicar concessões é uma ação explícita depois de salvar o perfil e deixa a conta exatamente com as permissões do perfil (adiciona as que faltam e remove as demais). Valide o rebaixamento: admin → operador, salvar, aplicar, e a conta perde as permissões de administrador no próximo login.
- Parceiro: na edição, apagar o campo "Parceiro" e salvar deve ser recusado ("Selecione o parceiro do usuário."), sem enviar nada.
- Solicitações (`/grant-requests`): entrada no menu para contas da central com `canManageUsers`; quem pediu vê e cancela o próprio pedido; aprovar/recusar só aparece com `canApproveGrantRequests`. Pré-requisito do ambiente: nenhum perfil traz essa flag, então um superadmin Pagana precisa concedê-la a pelo menos uma conta (permissão avulsa na tela do usuário GAV) antes do teste.
- E-mail preenchido fica somente leitura na administração (PP-206). E-mail legado vazio pode ser preenchido; login permanece independente. Isto não restringe a edição de contato pelo app (PP-19).
- GAV: alterações de concessões preservam os dados digitados. Vínculos/cidades só são enviados depois de carregar e quando alterados; reativar vínculo exige uma ação explícita.
- Falha de estrutura após criar conta: avisar que a conta foi criada e abrir sua edição; repetir não pode fazer outro POST de criação.
- Empresas, unidades e listas de acesso: carregar todas as páginas; cidades selecionadas mantêm seus rótulos ao trocar de empresa.
- Criação de parceiro: validar geração de senha, senha temporária e envio único. Na edição GAV e parceiro, validar as ações administrativas de senha.
- Sessão: validar troca obrigatória, redefinição por link, Minha conta sem vínculo e limpeza dos filtros no logout.

## Evidências

Registre conta/perfil, URL, resultado esperado x observado e screenshot em falhas. Nunca anexe senha, token ou dados pessoais.
