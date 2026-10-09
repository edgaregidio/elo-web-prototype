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
  isDraftStale,
  isUncertainWriteError,
  PreReadError,
  PROCESS_ERROR_MESSAGES,
  SAVE_ERROR_MESSAGES,
} from '../sync-config-errors'
import {
  deriveScreenStatus,
  documentsEqual,
  isUnfiltered,
  liveReadFor,
  processHint,
  serverDraftDocument,
  serverMatches,
  type ExpectedServerState,
  type PendingWatch,
  type PushRecovery,
} from '../sync-config-state'
import type {
  ProcessSyncConfigBody,
  SyncConfigStatusResponse,
  SyncConfigView,
  SyncFilterDocument,
} from '../types/sync-config.types'

/**
 * O que o "Salvar" grava: a edição local, ou o que a tela mostra quando o
 * servidor não tem rascunho.
 */
export interface SaveRequest {
  edit: LocalEdit
  /**
   * Sem edição local: o servidor não tem rascunho e o operador grava o que a
   * tela mostra — o filtro vazio ("tudo") do estado vazio, ou a versão
   * publicada (sem rascunho, nada se processa nem se reenvia).
   */
  explicitEmpty: boolean
}

/** O que o operador conferiu ao abrir a confirmação. */
export interface ConfirmBaseline extends ExpectedServerState {
  /** A revisão do rascunho conferida: é ela que vai no `POST` (`draftRevision`). */
  draftRevision: number | null
  publishedVersion: number | null
  /** O documento publicado visto ao abrir: os avisos do modal comparam com ele. */
  publishedDocument: SyncFilterDocument | null
  /** A conferência ao abrir concluiu que é um reenvio da versão publicada. */
  retry?: boolean
  /** O conserto do push que o reenvio atende. */
  recovery?: PushRecovery
  /** O contador do Elo está atrás do gav-tse: o modal diz a pré-condição. */
  counterBehind?: boolean
  /** ...a partir de um documento lá de versão ilegível (ver `ScreenStatus`). */
  counterBehindUnreadable?: boolean
  /** O rascunho conferido não filtra nada (= todo o TSE): o modal o diz, e o POST confirma. */
  unfiltered?: boolean
  /** A resposta lida na conferência ao abrir: a ressalva do modal fala dela. */
  viewAtOpen?: SyncConfigView
}

/** O que o "Processar" dispara: o rascunho salvo, ou o reenvio (`resync`) da versão publicada. */
interface ProcessRequest {
  body: ProcessSyncConfigBody
  /** A versão publicada antes do POST: a resposta tem de trazer uma mais nova. */
  previousVersion: number | null
  /** A resposta lida na conferência (para o modal, não para o POST). */
  freshView: SyncConfigView
  /** O conserto do push na conferência (para o modal). */
  recovery: PushRecovery
  /** O contador do Elo atrás do gav-tse, na conferência (para o modal). */
  counterBehind: boolean
  /** ...a partir de um documento lá de versão ilegível (para o modal). */
  counterBehindUnreadable: boolean
}

/**
 * As AÇÕES da tela de configuração global — salvar, abrir/confirmar o
 * processamento, atualizar — com a conferência do servidor antes de cada
 * escrita e as mensagens de cada desfecho. A tela fica com o que mostra.
 */
export function useSyncConfigActions({
  view,
  liveStatus,
  refetch,
  pendingWatch,
  setLocal,
}: {
  view: SyncConfigView | undefined
  /**
   * A última resposta de `GET /sync-config/status`, se houver — inteira: a
   * leitura ao vivo é pareada com a resposta RECÉM-LIDA da conferência
   * ({@link liveReadFor}), não com a do render.
   */
  liveStatus: SyncConfigStatusResponse | undefined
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

  /** A leitura ao vivo do gav-tse volta a ser pedida (outra versão, outro push). */
  function refreshRemote() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.status() })
  }

  const saveMutation = useMutation({
    // `onError` próprio já avisa: sem isto, o default global do MutationCache
    // mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    // Duas conferências, uma de cada lado. A releitura aqui avisa ANTES de
    // mandar: se o rascunho do servidor já não é a base desta edição, outro
    // superadmin salvou no meio — não sobrescrever às cegas. E a revisão
    // dessa releitura vai no PATCH (`draftRevision`, PP-315): o que escapar
    // dela — um salvamento alheio entre a releitura e a gravação — o backend
    // recusa com 409 `SYNC_CONFIG_DRAFT_STALE`, sem gravar nada; a tela relê
    // e trata como o mesmo "o rascunho mudou".
    mutationFn: async ({ edit }: SaveRequest) => {
      let fresh: SyncConfigView
      try {
        fresh = await getSyncConfig()
      } catch (cause) {
        throw new PreReadError(cause)
      }
      if (!serverMatches(fresh, { draft: edit.base })) throw new ConfigChangedError(fresh)
      try {
        return await saveSyncConfigDraft(edit.document, fresh.draft?.revision ?? 0)
      } catch (err) {
        if (!isDraftStale(err)) throw err
        // Nada foi gravado (garantia do 409). Se nem reler dá, o 409 segue
        // para o `onError`, que ainda diz que nada foi salvo e recarrega.
        let current: SyncConfigView
        try {
          current = await getSyncConfig()
        } catch {
          throw err
        }
        throw new ConfigChangedError(current)
      }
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
      // O 409 de revisão velha só chega aqui quando a releitura dele também
      // falhou (`mutationFn`): nada foi gravado, mas a tela está atrás — relê.
      const afterWrite = isUncertainWriteError(err)
      if (afterWrite || isDraftStale(err)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
      }
      notify.error(
        'Erro ao salvar',
        describeSyncConfigError(
          err,
          'Não foi possível salvar o rascunho.',
          { 400: invalid, 422: invalid },
          afterWrite,
          SAVE_ERROR_MESSAGES,
        ),
      )
    },
  })

  const processMutation = useMutation({
    // `onError` próprio já avisa: sem isto, o default global do MutationCache
    // mostraria um segundo toast.
    meta: { skipGlobalErrorToast: true },
    /**
     * Um POST só, com a revisão conferida: o backend recusa (409
     * `SYNC_CONFIG_DRAFT_STALE`) um rascunho salvo de novo depois dela. O
     * reenvio é o mesmo POST com `resync: true` — publica uma versão nova de
     * mesmo conteúdo e reempurra (sem ele, o mesmo conteúdo seria um no-op).
     */
    mutationFn: ({ body }: ProcessRequest) => processSyncConfig(body),
    onSuccess: async (updated, request) => {
      await storeView(updated)
      setConfirmBaseline(null)
      // Sem versão nova na resposta, nada foi publicado — não anunciar sucesso.
      const publishedVersion = updated.published?.version ?? null
      const isNewVersion =
        publishedVersion !== null &&
        (request.previousVersion === null || publishedVersion > request.previousVersion)
      // Versão nova = push novo: a tela já pede a leitura ao vivo de novo (o
      // efeito do `pushKey`). Pedir aqui também cancelaria aquela no cliente
      // sem cancelá-la no servidor, e a segunda cairia no "outra consulta está
      // lendo" (`refreshing`) — mais uma volta de espera.
      if (!isNewVersion) {
        refreshRemote()
        notify.warning(
          'Nenhuma versão nova publicada',
          request.body.resync
            ? 'O servidor respondeu ao reenvio sem publicar uma versão nova. Confira o painel de status.'
            : 'O conteúdo do rascunho já é o da versão publicada: nada foi publicado. Confira o painel de status.',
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
      // O que quer que tenha dado errado, a tela volta a mostrar o estado real.
      void queryClient.invalidateQueries({ queryKey: queryKeys.syncConfig.detail() })
      refreshRemote()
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
      if (request.body.resync) {
        // Reenvio da versão já publicada: não há rascunho novo a revisar.
        notify.error(
          'Erro ao reenviar',
          describeSyncConfigError(
            err,
            'O servidor recusou o reenvio da versão publicada. Nada foi publicado.',
            {},
            false,
            PROCESS_ERROR_MESSAGES,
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
            422: PROCESS_ERROR_MESSAGES.SYNC_CONFIG_SCHEMA_REJECTED,
            409: 'A configuração mudou enquanto você processava e nada foi publicado. A tela foi atualizada: confira e processe de novo.',
          },
          false,
          PROCESS_ERROR_MESSAGES,
        ),
      )
    },
  })

  /**
   * A tela relê antes de abrir a confirmação E antes de disparar: se o
   * rascunho (revisão) ou a versão publicada mudaram, ou já não há o que
   * processar, nada é enviado e o operador é avisado ANTES. O backend também
   * confere a revisão (`draftRevision`) — o que escapar desta releitura vira
   * 409 lá, nunca uma publicação de algo que ninguém conferiu.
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
    const document = serverDraftDocument(fresh)
    const freshStatus = deriveScreenStatus(
      fresh,
      liveReadFor(fresh, liveStatus),
      document,
      Date.now(),
      pendingWatch,
    )
    if (!freshStatus.canProcess || !fresh.draft) {
      // A mesma frase da dica da tela, agora sobre os dados recém-lidos.
      notify.warning('Nada a processar', processHint(freshStatus))
      return null
    }
    return {
      body: {
        draftRevision: fresh.draft.revision,
        // O modal É a confirmação explícita: com as quatro dimensões vazias,
        // ele diz que o filtro admite todo o TSE antes de o operador confirmar.
        confirmUnfiltered: isUnfiltered(document),
        resync: freshStatus.canRetryPush,
      },
      previousVersion: fresh.published?.version ?? null,
      freshView: fresh,
      recovery: freshStatus.recovery,
      counterBehind: freshStatus.counterBehind,
      counterBehindUnreadable: freshStatus.counterBehindUnreadable,
    }
  }

  /** O que o modal mostra a partir de uma conferência. */
  function modalFacts(request: ProcessRequest): Partial<ConfirmBaseline> {
    return {
      retry: request.body.resync,
      recovery: request.recovery,
      counterBehind: request.counterBehind,
      counterBehindUnreadable: request.counterBehindUnreadable,
      unfiltered: request.body.confirmUnfiltered,
      viewAtOpen: request.freshView,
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
    refreshRemote()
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
      draftRevision: view?.draft?.revision ?? null,
      publishedVersion: view?.published?.version ?? null,
      publishedDocument: view?.published?.filter ?? null,
    }
    return whileChecking(async () => {
      const request = await confirmStillProcessable(baseline)
      if (request) setConfirmBaseline({ ...baseline, ...modalFacts(request) })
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
      // O rascunho e a versão são os mesmos (`serverMatches`), mas o push pode
      // ter mudado com o modal aberto: um reenvio que não era, um reenvio por
      // OUTRO motivo (o travado que voltou recusado), ou um contador atrás que
      // o modal não disse (ou disse com outro conserto: a versão de lá que
      // ficou ilegível, ou voltou a ser lida). Nada é enviado sem o operador
      // VER isso — o modal fica aberto, com os avisos de agora.
      if (
        request.body.resync !== Boolean(baseline.retry) ||
        (request.body.resync && request.recovery !== (baseline.recovery ?? null)) ||
        (request.counterBehind &&
          (!baseline.counterBehind ||
            request.counterBehindUnreadable !== Boolean(baseline.counterBehindUnreadable)))
      ) {
        setConfirmBaseline({ ...baseline, ...modalFacts(request) })
        // Nada publicado ainda, não há envio cujo resultado mude: o que mudou
        // foi a leitura de lá (a versão em vigor, legível ou não).
        if (request.previousVersion === null) {
          notify.warning(
            'A leitura do gav-tse mudou',
            // "A leitura da versão", não "a versão": a mesma versão lá que o GET
            // passou a devolver ilegível (ou voltou a mostrar) também cai aqui.
            'A leitura da versão em vigor no gav-tse mudou enquanto o modal estava aberto. Nada foi publicado: confira os avisos atualizados antes de confirmar.',
          )
        } else {
          notify.warning(
            'O status do envio mudou',
            'O resultado do envio ao gav-tse mudou enquanto o modal estava aberto. Nada foi publicado: confira os avisos atualizados antes de confirmar.',
          )
        }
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
