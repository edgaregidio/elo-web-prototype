# Homologação do Partner Web instalado (PP-691)

Roteiro para comprovar, **dentro do app instalado**, que a baixa funciona de ponta a ponta em Chrome no desktop, Chrome no Android e Safari no iPhone. A execução é manual, com o parceiro-piloto em staging e um operador real em cada dispositivo, acompanhada pela Pagana. Este arquivo traz o roteiro e recebe o resultado (seção "Resultado").

O que foi construído e como se comporta está no `README.md`, seção "PWA".

## Pré-requisitos

- Staging com este épico publicado (PP-683, PP-685, PP-687, PP-689) e `VITE_PARTNER_WEB=true` no environment de staging. Sem a flag nenhum service worker é registrado e o botão "Instalar o app" não aparece.
- `curl -sI` de `/sw.js`, `/manifest.webmanifest` e `/index.html` em staging mostrando `Cache-Control: no-cache,must-revalidate` (critério do PP-689). Um asset em `/assets/` deve mostrar `public,max-age=31536000,immutable`.
- Um usuário de estabelecimento do parceiro-piloto, com permissão de validar e de ver "Hoje", e **vouchers ativos** do estabelecimento para ler e dar baixa: pelo menos 1 por dispositivo para a câmera, 1 para a pistola e 1 para o código digitado. Cada voucher serve para uma baixa. Para o passo 6b, o perfil precisa de "Dar baixa por código" (`canConsumeByCode`).
- Pistola USB ou Bluetooth (funciona como teclado e termina com Enter). No celular, uma pistola Bluetooth, se houver.
- Registrar, por dispositivo: modelo, versão do sistema e versão do navegador.

Versões mínimas: Chrome atual no desktop e no Android; iPhone com **iOS 16.4 ou mais**, no Safari. A câmera (`getUserMedia`) funciona no app instalado do Android e do iOS 16.4+; em versões mais antigas do iOS o app instalado não acessa a câmera, e isso vale como achado, não como falha do roteiro.

## Como executar

Para cada ambiente, percorra os passos na ordem, anote **OK / Falhou / N/A**, o **tempo do passo** e qualquer travamento (o que o operador viu, não o que se esperava). Qualquer desvio vira uma issue (ver "Registro de achados").

| # | Passo | Esperado |
| - | ----- | -------- |
| 1 | Abrir `https://<staging>/` no navegador, fazer login como operador do parceiro. | Cai em `/parceiro`. |
| 2 | **Instalar.** Chrome (desktop e Android): menu da conta → "Instalar o app" (ou o ícone de instalar da barra de endereço) → confirmar o prompt nativo. iPhone/Safari: menu da conta → "Instalar o app" → seguir a instrução do diálogo ("Toque em Compartilhar e depois em Adicionar à Tela de Início"). | O app é instalado. No Chrome o item "Instalar o app" some depois. No iPhone o ícone **"Elo"** aparece na tela inicial. |
| 3 | **Abrir pelo ícone** (não pela aba). | Abre sem barra de endereço, em modo standalone, na tela do parceiro. O item "Instalar o app" **não aparece** no menu. |
| 4 | Fazer login (se pedir) com o operador. | Entra na área do parceiro. |
| 5 | **Ler QR pela câmera:** em "Validar", usar a câmera, permitir o acesso, ler o QR de um voucher ativo. | A câmera abre dentro do app, lê o QR e mostra "Conferência da entrega". Se a permissão for negada, a tela de permissão negada explica como liberar. |
| 6 | **Baixa com a pistola:** com o foco no campo "Leitura do QR", ler outro voucher com a pistola. | O código entra no campo, o Enter confirma e aparece "Conferência da entrega"; confirmar a entrega termina em "Brinde validado!". |
| 6b | **Baixa por código (PP-881):** em "Validar", no modo Pistola, digitar no campo o código de 6 caracteres de outro voucher e teclar Enter. Repetir com um operador **sem** "Dar baixa por código". | Com a permissão, o subtítulo e o campo dizem que aceitam o código, aparece "Conferência da entrega", e confirmar termina em "Brinde validado!". Na Elo o voucher fica `CONSUMED` (`method: CODE`) e o brinde fica `BAIXADO` no TSE. Sem a permissão, a tela fala só do QR e o código é recusado com "Para dar baixa, leia o QR; para só conferir, use Consultar". |
| 7 | Consultar **"Hoje"**. | As baixas aparecem, com horário e valor corretos. |
| 8 | **Fechar e reabrir o app** (fechar de verdade pelo seletor de apps; no desktop, fechar a janela). | Abre **ainda logado**, sem pedir login (a sessão em `localStorage` persiste). |
| 9 | Perder a rede (modo avião) e tentar uma consulta. | A chamada **falha** com a mensagem de erro de rede; nenhum dado velho aparece (a API nunca vem de cache). Voltar a rede e repetir: funciona. |
| 10 | **Nova versão:** com o app instalado e aberto, publicar uma nova versão em staging com uma mudança visível e esperar até 5 minutos (ou levar o app para outra janela e voltar: a checagem também roda ao ficar visível). | Aparece o aviso **"Nova versão disponível"** com "Recarregar". A tela **não** recarrega sozinha. Ao clicar em "Recarregar", a mudança visível aparece. Sem limpar cache em nenhum momento. |

Notas de leitura:
- Passo 2 no iPhone: só o **Safari** mostra o item; Chrome, Firefox e Edge do iOS não (decisão do PP-687). Se o piloto usar outro navegador no iPhone, registrar.
- Passo 10 só vale com o app aberto e controlado pelo service worker novo; a verificação do `curl -I` é do PP-689.

## Registro de achados

Uma issue PP por problema, **vinculada à epic PP-522**, com:

- dispositivo (modelo, sistema, navegador, versão);
- passo do roteiro;
- comportamento esperado e observado (com print/vídeo quando der);
- classificação: **bloqueia liberação** ou **não bloqueia**.

## Resultado

Preencher ao final, no mesmo arquivo.

- **Data:**
- **Executado por (Pagana / parceiro):**
- **Ambiente:** staging, commit/versão publicada:

| Ambiente | Dispositivo, sistema, navegador | 2 Instalar | 3 Standalone | 5 Câmera | 6 Pistola | 7 Hoje | 8 Sessão | 9 Sem rede | 10 Nova versão | Tempo total | Achados (issues) |
| -------- | ------------------------------- | ---------- | ------------ | -------- | --------- | ------ | -------- | ---------- | -------------- | ----------- | ---------------- |
| Chrome desktop | | | | | | | | | | | |
| Chrome Android | | | | | | | | | | | |
| Safari iPhone | | | | | | | | | | | |

**Conclusão** (apto para liberar? achados bloqueantes?):
