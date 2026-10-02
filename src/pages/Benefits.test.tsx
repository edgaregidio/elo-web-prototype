import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Benefits } from './Benefits'
import type { Benefit } from '../features/benefits/types/benefit.types'
import { createBenefit, updateBenefit } from '../features/benefits/api/benefits-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

const benefit: Benefit = {
  id: 'benefit-1',
  name: 'Jantar para Casal',
  valueOptionsCents: [5000, 10000],
  establishment: { id: 'establishment-1', name: 'Restaurante Sabor Caipira' },
  establishmentId: 'establishment-1',
  defaultValidityDays: 30,
  eligibleKinds: ['COUPLE', 'COMPANY'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

vi.mock('../features/benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() => Promise.resolve({ items: [benefit], total: 1, limit: 10, offset: 0 })),
  createBenefit: vi.fn(),
  updateBenefit: vi.fn(),
  getBenefit: vi.fn(),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getEstablishment: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function apiError(status: number, code?: string) {
  return new ApiError({ message: `A API respondeu com status ${status}`, status, code })
}

describe('Benefits', () => {
  it('explica, sob demanda, que o tipo casal/PJ é do voucher e não do benefício', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    const toggle = screen.getByRole('button', { name: /casal e para pj/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/brinde emitido/i)).toBeNull()

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/brinde emitido/i)).toBeVisible()
  })

  // Criar continua atrás de `benefitWrites` (o POST tem @TseOwnedWrite); Editar
  // depende só da permissão que o PATCH exige (canManageMasterData), porque
  // o PATCH não tem gate de capability e só aceita `eligibleKinds`.
  it('sem benefitWrites: esconde Criar, mas Editar aparece e salva só a elegibilidade', async () => {
    vi.mocked(updateBenefit).mockResolvedValueOnce(benefit)
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /novo benefício/i })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: '✓ PJ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateBenefit).mock.calls[0][1]).toStrictEqual({ eligibleKinds: ['COUPLE'] })
  })

  it('sem canManageMasterData: nem Criar nem Editar', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ permissions: [], capabilities: withCapabilities('benefitWrites') }),
    })
    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /novo benefício/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /editar benefício/i })).toBeNull()
  })

  // `Benefit` não tem tenant e o update não filtra por tenant: um GAV central
  // de um tenant editaria a elegibilidade de benefício de outro. Editar exige
  // Pagana, como em main (a decisão do dono foi "a edição volta a funcionar",
  // não "quem edita").
  it('GAV central não-Pagana com canManageMasterData NÃO vê Editar (nem Criar)', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ pagana: false, capabilities: withCapabilities('benefitWrites') }),
    })
    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /editar benefício/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /novo benefício/i })).toBeNull()
  })

  it('editar e salvar com sucesso fecha o diálogo (não vira "Novo Benefício")', async () => {
    vi.mocked(updateBenefit).mockResolvedValueOnce(benefit)
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    expect(await screen.findByRole('heading', { name: 'Editar Benefício' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Benefício atualizado', expect.anything()),
    )
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Editar Benefício' })).toBeNull(),
    )
    expect(screen.queryByRole('heading', { name: 'Novo Benefício' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  })

  it('shows create and edit when the capability is on', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    expect(screen.getByRole('button', { name: /novo benefício/i })).toBeVisible()
    expect(await screen.findByRole('button', { name: /editar benefício/i })).toBeVisible()
  })

  // Benefício NÃO se exclui: o TSE é a fonte de verdade do catálogo e a API
  // não tem essa operação por design (`DELETE /benefits/:id` é 405 sempre).
  // O botão existia e só produzia recusa — nem com a capability ele volta.
  it.each([
    ['sem capability', withCapabilities()],
    ['com benefitWrites', withCapabilities('benefitWrites')],
  ])('nunca oferece "Excluir Benefício" (%s)', async (_rotulo, capabilities) => {
    renderWithProviders(<Benefits />, { user: paganaUser({ capabilities }) })

    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /excluir benefício/i })).toBeNull()
  })

  it('renders the "Sincronizado do TSE" badge when the capability is off', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })
    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
  })

  it('renders the "Sincronizado do TSE" badge when the capability is on', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    expect(await screen.findByText(benefit.name)).toBeInTheDocument()
    expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
  })

  afterEach(() => {
    vi.clearAllMocks()
    // clearAllMocks não esvazia as filas de `mockResolvedValueOnce`: um teste
    // que falha antes de consumir a dele contaminaria o próximo.
    vi.mocked(updateBenefit).mockReset()
    vi.mocked(createBenefit).mockReset()
  })

  it('editar: 409 TSE_OWNED_RESOURCE_READ_ONLY explica que a edição local está desligada', async () => {
    vi.mocked(updateBenefit).mockRejectedValueOnce(apiError(409, 'TSE_OWNED_RESOURCE_READ_ONLY'))

    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao atualizar',
        expect.stringMatching(/edição local está desligada/i),
      ),
    )
    // Erro não fecha o modal: o usuário pode corrigir e tentar de novo.
    expect(screen.getByRole('heading', { name: 'Editar Benefício' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument()
  })

  it('editar: 422 VALUE_OPTIONS_INVALID aponta a lista de valores', async () => {
    vi.mocked(updateBenefit).mockRejectedValueOnce(apiError(422, 'VALUE_OPTIONS_INVALID'))

    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Lista de valores inválida',
        expect.stringMatching(/valor/i),
      ),
    )
    expect(screen.getByRole('heading', { name: 'Editar Benefício' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument()
  })

  it('a coluna Valor mostra a lista inteira', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })
    const cell = await screen.findByText(/R\$.50,00 · R\$.100,00/)
    expect(cell).toBeInTheDocument()
  })

  it('o rótulo "Valores possíveis (R$)" está ligado ao campo de valor (criação)', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
    // Nome acessível, não só associação: um aria-label no input venceria o <label>.
    const campo = await screen.findByRole('textbox', { name: 'Valores possíveis (R$)' })
    expect(campo).toHaveAccessibleName('Valores possíveis (R$)')
  })

  // Decisão do dono (02/10): a edição envia SÓ `eligibleKinds`. A API recusa
  // nome, lista de valores, estabelecimento e validade com 409
  // TSE_OWNED_RESOURCE_READ_ONLY para QUALQUER benefício (assertOnlyEloOwnedFields).
  it('editar: o PATCH leva exatamente { eligibleKinds }', async () => {
    vi.mocked(updateBenefit).mockResolvedValueOnce(benefit)
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    // Desmarca PJ: sobra só Casal.
    fireEvent.click(await screen.findByRole('button', { name: '✓ PJ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
    const [id, body] = vi.mocked(updateBenefit).mock.calls[0]
    expect(id).toBe('benefit-1')
    expect(body).toStrictEqual({ eligibleKinds: ['COUPLE'] })
  })

  it('editar: nome, valores, estabelecimento e validade aparecem somente leitura, com a nota', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))

    // Texto neutro: a API recusa esses campos para QUALQUER benefício, também
    // os criados na plataforma, então "definido no TSE" seria falso.
    const nota = await screen.findByText(
      'Nome, valores, estabelecimento e validade não são editáveis aqui; só a elegibilidade.',
    )
    expect(nota.textContent).not.toMatch(/TSE/)
    const campos = {
      'Nome do Benefício / Brinde': 'Jantar para Casal',
      'Valores possíveis (R$)': 'R$ 50,00 · R$ 100,00',
      Estabelecimento: 'Restaurante Sabor Caipira',
      'Validade Padrão (em dias)': '30',
    }
    for (const [label, valor] of Object.entries(campos)) {
      const campo = screen.getByRole('textbox', { name: label })
      expect(campo).toHaveAttribute('readonly')
      expect(campo).toHaveAttribute('aria-readonly', 'true')
      expect(campo.getAttribute('aria-describedby')).toBe(nota.id)
      expect((campo as HTMLInputElement).value.replaceAll(String.fromCharCode(160), ' ')).toBe(
        valor,
      )
    }
    // Sem o editor da lista: nada de "Adicionar valor" nem de busca de estabelecimento.
    expect(screen.queryByRole('button', { name: 'Adicionar valor' })).toBeNull()
    expect(screen.queryByPlaceholderText('Buscar estabelecimento...')).toBeNull()
  })

  it('editar: benefício sem valores nem estabelecimento ainda salva a elegibilidade (sem validar campos não editáveis)', async () => {
    const { listBenefits } = await import('../features/benefits/api/benefits-api')
    vi.mocked(listBenefits).mockResolvedValueOnce({
      items: [{ ...benefit, valueOptionsCents: [], establishment: null, establishmentId: null }],
      total: 1,
      limit: 10,
      offset: 0,
    })
    vi.mocked(updateBenefit).mockResolvedValueOnce(benefit)
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateBenefit).mock.calls[0][1]).toStrictEqual({
      eligibleKinds: ['COUPLE', 'COMPANY'],
    })
    expect(notify.error).not.toHaveBeenCalled()
  })

  it('editar: sem nenhum tipo elegível continua recusado antes do PATCH', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    fireEvent.click(await screen.findByRole('button', { name: '✓ Casal' }))
    fireEvent.click(screen.getByRole('button', { name: '✓ PJ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Selecione ao menos um tipo', expect.anything()),
    )
    expect(updateBenefit).not.toHaveBeenCalled()
  })

  it('criar: erro do POST (422) mantém o modal aberto com o que foi digitado', async () => {
    const { listEstablishments, getEstablishment } =
      await import('../features/establishments/api/establishments-api')
    const est = { id: 'establishment-9', name: 'Bistrô Novo' }
    vi.mocked(listEstablishments).mockResolvedValue({
      items: [est],
      total: 1,
      limit: 20,
      offset: 0,
    } as never)
    vi.mocked(getEstablishment).mockResolvedValue(est as never)
    vi.mocked(createBenefit).mockRejectedValueOnce(apiError(422, 'VALUE_OPTIONS_INVALID'))
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
    fireEvent.change(await screen.findByPlaceholderText(/Ex: Jantar para Casal/), {
      target: { value: 'Brinde com erro' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Valores possíveis (R$)' }), {
      target: { value: '75,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    const user = userEvent.setup()
    await user.click(screen.getByPlaceholderText('Buscar estabelecimento...'))
    await user.click(await screen.findByRole('option', { name: 'Bistrô Novo' }))
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(createBenefit).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Lista de valores inválida', expect.anything()),
    )
    // Erro não fecha o modal nem limpa o formulário: o usuário corrige e tenta de novo.
    expect(screen.getByRole('heading', { name: 'Novo Benefício' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Ex: Jantar para Casal/)).toHaveValue('Brinde com erro')
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument()
  })

  it('criar: o POST continua levando nome, lista de valores, estabelecimento, validade e elegibilidade', async () => {
    const { listEstablishments, getEstablishment } =
      await import('../features/establishments/api/establishments-api')
    const est = { id: 'establishment-9', name: 'Bistrô Novo' }
    vi.mocked(listEstablishments).mockResolvedValue({
      items: [est],
      total: 1,
      limit: 20,
      offset: 0,
    } as never)
    vi.mocked(getEstablishment).mockResolvedValue(est as never)
    vi.mocked(createBenefit).mockResolvedValueOnce(benefit)
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
    fireEvent.change(await screen.findByPlaceholderText(/Ex: Jantar para Casal/), {
      target: { value: 'Brinde novo' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Valores possíveis (R$)' }), {
      target: { value: '75,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    fireEvent.change(screen.getByPlaceholderText(/Ex: 7/), { target: { value: '15' } })
    const user = userEvent.setup()
    await user.click(screen.getByPlaceholderText('Buscar estabelecimento...'))
    await user.click(await screen.findByRole('option', { name: 'Bistrô Novo' }))
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(createBenefit).toHaveBeenCalledTimes(1))
    expect(vi.mocked(createBenefit).mock.calls[0][0]).toStrictEqual({
      name: 'Brinde novo',
      valueOptionsCents: [7500],
      establishmentId: 'establishment-9',
      defaultValidityDays: 15,
      eligibleKinds: ['COUPLE', 'COMPANY'],
    })
    // Sucesso da criação na mesma abertura fecha o modal normalmente.
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Novo Benefício' })).toBeNull(),
    )
  })

  it('criar sem nenhum valor é recusado antes do POST', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
    fireEvent.change(await screen.findByPlaceholderText(/Ex: Jantar para Casal/), {
      target: { value: 'Brinde novo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Informe ao menos um valor', expect.anything()),
    )
    expect(createBenefit).not.toHaveBeenCalled()
  })

  it('criar: rascunho de valor não adicionado recusa o Salvar', async () => {
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })

    fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
    fireEvent.change(await screen.findByPlaceholderText(/Ex: Jantar para Casal/), {
      target: { value: 'Brinde novo' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Valores possíveis (R$)' }), {
      target: { value: '75,00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Valor não adicionado',
        expect.stringContaining('Adicionar valor'),
      ),
    )
    expect(createBenefit).not.toHaveBeenCalled()
  })

  it('editar: não há campo de rascunho de valor, então nada bloqueia o Salvar', async () => {
    vi.mocked(updateBenefit).mockResolvedValueOnce(benefit)
    renderWithProviders(<Benefits />, {
      user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
    })
    fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
    expect(await screen.findByRole('textbox', { name: 'Valores possíveis (R$)' })).toHaveAttribute(
      'readonly',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
    expect(notify.error).not.toHaveBeenCalledWith('Valor não adicionado', expect.anything())
  })

  describe('sucesso atrasado de uma edição antiga', () => {
    const editarPendente = () => {
      let resolver: (b: Benefit) => void = () => undefined
      vi.mocked(updateBenefit).mockImplementationOnce(
        () => new Promise((resolve) => (resolver = resolve)),
      )
      return (b: Benefit) => resolver(b)
    }
    const salvarECancelar = async () => {
      fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
      fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('heading', { name: 'Editar Benefício' })).toBeNull()
    }

    it('editar A → Salvar → Cancelar → Novo e digitar → o 200 de A não fecha nem esvazia o Novo', async () => {
      const resolverA = editarPendente()
      renderWithProviders(<Benefits />, {
        user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
      })
      await salvarECancelar()
      fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
      const nome = await screen.findByPlaceholderText(/Ex: Jantar para Casal/)
      fireEvent.change(nome, { target: { value: 'Brinde em digitação' } })

      resolverA(benefit)
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith('Benefício atualizado', expect.anything()),
      )
      expect(screen.getByRole('heading', { name: 'Novo Benefício' })).toBeInTheDocument()
      expect(screen.getByPlaceholderText(/Ex: Jantar para Casal/)).toHaveValue(
        'Brinde em digitação',
      )
    })

    it('editar A → Salvar → Cancelar → editar A de novo → o 200 antigo não fecha a nova abertura', async () => {
      const resolverA = editarPendente()
      renderWithProviders(<Benefits />, {
        user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
      })
      await salvarECancelar()
      fireEvent.click(screen.getByRole('button', { name: /editar benefício/i }))
      fireEvent.click(await screen.findByRole('button', { name: '✓ PJ' }))

      resolverA(benefit)
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith('Benefício atualizado', expect.anything()),
      )
      expect(screen.getByRole('heading', { name: 'Editar Benefício' })).toBeInTheDocument()
      // A escolha feita na nova abertura continua lá (PJ desmarcado).
      expect(screen.getByRole('button', { name: 'PJ' })).toBeInTheDocument()
    })
  })

  describe('sucesso atrasado de uma criação antiga', () => {
    const criarPendente = () => {
      let resolver: (b: Benefit) => void = () => undefined
      vi.mocked(createBenefit).mockImplementationOnce(
        () => new Promise((resolve) => (resolver = resolve)),
      )
      return (b: Benefit) => resolver(b)
    }
    // Novo → preencher → Salvar (POST pendente) → Cancelar.
    const criarECancelar = async () => {
      const { listEstablishments, getEstablishment } =
        await import('../features/establishments/api/establishments-api')
      const est = { id: 'establishment-9', name: 'Bistrô Novo' }
      vi.mocked(listEstablishments).mockResolvedValue({
        items: [est],
        total: 1,
        limit: 20,
        offset: 0,
      } as never)
      vi.mocked(getEstablishment).mockResolvedValue(est as never)
      const user = userEvent.setup()
      fireEvent.click(await screen.findByRole('button', { name: /novo benefício/i }))
      fireEvent.change(await screen.findByPlaceholderText(/Ex: Jantar para Casal/), {
        target: { value: 'Brinde antigo' },
      })
      fireEvent.change(screen.getByRole('textbox', { name: 'Valores possíveis (R$)' }), {
        target: { value: '75,00' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
      await user.click(screen.getByPlaceholderText('Buscar estabelecimento...'))
      await user.click(await screen.findByRole('option', { name: 'Bistrô Novo' }))
      await user.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(createBenefit).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('heading', { name: 'Novo Benefício' })).toBeNull()
    }

    it('Novo → Salvar → Cancelar → Editar A e desmarcar PJ → o 200 do POST não re-marca PJ em A', async () => {
      const resolverPost = criarPendente()
      vi.mocked(updateBenefit).mockResolvedValueOnce(benefit)
      renderWithProviders(<Benefits />, {
        user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
      })
      await criarECancelar()
      fireEvent.click(await screen.findByRole('button', { name: /editar benefício/i }))
      fireEvent.click(await screen.findByRole('button', { name: '✓ PJ' }))

      resolverPost(benefit)
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith('Benefício cadastrado', expect.anything()),
      )
      expect(screen.getByRole('heading', { name: 'Editar Benefício' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'PJ' })).toBeInTheDocument() // continua desmarcado
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(updateBenefit).toHaveBeenCalledTimes(1))
      expect(vi.mocked(updateBenefit).mock.calls[0][1]).toStrictEqual({ eligibleKinds: ['COUPLE'] })
    })

    it('Novo → Salvar → Cancelar → Novo e digitar → o 200 antigo não fecha nem esvazia', async () => {
      const resolverPost = criarPendente()
      renderWithProviders(<Benefits />, {
        user: paganaUser({ capabilities: withCapabilities('benefitWrites') }),
      })
      await criarECancelar()
      fireEvent.click(screen.getByRole('button', { name: /novo benefício/i }))
      fireEvent.change(await screen.findByPlaceholderText(/Ex: Jantar para Casal/), {
        target: { value: 'Brinde novo em digitação' },
      })

      resolverPost(benefit)
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith('Benefício cadastrado', expect.anything()),
      )
      expect(screen.getByRole('heading', { name: 'Novo Benefício' })).toBeInTheDocument()
      expect(screen.getByPlaceholderText(/Ex: Jantar para Casal/)).toHaveValue(
        'Brinde novo em digitação',
      )
    })
  })
})
