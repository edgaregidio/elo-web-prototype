# Testes e2e (Playwright)

Rodam contra um ambiente real (staging). Não fazem parte do `npm test` (vitest) nem do `npm run build`.

## Como rodar

```bash
E2E_BASE_URL=https://elo.stg.pagana.com.br E2E_PASSWORD=... npm run test:e2e
```

- `E2E_BASE_URL`: URL do ambiente. Obrigatória; sem ela a config falha.
- `E2E_PASSWORD`: senha dos usuários de teste (`teste.gramado@...`, `teste.central@...`). Nunca vai no código.

Na primeira vez em uma máquina: `npx playwright install chromium`.

## Pré-requisitos

- Beneficiário PJ "E2E Pagana" cadastrado em staging.
- O e-mail cadastrado no "E2E Pagana" tem de ser uma caixa que o time controla: o fluxo 2 envia um e-mail de verdade a cada execução.
- No GitHub, no environment **`elo-staging-e2e`** (Settings › Environments; não o `elo-staging`, que é a identidade do deploy): `E2E_PASSWORD` como secret e `E2E_BASE_URL` como variável. Sem eles a execução falha na config. O environment não deve ter revisor obrigatório: a execução agendada ficaria esperando aprovação.

## Observações

- Um worker só, sem paralelismo: staging é compartilhado.
- O fluxo 2 (emissão) roda sem retry de propósito, mesmo na CI: cada tentativa emite um voucher real.
- O vitest exclui `e2e/**` e o `tsc -b` não inclui esta pasta; os tipos são checados no `verify.yml` (toda PR e todo deploy) com `npx tsc -p e2e/tsconfig.json --noEmit`, que também roda localmente.
- Relatórios em `playwright-report/` e `test-results/` (ignorados pelo git).
