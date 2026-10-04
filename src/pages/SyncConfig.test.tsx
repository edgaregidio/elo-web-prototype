import { render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { SyncConfig } from './SyncConfig'
import { MainRoutes } from '../routes'
import {
  getSyncConfig,
  listSyncConfigOptions,
  processSyncConfig,
  saveSyncConfigDraft,
} from '../features/sync-config/api/sync-config-api'
import type {
  SyncConfigOption,
  SyncConfigView,
  SyncFilterDocument,
} from '../features/sync-config/types/sync-config.types'
import { ApiError } from '../lib/api/api-error'
import { AuthContext } from '../features/auth/context/auth-context'
import type { User } from '../features/auth/types/auth.types'
import { UnexpectedSyncConfigResponseError } from '../features/sync-config/sync-config-errors'
import { notify } from '../components/@core/CustomToast'

vi.mock('../features/sync-config/api/sync-config-api', () => ({
  getSyncConfig: vi.fn(),
  saveSyncConfigDraft: vi.fn(),
  processSyncConfig: vi.fn(),
  listSyncConfigOptions: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Destino do redirecionamento de quem não é superadmin: um stub, para o
// teste do gate não depender das chamadas da lista de vouchers.
vi.mock('./Vouchers', () => ({ Vouchers: () => <h1>Vouchers</h1> }))

const NAMES: Record<string, SyncConfigOption[]> = {
  tenants: [
    { id: '7', name: 'PORTO ALTO RESORT' },
    { id: '9', name: 'GRAMADO PARKS' },
    { id: '11', name: 'CALDAS NOVAS' },
  ],
  units: [],
  partners: [
    { id: '1026', name: 'Restaurante Serra' },
    { id: '2001', name: 'Hotel Lago' },
  ],
  'gift-types': [
    { id: '12', name: 'Jantar' },
    { id: '34', name: 'Passeio' },
  ],
}

function doc(partial: Partial<SyncFilterDocument> = {}): SyncFilterDocument {
  return { tenants: [], units: [], partners: [], giftTypes: {}, ...partial }
}

const PUBLISHED_DOC = doc({ tenants: ['7', '9'] })

/** Instante recente: um push "pendente" com data fixa no passado já estaria travado. */
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

function processedView(overrides: Partial<SyncConfigView> = {}): SyncConfigView {
  return {
    draft: null,
    published: {
      version: 3,
      document: PUBLISHED_DOC,
      publishedAt: '2026-10-01T12:00:00Z',
      publishedBy: { id: 'u1', name: 'Hugo' },
    },
    lastPush: {
      version: 3,
      requestedAt: '2026-10-01T12:00:00Z',
      acceptedAt: '2026-10-01T12:00:04Z',
      error: null,
    },
    appliedVersion: 3,
    ...overrides,
  }
}

function savedDraftView(document: SyncFilterDocument): SyncConfigView {
  return processedView({
    draft: { document, updatedAt: '2026-10-02T09:00:00Z', updatedBy: { id: 'u1', name: 'Hugo' } },
  })
}

const stateBanner = () => screen.getByRole('status', { name: 'Estado da configuração' })
const processButton = () => screen.getByRole('button', { name: 'Processar configuração' })
const statusPanel = () => screen.getByRole('region', { name: 'Status do processamento' })
/** O valor de uma linha do painel de status, pelo rótulo. */
const statusRow = (label: string) =>
  within(statusPanel()).getByText(label).nextElementSibling?.textContent ?? ''

function renderPage() {
  return renderWithProviders(<SyncConfig />, { user: paganaUser() })
}

describe('SyncConfig', () => {
  beforeEach(() => {
    vi.mocked(listSyncConfigOptions).mockImplementation(async (dimension, params = {}) => {
      const all = NAMES[dimension] ?? []
      const items = params.ids
        ? all.filter((item) => params.ids!.includes(item.id))
        : all.filter((item) =>
            item.name.toLowerCase().includes((params.search ?? '').toLowerCase()),
          )
      return {
        items,
        total: items.length,
        limit: params.limit ?? 20,
        offset: 0,
        complete: true,
      }
    })
  })

  afterEach(() => {
    // reset (e não clear): um `mockResolvedValueOnce` não consumido não vaza
    // para o teste seguinte.
    vi.resetAllMocks()
    // A edição não salva sobrevive em sessionStorage; um teste não herda a do outro.
    sessionStorage.clear()
  })

  it('mostra a configuração processada pelos NOMES e o status do último push', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    renderPage()

    expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
    expect(screen.getByText('GRAMADO PARKS (9)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Processado — versão 3 publicada')
    expect(within(statusPanel()).getByText('Sucesso')).toBeInTheDocument()
    expect(statusRow('Aplicada no gav-tse')).toBe('v3')
    // Dimensão vazia é dita por extenso: "todos", nunca "nenhum".
    expect(screen.getByText('Sem restrição: todos os parceiros sincronizam.')).toBeInTheDocument()
    // Nada a processar: o rascunho é a própria versão publicada.
    expect(processButton()).toBeDisabled()
  })

  it('lista esvaziada só na tela não diz que "todas sincronizam" (ainda não vale)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Remover GRAMADO PARKS (9)' }))

    expect(
      screen.getByText('Lista vazia: publicada assim, todas as empresas sincronizariam.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Sem restrição: todas as empresas sincronizam.')).toBeNull()
  })

  it('editar e salvar o rascunho NÃO processa nada, e os três estados são distintos', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const saved = savedDraftView(doc({ tenants: ['9'] }))
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(saved)
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))

    // 1. Não salvo: nada a processar até salvar.
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
    expect(processButton()).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() => expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc({ tenants: ['9'] })))
    // 2. Salvo, mas explicitamente NÃO aplicado.
    expect(await screen.findByText('Rascunho salvo — ainda NÃO aplicado em produção')).toBeVisible()
    expect(processButton()).toBeEnabled()
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(notify.success).toHaveBeenCalledWith(
      'Rascunho salvo',
      expect.stringMatching(/Nada foi aplicado em produção/),
    )
  })

  it('o servidor gravar outro rascunho que o enviado não é anunciado como "salvo"', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(savedDraftView(doc({ tenants: ['8'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Rascunho salvo diferente do enviado',
        expect.stringMatching(/Confira antes de processar/),
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('salvar de volta exatamente o publicado aceita rascunho nulo como "salvo"', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['7', '9', '5'] })))
    // Servidor que recolhe o rascunho igual ao publicado: `draft: null`.
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: /^Remover ID 5/ }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() => expect(saveSyncConfigDraft).toHaveBeenCalledWith(PUBLISHED_DOC))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Rascunho salvo', expect.any(String)),
    )
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('estreitar avisa que a limpeza dos dados no Elo continua manual', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))

    const warning = screen.getByRole('alert', { name: 'Aviso de estreitamento' })
    expect(warning).toHaveTextContent('Empresas: PORTO ALTO RESORT (7) deixa(m) de sincronizar.')
    expect(warning).toHaveTextContent(/NÃO são apagados automaticamente/)
    expect(warning).toHaveTextContent(/limpeza continua manual/)
  })

  it('"Processar configuração" pede confirmação explícita antes de chamar a API', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(draft))
    vi.mocked(processSyncConfig).mockResolvedValue({
      draft: null,
      published: {
        version: 4,
        document: draft,
        publishedAt: minutesAgo(0),
        publishedBy: { id: 'u1', name: 'Hugo' },
      },
      lastPush: { version: 4, requestedAt: minutesAgo(0), acceptedAt: null, error: null },
      appliedVersion: 3,
    })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))

    // Abrir o modal não processa.
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })
    expect(dialog).toHaveTextContent(/aplicar as mudanças no gav-tse/)
    // O modal repete o aviso de estreitamento do que vai ser publicado.
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/limpeza continua manual/)
    expect(processSyncConfig).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(processSyncConfig).not.toHaveBeenCalled()

    await user.click(processButton())
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() => expect(processSyncConfig).toHaveBeenCalledTimes(1))
    // 3. Processado; o push ainda está pendente no gav-tse.
    await waitFor(() => expect(stateBanner()).toHaveTextContent('Processado — versão 4 publicada'))
    expect(within(statusPanel()).getByText('Pendente')).toBeInTheDocument()
    expect(statusRow('Versão enviada')).toBe('v4')
    expect(statusRow('Aplicada no gav-tse')).toBe('v3')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('recusa do gav-tse aparece como erro e NÃO oferece reenviar a mesma versão', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: '2026-10-01T12:00:00Z',
          acceptedAt: null,
          error: 'partner 1026 has a gift type list but is not in `partners`',
        },
        appliedVersion: 2,
      }),
    )
    renderPage()

    expect(
      await within(
        await screen.findByRole('region', { name: 'Status do processamento' }),
      ).findByText('Erro'),
    ).toBeInTheDocument()
    expect(screen.getByText(/O gav-tse recusou a configuração\./)).toBeInTheDocument()
    // O texto de origem fica recolhido, como detalhe técnico.
    expect(screen.getByText('Detalhe técnico')).toBeInTheDocument()
    // O topo da tela não diz "processado" em verde quando o gav-tse recusou.
    expect(stateBanner()).toHaveTextContent('Versão 3 publicada, mas NÃO aplicada no gav-tse')
    expect(screen.getByText(/Corrija o rascunho e processe uma versão nova/)).toBeInTheDocument()
    expect(processButton()).toBeDisabled()
  })

  it('versão aplicada DESCONHECIDA não é anunciada como divergente', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView({ appliedVersion: null }))
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(statusRow('Aplicada no gav-tse')).toBe('Desconhecida')
    expect(screen.queryByText(/informa a versão/)).not.toBeInTheDocument()
  })

  it('aplicada diferente da publicada, com push aceito, é apontada', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: minutesAgo(1),
          acceptedAt: minutesAgo(1),
          error: null,
        },
        appliedVersion: 2,
      }),
    )
    renderPage()

    expect(await screen.findByText(/o gav-tse ainda informa a v2, não a v3/)).toBeInTheDocument()
  })

  it('o sucesso de um push ANTERIOR não vale pela versão publicada', async () => {
    // Publicada a v4, e o último push registrado ainda é o da v3 (aceito).
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        published: {
          version: 4,
          document: PUBLISHED_DOC,
          publishedAt: minutesAgo(1),
          publishedBy: null,
        },
      }),
    )
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(within(statusPanel()).getByText('Pendente')).toBeInTheDocument()
    expect(screen.getByText(/Aguardando o envio da versão v4 ao gav-tse/)).toBeInTheDocument()
    expect(within(statusPanel()).queryByText('Sucesso')).not.toBeInTheDocument()
  })

  it('uma recarga em segundo plano que falha mantém a tela e as edições', async () => {
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    vi.mocked(getSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
    )
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    await waitFor(() => expect(getSyncConfig).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Atualizar status' })).toBeEnabled(),
    )
    expect(screen.queryByText(/Não foi possível carregar/)).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
  })

  it('rascunho salvo que a tela aponta como inválido não pode ser processado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      savedDraftView(doc({ tenants: ['9'], giftTypes: { '1026': [] } })),
    )
    renderPage()

    expect(
      await screen.findByRole('alert', { name: 'Problemas na configuração' }),
    ).toBeInTheDocument()
    expect(processButton()).toBeDisabled()
  })

  it('push pendente há muito tempo é tratado como travado e libera reprocessar', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: { version: 3, requestedAt: minutesAgo(90), acceptedAt: null, error: null },
        appliedVersion: 2,
      }),
    )
    renderPage()

    expect(await screen.findByText(/Pendente há tempo demais/)).toBeVisible()
    expect(within(statusPanel()).getByText('Travado')).toBeInTheDocument()
    expect(within(statusPanel()).queryByText('Pendente')).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('NÃO aplicada no gav-tse')
    expect(processButton()).toBeEnabled()
  })

  it('travado sem a versão aplicada conhecida diz "sem confirmação", não "NÃO aplicada"', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: { version: 3, requestedAt: minutesAgo(90), acceptedAt: null, error: null },
        appliedVersion: null,
      }),
    )
    renderPage()

    expect(await screen.findByText(/Pendente há tempo demais/)).toBeVisible()
    expect(stateBanner()).toHaveTextContent('sem confirmação de que o gav-tse a aplicou')
    expect(stateBanner()).not.toHaveTextContent('NÃO aplicada')
  })

  it('tirar o último item de uma lista avisa que ela passa a ser TODOS', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Remover GRAMADO PARKS (9)' }))

    expect(screen.getByRole('alert', { name: 'Aviso de alargamento' })).toHaveTextContent(
      'Empresas: passa a sincronizar TODAS as empresas (sem restrição).',
    )
  })

  it('salvar não sobrescreve um rascunho que outro superadmin salvou no meio', async () => {
    const theirs = savedDraftView(doc({ tenants: ['7', '9', '11'] }))
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView()).mockResolvedValue(theirs)
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
    // As alterações continuam na tela, ainda não salvas.
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')

    // Salvar de novo é sobrescrever de propósito.
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))
    await waitFor(() => expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc({ tenants: ['9'] })))
  })

  it('não abre a confirmação se o rascunho mudou no servidor desde que a tela carregou', async () => {
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(savedDraftView(doc({ tenants: ['9'] })))
      .mockResolvedValue(savedDraftView(doc({ tenants: ['11'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(processSyncConfig).not.toHaveBeenCalled()
    // A tela agora mostra o rascunho atual.
    expect(await screen.findByText('CALDAS NOVAS (11)')).toBeInTheDocument()
  })

  it('não processa de novo o que outro superadmin acabou de processar', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(savedDraftView(draft))
      .mockResolvedValue({
        draft: null,
        published: { version: 4, document: draft, publishedAt: minutesAgo(0), publishedBy: null },
        lastPush: { version: 4, requestedAt: minutesAgo(0), acceptedAt: null, error: null },
        appliedVersion: 3,
      })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('edições que se anulam voltam a acompanhar o rascunho do servidor', async () => {
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /CALDAS NOVAS/ }))
    await user.click(screen.getByRole('button', { name: 'Remover CALDAS NOVAS (11)' }))
    expect(stateBanner()).toHaveTextContent('Processado')

    // Outro superadmin salva; a tela, sem edição pendente, acompanha.
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['7'] })))
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    await waitFor(() =>
      expect(stateBanner()).toHaveTextContent('Rascunho salvo — ainda NÃO aplicado'),
    )
    expect(screen.queryByText('GRAMADO PARKS (9)')).not.toBeInTheDocument()
  })

  it('confirma contra o rascunho CONFERIDO ao abrir o modal, mesmo que a tela recarregue', async () => {
    const seen = savedDraftView(doc({ tenants: ['9'] }))
    const theirs = savedDraftView(doc({ tenants: ['11'] }))
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(seen) // carga
      .mockResolvedValueOnce(seen) // conferência ao abrir
      .mockResolvedValue(theirs) // recarga com o modal aberto, e a conferência ao confirmar
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await screen.findByRole('dialog', { name: 'Processar configuração?' })
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))
    expect(await screen.findByText('CALDAS NOVAS (11)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('repetir um envio não conferido, sem rascunho salvo, salva o publicado e processa', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: minutesAgo(5),
          acceptedAt: minutesAgo(5),
          error: 'UNCONFIRMED:get-failed',
        },
        appliedVersion: 2,
      }),
    )
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(savedDraftView(PUBLISHED_DOC))
    vi.mocked(processSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() => expect(processSyncConfig).toHaveBeenCalledTimes(1))
    expect(saveSyncConfigDraft).toHaveBeenCalledWith(PUBLISHED_DOC)
    expect(vi.mocked(saveSyncConfigDraft).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(processSyncConfig).mock.invocationCallOrder[0],
    )
  })

  it('a versão confirmada pelo gav-tse não exibe o erro de um push antigo', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        published: {
          version: 4,
          document: PUBLISHED_DOC,
          publishedAt: minutesAgo(5),
          publishedBy: null,
        },
        lastPush: { version: 3, requestedAt: minutesAgo(60), acceptedAt: null, error: 'schema' },
        appliedVersion: 4,
      }),
    )
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(within(statusPanel()).getByText('Sucesso')).toBeInTheDocument()
    expect(screen.queryByText(/recusou a configuração/)).not.toBeInTheDocument()
    expect(within(statusPanel()).queryByText('Versão enviada')).not.toBeInTheDocument()
    expect(processButton()).toBeDisabled()
  })

  it('push aceito com o gav-tse ainda na versão anterior fica pendente, não verde', async () => {
    // Logo após o 202 é só o atraso de o gav-tse recarregar: aguarda (e, se
    // não resolver, cai no corte de travado) em vez de oferecer reprocessar já.
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: minutesAgo(1),
          acceptedAt: minutesAgo(1),
          error: null,
        },
        appliedVersion: 2,
      }),
    )
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(stateBanner()).toHaveTextContent('aguardando o gav-tse aplicar')
    expect(within(statusPanel()).getByText('Pendente')).toBeInTheDocument()
    expect(processButton()).toBeDisabled()
  })

  it('a edição não salva volta ao reabrir a tela (navegação interna)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    const first = renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    first.unmount()
    renderPage()

    await screen.findByText('GRAMADO PARKS (9)')
    expect(screen.queryByText('PORTO ALTO RESORT (7)')).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
  })

  it('outro superadmin na mesma aba não herda a edição não salva', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    const first = renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    first.unmount()
    renderWithProviders(<SyncConfig />, { user: paganaUser({ id: 'outro-superadmin' }) })

    expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Processado')
  })

  it('troca de usuário com a tela aberta não leva a edição do anterior', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    // O mesmo componente montado, com o usuário da sessão trocado por fora.
    function Harness() {
      const [current, setCurrent] = useState<User>(paganaUser())
      return (
        <QueryClientProvider client={queryClient}>
          <AuthContext.Provider
            value={{
              user: current,
              isAuthenticated: true,
              isInitializing: false,
              isLoggingIn: false,
              loginError: null,
              noActiveMembership: false,
              login: async () => {},
              logout: () => {},
            }}
          >
            <button onClick={() => setCurrent(paganaUser({ id: 'outro-superadmin' }))}>
              trocar usuário
            </button>
            <SyncConfig />
          </AuthContext.Provider>
        </QueryClientProvider>
      )
    }
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')

    await user.click(screen.getByRole('button', { name: 'trocar usuário' }))

    expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Processado')
    expect(sessionStorage.getItem('pagana:sync-config:local-edit:outro-superadmin')).toBeNull()
  })

  it('troca de usuário fecha a confirmação aberta pelo anterior', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    function Harness() {
      const [current, setCurrent] = useState<User>(paganaUser())
      return (
        <QueryClientProvider client={queryClient}>
          <AuthContext.Provider
            value={{
              user: current,
              isAuthenticated: true,
              isInitializing: false,
              isLoggingIn: false,
              loginError: null,
              noActiveMembership: false,
              login: async () => {},
              logout: () => {},
            }}
          >
            <button onClick={() => setCurrent(paganaUser({ id: 'outro-superadmin' }))}>
              trocar usuário
            </button>
            <SyncConfig />
          </AuthContext.Provider>
        </QueryClientProvider>
      )
    }
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'trocar usuário' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('edição guardada igual ao rascunho do servidor volta a acompanhar o servidor', async () => {
    sessionStorage.setItem(
      'pagana:sync-config:local-edit:test-user-id',
      JSON.stringify({ document: PUBLISHED_DOC, base: doc({ tenants: ['7'] }) }),
    )
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(stateBanner()).toHaveTextContent('Processado')

    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['11'] })))
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    expect(await screen.findByText('CALDAS NOVAS (11)')).toBeInTheDocument()
  })

  it('"Atualizar status" que falha avisa e marca o painel como desatualizado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValueOnce(processedView())
    const user = userEvent.setup()
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    vi.mocked(getSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
    )
    await user.click(screen.getByRole('button', { name: 'Atualizar status' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Não foi possível atualizar', expect.any(String)),
    )
    expect(within(statusPanel()).getByText(/A última atualização falhou/)).toBeInTheDocument()
  })

  it('o reenvio não apaga um rascunho que outro superadmin salvou no meio', async () => {
    const failedPush = processedView({
      lastPush: {
        version: 3,
        requestedAt: minutesAgo(5),
        acceptedAt: minutesAgo(5),
        error: 'UNCONFIRMED:get-failed',
      },
      appliedVersion: 2,
    })
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(failedPush) // carga
      .mockResolvedValueOnce(failedPush) // conferência ao abrir
      .mockResolvedValue(savedDraftView(doc({ tenants: ['11'] }))) // conferência ao confirmar
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('o reenvio não republica uma versão antiga sobre uma mais nova de outro superadmin', async () => {
    const failedPush = processedView({
      lastPush: {
        version: 3,
        requestedAt: minutesAgo(5),
        acceptedAt: minutesAgo(5),
        error: 'UNCONFIRMED:get-failed',
      },
      appliedVersion: 2,
    })
    const newer = processedView({
      published: {
        version: 4,
        document: PUBLISHED_DOC,
        publishedAt: minutesAgo(0),
        publishedBy: null,
      },
      lastPush: { version: 4, requestedAt: minutesAgo(0), acceptedAt: null, error: null },
      appliedVersion: 2,
    })
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(failedPush) // carga
      .mockResolvedValueOnce(failedPush) // conferência ao abrir
      .mockResolvedValue(newer) // conferência ao confirmar: outro processou a v4
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('O rascunho mudou', expect.any(String)),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('não processa um rascunho novo com o envio da versão anterior ainda a caminho', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...savedDraftView(doc({ tenants: ['9'] })),
      lastPush: { version: 3, requestedAt: minutesAgo(2), acceptedAt: null, error: null },
      appliedVersion: 2,
    })
    renderPage()

    expect(await screen.findByText(/O envio da versão anterior ainda está a caminho/)).toBeVisible()
    expect(processButton()).toBeDisabled()
  })

  it('resposta fora do formato conhecido para a tela, sem mostrar "sem restrição"', async () => {
    vi.mocked(getSyncConfig).mockRejectedValue(
      new UnexpectedSyncConfigResponseError('draft sem documento válido'),
    )
    renderPage()

    expect(
      await screen.findByText(/formato que esta tela não reconhece\. Nada foi alterado/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Sem restrição/)).not.toBeInTheDocument()
  })

  it('no estado vazio, salvar grava explicitamente o filtro vazio (tudo)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue({
      draft: null,
      published: null,
      lastPush: null,
      appliedVersion: null,
    })
    vi.mocked(saveSyncConfigDraft).mockResolvedValue({
      draft: { document: doc(), updatedAt: minutesAgo(0), updatedBy: null },
      published: null,
      lastPush: null,
      appliedVersion: null,
    })
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText(/Nada salvo ainda/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() => expect(saveSyncConfigDraft).toHaveBeenCalledWith(doc()))
    expect(await screen.findByText('Rascunho salvo — ainda NÃO aplicado em produção')).toBeVisible()
  })

  it('processar sem versão nova na resposta não anuncia sucesso', async () => {
    const saved = savedDraftView(doc({ tenants: ['9'] }))
    vi.mocked(getSyncConfig).mockResolvedValue(saved)
    vi.mocked(processSyncConfig).mockResolvedValue(saved) // ainda v3
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Nenhuma versão nova publicada',
        expect.any(String),
      ),
    )
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('com a versão publicada não confirmada no gav-tse, os avisos dizem que a base é incerta', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue({
      ...savedDraftView(doc({ tenants: ['7', '9'], units: ['153'] })),
      lastPush: { version: 3, requestedAt: minutesAgo(5), acceptedAt: null, error: '400' },
      appliedVersion: 2,
    })
    renderPage()

    expect(
      await screen.findByRole('note', { name: 'Base dos avisos não confirmada' }),
    ).toHaveTextContent('não confirma aplicada (ele informa a v2)')
  })

  it('a primeira publicação avisa que substitui o filtro que o gav-tse usa hoje', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue({
      draft: { document: doc({ tenants: ['7'] }), updatedAt: minutesAgo(1), updatedBy: null },
      published: null,
      lastPush: null,
      appliedVersion: null,
    })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })

    expect(within(dialog).getByRole('note', { name: 'Primeira publicação' })).toHaveTextContent(
      'SUBSTITUI o filtro que o gav-tse usa hoje',
    )
  })

  it('falha ao preparar o reenvio é dita como tal, não como recusa do processamento', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: minutesAgo(5),
          acceptedAt: minutesAgo(5),
          error: 'UNCONFIRMED:get-failed',
        },
        appliedVersion: 2,
      }),
    )
    vi.mocked(saveSyncConfigDraft).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 422', status: 422 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao reenviar',
        expect.stringMatching(/preparar o reenvio/),
      ),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('falha incerta ao preparar o reenvio avisa que o rascunho pode ter sido regravado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: minutesAgo(5),
          acceptedAt: minutesAgo(5),
          error: 'UNCONFIRMED:get-failed',
        },
        appliedVersion: 2,
      }),
    )
    vi.mocked(saveSyncConfigDraft).mockRejectedValue(new Error('rede'))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao reenviar',
        expect.stringMatching(/rascunho do servidor foi regravado/),
      ),
    )
    expect(processSyncConfig).not.toHaveBeenCalled()
  })

  it('resposta ilegível DEPOIS de salvar não afirma que nada mudou', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(saveSyncConfigDraft).mockRejectedValue(
      new UnexpectedSyncConfigResponseError('draft sem documento válido'),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao salvar',
        expect.stringMatching(/pode ter sido aplicada/),
      ),
    )
  })

  it('falha de servidor no processamento não afirma que nada foi publicado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    vi.mocked(processSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 504', status: 504 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Resultado incerto',
        expect.stringMatching(/pode ter sido aplicada/),
      ),
    )
  })

  it('salvar o filtro vazio com conflito não fala de alterações que o operador não fez', async () => {
    const empty = { draft: null, published: null, lastPush: null, appliedVersion: null }
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(empty)
      .mockResolvedValue(savedDraftView(doc({ tenants: ['11'] })))
    const user = userEvent.setup()
    renderPage()

    await screen.findByText(/Nada salvo ainda/)
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'O rascunho mudou',
        expect.stringMatching(/Nada foi gravado/),
      ),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
  })

  it('clicar duas vezes em confirmar dispara um processamento só', async () => {
    const draft = doc({ tenants: ['9'] })
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(draft))
    vi.mocked(processSyncConfig).mockResolvedValue({
      draft: null,
      published: { version: 4, document: draft, publishedAt: minutesAgo(0), publishedBy: null },
      lastPush: { version: 4, requestedAt: minutesAgo(0), acceptedAt: null, error: null },
      appliedVersion: 3,
    })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const confirm = await screen.findByRole('button', { name: 'Sim, processar e aplicar' })
    await user.dblClick(confirm)

    await waitFor(() => expect(processSyncConfig).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(processSyncConfig).toHaveBeenCalledTimes(1)
  })

  it('salvar o que o servidor já tem não é relatado como conflito', async () => {
    // Uma gravação anterior chegou, mas a resposta se perdeu: o servidor já tem o documento.
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(processedView())
      .mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Rascunho já salvo', expect.any(String)),
    )
    expect(notify.warning).not.toHaveBeenCalled()
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
  })

  it('falha de servidor ao salvar diz que a gravação pode ter chegado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(saveSyncConfigDraft).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 504', status: 504 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao salvar',
        expect.stringMatching(/pode ter sido aplicada/),
      ),
    )
  })

  it('falha na releitura antes de salvar diz que nada foi gravado', async () => {
    vi.mocked(getSyncConfig)
      .mockResolvedValueOnce(processedView())
      .mockRejectedValueOnce(
        new ApiError({ message: 'A API respondeu com status 503', status: 503 }),
      )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao salvar',
        expect.stringMatching(/Nada foi gravado/),
      ),
    )
    expect(saveSyncConfigDraft).not.toHaveBeenCalled()
  })

  it('a primeira versão publicada conta como nova mesmo que seja a v0', async () => {
    const draft = doc({ tenants: ['7'] })
    vi.mocked(getSyncConfig).mockResolvedValue({
      draft: { document: draft, updatedAt: minutesAgo(1), updatedBy: null },
      published: null,
      lastPush: null,
      appliedVersion: null,
    })
    vi.mocked(processSyncConfig).mockResolvedValue({
      draft: null,
      published: { version: 0, document: draft, publishedAt: minutesAgo(0), publishedBy: null },
      lastPush: { version: 0, requestedAt: minutesAgo(0), acceptedAt: null, error: null },
      appliedVersion: null,
    })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Processamento iniciado', expect.any(String)),
    )
  })

  it('gav-tse numa versão mais nova que a publicada é apontado, nunca verde', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView({ appliedVersion: 10 }))
    renderPage()

    expect(await screen.findByText(/mais nova que a v3 publicada/)).toBeInTheDocument()
    expect(stateBanner()).not.toHaveTextContent('aceita pelo gav-tse')
  })

  it('o modal de reenvio diz que é reenvio, não um rascunho novo', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: minutesAgo(5),
          acceptedAt: minutesAgo(5),
          error: 'UNCONFIRMED:get-failed',
        },
        appliedVersion: 2,
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    const dialog = await screen.findByRole('dialog', { name: 'Processar configuração?' })

    expect(dialog).toHaveTextContent(/reenviar a versão publicada ao gav-tse/)
    expect(dialog).not.toHaveTextContent(/publicar o rascunho salvo/)
  })

  it('push aceito com o gav-tse numa versão MAIS NOVA não aparece como sucesso', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView({ appliedVersion: 7 }))
    renderPage()

    await screen.findByText('PORTO ALTO RESORT (7)')
    expect(within(statusPanel()).queryByText('Sucesso')).not.toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('o gav-tse informa a v7')
    expect(screen.queryByText(/recusou/)).not.toBeInTheDocument()
  })

  it('PATCH do reenvio com rascunho nulo (= o publicado) segue para o POST e diz o desfecho', async () => {
    const stuck = processedView({
      lastPush: {
        version: 3,
        requestedAt: minutesAgo(5),
        acceptedAt: minutesAgo(5),
        error: 'UNCONFIRMED:get-failed',
      },
      appliedVersion: 2,
    })
    vi.mocked(getSyncConfig).mockResolvedValue(stuck)
    // O servidor recolhe o rascunho igual ao publicado...
    vi.mocked(saveSyncConfigDraft).mockResolvedValue({ ...stuck, draft: null })
    // ...e o POST não publica nada novo.
    vi.mocked(processSyncConfig).mockResolvedValue(stuck)
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith(
        'Nenhuma versão nova publicada',
        expect.stringMatching(/reenvio sem publicar uma versão nova/),
      ),
    )
    expect(processSyncConfig).toHaveBeenCalledTimes(1)
    expect(notify.success).not.toHaveBeenCalled()
  })

  it('o seletor não oferece o que já está escolhido', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))

    expect(await screen.findByRole('option', { name: /CALDAS NOVAS/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /PORTO ALTO RESORT/ })).not.toBeInTheDocument()
    // Página fixa e folgada (o cache é por termo): os escolhidos são escondidos na exibição.
    expect(listSyncConfigOptions).toHaveBeenCalledWith(
      'tenants',
      expect.objectContaining({ limit: 50 }),
    )
  })

  it('item tirado da lista volta a ser oferecido no seletor na hora (sem esperar o cache)', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))
    await screen.findByRole('option', { name: /CALDAS NOVAS/ })
    expect(screen.queryByRole('option', { name: /PORTO ALTO RESORT/ })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Remover PORTO ALTO RESORT (7)' }))
    await user.click(within(tenants).getByRole('combobox'))

    expect(await screen.findByRole('option', { name: /PORTO ALTO RESORT/ })).toBeInTheDocument()
  })

  describe('reenvio quando outro superadmin publica no meio', () => {
    const NEWER_DOC = doc({ tenants: ['9'] })
    const newerPublished = {
      version: 4,
      document: NEWER_DOC,
      publishedAt: minutesAgo(0),
      publishedBy: null,
    }

    beforeEach(() => {
      vi.mocked(getSyncConfig).mockResolvedValue(
        processedView({
          lastPush: {
            version: 3,
            requestedAt: minutesAgo(5),
            acceptedAt: minutesAgo(5),
            error: 'UNCONFIRMED:get-failed',
          },
          appliedVersion: 2,
        }),
      )
      // O PATCH do reenvio gravou o publicado ANTIGO como rascunho, e a
      // resposta revela a v4 de outro superadmin.
      vi.mocked(saveSyncConfigDraft).mockResolvedValueOnce({
        ...savedDraftView(PUBLISHED_DOC),
        published: newerPublished,
      })
    })

    async function confirmRetry() {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
      await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))
    }

    it('para sem processar e devolve o rascunho à versão nova', async () => {
      vi.mocked(saveSyncConfigDraft).mockResolvedValueOnce({
        ...savedDraftView(NEWER_DOC),
        published: newerPublished,
      })
      await confirmRetry()

      await waitFor(() =>
        expect(notify.warning).toHaveBeenCalledWith(
          'O rascunho mudou',
          expect.stringMatching(/o rascunho voltou a ser a v4/),
        ),
      )
      expect(saveSyncConfigDraft).toHaveBeenLastCalledWith(NEWER_DOC)
      expect(processSyncConfig).not.toHaveBeenCalled()
    })

    it('devolução respondida com rascunho nulo (= o publicado) conta como devolvida', async () => {
      vi.mocked(saveSyncConfigDraft).mockResolvedValueOnce({
        ...processedView(),
        published: newerPublished,
      })
      await confirmRetry()

      await waitFor(() =>
        expect(notify.warning).toHaveBeenCalledWith(
          'O rascunho mudou',
          expect.stringMatching(/o rascunho voltou a ser a v4/),
        ),
      )
      expect(notify.error).not.toHaveBeenCalled()
    })

    it('se não consegue devolver, diz que o rascunho ficou antigo e não deve ser processado', async () => {
      vi.mocked(saveSyncConfigDraft).mockRejectedValueOnce(new Error('rede'))
      await confirmRetry()

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'O rascunho mudou',
          expect.stringMatching(/NÃO o processe \(desfaria a v4\)/),
        ),
      )
      expect(processSyncConfig).not.toHaveBeenCalled()
    })
  })

  it('recusa do POST num reenvio não manda revisar rascunho', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      processedView({
        lastPush: {
          version: 3,
          requestedAt: minutesAgo(5),
          acceptedAt: minutesAgo(5),
          error: 'UNCONFIRMED:get-failed',
        },
        appliedVersion: 2,
      }),
    )
    vi.mocked(saveSyncConfigDraft).mockResolvedValue(savedDraftView(PUBLISHED_DOC))
    vi.mocked(processSyncConfig).mockRejectedValue(
      new ApiError({ message: 'A API respondeu com status 422', status: 422 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao reenviar',
        expect.stringMatching(/recusou o reenvio da versão publicada/),
      ),
    )
  })

  it('422 no processamento diz que nada foi publicado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(savedDraftView(doc({ tenants: ['9'] })))
    vi.mocked(processSyncConfig).mockRejectedValueOnce(
      new ApiError({ message: 'A API respondeu com status 422', status: 422 }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Processar configuração' }))
    await user.click(await screen.findByRole('button', { name: 'Sim, processar e aplicar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao processar',
        expect.stringMatching(/validação do gav-tse e nada foi publicado/),
      ),
    )
  })

  it('acrescenta pelo seletor por nome, nunca por id digitado', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    const user = userEvent.setup()
    renderPage()

    const tenants = await screen.findByRole('region', { name: 'Empresas' })
    await user.click(within(tenants).getByRole('combobox'))
    await user.type(within(tenants).getByRole('combobox'), 'caldas')
    await user.click(await screen.findByRole('option', { name: /CALDAS NOVAS/ }))

    expect(within(tenants).getByText('CALDAS NOVAS (11)')).toBeInTheDocument()
    expect(stateBanner()).toHaveTextContent('Alterações não salvas')
  })

  it('restringir tipos de brinde de um parceiro exige ao menos um tipo antes de salvar', async () => {
    vi.mocked(getSyncConfig).mockResolvedValue(
      savedDraftView(doc({ tenants: ['7', '9'], partners: ['1026'] })),
    )
    const user = userEvent.setup()
    renderPage()

    const section = await screen.findByRole('region', { name: 'Tipos de brinde por parceiro' })
    await user.click(within(section).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /Restaurante Serra/ }))

    const group = within(section).getByRole('group', {
      name: 'Tipos de brinde de Restaurante Serra (1026)',
    })
    expect(group).toHaveTextContent(/Escolha ao menos um tipo/)
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled()

    await user.click(within(group).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /Jantar/ }))

    expect(within(group).getByText('Jantar (12)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeEnabled()
  })
  it('restrição de tipos de parceiro que fica fora da lista de Parceiros bloqueia o salvar', async () => {
    // Parceiros vazia (= todos) com restrição para 1026; acrescentar OUTRO
    // parceiro à lista deixa a chave 1026 órfã, que o gav-tse recusaria.
    vi.mocked(getSyncConfig).mockResolvedValue(
      savedDraftView(doc({ tenants: ['7', '9'], giftTypes: { '1026': ['12'] } })),
    )
    const user = userEvent.setup()
    renderPage()

    const partners = await screen.findByRole('region', { name: 'Parceiros' })
    await user.click(within(partners).getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: /Hotel Lago/ }))

    expect(screen.getByRole('alert', { name: 'Problemas na configuração' })).toHaveTextContent(
      /fora da lista de Parceiros/,
    )
    expect(
      screen.getByRole('group', { name: 'Tipos de brinde de Restaurante Serra (1026)' }),
    ).toHaveTextContent(/não está na lista de Parceiros/)
    expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled()
  })
})

describe('SyncConfig — acesso só de superadmin', () => {
  beforeEach(() => {
    vi.mocked(getSyncConfig).mockResolvedValue(processedView())
    vi.mocked(listSyncConfigOptions).mockResolvedValue({
      items: [],
      total: 0,
      limit: 0,
      offset: 0,
      complete: true,
    })
  })

  afterEach(() => {
    // reset (e não clear): um `mockResolvedValueOnce` não consumido não vaza
    // para o teste seguinte.
    vi.resetAllMocks()
    // A edição não salva sobrevive em sessionStorage; um teste não herda a do outro.
    sessionStorage.clear()
  })

  it('quem não é Pagana não vê o menu e é redirecionado ao acessar a rota direto', async () => {
    renderWithProviders(<MainRoutes />, {
      user: paganaUser({ pagana: false, permissions: [] }),
      initialEntries: ['/sync-config'],
    })

    expect(await screen.findByRole('heading', { name: 'Vouchers' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Configuração global de sincronização' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Sincronização global')).not.toBeInTheDocument()
    expect(getSyncConfig).not.toHaveBeenCalled()
  })

  it('superadmin Pagana vê o menu e a tela', async () => {
    renderWithProviders(<MainRoutes />, {
      user: paganaUser({ permissions: [] }),
      initialEntries: ['/sync-config'],
    })

    expect(
      await screen.findByRole('heading', { name: 'Configuração global de sincronização' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Sincronização global')).toBeInTheDocument()
  })
})
