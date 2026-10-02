# Benefício com lista de valores e tela de detalhe do voucher — Web

**Data:** 2026-10-01
**Status:** em revisão pelo dono (partes 1 e 2)
**Spec canônica da parte 1 (três repos):** [`pagana-catalog-apps` — docs/superpowers/specs/2026-10-01-beneficio-com-lista-de-valores-design.md](https://github.com/pagana-platform/pagana-catalog-apps/blob/claude/tse-brinde-valores-216057/docs/superpowers/specs/2026-10-01-beneficio-com-lista-de-valores-design.md), §7

## Parte 1 — Benefício com lista de valores

O desenho da Web está na **§7 da spec canônica** e não é repetido aqui. Resumo:

- Tipos: `Benefit.valueOptionsCents: number[]`; `IssueVoucherInput.valueCents?`.
- Catálogo (`pages/Benefits.tsx`): coluna "Valor" mostra a lista
  (`R$ 50,00 · R$ 100,00 · R$ 150,00`); formulário com lista editável (ao menos um valor, cada um maior que zero, sem repetidos). **Edição = só elegibilidade** (decisão do dono, 02/10/2026): na edição o PATCH envia só `eligibleKinds`, e nome, lista de valores, estabelecimento e validade aparecem somente leitura com a nota "Nome, valores, estabelecimento e validade não são editáveis aqui; só a elegibilidade." (a API recusa esses campos com 409 `TSE_OWNED_RESOURCE_READ_ONLY` para qualquer benefício). O botão Editar exige Pagana + `canManageMasterData`, sem depender de `benefitWrites` (o PATCH não tem gate de capability; o Pagana fica porque `Benefit` não tem escopo de tenant); criar continua atrás de Pagana + `canManageMasterData` + `benefitWrites`. A lista editável vale só na criação.
- Emissão (`IssueVoucherModal`): 1 valor → sem seletor, sem `valueCents`;
  vários → seletor obrigatório, sem pré-seleção, limpo ao trocar de benefício.
  `isIssuable` exige lista não vazia.
- Erros novos no dicionário compartilhado com o app: `VOUCHER_VALUE_REQUIRED`,
  `VOUCHER_VALUE_NOT_ALLOWED`, `VALUE_OPTIONS_INVALID`.

## Parte 2 — Tela dedicada de detalhe do voucher

**Spec canônica (API + Web):** [`pagana-catalog-apps` — docs/superpowers/specs/2026-10-01-tela-de-detalhe-do-voucher-design.md](https://github.com/pagana-platform/pagana-catalog-apps/blob/claude/tse-brinde-valores-216057/docs/superpowers/specs/2026-10-01-tela-de-detalhe-do-voucher-design.md), §4

Decisões do dono (01/10): todos que leem o voucher abrem o detalhe, com seções
por permissão (recorte no servidor); um endpoint por seção. Resumo da Web:

- Rota `/vouchers/:idOrCode` (usa o `queryKeys.vouchers.detail` já existente);
  entrada por clique na linha/código em `Vouchers` (`DataTable` ganha
  `onRowClick`). `Beneficiaries` não lista vouchers e não ganhou navegação
  para o detalhe.
- Layout no padrão `PartnerDetails`: cabeçalho (código, status, valor oficial,
  origem; ações PDF e reenviar e-mail por `canIssueVouchers`), cartões
  Benefício / Beneficiário / Emissão / Consumo, e as seções Linha do tempo,
  Envios e TSE — cada uma só quando o endpoint responde 200 (403 e 404 =
  ausente, em silêncio).
- Extrai `InfoRow`/`MiniMetric` de `PartnerDetails` para `components/detail/`;
  novo `Timeline`.
- Correções: rótulos `CANCELLED` "Cancelado" ≠ `BLOCKED` "Bloqueado",
  `VALIDATED` "Reservado"; "Utilizado em" lê `consumedAt`; `TSE_SYNC` em
  `VoucherOrigin`; remove `validateVoucher` (rota inexistente, sem uso).
