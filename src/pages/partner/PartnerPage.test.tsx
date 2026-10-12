import { useEffect } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom'
import { paganaUser, renderWithProviders, withCapabilities } from '../../test/renderWithProviders'
import type { Establishment } from '../../features/establishments/types/establishment.types'
import {
  deactivateEstablishment,
  getEstablishment,
  updateEstablishment,
} from '../../features/establishments/api/establishments-api'
import { ApiError } from '../../lib/api/api-error'
import {
  PartnerBenefitsRoute,
  PartnerFinancialRoute,
  PartnerOverviewRoute,
  PartnerPage,
  PartnerSettingsRoute,
  PartnerTabFallback,
  PartnerUsersRoute,
} from './PartnerPage'

const establishment: Establishment = {
  id: 'establishment-1',
  name: 'LUGANO',
  document: '12.345.678/0001-00',
  city: 'Gramado - RS',
  segment: 'RESTAURANT',
  active: true,
  invoicePaymentTermDays: 30,
  companies: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

vi.mock('../../features/establishments/api/establishments-api', () => ({
  getEstablishment: vi.fn(),
  updateEstablishment: vi.fn(),
  deactivateEstablishment: vi.fn(),
}))

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// As abas têm testes próprios; aqui só importa qual delas a rota monta.
vi.mock('../../features/partners/overview/PartnerOverviewTab', () => ({
  PartnerOverviewTab: ({ partnerId }: { partnerId: string }) => `aba visão geral de ${partnerId}`,
}))
vi.mock('../../features/partners/financial/PartnerFinancialTab', () => ({
  PartnerFinancialTab: ({ partnerId }: { partnerId: string }) => `aba financeiro de ${partnerId}`,
}))
vi.mock('../../features/partners/benefits/PartnerBenefitsTab', () => ({
  PartnerBenefitsTab: ({ partnerId }: { partnerId: string }) => `aba benefícios de ${partnerId}`,
}))
vi.mock('../../features/partners/users/PartnerUsersTab', () => ({
  PartnerUsersTab: ({ partnerId }: { partnerId: string }) => `aba usuários de ${partnerId}`,
}))

interface Probe {
  location: () => { pathname: string; search: string }
  navigate: () => NavigateFunction
}

/** Guarda a última URL e o `navigate` do roteador (voltar do navegador). */
function RouterProbe({
  onChange,
}: {
  onChange: (location: { pathname: string; search: string }, navigate: NavigateFunction) => void
}) {
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(
    () => onChange({ pathname: location.pathname, search: location.search }, navigate),
    [location, navigate, onChange],
  )
  return null
}

// Mesma árvore de routes.tsx (lá o teste de rotas confere a ligação real).
function renderPartner({
  route = '/parceiros/establishment-1',
  permissions = ['canManageMasterData'],
  capabilities,
}: {
  route?: string
  permissions?: string[]
  capabilities?: ReturnType<typeof paganaUser>['capabilities']
} = {}): Probe {
  let current: { pathname: string; search: string } | undefined
  let nav: NavigateFunction | undefined
  const onChange = (location: { pathname: string; search: string }, navigate: NavigateFunction) => {
    current = location
    nav = navigate
  }
  renderWithProviders(
    <>
      <Routes>
        <Route path="/" element={<p>página inicial</p>} />
        <Route path="/parceiros" element={<p>lista de parceiros</p>} />
        <Route path="/parceiros/:partnerId" element={<PartnerPage />}>
          <Route index element={<PartnerOverviewRoute />} />
          <Route path="financeiro" element={<PartnerFinancialRoute />} />
          <Route path="beneficios" element={<PartnerBenefitsRoute />} />
          <Route path="usuarios" element={<PartnerUsersRoute />} />
          <Route path="configuracoes" element={<PartnerSettingsRoute />} />
          <Route path="*" element={<PartnerTabFallback />} />
        </Route>
      </Routes>
      <RouterProbe onChange={onChange} />
    </>,
    {
      user: paganaUser({
        permissions: permissions as ReturnType<typeof paganaUser>['permissions'],
        ...(capabilities ? { capabilities } : {}),
      }),
      initialEntries: [route],
    },
  )
  return {
    location: () => {
      if (!current) throw new Error('RouterProbe não montou')
      return current
    },
    navigate: () => {
      if (!nav) throw new Error('RouterProbe não montou')
      return nav
    },
  }
}

function tabs() {
  return screen.getByRole('navigation', { name: 'Abas do parceiro' })
}

describe('PartnerPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
    vi.mocked(getEstablishment).mockReset()
  })

  describe('cabeçalho', () => {
    it('nome, CNPJ · cidade · segmento, "Dados do TSE" e Ativo; sem contatos inventados', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner()

      expect(await screen.findByRole('heading', { level: 1, name: 'LUGANO' })).toBeInTheDocument()
      expect(screen.getByText('12.345.678/0001-00 · Gramado - RS · RESTAURANT')).toBeInTheDocument()
      expect(screen.getByText('Dados do TSE')).toBeInTheDocument()
      expect(screen.getByText('Ativo')).toBeInTheDocument()
      expect(screen.queryByText('Inativo no TSE')).toBeNull()

      // Nada do antigo MOCK_PARTNERS (e-mail, telefone, site, gestor).
      for (const label of [/^e-?mail$/i, /^telefone$/i, /^site$/i, /^gestor/i, /^respons/i]) {
        expect(screen.queryByText(label)).toBeNull()
      }
      const body = document.body.textContent ?? ''
      expect(body).not.toMatch(/\(\d{2}\) \d{4,5}-\d{4}/)
      expect(body).not.toMatch(/www\./i)
    })

    it('parceiro inativo: badge Inativo e a faixa "Inativo no TSE", mantendo as abas', async () => {
      vi.mocked(getEstablishment).mockResolvedValue({ ...establishment, active: false })

      renderPartner({ route: '/parceiros/establishment-1/financeiro' })

      expect(await screen.findByText('Inativo no TSE')).toBeInTheDocument()
      expect(screen.getByText('Inativo')).toBeInTheDocument()
      expect(screen.queryByText('Ativo')).toBeNull()
      // O histórico financeiro continua acessível.
      expect(screen.getByText('aba financeiro de establishment-1')).toBeInTheDocument()
    })

    it('mostra a trilha Início › Parceiros › LUGANO (PP-98)', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner()

      await screen.findByRole('heading', { name: 'LUGANO' })
      const trilha = screen.getByRole('navigation', { name: 'Trilha' })
      expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
      expect(within(trilha).getByRole('link', { name: 'Parceiros' })).toHaveAttribute(
        'href',
        '/parceiros',
      )
      expect(within(trilha).getByText('LUGANO')).toHaveAttribute('aria-current', 'page')
    })

    it('sem canManageMasterData: "Parceiros" na trilha não é link (PP-101)', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner({ permissions: ['canViewPartnerStatementPage'] })

      await screen.findByRole('heading', { name: 'LUGANO' })
      const trilha = screen.getByRole('navigation', { name: 'Trilha' })
      expect(within(trilha).getByText('Parceiros').tagName).toBe('SPAN')
      expect(within(trilha).queryByRole('link', { name: 'Parceiros' })).not.toBeInTheDocument()
    })

    it('mostra o cabeçalho (Início › Parceiros › Parceiro) enquanto carrega (PP-98)', () => {
      vi.mocked(getEstablishment).mockImplementation(() => new Promise(() => {}))

      renderPartner()

      expect(screen.getByRole('heading', { name: 'Parceiro' })).toBeInTheDocument()
      const trilha = screen.getByRole('navigation', { name: 'Trilha' })
      expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
      // `PageHeader` nunca faz do último item um link: com "Parceiro" no fim,
      // "Parceiros" segue clicável também enquanto carrega / quando falha.
      expect(within(trilha).getByRole('link', { name: 'Parceiros' })).toHaveAttribute(
        'href',
        '/parceiros',
      )
      expect(within(trilha).getByText('Parceiro')).toHaveAttribute('aria-current', 'page')
      expect(screen.getByText('Carregando parceiro...')).toBeInTheDocument()
    })

    it('mostra o cabeçalho (Início › Parceiros › Parceiro) quando falha ao carregar (PP-98)', async () => {
      vi.mocked(getEstablishment).mockRejectedValue(new Error('falha de rede'))

      renderPartner()

      expect(await screen.findByText('Não foi possível carregar o parceiro.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Parceiro' })).toBeInTheDocument()
      const trilha = screen.getByRole('navigation', { name: 'Trilha' })
      expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
      // `PageHeader` nunca faz do último item um link: com "Parceiro" no fim,
      // "Parceiros" segue clicável também enquanto carrega / quando falha.
      expect(within(trilha).getByRole('link', { name: 'Parceiros' })).toHaveAttribute(
        'href',
        '/parceiros',
      )
      expect(within(trilha).getByText('Parceiro')).toHaveAttribute('aria-current', 'page')
      expect(screen.queryByRole('navigation', { name: 'Abas do parceiro' })).toBeNull()
    })
  })

  /**
   * O atalho da página do parceiro para a conta dele (PP-142, 5.2): para ONDE
   * ele leva, e PARA QUEM ele existe. Portado de `PartnerDetails.account-link.test.tsx`.
   */
  describe('atalho para a conta do parceiro (PP-142)', () => {
    it('leva à conta DO parceiro desta página', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner({ permissions: ['canManageMasterData', 'canReviewStatements'] })

      const atalho = await screen.findByRole('link', { name: /ver conta do parceiro/i })
      expect(atalho).toHaveAttribute('href', '/financeiro/parceiros/establishment-1/conta')
    })

    it('não existe para quem não revisa extratos — a rota da conta o redirecionaria', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner({ permissions: ['canManageMasterData'] })

      // Espera a página carregar antes de afirmar a ausência.
      await screen.findByRole('heading', { level: 1, name: 'LUGANO' })
      expect(screen.queryByRole('link', { name: /ver conta do parceiro/i })).not.toBeInTheDocument()
    })
  })

  describe('parceiro 404', () => {
    it('com canManageMasterData vai para /parceiros, sem repassar o ?empresa cru (PP-101, revisão #88)', async () => {
      vi.mocked(getEstablishment).mockRejectedValue(
        new ApiError({ message: 'A API respondeu com status 404', status: 404 }),
      )

      const probe = renderPartner({ route: '/parceiros/establishment-1?empresa=c1' })

      await waitFor(() => expect(probe.location().pathname).toBe('/parceiros'))
      // Sem `WorkContextProvider` neste harness: quem restaura `?empresa` na
      // navegação sem o parâmetro é o provider, em produção — não é mais
      // responsabilidade desta página.
      expect(probe.location().search).toBe('')
    })

    it('sem canManageMasterData vai para /, sem repassar o ?empresa cru (PP-101, revisão #88)', async () => {
      vi.mocked(getEstablishment).mockRejectedValue(
        new ApiError({ message: 'A API respondeu com status 404', status: 404 }),
      )

      const probe = renderPartner({
        route: '/parceiros/establishment-1/financeiro?empresa=c1',
        permissions: ['canViewPartnerStatementPage'],
      })

      await waitFor(() => expect(probe.location().pathname).toBe('/'))
      expect(probe.location().search).toBe('')
    })
  })

  describe('abas', () => {
    it('cada aba tem URL própria e o link ativo tem aria-current="page"', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      const probe = renderPartner({ permissions: ['canManageMasterData', 'canManageUsers'] })

      expect(await screen.findByText('aba visão geral de establishment-1')).toBeInTheDocument()
      const nav = tabs()
      expect(within(nav).getByRole('link', { name: 'Visão geral' })).toHaveAttribute(
        'aria-current',
        'page',
      )

      const cases = [
        ['Financeiro', '/parceiros/establishment-1/financeiro', 'aba financeiro'],
        ['Benefícios', '/parceiros/establishment-1/beneficios', 'aba benefícios'],
        ['Usuários', '/parceiros/establishment-1/usuarios', 'aba usuários'],
        ['Configurações', '/parceiros/establishment-1/configuracoes', 'Detalhes do empreendimento'],
        ['Visão geral', '/parceiros/establishment-1', 'aba visão geral'],
      ] as const
      for (const [label, pathname, content] of cases) {
        fireEvent.click(within(nav).getByRole('link', { name: label }))
        await waitFor(() => expect(probe.location().pathname).toBe(pathname))
        expect(await screen.findByText(new RegExp(content))).toBeInTheDocument()
        expect(within(nav).getByRole('link', { name: label })).toHaveAttribute(
          'aria-current',
          'page',
        )
        // Só a aba atual fica marcada (o índice usa `end`).
        expect(within(nav).getAllByRole('link', { current: 'page' })).toHaveLength(1)
      }
    })

    it('abrir a URL de uma aba direto já monta a aba', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner({ route: '/parceiros/establishment-1/beneficios' })

      expect(await screen.findByText('aba benefícios de establishment-1')).toBeInTheDocument()
      expect(within(tabs()).getByRole('link', { name: 'Benefícios' })).toHaveAttribute(
        'aria-current',
        'page',
      )
    })

    it('sem canManageUsers: aba Usuários não aparece e /usuarios volta para a Visão geral', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      const probe = renderPartner({
        route: '/parceiros/establishment-1/usuarios?empresa=c1&periodo=2026-08',
      })

      await waitFor(() => expect(probe.location().pathname).toBe('/parceiros/establishment-1'))
      expect(probe.location().search).toBe('?empresa=c1&periodo=2026-08')
      expect(await screen.findByText('aba visão geral de establishment-1')).toBeInTheDocument()
      expect(within(tabs()).queryByRole('link', { name: 'Usuários' })).toBeNull()
      expect(screen.queryByText(/aba usuários/)).toBeNull()
    })

    it('com canManageUsers: aba Usuários aparece e /usuarios monta a aba', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner({
        route: '/parceiros/establishment-1/usuarios',
        permissions: ['canManageMasterData', 'canManageUsers'],
      })

      expect(await screen.findByText('aba usuários de establishment-1')).toBeInTheDocument()
      expect(within(tabs()).getByRole('link', { name: 'Usuários' })).toHaveAttribute(
        'href',
        '/parceiros/establishment-1/usuarios',
      )
    })

    it('aba inexistente volta para a Visão geral, mantendo a query', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      const probe = renderPartner({ route: '/parceiros/establishment-1/xyz?empresa=c1' })

      await waitFor(() => expect(probe.location().pathname).toBe('/parceiros/establishment-1'))
      expect(probe.location().search).toBe('?empresa=c1')
    })

    it('?empresa= e ?periodo= seguem nos links das abas (sem os filtros de uma aba)', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner({
        route: '/parceiros/establishment-1/financeiro?empresa=c1&periodo=2026-08&ano=2025',
        permissions: ['canManageMasterData', 'canManageUsers'],
      })

      await screen.findByText('aba financeiro de establishment-1')
      const nav = tabs()
      const suffix = '?empresa=c1&periodo=2026-08'
      expect(within(nav).getByRole('link', { name: 'Visão geral' })).toHaveAttribute(
        'href',
        `/parceiros/establishment-1${suffix}`,
      )
      for (const [label, path] of [
        ['Financeiro', 'financeiro'],
        ['Benefícios', 'beneficios'],
        ['Usuários', 'usuarios'],
        ['Configurações', 'configuracoes'],
      ]) {
        expect(within(nav).getByRole('link', { name: label })).toHaveAttribute(
          'href',
          `/parceiros/establishment-1/${path}${suffix}`,
        )
      }
    })

    it('voltar do navegador navega entre as abas', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      const probe = renderPartner()

      await screen.findByText('aba visão geral de establishment-1')
      fireEvent.click(within(tabs()).getByRole('link', { name: 'Financeiro' }))
      await screen.findByText('aba financeiro de establishment-1')
      fireEvent.click(within(tabs()).getByRole('link', { name: 'Benefícios' }))
      await screen.findByText('aba benefícios de establishment-1')

      act(() => {
        void probe.navigate()(-1)
      })
      await waitFor(() =>
        expect(probe.location().pathname).toBe('/parceiros/establishment-1/financeiro'),
      )
      expect(await screen.findByText('aba financeiro de establishment-1')).toBeInTheDocument()

      act(() => {
        void probe.navigate()(-1)
      })
      await waitFor(() => expect(probe.location().pathname).toBe('/parceiros/establishment-1'))
      expect(await screen.findByText('aba visão geral de establishment-1')).toBeInTheDocument()
    })
  })

  describe('aba Configurações', () => {
    it('renderiza o PartnerSettingsPanel com os dados do parceiro', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)

      renderPartner({ route: '/parceiros/establishment-1/configuracoes' })

      expect(
        await screen.findByRole('heading', { name: 'Detalhes do empreendimento' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
      expect(screen.getByText('30 dias')).toBeInTheDocument()
    })

    it('desativar o parceiro: sucesso volta para /parceiros sem repassar o ?empresa cru (PP-101, revisão #88)', async () => {
      vi.mocked(getEstablishment).mockResolvedValue(establishment)
      vi.mocked(deactivateEstablishment).mockResolvedValue({ ...establishment, active: false })

      const probe = renderPartner({
        route: '/parceiros/establishment-1/configuracoes?empresa=c1',
        capabilities: withCapabilities('establishmentWrites'),
      })

      fireEvent.click(await screen.findByRole('button', { name: /desativar empreendimento/i }))
      fireEvent.click(await screen.findByRole('button', { name: 'Desativar' }))

      await waitFor(() => expect(probe.location().pathname).toBe('/parceiros'))
      expect(probe.location().search).toBe('')
    })

    it('reativar o parceiro: fica na aba Configurações, com o modal fechado', async () => {
      vi.mocked(getEstablishment)
        .mockResolvedValueOnce({ ...establishment, active: false })
        .mockResolvedValue({ ...establishment, active: true })
      vi.mocked(updateEstablishment).mockResolvedValue({ ...establishment, active: true })

      const probe = renderPartner({
        route: '/parceiros/establishment-1/configuracoes?empresa=c1',
        capabilities: withCapabilities('establishmentWrites'),
      })

      fireEvent.click(await screen.findByRole('button', { name: /ativar empreendimento/i }))
      fireEvent.click(await screen.findByRole('button', { name: 'Ativar' }))

      await waitFor(() =>
        expect(updateEstablishment).toHaveBeenCalledWith('establishment-1', { active: true }),
      )
      // O refetch do parceiro (invalidado pelo painel) já volta ativo.
      await waitFor(() => expect(getEstablishment).toHaveBeenCalledTimes(2))
      expect(await screen.findByText('Ativo')).toBeInTheDocument()
      // O modal não pode reaparecer como "Desativar empreendimento?".
      expect(screen.queryByRole('heading', { name: /empreendimento\?/ })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Desativar' })).toBeNull()
      expect(probe.location().pathname).toBe('/parceiros/establishment-1/configuracoes')
      expect(probe.location().search).toBe('?empresa=c1')
    })
  })
})
