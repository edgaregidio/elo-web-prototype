import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'
import { getSyncConfig, processSyncConfig, saveSyncConfigDraft } from '../api/sync-config-api'
import type { LocalEdit } from '../local-edit-storage'
import { retryUnknownNames } from './use-option-names'
import {
  ConfigChangedError,
  CONFIG_CHANGED_TITLE,
  describeSyncConfigError,
  isUncertainWriteError,
  PreReadError,
  RetryPrepareError,
} from '../sync-config-errors'
import {
  deriveScreenStatus,
  documentsEqual,
  processHint,
  serverDraftDocument,
  serverMatches,
  type ExpectedServerState,
  type PendingWatch,
} from '../sync-config-state'
import type { SyncConfigView, SyncFilterDocument } from '../types/sync-config.types'

/** O que o "Salvar" grava: a edição local, ou o filtro vazio explícito do estado vazio. */
export interface SaveRequest {
  edit: LocalEdit
  /** Sem edição local: é o "salvar o filtro vazio (tudo)" do estado vazio. */
  explicitEmpty: boolean
}

/** O que o operador conferiu ao abrir a confirmação. */
export interface ConfirmBaseline extends ExpectedServerState {
  publishedVersion: number | null
  /** O documento publicado visto ao abrir: os avisos do modal comparam com ele. */
  publishedDocument: SyncFilterDocument | null
  /** A conferência ao abrir concluiu que é um reenvio da versão publicada. */
  retry?: boolean
  /** A resposta lida na conferência ao abrir: a ressalva do modal fala dela. */
  viewAtOpen?: SyncConfigView
}

/** O que o "Processar" dispara: o rascunho salvo, ou o reenvio da versão publicada. */
interface ProcessRequest {
  /** O documento publicado a regravar como rascunho antes do POST; `null` = rascunho salvo. */
  retryDocument: SyncFilterDocument | null
  /** A versão publicada antes do POST: a resposta tem de trazer uma mais nova. */
  previousVersion: number | null
  /** A resposta lida na conferência (para o modal, não para o POST). */
  freshView: SyncConfigView
}

/**
 * As AÇÕES da tela de configuração global — salvar, abrir/confirmar o
 * processamento, atualizar — com a conferência do servidor antes de cada
 * escrita e as mensagens de cada desfecho. A tela fica com o que mostra.
 */
export function useSyncConfigActions({
  view,
  refetch,
  pendingWatch,
  setLocal,
}: {
  view: SyncConfigView | undefined
  refetch: () => Promise<{ isError: boolean; error: unknown }>
  pendingWatch: PendingWatch | null
  setLocal: (update: (prev: LocalEdit | null) => LocalEdit | null) => void
}) {
  const queryClient = useQueryClient()
  // O que o operador conferiu ao abrir a confirmação; `null` = fechada.
  const [confirmBaseline, setConfirmBaseline] = useState<ConfirmBaseline | null>(null)
  const [isCheckingDraft, setIsCheckingDraft] = useState(false)
  // Só o "Atualizar status" manual gira o botão; o polling não.
  const [isManualRefresh, setIsManualRefresh] = useState(false)
  const checkingRef = useRef(false)
  const savingRef = useRef(false)

  /**
   * Grava no cache a resposta de uma escrita. Antes, cancela a leitura em
   * voo (o polling do status): uma resposta pedida ANTES da escrita que
   * chegasse depois sobrescreveria o resultado com o estado antigo.
   */
  async function storeView(updated: SyncConfigView) {
    await queryClient.cancelQueries({ queryKey: queryKeys.syncConfig.detail() })
    queryClient.setQueryData(queryKeys.syncConfig.detail(), updated)
  }

  const saveMutation = useMutation({
    // `onError` próprio já avisa: sem isto, o default global do MutationCache
    // mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    // O PATCH não carrega pré-condição (o PP-234 não define uma): se o
    // rascunho do servidor já não é a base desta edição, outro superadmin
    // salvou no meio — não sobrescrever às cegas.
    mutationFn: async ({ edit }: SaveRequest) => {
      let fresh: SyncConfigView
      try {
        fresh = await getSyncConfig()
      } catch (cause) {
        throw new PreReadError(cause)
      }
      if (!serverMatches(fresh, { draft: edit.base })) throw new ConfigChangedError(fresh)
      return saveSyncConfigDraft(edit.document)
    },
    onSuccess: async (updated, { edit }) => {
      await storeView(updated)
      setLocal(() => null)
      // A tela passa a mostrar o que o servidor DIZ ter gravado: se não é o
      // que foi enviado, "salvo" seria mentira — avisar antes de processar.
      // Rascunho nulo = igual ao publicado (`serverDraftDocument`): salvar
      // de volta exatamente o publicado pode, legitimamente, voltar assim.
      if (!documentsEqual(serverDraftDocument(updated), edit.document)) {
        notify.warning(
          'Rascunho salvo diferente do enviado',
          'O servidor gravou um rascunho diferente do enviado; a tela mostra o que foi gravado. Confira antes de processar.',
        )
        return
      }
      notify.success(
        'Rascunho salvo',
        'Nada foi aplicado em produção. Use "Processar configuração" para publicar.',
      )
    },
    onError: async (err, { edit, explicitEmpty }) => {
      if (err instanceof ConfigChangedError) {
        await storeView(err.view)
        // O servidor já tem exatamente isto (ex.: um salvar anterior chegou,
        // mas a resposta se perdeu): não há conflito a relatar.
        if (documentsEqual(serverDraftDocument(err.view), edit.document)) {
          setLocal(() => null)
          notify.success('Rascunho já salvo', 'O rascunho do servidor já é esta configuração.')
          return
        }
        if (explicitEmpty) {
          notify.warning(
            CONFIG_CHANGED_TITLE,
            'Outro superadmin salvou um rascunho antes. Nada foi gravado; a tela mostra o rascunho atual.',
          )
          return
        }
        // A nova base é o rascunho atual: salvar de novo é sobrescrevê-lo de
        // propósito. Se o outro salvou exatamente isto, não há o que salvar.
        const current = serverDraftDocument(err.view)
        setLocal((prev) =>
          prev && !documentsEqual(prev.document, current) ? { ...prev, base: current } : null,
        )
        notify.warning(
          CONFIG_CHANGED_TITLE,
          'Outro superadmin salvou um rascunho enquanto você editava. Suas alterações NÃO foram salvas: descarte-as para ver o rascunho atual, ou salve de novo para sobrescrevê-lo.',
        )
        return
      }
      if (err instanceof PreReadError) {
        notify.error(
          'Erro ao salvar',
          describeSyncConfigError(
            err.cause,
            'Não foi possível conferir o rascunho atual antes de salvar. Nada foi gravado.',
          ),
        )
        return
      }
      const invalid = 'O servidor recusou o formato da configuração. Revise os itens escolhidos.'
      // Rede/5xx ou resposta ilegível: a gravação pode ter chegado. A tela
      // relê; um novo "Salvar" reconhece o rascunho já gravado (acima).
      const afterWrite = isUncertainWriteError(err)
      if (afterWrite) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
      }
      notify.error(
        'Erro ao salvar',
        describeSyncConfigError(
          err,
          'Não foi possível salvar o rascunho.',
          { 400: invalid, 422: invalid },
          afterWrite,
        ),
      )
    },
  })

  const processMutation = useMutation({
    // `onError` próprio já avisa: sem isto, o default global do MutationCache
    // mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    /**
     * Reenvio (`retryDocument`): o POST publica o rascunho SALVO, então o
     * publicado é gravado como rascunho e processado. A conferência do
     * servidor já foi feita em `confirmStillProcessable`, imediatamente antes.
     */
    mutationFn: async ({ retryDocument, previousVersion }: ProcessRequest) => {
      if (retryDocument) {
        let prepared: SyncConfigView
        try {
          prepared = await saveSyncConfigDraft(retryDocument)
        } catch (cause) {
          throw new RetryPrepareError(cause)
        }
        // A resposta do PATCH é uma leitura a mais, de graça: se outro
        // superadmin PUBLICOU no meio, ou o servidor não guardou o que
        // gravamos, parar aqui — antes do POST republicar uma versão antiga.
        // (Um rascunho que outro salvou entre a conferência e este PATCH já
        // foi sobrescrito por ele; só a pré-condição no backend evita isso.)
        // Rascunho nulo = igual ao publicado (`serverDraftDocument`), como no
        // salvar: segue para o POST, e o desfecho dele (recusa, ou nenhuma
        // versão nova) diz se o servidor reprocessa o mesmo conteúdo.
        const ours = documentsEqual(serverDraftDocument(prepared), retryDocument)
        const newer = prepared.published
        if (newer && newer.version !== previousVersion && ours) {
          // O PATCH gravou o publicado ANTIGO como rascunho, por cima de uma
          // versão nova: processá-lo a desfaria. Devolver o rascunho à
          // versão nova (nada a processar) antes de relatar.
          let restored: SyncConfigView | null = null
          try {
            restored = await saveSyncConfigDraft(newer.document)
          } catch {
            // Relatado abaixo como `left`: a tela relê o estado real.
          }
          // Rascunho nulo na resposta = igual ao publicado: devolvido também.
          const ok =
            restored !== null && documentsEqual(serverDraftDocument(restored), newer.document)
          throw new ConfigChangedError(restored ?? prepared, ok ? 'restored' : 'left')
        }
        if ((newer?.version ?? null) !== previousVersion || !ours) {
          throw new ConfigChangedError(prepared)
        }
      }
      return processSyncConfig()
    },
    onSuccess: async (updated, request) => {
      await storeView(updated)
      setConfirmBaseline(null)
      // Sem versão nova na resposta, nada foi publicado — não anunciar sucesso.
      const publishedVersion = updated.published?.version ?? null
      const isNewVersion =
        publishedVersion !== null &&
        (request.previousVersion === null || publishedVersion > request.previousVersion)
      if (!isNewVersion) {
        notify.warning(
          'Nenhuma versão nova publicada',
          request.retryDocument
            ? 'O servidor respondeu ao reenvio sem publicar uma versão nova (talvez não reprocesse o mesmo conteúdo). Confira o painel de status.'
            : 'O servidor respondeu sem publicar uma versão nova. Confira o painel de status.',
        )
        return
      }
      notify.success(
        'Processamento iniciado',
        `Versão v${publishedVersion} publicada. O envio ao gav-tse está em andamento: acompanhe no painel de status.`,
      )
    },
    onError: async (err, request) => {
      setConfirmBaseline(null)
      if (err instanceof ConfigChangedError) {
        // Só o reenvio chega aqui: a resposta do PATCH mostrou outra versão
        // publicada ou outro rascunho. Nada foi processado.
        await storeView(err.view)
        const newer = err.view.published?.version
        if (err.retryDraft === 'left') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
          notify.error(
            CONFIG_CHANGED_TITLE,
            `Outro superadmin publicou a v${newer} durante o reenvio. Nada foi processado, mas o rascunho do servidor ficou com o conteúdo da versão antiga e não pôde ser desfeito: NÃO o processe (desfaria a v${newer}). Salve a configuração desejada antes.`,
          )
          return
        }
        notify.warning(
          CONFIG_CHANGED_TITLE,
          err.retryDraft === 'restored'
            ? `Outro superadmin publicou a v${newer} durante o reenvio. Nada foi processado, e o rascunho voltou a ser a v${newer} — um rascunho salvo por outro superadmin nesse intervalo não pôde ser preservado.`
            : 'Outro superadmin alterou a configuração durante o reenvio. Nada foi processado; confira a tela.',
        )
        return
      }
      // O que quer que tenha dado errado, a tela volta a mostrar o estado real.
      void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
      if (err instanceof RetryPrepareError) {
        // O POST nem saiu, então nada foi publicado. Mas o PATCH sem resposta
        // conclusiva (rede, 5xx, resposta ilegível) pode ter regravado o
        // rascunho do servidor com a versão publicada.
        notify.error(
          'Erro ao reenviar',
          isUncertainWriteError(err.cause)
            ? 'Nada foi publicado, mas não deu para confirmar se o rascunho do servidor foi regravado com a versão publicada. A tela foi recarregada: confira o rascunho antes de processar.'
            : describeSyncConfigError(
                err.cause,
                'Não foi possível preparar o reenvio (gravar a versão publicada como rascunho). Nada foi publicado.',
              ),
        )
        return
      }
      // Só uma recusa 4xx garante que nada foi publicado. Rede, 5xx ou
      // resposta ilegível podem ter chegado depois do commit: dizer "nada foi
      // publicado" convidaria a processar de novo por cima de uma versão que
      // existe. Uma regra, uma mensagem.
      if (isUncertainWriteError(err)) {
        notify.error(
          'Resultado incerto',
          describeSyncConfigError(err, 'Não foi possível processar a configuração.', {}, true),
        )
        return
      }
      if (request.retryDocument) {
        // Reenvio da versão já publicada: não há rascunho a revisar.
        notify.error(
          'Erro ao reenviar',
          describeSyncConfigError(
            err,
            'O servidor recusou o reenvio da versão publicada. Nada foi publicado.',
          ),
        )
        return
      }
      notify.error(
        'Erro ao processar',
        describeSyncConfigError(
          err,
          'Não foi possível processar a configuração. Nada foi publicado.',
          {
            422: 'O rascunho foi recusado pela validação do gav-tse e nada foi publicado. Revise, salve e processe de novo.',
            // Para quando o backend recusar um rascunho trocado (pré-condição).
            409: 'A configuração mudou enquanto você processava e nada foi publicado. A tela foi atualizada: confira e processe de novo.',
          },
        ),
      )
    },
  })

  /**
   * O POST processa o rascunho que o SERVIDOR tem, e não manda nada que
   * permita a ele recusar um rascunho trocado (o PP-234 não define uma
   * pré-condição; é o conserto de verdade, no backend). Até lá, a tela relê
   * antes de abrir a confirmação E antes de disparar: se o rascunho ou a
   * versão publicada mudaram, ou já não há o que processar, nada é enviado.
   */
  async function confirmStillProcessable(
    expected: ConfirmBaseline,
  ): Promise<ProcessRequest | null> {
    // Leitura DIRETA, fora da consulta: um `refetch` cancelado por outro
    // (polling, "Atualizar status") resolveria com o cache antigo, e a
    // conferência passaria contra os mesmos dados de que saiu a base.
    let fresh: SyncConfigView
    try {
      fresh = await getSyncConfig()
    } catch (err) {
      notify.error(
        'Erro ao processar',
        describeSyncConfigError(
          err,
          'Não foi possível conferir o rascunho atual. Nada foi publicado.',
        ),
      )
      return null
    }
    await storeView(fresh)
    if (!serverMatches(fresh, expected)) {
      notify.warning(
        CONFIG_CHANGED_TITLE,
        'Outro superadmin alterou o rascunho ou processou uma versão. Confira a tela antes de processar.',
      )
      return null
    }
    const freshStatus = deriveScreenStatus(
      fresh,
      serverDraftDocument(fresh),
      Date.now(),
      pendingWatch,
    )
    if (!freshStatus.canProcess) {
      // A mesma frase da dica da tela, agora sobre os dados recém-lidos.
      notify.warning('Nada a processar', processHint(freshStatus))
      return null
    }
    return {
      retryDocument: freshStatus.canRetryPush ? (fresh.published?.document ?? null) : null,
      previousVersion: fresh.published?.version ?? null,
      freshView: fresh,
    }
  }

  /** Um clique, uma gravação: a mesma guarda por ref do processar. */
  async function save(request: SaveRequest) {
    if (savingRef.current) return
    savingRef.current = true
    try {
      // Avisos de sucesso/erro ficam com os callbacks da mutação.
      await saveMutation.mutateAsync(request).catch(() => {})
    } finally {
      savingRef.current = false
    }
  }

  async function refreshManually() {
    // "Atualizar" também reabre a pergunta pelos nomes desconhecidos.
    retryUnknownNames(queryClient)
    setIsManualRefresh(true)
    const result = await refetch()
    setIsManualRefresh(false)
    if (result.isError) {
      notify.error(
        'Não foi possível atualizar',
        describeSyncConfigError(
          result.error,
          'O status mostrado pode estar desatualizado. Tente de novo em instantes.',
        ),
      )
    }
  }

  /**
   * Segura a tela ocupada do clique até o fim da conferência (e do disparo):
   * soltá-la antes deixaria um segundo clique disparar um segundo POST.
   */
  async function whileChecking(task: () => Promise<void>) {
    // Ref, não estado: duas ativações antes do próximo render veem a mesma
    // closure, e só a ref já mudou na primeira.
    if (checkingRef.current) return
    checkingRef.current = true
    setIsCheckingDraft(true)
    try {
      await task()
    } finally {
      checkingRef.current = false
      setIsCheckingDraft(false)
    }
  }

  function requestProcess() {
    const baseline: ConfirmBaseline = {
      draft: serverDraftDocument(view),
      publishedVersion: view?.published?.version ?? null,
      publishedDocument: view?.published?.document ?? null,
    }
    return whileChecking(async () => {
      const request = await confirmStillProcessable(baseline)
      if (request) {
        setConfirmBaseline({
          ...baseline,
          retry: request.retryDocument !== null,
          viewAtOpen: request.freshView,
        })
      }
    })
  }

  /** Confere contra o que o operador VIU ao abrir a confirmação, não contra o render atual. */
  function confirmProcess() {
    const baseline = confirmBaseline
    if (!baseline) return
    return whileChecking(async () => {
      const request = await confirmStillProcessable(baseline)
      if (!request) {
        setConfirmBaseline(null)
        return
      }
      // `mutateAsync` dentro da guarda: a tela só é liberada quando o POST
      // terminou — com `mutate`, haveria um quadro com a guarda solta e o
      // `isPending` ainda não aplicado, e um segundo clique passaria. Os
      // avisos de sucesso/erro ficam com os callbacks da mutação.
      await processMutation.mutateAsync(request).catch(() => {})
    })
  }

  return {
    confirmBaseline,
    closeConfirm: () => setConfirmBaseline(null),
    save,
    requestProcess,
    confirmProcess,
    refreshManually,
    isSaving: saveMutation.isPending,
    /** Uma escrita em voo: fechar a aba agora perderia o desfecho. */
    isWriting: saveMutation.isPending || processMutation.isPending,
    isBusy: saveMutation.isPending || processMutation.isPending || isCheckingDraft,
    isConfirming: processMutation.isPending || isCheckingDraft,
    isRefreshing: isManualRefresh || isCheckingDraft,
  }
}
