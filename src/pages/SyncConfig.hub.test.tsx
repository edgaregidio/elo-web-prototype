import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { SyncConfig } from './SyncConfig'
import {
  getSyncConfig,
  getSyncConfigStatus,
  listSyncConfigOptions,
} from '../features/sync-config/api/sync-config-api'
import { listCompanies, listCompanyUnits } from '../features/companies/api/companies-api'
import { getSyncPolicyStatus } from '../features/sync-policy/api/sync-policy-api'
import { getUser } from '../features/users/api/users-api'
import type { BusinessUnit, Company } from '../features/companies/types/company.types'
import type {
  SyncConfigRemote,
  SyncConfigView,
  SyncFilterDocument,
} from '../features/sync-config/types/sync-config.types'
import type { User } from '../features/auth/types/auth.types'

vi.mock('../features/sync-config/api/sync-config-api', () => ({
  getSyncConfig: vi.fn(),
  getSyncConfigStatus: vi.fn(),
  saveSyncConfigDraft: vi.fn(),
  processSyncConfig: vi.fn(),
  listSyncConfigOptions: vi.fn(),
}))
vi.mock('../features/companies/api/companies-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/companies/api/companies-api')>()),
  listCompanies: vi.fn(),
  listCompanyUnits: vi.fn(),
}))
vi.mock('../features/sync-policy/api/sync-policy-api', () => ({
  getSyncPolicyStatus: vi.fn(),
  writeCompanySyncPolicy: vi.fn(),
  writeUnitSyncPolicy: vi.fn(),
}))
vi.mock('../features/users/api/users-api', () => ({ getUser: vi.fn() }))
vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

/**
 * PP-345 — a página "Sincronização com o TSE": o recorte global e a política no
 * mesmo lugar. Os testes da seção do recorte em si continuam em
 * `SyncConfig.test.tsx`; aqui ficam a abertura no filtro vigente, os dois
 * portões do efeito combinado, a faixa de status e as permissões.
 */

const doc = (partial: Partial<SyncFilterDocument> = {}): SyncFilterDocument => ({
  tenants: [],
  units: [],
  partners: [],
  giftTypes: {},
  ...partial,
})

const EMPTY_VIEW: SyncConfigView = {
  draft: null,
  published: null,
  draftDiffersFromPublished: false,
  push: {
    status: 'NEVER_PUBLISHED',
    version: null,
    requestedAt: null,
    acceptedAt: null,
    error: null,
    backfillJobs: [],
  },
}

const PUBLISHED_VIEW: SyncConfigView = {
  draft: { ...doc({ tenants: ['7'] }), revision: 2, updatedBy: null, updatedAt: null },
  published: {
    version: 3,
    filter: doc({ tenants: ['7'] }),
    publishedBy: null,
    publishedAt: '2026-10-01T12:00:00Z',
    draftRevision: 2,
  },
  draftDiffersFromPublished: false,
  push: {
    status: 'CONFIRMED',
    version: 3,
    requestedAt: '2026-10-01T12:00:01Z',
    acceptedAt: '2026-10-01T12:00:04Z',
    error: null,
    backfillJobs: [],
  },
}

const remote = (partial: Partial<SyncConfigRemote> = {}): SyncConfigRemote => ({
  reachable: true,
  refreshing: false,
  present: true,
  version: 3,
  appliedAt: '2026-10-01T12:05:00Z',
  receivedAt: '2026-10-01T12:00:04Z',
  source: 'database',
  matchesPublished: true,
  filter: doc({ tenants: ['7'] }),
  error: null,
  readAt: new Date().toISOString(),
  ...partial,
})

function serve(view: SyncConfigView, live: SyncConfigRemote) {
  vi.mocked(getSyncConfig).mockResolvedValue(view)
  vi.mocked(getSyncConfigStatus).mockResolvedValue({ push: view.push, remote: live })
}

const ACTIVE_ROW = {
  status: 'ACTIVE',
  syncVouchers: true,
  sendIssuedEmail: false,
  syncFrom: '2026-05-29T03:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
}

const company = (over: Partial<Company>): Company => ({
  id: 'c-x',
  name: 'EMPRESA',
  acronym: null,
  document: null,
  tseId: null,
  policy: { status: 'INACTIVE', syncVouchers: false, sendIssuedEmail: false, syncFrom: null },
  policyRow: null,
  scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
  createdAt: '',
  updatedAt: '',
  ...over,
})

/** No recorte (tenants ['7']) e SEM política. */
const SEM_POLITICA = company({ id: 'c-7', name: 'PORTO ALTO RESORT', tseId: '7' })
/** Política ativa, mas FORA do recorte. */
const FORA_DO_RECORTE = company({
  id: 'c-9',
  name: 'GRAMADO PARKS',
  tseId: '9',
  policyRow: ACTIVE_ROW,
  policy: {
    status: 'ACTIVE',
    syncVouchers: true,
    sendIssuedEmail: false,
    syncFrom: ACTIVE_ROW.syncFrom,
  },
  scopeEntry: { included: true, wholeCompany: true, syncFrom: ACTIVE_ROW.syncFrom },
})
/** No recorte, política ativa LISTANDO unidades. */
const LISTANDO = company({
  id: 'c-7b',
  name: 'CALDAS NOVAS',
  tseId: '7',
  policyRow: ACTIVE_ROW,
  policy: {
    status: 'ACTIVE',
    syncVouchers: true,
    sendIssuedEmail: false,
    syncFrom: ACTIVE_ROW.syncFrom,
  },
  scopeEntry: { included: true, wholeCompany: false, syncFrom: ACTIVE_ROW.syncFrom },
})

const unit = (over: Partial<BusinessUnit>): BusinessUnit => ({
  id: 'u-x',
  name: 'Sala',
  companyId: 'c-7b',
  address: null,
  cityText: null,
  cityId: null,
  city: null,
  active: true,
  activatable: true,
  tseId: null,
  policy: {
    status: 'ACTIVE',
    syncVouchers: true,
    sendIssuedEmail: false,
    syncFrom: ACTIVE_ROW.syncFrom,
  },
  policyRow: null,
  scopeEntry: { included: false, syncFrom: null, syncFromInherited: false },
  createdAt: '',
  updatedAt: '',
  ...over,
})

function serveCompanies(items: Company[]) {
  vi.mocked(listCompanies).mockResolvedValue({ items, total: items.length, limit: 20, offset: 0 })
}

function servePolicyStatus(pushVersion = 12, remoteVersion = 11) {
  vi.mocked(getSyncPolicyStatus).mockResolvedValue({
    push: {
      status: 'PENDING',
      version: pushVersion,
      requestedAt: null,
      acceptedAt: null,
      error: null,
    },
    remote: {
      reachable: true,
      present: true,
      version: remoteVersion,
      receivedAt: null,
      appliedAt: null,
      matchesPublished: false,
      ledgerActive: 3,
      ledgerFrozen: 0,
      error: null,
      readAt: new Date().toISOString(),
    },
  })
}

const BOTH = ['canManageGlobalSyncConfig', 'canConfigureCompanySync', 'canViewCompanyStructure']

function renderAs(user: User) {
  return renderWithProviders(<SyncConfig />, { user })
}

const companyItem = (name: string) => screen.findByRole('listitem', { name: `Empresa ${name}` })

describe('Sincronização com o TSE (PP-345)', () => {
  beforeEach(() => {
    vi.mocked(listSyncConfigOptions).mockResolvedValue({
      items: [{ tseId: '7', name: 'PORTO ALTO RESORT', orphaned: false }],
      total: 1,
      limit: 20,
      offset: 0,
      intact: true,
      hasMore: false,
      complete: true,
    })
    vi.mocked(getUser).mockResolvedValue({ name: 'Hugo', login: 'hugo' } as Awaited<
      ReturnType<typeof getUser>
    >)
    serveCompanies([])
    servePolicyStatus()
  })

  afterEach(() => {
    vi.resetAllMocks()
    sessionStorage.clear()
  })

  describe('abre no filtro vigente (R3.11)', () => {
    it('sem histórico no Elo, os campos abrem no filtro EM VIGOR lá, marcado como vigente', async () => {
      serve(EMPTY_VIEW, remote({ version: 0, source: 'secret', matchesPublished: null }))
      renderAs(paganaUser({ permissions: ['canManageGlobalSyncConfig'] }))

      expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
      const banner = screen.getByRole('status', { name: 'Estado da configuração' })
      expect(banner).toHaveTextContent('Vigente no gav-tse, ainda não publicado por esta tela')
      expect(screen.getAllByRole('note', { name: 'Primeira publicação' })[0]).toHaveTextContent(
        'o que as listas acima mostram, lido ao vivo da configuração de ambiente',
      )
    })

    it('sem o filtro de lá (gav-tse fora), abre vazio e lembra que vazio é TODOS', async () => {
      serve(
        EMPTY_VIEW,
        remote({
          reachable: false,
          present: null,
          version: null,
          filter: null,
          matchesPublished: null,
        }),
      )
      renderAs(paganaUser({ permissions: ['canManageGlobalSyncConfig'] }))

      const note = await screen.findByRole('note', { name: 'Primeira publicação' })
      expect(note).toHaveTextContent('vazia quer dizer TODOS')
      expect(screen.queryByText('PORTO ALTO RESORT (7)')).not.toBeInTheDocument()
      expect(screen.getByRole('status', { name: 'Estado da configuração' })).toHaveAttribute(
        'data-state',
        'empty',
      )
    })

    it('até o filtro de lá chegar, a edição fica travada (o vazio seria TODOS)', async () => {
      vi.mocked(getSyncConfig).mockResolvedValue(EMPTY_VIEW)
      let release!: (value: { push: SyncConfigView['push']; remote: SyncConfigRemote }) => void
      vi.mocked(getSyncConfigStatus).mockReturnValue(new Promise((resolve) => (release = resolve)))
      renderAs(paganaUser({ permissions: ['canManageGlobalSyncConfig'] }))

      expect(
        await screen.findByText('Lendo o filtro em vigor no gav-tse antes de liberar a edição...'),
      ).toBeInTheDocument()
      const tenants = screen.getByRole('region', { name: 'Empresas' })
      expect(within(tenants).getByRole('textbox', { name: 'ID do TSE de empresa' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled()

      release({ push: EMPTY_VIEW.push, remote: remote({ version: 0, source: 'secret' }) })
      expect(await screen.findByText('PORTO ALTO RESORT (7)')).toBeInTheDocument()
      expect(within(tenants).getByRole('textbox', { name: 'ID do TSE de empresa' })).toBeEnabled()
      expect(screen.getByRole('status', { name: 'Estado da configuração' })).toHaveAttribute(
        'data-state',
        'inherited',
      )
    })
  })

  describe('efeito combinado (R3.7, R3.12)', () => {
    beforeEach(() => serve(PUBLISHED_VIEW, remote()))

    it('portão "falta política": empresa no recorte, sem política', async () => {
      serveCompanies([SEM_POLITICA])
      renderAs(paganaUser({ permissions: BOTH }))
      const item = await companyItem('PORTO ALTO RESORT')
      await waitFor(() =>
        expect(within(item).getByText('Não sincroniza: falta política')).toBeInTheDocument(),
      )
    })

    it('portão "fora do filtro global": política ativa, tseId fora de tenants', async () => {
      serveCompanies([FORA_DO_RECORTE])
      renderAs(paganaUser({ permissions: BOTH }))
      const item = await companyItem('GRAMADO PARKS')
      await waitFor(() =>
        expect(within(item).getByText('Não sincroniza: fora do filtro global')).toBeInTheDocument(),
      )
    })

    it('os dois abertos: sincroniza desde a data; a irmã não listada não sincroniza', async () => {
      serveCompanies([LISTANDO])
      vi.mocked(listCompanyUnits).mockResolvedValue({
        items: [
          unit({
            id: 'u-1',
            name: 'Sala Listada',
            tseId: '152',
            policyRow: ACTIVE_ROW,
            scopeEntry: { included: true, syncFrom: ACTIVE_ROW.syncFrom, syncFromInherited: true },
          }),
          unit({ id: 'u-2', name: 'Sala Irmã', tseId: '153' }),
        ],
        total: 2,
        limit: 200,
        offset: 0,
      })
      const user = userEvent.setup()
      renderAs(paganaUser({ permissions: BOTH }))
      const item = await companyItem('CALDAS NOVAS')
      await waitFor(() =>
        expect(within(item).getByText('Sincroniza desde 29/05/2026')).toBeInTheDocument(),
      )
      await user.click(within(item).getByRole('button', { name: 'Unidades' }))
      const irma = await screen.findByRole('listitem', { name: 'Unidade Sala Irmã' })
      expect(irma).toHaveTextContent(
        'Não sincroniza: a empresa lista unidades e esta não tem política própria',
      )
      expect(screen.getByRole('listitem', { name: 'Unidade Sala Listada' })).toHaveTextContent(
        'Sincroniza desde 29/05/2026',
      )
    })
  })

  it('faixa de status: recorte publicado × em vigor, e a política publicada × em vigor', async () => {
    serve(PUBLISHED_VIEW, remote())
    servePolicyStatus(12, 11)
    renderAs(paganaUser({ permissions: BOTH }))
    const strip = await screen.findByRole('region', { name: 'Status dos envios ao gav-tse' })
    await waitFor(() =>
      expect(strip).toHaveTextContent('Publicada v3 · aceita pelo gav-tse · em vigor v3'),
    )
    await waitFor(() =>
      expect(strip).toHaveTextContent('Publicada v12 · enviando ao gav-tse · em vigor v11'),
    )
  })

  describe('permissões (R3.2)', () => {
    it('só a política: nenhuma chamada a /sync-config, nota do recorte, política editável', async () => {
      serveCompanies([FORA_DO_RECORTE])
      renderAs(
        paganaUser({
          pagana: false,
          permissions: ['canConfigureCompanySync', 'canViewCompanyStructure'],
        }),
      )
      const item = await companyItem('GRAMADO PARKS')
      expect(screen.getByRole('heading', { name: 'Sincronização com o TSE' })).toBeInTheDocument()
      expect(screen.getAllByText(/gerido pelo super-admin da Pagana/).length).toBeGreaterThan(0)
      // Sem o filtro, o portão global é desconhecido — nunca "dentro".
      expect(
        within(item).getByText(
          'Política ativa desde 29/05/2026; o filtro global não pôde ser conferido',
        ),
      ).toBeInTheDocument()
      expect(within(item).getByRole('button', { name: 'Editar sincronização' })).toBeInTheDocument()
      expect(getSyncConfig).not.toHaveBeenCalled()
      expect(getSyncConfigStatus).not.toHaveBeenCalled()
      await waitFor(() => expect(getSyncPolicyStatus).toHaveBeenCalled())
    })

    it('superadmin só com o recorte: política só leitura, sem /sync-policy/status', async () => {
      serve(PUBLISHED_VIEW, remote())
      serveCompanies([FORA_DO_RECORTE])
      const user = userEvent.setup()
      renderAs(
        paganaUser({ permissions: ['canManageGlobalSyncConfig', 'canViewCompanyStructure'] }),
      )
      const item = await companyItem('GRAMADO PARKS')
      expect(
        within(item).queryByRole('button', { name: 'Editar sincronização' }),
      ).not.toBeInTheDocument()
      await user.click(within(item).getByRole('button', { name: 'Ver política' }))
      expect(within(item).getByText(/Somente leitura/)).toBeInTheDocument()
      expect(within(item).queryByRole('combobox')).not.toBeInTheDocument()
      expect(getSyncPolicyStatus).not.toHaveBeenCalled()
    })
  })
})
