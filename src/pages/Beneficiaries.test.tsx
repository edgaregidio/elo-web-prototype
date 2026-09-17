import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import { Beneficiaries } from './Beneficiaries'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import type { Benefit } from '../features/benefits/types/benefit.types'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { updateBeneficiary } from '../features/beneficiaries/api/beneficiaries-api'
import { listBenefits } from '../features/benefits/api/benefits-api'
import { issueVoucher, sendVoucherEmail } from '../features/vouchers/api/vouchers-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

function beneficiary(overrides: Partial<Beneficiary>): Beneficiary {
  return {
    id: 'ben-1',
    kind: 'COUPLE',
    name: 'Maria e João',
    phone: null,
    email: 'maria@example.com',
    profile: { partnerOneName: 'Maria', partnerTwoName: 'João' },
    source: 'TSE',
    sync: { status: 'SYNCED', requestedAt: null, error: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const pendingBeneficiary = beneficiary({
  id: 'ben-pending',
  name: 'Ana e Pedro',
  sync: { status: 'PENDING', requestedAt: '2026-01-01T00:00:00.000Z', error: null },
})

// PJ em CONFLICT: sem kill switch de capability, ao contrário do casal — o
// editor de PJ é da Spec B e não passa pelo write-through.
const companyConflictBeneficiary = beneficiary({
  id: 'ben-company-conflict',
  kind: 'COMPANY',
  name: 'Padaria Bela Vista',
  profile: { classification: 'UNKNOWN', document: null, legalName: null },
  sync: {
    status: 'CONFLICT',
    requestedAt: '2026-01-01T00:00:00.000Z',
    error: 'ALGUM_ERRO_PJ',
  },
})

// Casal em CONFLICT: o selo sempre aparece (o operador precisa SABER que
// falhou); o botão "Tentar de novo" fica atrás do gate `coupleWriteThrough`
// — ver os dois testes logo abaixo, um para cada lado do gate.
const coupleConflictBeneficiary = beneficiary({
  id: 'ben-couple-conflict',
  name: 'Carla e Bruno',
  sync: {
    status: 'CONFLICT',
    requestedAt: '2026-01-01T00:00:00.000Z',
    error: 'COUPLE_PHONE_NOT_BRAZILIAN',
  },
})

const syncedBeneficiary = beneficiary({
  id: 'ben-synced',
  name: 'Rita e Tiago',
})

// Casal nascido no Elo, não espelhado do TSE: `sync.status` é null (nunca
// passou pelo ingest) e o write-through não se aplica a ele.
const internalCoupleBeneficiary = beneficiary({
  id: 'ben-couple-internal',
  name: 'Sonia e Vitor',
  source: 'INTERNAL',
  sync: { status: null, requestedAt: null, error: null },
})

// PJ sem e-mail: o caso do bug em que a emissão dava certo e a tela
// mostrava "E-mail não enviado" por cima do sucesso.
const companyNoEmailBeneficiary = beneficiary({
  id: 'ben-company-no-email',
  kind: 'COMPANY',
  name: 'Mercearia do Zé',
  email: null,
  profile: { classification: 'PARTNER', document: null, legalName: null },
})

const issuableBenefit: Benefit = {
  id: 'benefit-1',
  name: 'Jantar Executivo',
  valueTierCents: 5000,
  establishment: { id: 'est-1', name: 'Restaurante Central' },
  establishmentId: 'est-1',
  defaultValidityDays: 30,
  eligibleKinds: ['COUPLE', 'COMPANY'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const issuedVoucher: Voucher = {
  id: 'voucher-1',
  code: 'K7M2QX',
  status: 'ISSUED',
  valueSnapshotCents: 5000,
  issuedAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2026-02-01T00:00:00.000Z',
}

vi.mock('../features/beneficiaries/api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() =>
    Promise.resolve({
      items: [
        pendingBeneficiary,
        companyConflictBeneficiary,
        coupleConflictBeneficiary,
        syncedBeneficiary,
        internalCoupleBeneficiary,
        companyNoEmailBeneficiary,
      ],
      total: 6,
      limit: 10,
      offset: 0,
    }),
  ),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
}))

vi.mock('../features/benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getBenefit: vi.fn(),
}))

vi.mock('../features/vouchers/api/vouchers-api', () => ({
  issueVoucher: vi.fn(),
  sendVoucherEmail: vi.fn(),
}))

// A página não monta o <Toaster/> do sonner nestes testes, então
// `notify.*` é mockado direto — o jeito de verificar "disparou o toast" sem
// depender de portal nenhum estar de pé.
vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Abre o editor da linha cujo nome é `nome`, clicando no botão "Editar
// Beneficiário" DENTRO daquela linha — necessário porque PJ e casal em
// CONFLICT também têm um botão com o mesmo aria-label em suas linhas.
async function abrirEditor(nome: string) {
  const nomeCell = await screen.findByText(nome)
  const linha = nomeCell.closest('tr')
  if (!linha) throw new Error('linha da tabela não encontrada')
  fireEvent.click(within(linha).getByLabelText('Editar Beneficiário'))
  await screen.findByText('Editar Beneficiário')
}

// Abre o modal de emissão da linha `nome`, escolhe o único benefício que o
// picker devolve e clica em "Emitir Voucher".
async function emitirVoucher(nome: string) {
  const user = userEvent.setup()
  vi.mocked(listBenefits).mockResolvedValue({
    items: [issuableBenefit],
    total: 1,
    limit: 10,
    offset: 0,
  })

  const nomeCell = await screen.findByText(nome)
  const linha = nomeCell.closest('tr')
  if (!linha) throw new Error('linha da tabela não encontrada')
  fireEvent.click(within(linha).getByLabelText('Emitir Voucher (QR Code)'))
  await screen.findByRole('heading', { name: 'Emitir Voucher' })

  // A toolbar da lista também tem comboboxes; o do modal é o de benefício.
  await user.click(screen.getByPlaceholderText('Buscar benefício...'))
  await user.click(await screen.findByRole('option', { name: /Jantar Executivo/ }))
  await user.click(screen.getByRole('button', { name: 'Emitir Voucher' }))
}

describe('Beneficiaries', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('emissão de voucher', () => {
    it('beneficiário SEM e-mail: um único toast de sucesso, que já diz que o e-mail não foi enviado', async () => {
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)

      renderWithProviders(<Beneficiaries />, {
        user: paganaUser({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(companyNoEmailBeneficiary.name)

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith(
          'Voucher emitido com sucesso!',
          expect.stringMatching(/K7M2QX.*sem e-mail cadastrado/i),
        ),
      )
      // A tese do bug: a operação deu certo, então NENHUM toast negativo pode
      // ficar por cima do sucesso — o `<Toaster expand={false}>` só deixa o
      // mais recente legível, e um warning aqui lia como falha.
      expect(notify.warning).not.toHaveBeenCalled()
      expect(notify.error).not.toHaveBeenCalled()
      expect(sendVoucherEmail).not.toHaveBeenCalled()
      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: 'Emitir Voucher' })).not.toBeInTheDocument(),
      )
    })

    it('beneficiário COM e-mail: emite, enfileira o e-mail e os dois toasts são de sucesso', async () => {
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)
      vi.mocked(sendVoucherEmail).mockResolvedValueOnce({ notificationId: 'n-1' })

      renderWithProviders(<Beneficiaries />, {
        user: paganaUser({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(syncedBeneficiary.name)

      await waitFor(() =>
        expect(sendVoucherEmail).toHaveBeenCalledWith({
          voucherId: 'voucher-1',
          email: 'maria@example.com',
        }),
      )
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith('E-mail enfileirado!', expect.any(String)),
      )
      expect(notify.warning).not.toHaveBeenCalled()
      expect(notify.error).not.toHaveBeenCalled()
    })

    it('falha SÓ no e-mail: o toast diz que o voucher foi emitido e é um aviso, não um erro', async () => {
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)
      vi.mocked(sendVoucherEmail).mockRejectedValueOnce(
        new ApiError({ message: 'A API respondeu com status 422', status: 422 }),
      )

      renderWithProviders(<Beneficiaries />, {
        user: paganaUser({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(syncedBeneficiary.name)

      await waitFor(() =>
        expect(notify.warning).toHaveBeenCalledWith(
          'Voucher emitido, e-mail não enviado',
          expect.stringMatching(/voucher foi emitido/i),
        ),
      )
      expect(notify.error).not.toHaveBeenCalled()
    })

    it('422 BENEFIT_NOT_ELIGIBLE_FOR_KIND vira "Benefício não elegível" nomeando o tipo', async () => {
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          code: 'BENEFIT_NOT_ELIGIBLE_FOR_KIND',
        }),
      )

      renderWithProviders(<Beneficiaries />, {
        user: paganaUser({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(companyNoEmailBeneficiary.name)

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Benefício não elegível',
          expect.stringContaining('PJ'),
        ),
      )
      expect(notify.success).not.toHaveBeenCalled()
      // O modal fica aberto para o operador trocar o benefício.
      expect(screen.getByRole('heading', { name: 'Emitir Voucher' })).toBeInTheDocument()
    })

    it('erro sem código nunca mostra "A API respondeu com status N" ao operador', async () => {
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
      )

      renderWithProviders(<Beneficiaries />, {
        user: paganaUser({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(companyNoEmailBeneficiary.name)

      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      const [, description] = vi.mocked(notify.error).mock.calls[0]
      expect(description).not.toMatch(/A API respondeu/)
    })
  })

  it('mostra "Sincronizando com o TSE" para uma linha PENDING', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Sincronizando com o TSE')).toBeInTheDocument()
  })

  it('PJ em CONFLICT mostra "Falhou: <erro>" e "Tentar de novo" abre o editor PJ', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Falhou: ALGUM_ERRO_PJ')).toBeInTheDocument()

    const botao = screen.getByRole('button', { name: /tentar de novo/i })
    fireEvent.click(botao)

    // Confirma que abriu o ramo PJ do editor, não só "algum modal" — é o
    // campo PJ-shaped que pegaria a regressão se o guard de `kind` sumisse.
    expect(await screen.findByText('Editar Beneficiário')).toBeInTheDocument()
    expect(screen.getByText('Razão social')).toBeInTheDocument()
    expect(screen.getByText('Classificação')).toBeInTheDocument()
  })

  it('casal em CONFLICT mostra "Falhou: <erro>" mas SEM "Tentar de novo" sem coupleWriteThrough', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    const selo = await screen.findByText('Falhou: COUPLE_PHONE_NOT_BRAZILIAN')
    const linha = selo.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    // Sem a capability, o mesmo gate do "Editar" de casal esconde o retry:
    // reabrir um editor cujo "Salvar" está escondido não ajuda o operador.
    expect(within(linha).queryByRole('button', { name: /tentar de novo/i })).not.toBeInTheDocument()
  })

  it('casal em CONFLICT mostra "Tentar de novo" com coupleWriteThrough, e reabre o editor de casal', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    const selo = await screen.findByText('Falhou: COUPLE_PHONE_NOT_BRAZILIAN')
    const linha = selo.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    fireEvent.click(within(linha).getByRole('button', { name: /tentar de novo/i }))

    // Confirma que abriu o ramo de CASAL do editor (Parceiro 1/2), não o PJ.
    expect(await screen.findByText('Editar Beneficiário')).toBeInTheDocument()
    expect(screen.getByText('Parceiro 1')).toBeInTheDocument()
    expect(screen.getByText('Parceiro 2')).toBeInTheDocument()
  })

  it('botão "Editar" de casal só aparece com a capability coupleWriteThrough', async () => {
    const { unmount } = renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })
    const nomeCellSemCapability = await screen.findByText(syncedBeneficiary.name)
    const linhaSemCapability = nomeCellSemCapability.closest('tr')
    if (!linhaSemCapability) throw new Error('linha da tabela não encontrada')
    expect(
      within(linhaSemCapability).queryByLabelText('Editar Beneficiário'),
    ).not.toBeInTheDocument()
    unmount()

    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })
    const nomeCellComCapability = await screen.findByText(syncedBeneficiary.name)
    const linhaComCapability = nomeCellComCapability.closest('tr')
    if (!linhaComCapability) throw new Error('linha da tabela não encontrada')
    expect(within(linhaComCapability).getByLabelText('Editar Beneficiário')).toBeInTheDocument()
  })

  it('casal INTERNAL não ganha "Editar" nem com coupleWriteThrough ligado', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    // Um casal nascido no Elo não tem caminho de escrita: o backend só entra
    // no write-through quando a proveniência é TSE, e o casal INTERNAL cai no
    // `assertOnlyEloOwnedFields` com lista VAZIA de campos do Elo — todo save
    // seria 409 aparecendo como "Não foi possível atualizar o beneficiário".
    const nomeCell = await screen.findByText(internalCoupleBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    expect(within(linha).queryByLabelText('Editar Beneficiário')).not.toBeInTheDocument()
  })

  it('editor de PJ continua acessível independente de coupleWriteThrough (comportamento intocado)', async () => {
    renderWithProviders(<Beneficiaries />, {
      // Só `coupleWriteThrough`, de propósito: se o Editar de PJ passasse a
      // depender de alguma capability nova por engano, este teste pegaria.
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })
    const nomeCell = await screen.findByText(companyConflictBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    expect(within(linha).getByLabelText('Editar Beneficiário')).toBeInTheDocument()
  })

  it('editor de casal mostra "Nome" desabilitado e os campos de parceiro', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)

    const nomeInput = screen.getByLabelText('Nome') as HTMLInputElement
    expect(nomeInput).toBeDisabled()
    expect(nomeInput.value).toBe(syncedBeneficiary.name)
    expect(screen.getByText('Parceiro 1')).toBeInTheDocument()
    expect(screen.getByText('Parceiro 2')).toBeInTheDocument()
  })

  it('salvar o editor de casal dispara o toast de write-through, fecha o modal e não manda "name" no PATCH', async () => {
    vi.mocked(updateBeneficiary).mockResolvedValueOnce({
      ...syncedBeneficiary,
      sync: { status: 'PENDING', requestedAt: '2026-01-01T00:00:00.000Z', error: null },
    })

    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)
    fireEvent.change(screen.getByPlaceholderText('(62) 99999-0000'), {
      target: { value: '(62) 99999-0000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateBeneficiary).toHaveBeenCalledTimes(1))
    const [, body] = vi.mocked(updateBeneficiary).mock.calls[0]
    // A asserção que de fato protege contra o 400 COUPLE_NAME_IS_DERIVED:
    // `name` nunca pode ir no corpo, mesmo sem o operador ter mudado nada.
    expect(body).not.toHaveProperty('name')
    expect(body.phone).toBe('+5562999990000')
    // Só o telefone foi tocado: e-mail e nomes de parceiro têm que ficar
    // AUSENTES, não `null` — no PATCH parcial do elo-api ausente é "não
    // mexe" e `null` é "apaga a coluna no TSE".
    expect(body).not.toHaveProperty('email')
    expect(body).not.toHaveProperty('coupleProfile')

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Enviado ao TSE, aguardando confirmação'),
    )
    await waitFor(() => expect(screen.queryByText('Editar Beneficiário')).not.toBeInTheDocument())

    // A tese da branch: o valor digitado NÃO vira verdade na tela. Não há
    // update otimista — a linha continua mostrando o que o Elo espelha hoje
    // (telefone ainda nulo, logo "—") até o TSE devolver o valor novo.
    const linha = (await screen.findByText(syncedBeneficiary.name)).closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    expect(within(linha).queryByText('+5562999990000')).not.toBeInTheDocument()
    expect(within(linha).queryByText('(62) 99999-0000')).not.toBeInTheDocument()
    expect(within(linha).getByText('—')).toBeInTheDocument()
  })

  it('salvar sem ter mudado nada não dispara PATCH nenhum — só fecha o editor', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    // Um PATCH aqui mandaria `phone: null` (o campo nasce vazio porque o Elo
    // ainda não tem o celular) e ZERARIA as duas colunas de celular no TSE.
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('Nada a atualizar', expect.any(String)),
    )
    expect(updateBeneficiary).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByText('Editar Beneficiário')).not.toBeInTheDocument())
  })

  // As recusas do write-through de casal têm código e ação corretiva
  // própria (`couple-write-through.service.ts`); antes todas viravam o mesmo
  // "Não foi possível atualizar o beneficiário".
  describe('editor de casal — recusas do TSE', () => {
    async function salvarComErro(err: ApiError) {
      vi.mocked(updateBeneficiary).mockRejectedValueOnce(err)

      renderWithProviders(<Beneficiaries />, {
        user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
      })

      await abrirEditor(syncedBeneficiary.name)
      fireEvent.change(screen.getByPlaceholderText('(62) 99999-0000'), {
        target: { value: '(62) 99999-0000' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      return vi.mocked(notify.error).mock.calls[0]
    }

    it('503 TSE_WRITE_UNAVAILABLE diz que nada foi gravado e que é para tentar de novo', async () => {
      const [title, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 503',
          status: 503,
          code: 'TSE_WRITE_UNAVAILABLE',
        }),
      )

      expect(title).toBe('TSE indisponível')
      expect(description).toMatch(/tente (de novo|novamente)/i)
      // O editor continua aberto: repetir é a ação correta.
      expect(screen.getByText('Editar Beneficiário')).toBeInTheDocument()
    })

    it('502 TSE_WRITE_REJECTED carrega o detalhe que o gav-tse devolveu', async () => {
      const [title, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 502',
          status: 502,
          code: 'TSE_WRITE_REJECTED',
          serverMessage: 'gav-tse: casal não encontrado',
        }),
      )

      expect(title).toBe('TSE recusou a alteração')
      expect(description).toContain('gav-tse: casal não encontrado')
    })

    it('400 COUPLE_PHONE_NOT_BRAZILIAN aponta o telefone', async () => {
      const [, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 400',
          status: 400,
          code: 'COUPLE_PHONE_NOT_BRAZILIAN',
        }),
      )

      expect(description).toMatch(/telefone/i)
    })

    it('409 TSE_OWNED_RESOURCE_READ_ONLY explica que a edição local está desligada', async () => {
      const [, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 409',
          status: 409,
          code: 'TSE_OWNED_RESOURCE_READ_ONLY',
        }),
      )

      expect(description).toMatch(/edição local está desligada/i)
    })
  })

  it('telefone inválido no editor de casal é rejeitado antes de qualquer request', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)
    fireEvent.change(screen.getByPlaceholderText('(62) 99999-0000'), {
      target: { value: '123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Telefone inválido', expect.any(String)),
    )
    expect(updateBeneficiary).not.toHaveBeenCalled()
  })

  it('não mostra selo novo nem botão para uma linha SYNCED', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    // A tela tem outras linhas PENDING/CONFLICT também, então a ausência
    // precisa ser verificada DENTRO da linha SYNCED, não na página inteira.
    const nomeCell = await screen.findByText(syncedBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    expect(within(linha).queryByText('Sincronizando com o TSE')).not.toBeInTheDocument()
    expect(within(linha).queryByText(/^Falhou/)).not.toBeInTheDocument()
    expect(within(linha).queryByRole('button', { name: /tentar de novo/i })).not.toBeInTheDocument()
  })
})
