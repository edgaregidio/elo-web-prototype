# Benefício com lista de valores e tela de detalhe do voucher — Web

**Data:** 2026-10-01
**Status:** rascunho — parte 1 em revisão pelo dono; parte 2 em desenho
**Spec canônica da parte 1 (três repos):** [`pagana-catalog-apps` — docs/superpowers/specs/2026-10-01-beneficio-com-lista-de-valores-design.md](https://github.com/pagana-platform/pagana-catalog-apps/blob/claude/tse-brinde-valores-216057/docs/superpowers/specs/2026-10-01-beneficio-com-lista-de-valores-design.md), §7

## Parte 1 — Benefício com lista de valores

O desenho da Web está na **§7 da spec canônica** e não é repetido aqui. Resumo:

- Tipos: `Benefit.valueOptionsCents: number[]`; `IssueVoucherInput.valueCents?`.
- Catálogo (`pages/Benefits.tsx`): coluna "Valor" mostra a lista
  (`R$ 50,00 · R$ 100,00 · R$ 150,00`); formulário com lista editável (≥ 1,
  > 0, sem repetidos), bloqueado para benefício do TSE.
- Emissão (`IssueVoucherModal`): 1 valor → sem seletor, sem `valueCents`;
  vários → seletor obrigatório, sem pré-seleção, limpo ao trocar de benefício.
  `isIssuable` exige lista não vazia.
- Erros novos no dicionário compartilhado com o app: `VOUCHER_VALUE_REQUIRED`,
  `VOUCHER_VALUE_NOT_ALLOWED`, `VALUE_OPTIONS_INVALID`.

## Parte 2 — Tela dedicada de detalhe do voucher

Pedido do dono (01/10/2026): melhorar a exibição da informação do voucher numa
**tela dedicada**, com o máximo de detalhes possíveis sobre ele. Em desenho:
esta seção é preenchida a partir do levantamento do que a Web mostra hoje e do
que a API já expõe (ou não) sobre um voucher.
