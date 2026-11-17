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

Conferidos no banco de staging em 09/11/2026. Um reset de staging apaga os dados abaixo; refaça-os antes de culpar o teste.

- **Usuários de teste:** `teste.gramado@pagana.com.br` (PRE, 7 salas: as 5 de Gramado, CANELA - NASA e TREINAMENTO; o fluxo 1 confere a contagem) e `teste.central@pagana.com.br` (vínculo nas 6 empresas, perfil FINANCEIRO com as permissões adicionais de emitir vouchers e gerenciar usuários), com a mesma senha.
- **`canConsumeByCode` no `teste.central`** (permissão adicional): desde a PP-593 o código do voucher só aparece para quem a tem. Sem ela, o fluxo 2 não lê o código no toast nem acha o voucher na busca, e o fluxo 3 não consulta.
- **Beneficiário PJ "E2E Pagana"**: inventado, só no Elo de staging (criado direto no banco em 09/11/2026: a web não cadastra PJ, que chega pelo espelho do TSE). Fica **sem e-mail de propósito**: staging envia e-mail de verdade, e o fluxo 2 não reenvia o ticket.
- **Voucher `YSTBJR`** (fluxo 3): casal da PRE, consumido no LUGANO. Consumido não muda mais de estado.
- **Parceiro `LUGANO` com extrato mensal** (fluxo 4): é o parceiro do filtro de sincronização de staging.
- No GitHub, no environment **`elo-staging-e2e`** (Settings › Environments; não o `elo-staging`, que é a identidade do deploy): `E2E_PASSWORD` como secret e `E2E_BASE_URL` (`https://elo.stg.pagana.com.br`) como variável. Sem eles a execução falha na config. O environment não deve ter revisor obrigatório: a execução agendada ficaria esperando aprovação.
- O job roda no container `mcr.microsoft.com/playwright` (Chromium e libs já instalados), no runner `codebuild-gha-docker`, o único com Docker. Nenhum runner instala as libs sozinho: o `-default` não tem root e o `-docker` não tem apt. A tag da imagem acompanha o `@playwright/test` do `package-lock.json`.

## 06 · Ciclo de caixa com a pistola (`06-validar-pistola.spec.ts`, PP-670)

Lê um QR por teclado simulado em `/parceiro/validar`, confirma com Enter, vê "Brinde validado!", conclui com Enter (campo limpo e em foco) e lê o mesmo QR de novo ("Já utilizado"; Esc volta ao campo). **Consome um voucher de verdade.**

Pré-requisitos (sem eles o spec é pulado, não falha):

- Staging com a área do parceiro ligada (`VITE_PARTNER_WEB` no build) e um usuário de estabelecimento com permissão de validar. Variável `E2E_PARTNER_EMAIL`; a senha é a mesma `E2E_PASSWORD`.
- Um voucher ativo emitido para esse estabelecimento, ainda não utilizado. O payload do QR vai em `E2E_PARTNER_QR` (secret). **Vale para uma execução só**: depois dela o voucher está consumido, então o spec precisa de um voucher novo a cada rodada (no `e2e.yml` as duas variáveis só valem em `workflow_dispatch`; na execução agendada o spec é pulado).
- Opcional (PP-881): o código de 6 caracteres de **outro** voucher ativo do mesmo estabelecimento em `E2E_PARTNER_CODE` (secret), para o teste de baixa por código digitado. O usuário precisa de "Dar baixa por código" (`canConsumeByCode`). Também vale para uma execução só; sem a variável, só esse teste é pulado.
- No environment `elo-staging-e2e`: `E2E_PARTNER_EMAIL` como variável e `E2E_PARTNER_QR` e `E2E_PARTNER_CODE` como secrets.

## Observações

- Um worker só, sem paralelismo: staging é compartilhado.
- O fluxo 2 (emissão) roda sem retry de propósito, mesmo na CI: cada tentativa emite um voucher real para o "E2E Pagana".
- O vitest exclui `e2e/**` e o `tsc -b` não inclui esta pasta; os tipos são checados no `verify.yml` (toda PR e todo deploy) com `npx tsc -p e2e/tsconfig.json --noEmit`, que também roda localmente.
- Relatórios em `playwright-report/` e `test-results/` (ignorados pelo git).
