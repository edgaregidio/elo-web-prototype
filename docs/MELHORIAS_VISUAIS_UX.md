# Plano de Ação & Registro de Melhorias Visuais e UX — Pagana Voucher Web

> **Propósito deste documento:** registrar, etapa por etapa, todos os refinamentos visuais e de experiência do usuário (UX) aplicados na branch `feat/melhorias-visuais-ux` em relação à `main`.  
> **Público-alvo:** equipe de desenvolvimento (TI) e uso direto como contexto/prompt em ferramentas de IA para replicar as alterações no repositório oficial com segurança e agilidade.

---

## 1. Diretrizes do Projeto de Melhorias

- **Branch base preservada:** `main` (intacta como referência original).
- **Branch de trabalho:** `feat/melhorias-visuais-ux`.
- **Escopo:** melhoria visual e de usabilidade **incremental** (retoques de hierarquia, espaçamento, legibilidade, consistência de componentes, feedbacks e ergonomia). **Não é uma repaginação completa de layout** — a estrutura geral, identidade visual e regras de negócio/API são preservadas.
- **Separação de código para entrega à TI:**
  - Os arquivos sob `src/mocks/` e a flag `VITE_USE_MOCKS` existem **apenas para execução local sem backend** e **não devem** ser portados para o ambiente de produção (ou podem ser ignorados no diff final).
  - Todas as alterações de UI/UX serão registradas abaixo com caminho exato dos arquivos, motivação, o que mudou e instruções de replicação.

---

## 2. Índice de Etapas

| # | Etapa / Área | Status | Arquivos principais |
| :---: | --- | :---: | --- |
| 00 | Setup de branch e documento vivo de melhorias | Concluído | `docs/MELHORIAS_VISUAIS_UX.md` |

*(Novas etapas serão adicionadas aqui conforme alinharmos e implementarmos cada ponto.)*

---

## 3. Registro Detalhado das Alterações

### Etapa 00 — Preparação do ambiente de melhoria contínua
- **Data:** 15/12/2026
- **Objetivo:** isolar o trabalho de melhorias visuais na branch `feat/melhorias-visuais-ux`, preservando a `main` original, e estabelecer este arquivo como registro contínuo para a entrega à TI.
- **Observação para a TI:** o primeiro commit desta branch (`chore: adiciona modo mock local...`) contém apenas a camada de dados fictícios para rodar o front sem backend. As melhorias reais de UI/UX começam a partir da **Etapa 01**.

---

## 4. Guia Rápido para Implementação pela TI (Resumo Final)

> Esta seção será consolidada ao final de todas as etapas, após aprovação final, contendo:
> - Lista completa de arquivos de código alterados (excluindo `src/mocks/`);
> - Tokens/estilos globais atualizados (`src/index.css`, etc.);
> - Componentes compartilhados modificados;
> - Checklist de validação (`npx tsc -b`, testes unitários, responsividade e tema claro/escuro).
