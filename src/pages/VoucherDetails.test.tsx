import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { VoucherDetails } from './VoucherDetails'
import {
  cancelVoucher,
  getVoucher,
  getVoucherNotifications,
  getVoucherTimeline,
  getVoucherTse,
  getVoucherValidations,
  sendVoucherEmail,
} from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'
import { VOUCHER_IN_USE_MESSAGE } from '../features/vouchers/voucher-status'
import { notify } from '../components/@core/CustomToast'

vi.mock('../features/vouchers/api/vouchers-api', () => ({
  getVoucher: vi.fn(),
  getVoucherTimeline: vi.fn(),
  getVoucherNotifications: vi.fn(),
  getVoucherValidations: vi.fn(),
  getVoucherTse: vi.fn(),
  downloadVoucherPdf: vi.fn(),
  sendVoucherEmail: vi.fn(),
  cancelVoucher: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const plain = (s: string) => s.replaceAll(String.fromCharCode(160), ' ')

const VOUCHER: Voucher = {
  id: 'v-1',
  code: 'K7M2QX',
  status: 'VALIDATED',
  origin: 'INTERNAL',
  benefit: { id: 'b-1', name: 'Jantar', valueOptionsCents: [5000, 10000, 15000] },
  beneficiary: { id: 'ben-1', name: 'Padaria Bela Vista', email: 'p@example.com' },
  beneficiaryKind: 'COMPANY',
  establishment: { id: 'e-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' },
  issuerCompany: { id: 'c-1', name: 'SALINAS PREMIUM RESORT' },
  salesUnit: null,
  valueSnapshotCents: 10000,
  issuedAt: '2026-09-01T10:00:00.000Z',
  expiresAt: '2026-12-01T10:00:00.000Z',
  consumedAt: null,
  // VALIDATED (reservado) ainda não tem período de extrato: só o consumo dá um.
  consumedPeriod: null,
}

function renderPage(
  user = paganaUser({ permissions: ['canIssueVouchers'] }),
  path = '/vouchers/K7M2QX',
) {
  return renderWithProviders(
    <Routes>
      <Route path="/vouchers/:idOrCode" element={<VoucherDetails />} />
      <Route path="/vouchers" element={<p>LISTA</p>} />
    </Routes>,
    { user, initialEntries: [path] },
  )
}

const forbidden = () => Promise.reject(new ApiError({ message: 'x', status: 403 }))

describe('VoucherDetails', () => {
  beforeEach(() => {
    vi.mocked(getVoucherTimeline).mockImplementation(forbidden)
    vi.mocked(getVoucherNotifications).mockImplementation(forbidden)
    vi.mocked(getVoucherValidations).mockImplementation(forbidden)
    vi.mocked(getVoucherTse).mockImplementation(forbidden)
  })
  afterEach(() => vi.resetAllMocks())

  it('mostra cabeçalho, cartões e ações conforme permissão', async () => {
    // Estado possível na API: consumido, com data e período do extrato.
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      status: 'CONSUMED',
      consumedAt: '2026-10-05T15:00:00.000Z',
      consumedPeriod: '2026-10',
    })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'K7M2QX' })).toBeInTheDocument()
    expect(screen.getByText('Consumido')).toBeInTheDocument()
    expect(getVoucher).toHaveBeenCalledWith('K7M2QX')
    expect(screen.getByText(/^R\$.100,00$/, { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('SALINAS PREMIUM RESORT')).toBeInTheDocument()
    expect(screen.getByText('Período').parentElement?.textContent).toContain('2026-10')
    // lista do benefício, com o valor oficial destacado
    const deste = screen.getByText('Deste voucher').parentElement as HTMLElement
    expect(plain(deste.textContent ?? '')).toBe('Deste voucherR$ 100,00')
    expect(deste).toHaveClass('border-primary')
    const opcoes = screen.getAllByText('Opção').map((el) => el.parentElement as HTMLElement)
    expect(opcoes.map((el) => plain(el.textContent ?? ''))).toEqual([
      'OpçãoR$ 50,00',
      'OpçãoR$ 150,00',
    ])
    for (const el of opcoes) expect(el).not.toHaveClass('border-primary')
    expect(screen.getByRole('button', { name: /PDF/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /e-mail/i })).toBeInTheDocument()
    expect(screen.getByText('Consumido em').parentElement?.textContent).not.toContain(
      'Ainda não consumido',
    )
  })

  it('reservado (VALIDATED): rótulo "Reservado", ainda não consumido e sem período', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage()
    expect(await screen.findByRole('heading', { name: 'K7M2QX' })).toBeInTheDocument()
    expect(screen.getByText('Reservado')).toBeInTheDocument()
    expect(screen.getByText('Consumido em').parentElement?.textContent).toContain(
      'Ainda não consumido',
    )
    expect(screen.getByText('Período').parentElement?.textContent).toContain('—')
  })

  for (const [origin, rotulo] of [
    ['INTERNAL', 'Plataforma'],
    ['MANUAL_EXCEPTION', 'Exceção manual'],
  ] as const) {
    it(`PP-300: origem ${origin} aparece como "${rotulo}"`, async () => {
      vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, origin })
      renderPage()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      expect(screen.getByText('Origem').parentElement?.textContent).toContain(rotulo)
    })
  }

  it('resolve também por id', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage(undefined, '/vouchers/v-1')
    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(getVoucher).toHaveBeenCalledWith('v-1')
  })

  it('404 mostra "Voucher não encontrado" com link de volta, sem redirecionar', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new ApiError({ message: 'x', status: 404 }))
    renderPage()
    expect(await screen.findByText('Voucher não encontrado.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar para vouchers' })).toHaveAttribute(
      'href',
      '/vouchers',
    )
    expect(screen.queryByText('LISTA')).toBeNull()
    expect(screen.queryByRole('button', { name: /tentar novamente/i })).toBeNull()
  })

  it('erro genérico oferece tentar novamente, sem dizer que não existe', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new ApiError({ message: 'x', status: 500 }))
    renderPage()
    expect(await screen.findByRole('button', { name: /tentar novamente/i })).toBeInTheDocument()
    expect(screen.queryByText('Voucher não encontrado.')).toBeNull()
  })

  describe('ID do casal no TSE (PP-382)', () => {
    const clipboardSpy = vi.fn().mockResolvedValue(undefined)

    beforeEach(() => {
      Object.assign(navigator, { clipboard: { writeText: clipboardSpy } })
    })
    afterEach(() => clipboardSpy.mockClear())

    it('casal com ID do TSE mostra a linha, e Copiar funciona', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        beneficiaryKind: 'COUPLE',
        beneficiaryTseId: '900123',
      })
      renderPage()

      expect(await screen.findByText('ID do casal no TSE')).toBeInTheDocument()
      expect(screen.getByText('900123')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Copiar' }))

      expect(clipboardSpy).toHaveBeenCalledWith('900123')
      expect(notify.success).toHaveBeenCalledWith(
        'ID copiado!',
        'O ID do casal no TSE (900123) foi copiado.',
      )
    })

    it('casal SEM ID do TSE: a linha não aparece (nem "—")', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        beneficiaryKind: 'COUPLE',
        beneficiaryTseId: null,
      })
      renderPage()

      await screen.findByRole('heading', { name: 'K7M2QX' })
      expect(screen.queryByText('ID do casal no TSE')).not.toBeInTheDocument()
    })

    it('voucher de PJ: a linha não aparece mesmo com o campo preenchido', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        beneficiaryKind: 'COMPANY',
        beneficiaryTseId: '900123',
      })
      renderPage()

      await screen.findByRole('heading', { name: 'K7M2QX' })
      expect(screen.queryByText('ID do casal no TSE')).not.toBeInTheDocument()
    })

    it('o uuid interno do beneficiário (beneficiary.id) nunca aparece na tela', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        beneficiaryKind: 'COUPLE',
        beneficiary: { id: 'ben-uuid-interno', name: 'Ana e Beto' },
        beneficiaryTseId: '900123',
      })
      renderPage()

      await screen.findByText('900123')
      expect(screen.queryByText('ben-uuid-interno')).not.toBeInTheDocument()
    })
  })

  it('403 no voucher diz que falta permissão, sem "Tentar novamente" inútil', async () => {
    vi.mocked(getVoucher).mockRejectedValue(new ApiError({ message: 'x', status: 403 }))
    renderPage()
    expect(await screen.findByText(/sem permissão para ver este voucher/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /tentar novamente/i })).toBeNull()
    expect(screen.queryByText('Não foi possível carregar o voucher.')).toBeNull()
    expect(screen.getByRole('link', { name: 'Voltar para vouchers' })).toHaveAttribute(
      'href',
      '/vouchers',
    )
  })

  it('sem canIssueVouchers não há reenvio de e-mail', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage(paganaUser({ permissions: [] }))
    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(screen.queryByRole('button', { name: /e-mail/i })).toBeNull()
  })

  const ITEM = {
    kind: 'ISSUED' as const,
    occurredAt: '2026-09-01T10:00:00.000Z',
    recordedAt: null,
    actor: { id: 'u1', name: 'Ana' },
    establishmentId: null,
    method: null,
    offline: null,
    outcome: null,
    reason: null,
    details: null,
    superseded: false,
  }

  it('mostra as três seções quando os três endpoints respondem 200', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    vi.mocked(getVoucherTimeline).mockResolvedValue({ items: [ITEM], truncated: false })
    vi.mocked(getVoucherNotifications).mockResolvedValue([
      {
        id: 'n1',
        notificationId: 'nn1',
        channel: 'EMAIL',
        template: 'voucher-issued',
        recipient: 'p@example.com',
        recipientSource: null,
        status: 'SENT',
        detail: null,
        providerRef: null,
        attemptedAt: '2026-09-01T10:01:00.000Z',
        requestedBy: null,
      },
    ])
    vi.mocked(getVoucherValidations).mockResolvedValue([
      {
        id: 'val1',
        action: 'CONSUME',
        method: 'QR',
        outcome: 'SUCCESS',
        occurredAt: '2026-09-01T10:02:00.000Z',
        establishment: { id: 'e-1', name: 'LAGOA DO PARAISO' },
        offline: false,
      },
    ])
    vi.mocked(getVoucherTse).mockResolvedValue({
      state: 'WRITTEN',
      source: null,
      issuanceWrite: null,
      consumptionWriteback: null,
    })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Linha do tempo' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Envios' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Validações' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'TSE' })).toBeInTheDocument()
    expect(await screen.findByText('Emitido')).toBeInTheDocument()
    expect(await screen.findByText('voucher-issued')).toBeInTheDocument()
    expect(await screen.findByText('Gravado no TSE')).toBeInTheDocument()
    expect(await screen.findByText('Sucesso')).toBeInTheDocument()
    expect(screen.getByText('QR Code')).toBeInTheDocument()
  })

  it('esconde a seção cujo endpoint responde 403, sem erro na tela', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    vi.mocked(getVoucherTimeline).mockResolvedValue({ items: [ITEM], truncated: false })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Linha do tempo' })).toBeInTheDocument()
    await screen.findByText('Emitido')
    expect(screen.queryByRole('heading', { name: 'Envios' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Validações' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'TSE' })).toBeNull()
    expect(screen.queryByText(/Não foi possível carregar esta seção/)).toBeNull()
  })

  it('mostra o badge "Referência quantitativa" e omite o valor em R$', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, quantitativeReference: true })
    renderPage()

    // PP-25: "—" com o selo no lugar do valor, nunca R$.
    expect(await screen.findByRole('button', { name: 'Cortesia' })).toBeInTheDocument()
    // O valor oficial vira "—": o R$ do voucher não aparece nessa linha.
    const official = screen.getByText(/Valor oficial/).closest('p')!
    expect(official).toHaveTextContent('—')
    expect(official).not.toHaveTextContent(/R\$/)
  })

  it('não mostra o badge quantitativo nem esconde o valor para um voucher comum', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage()

    expect(await screen.findByText(/Valor oficial/)).toBeInTheDocument()
    expect(screen.queryByText('Cortesia')).toBeNull()
  })

  it('"Ver parceiro" leva ao estabelecimento do voucher, para quem tem PARTNERS_READ', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage(paganaUser({ permissions: ['canIssueVouchers', 'canManageMasterData'] }))

    const link = await screen.findByRole('link', { name: 'Ver parceiro' })
    expect(link).toHaveAttribute('href', '/parceiros/e-1')
  })

  it('sem estabelecimento (ou sem id), não mostra "Ver parceiro"', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      establishment: null,
      establishmentName: 'LAGOA DO PARAISO',
    })
    renderPage(paganaUser({ permissions: ['canIssueVouchers', 'canManageMasterData'] }))

    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(screen.queryByRole('link', { name: 'Ver parceiro' })).toBeNull()
  })

  // `/parceiros/:partnerId` exige PARTNERS_READ (routes.tsx: canManageMasterData
  // OU canReviewStatements) — sem nenhuma das duas, o link levaria a um
  // redirect silencioso para "/" (RequirePermission), então não deve renderizar.
  it('sem canManageMasterData/canReviewStatements, não mostra "Ver parceiro"', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage(paganaUser({ permissions: ['canIssueVouchers'] }))

    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(screen.queryByRole('link', { name: 'Ver parceiro' })).toBeNull()
  })

  it('avisa quando a linha do tempo está truncada', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    vi.mocked(getVoucherTimeline).mockResolvedValue({ items: [ITEM], truncated: true })
    renderPage()

    const aviso = await screen.findByText(/Lista parcial/)
    expect(aviso.textContent).not.toMatch(/500/)
    expect(screen.getByText('Emitido')).toBeInTheDocument()
  })

  // A API atual mantém o ISSUED mesmo truncada; isto cobre uma API anterior.
  it('truncada e sem o evento de emissão (API antiga): "Emitido por" mostra "—" sem citar janela de 500', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'CONSUMED' })
    vi.mocked(getVoucherTimeline).mockResolvedValue({
      truncated: true,
      items: [{ ...ITEM, kind: 'CONSUMED', actor: { id: 'u2', name: 'Bruno Caixa' } }],
    })
    renderPage()

    const rotulo = await screen.findByText('Emitido por')
    const linha = rotulo.parentElement as HTMLElement
    expect(linha.textContent).toContain('—')
    expect(linha.textContent).not.toContain('Bruno Caixa')
    const nota = screen.getByText(/O evento de emissão não veio na linha do tempo/)
    expect(nota.textContent).not.toMatch(/500|janela/)
  })

  it('truncada com o ISSUED (mantido pela API): "Emitido por" mostra o emissor, sem nota', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'CONSUMED' })
    vi.mocked(getVoucherTimeline).mockResolvedValue({
      truncated: true,
      items: [
        {
          ...ITEM,
          kind: 'READ',
          occurredAt: '2026-11-01T10:00:00.000Z',
          actor: { id: 'u9', name: 'Zé Leitura' },
        },
        ITEM,
      ],
    })
    renderPage()
    const rotulo = await screen.findByText('Emitido por')
    expect(rotulo.parentElement?.textContent).toContain('Ana')
    expect(screen.queryByText(/O evento de emissão não veio/)).toBeNull()
  })

  it('sem truncar e sem o evento de emissão: não inventa "Emitido por"', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'CONSUMED' })
    vi.mocked(getVoucherTimeline).mockResolvedValue({
      truncated: false,
      items: [{ ...ITEM, kind: 'CONSUMED' }],
    })
    renderPage()
    await screen.findByText('Operador')
    expect(screen.queryByText('Emitido por')).toBeNull()
    expect(screen.queryByText(/fora da janela/i)).toBeNull()
  })

  it('seção com erro (500) não derruba o resto e "Tentar novamente" chama o endpoint de novo', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    vi.mocked(getVoucherTimeline).mockRejectedValue(new ApiError({ message: 'x', status: 500 }))
    vi.mocked(getVoucherNotifications).mockResolvedValue([])
    vi.mocked(getVoucherTse).mockResolvedValue({
      state: 'WRITTEN',
      source: null,
      issuanceWrite: null,
      consumptionWriteback: null,
    })
    renderPage()

    expect(await screen.findByText('Não foi possível carregar esta seção.')).toBeInTheDocument()
    // o resto da página segue de pé
    expect(screen.getByRole('heading', { name: 'K7M2QX' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Linha do tempo' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Envios' })).toBeInTheDocument()
    expect(await screen.findByText('Gravado no TSE')).toBeInTheDocument()
    expect(getVoucherTimeline).toHaveBeenCalledTimes(1)

    vi.mocked(getVoucherTimeline).mockResolvedValue({ items: [ITEM], truncated: false })
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => expect(getVoucherTimeline).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Emitido')).toBeInTheDocument()
    expect(screen.queryByText('Não foi possível carregar esta seção.')).toBeNull()
  })

  it('seção que responde 404 some (voucher saiu do escopo), sem erro na tela', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    vi.mocked(getVoucherTimeline).mockResolvedValue({ items: [ITEM], truncated: false })
    vi.mocked(getVoucherNotifications).mockRejectedValue(
      new ApiError({ message: 'x', status: 404 }),
    )
    renderPage()

    await screen.findByText('Emitido')
    await waitFor(() => expect(getVoucherNotifications).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Envios' })).toBeNull())
    expect(screen.queryByText(/Não foi possível carregar esta seção/)).toBeNull()
    expect(screen.queryByRole('button', { name: /tentar novamente/i })).toBeNull()
  })

  it('copia o código pelo botão do cabeçalho', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage()
    await screen.findByRole('heading', { name: 'K7M2QX' })
    await userEvent.click(screen.getByRole('button', { name: 'Copiar código' }))
    expect(writeText).toHaveBeenCalledWith('K7M2QX')
  })

  it('resposta sem code: cabeçalho mostra "—" e não há botão de copiar', async () => {
    const { code: _omitido, ...semCode } = VOUCHER
    void _omitido
    vi.mocked(getVoucher).mockResolvedValue(semCode as typeof VOUCHER)
    renderPage()
    expect(await screen.findByRole('heading', { name: '—' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copiar código' })).toBeNull()
  })

  it('operador, método, conexão e "emitido por" vêm da linha do tempo, quando disponível', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'CONSUMED' })
    vi.mocked(getVoucherTimeline).mockResolvedValue({
      truncated: false,
      items: [
        ITEM,
        {
          ...ITEM,
          kind: 'CONSUMED',
          occurredAt: '2026-09-10T10:00:00.000Z',
          actor: { id: 'u2', name: 'Bruno Caixa' },
          method: 'QR',
          offline: true,
        },
      ],
    })
    renderPage()

    expect(await screen.findByText('Operador')).toBeInTheDocument()
    expect(screen.getByText('Operador').parentElement?.textContent).toContain('Bruno Caixa')
    expect(screen.getByText('Método')).toBeInTheDocument()
    expect(screen.getByText('QR Code')).toBeInTheDocument()
    expect(screen.getByText('Offline')).toBeInTheDocument()
    expect(screen.getByText('Emitido por').parentElement?.textContent).toContain('Ana')
  })

  describe('voucher consumido sem item de consumo na linha do tempo', () => {
    const campo = (label: string) => screen.getByText(label).parentElement?.textContent ?? ''
    // Realista: o brinde espelhado já baixado nasce CONSUMED direto, sem
    // `consume()` — `consumedAt` e `consumedPeriod` vêm null da API.
    const espelhado = {
      ...VOUCHER,
      origin: 'TSE_SYNC' as const,
      status: 'CONSUMED' as const,
      consumedAt: null,
      consumedPeriod: null,
    }
    // Um REJECTED de outro operador na lista: não pode virar "Operador".
    const recusa = {
      ...ITEM,
      kind: 'REJECTED' as const,
      occurredAt: '2026-09-21T10:00:00.000Z',
      actor: { id: 'u7', name: 'Rui Recusa' },
      method: 'CODE' as const,
      offline: false,
    }

    it('espelhado do TSE já baixado: "Não registrado" em tudo, sem "Ainda não consumido"', async () => {
      vi.mocked(getVoucher).mockResolvedValue(espelhado)
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: false, items: [ITEM, recusa] })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Não registrado')
      expect(campo('Operador')).not.toContain('Rui Recusa')
      expect(campo('Método')).toContain('Não registrado')
      expect(campo('Conexão')).toContain('Não registrada')
      expect(campo('Consumido em')).toContain('Não registrado')
      expect(campo('Consumido em')).not.toContain('Ainda não consumido')
      expect(
        screen.getByText(/Nenhum consumo foi registrado nesta plataforma/).textContent,
      ).toMatch(/já baixado no TSE/)
    })

    it('espelhado do TSE e lista truncada: a nota continua "nenhum consumo registrado"', async () => {
      vi.mocked(getVoucher).mockResolvedValue(espelhado)
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: true, items: [ITEM, recusa] })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Não registrado')
      expect(screen.getByText(/Nenhum consumo foi registrado nesta plataforma/)).toBeInTheDocument()
      expect(screen.queryByText(/lista parcial\)/)).toBeNull()
    })

    it('outra origem, sem truncar: nota sem o exemplo do TSE', async () => {
      vi.mocked(getVoucher).mockResolvedValue({ ...espelhado, origin: 'INTERNAL' })
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: false, items: [ITEM, recusa] })
      renderPage()
      await screen.findByText('Operador')
      const nota = screen.getByText(/Nenhum consumo foi registrado nesta plataforma/)
      expect(nota.textContent).not.toMatch(/TSE/)
    })

    it('TSE_SYNC consumido no balcão (consumedAt) e truncada sem o item: nota "lista parcial"', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...espelhado,
        consumedAt: '2026-09-20T10:00:00.000Z',
      })
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: true, items: [ITEM, recusa] })
      renderPage()
      await screen.findByText('Operador')
      expect(screen.getByText(/não veio na linha do tempo \(lista parcial\)/)).toBeInTheDocument()
      expect(screen.queryByText(/já baixado no TSE/)).toBeNull()
    })

    for (const origin of ['TSE_SYNC', 'INTERNAL'] as const) {
      it(`${origin} com consumedAt, sem truncar e sem o item: o registro não veio (não "nenhum consumo")`, async () => {
        vi.mocked(getVoucher).mockResolvedValue({
          ...espelhado,
          origin,
          consumedAt: '2026-09-20T10:00:00.000Z',
        })
        vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: false, items: [ITEM, recusa] })
        renderPage()
        await screen.findByText('Operador')
        const nota = screen.getByText(/O registro deste consumo não veio na linha do tempo/)
        expect(nota.textContent).not.toMatch(/TSE|lista parcial/)
        expect(screen.queryByText(/Nenhum consumo foi registrado/)).toBeNull()
      })
    }

    it('a nota descreve as linhas Operador/Método/Conexão (aria-describedby)', async () => {
      vi.mocked(getVoucher).mockResolvedValue(espelhado)
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: false, items: [ITEM, recusa] })
      renderPage()
      await screen.findByText('Operador')
      const nota = screen.getByText(/Nenhum consumo foi registrado nesta plataforma/)
      expect(nota.id).not.toBe('')
      for (const label of ['Operador', 'Método', 'Conexão']) {
        const linha = screen.getByText(label).closest('[aria-describedby]')
        expect(linha?.getAttribute('aria-describedby')).toBe(nota.id)
        // Anunciável: grupo com nome (o rótulo) e descrição (a nota).
        expect(
          screen.getByRole('group', { name: label, description: nota.textContent ?? '' }),
        ).toBe(linha)
      }
      // Fora da ausência, nenhuma outra linha aponta para a nota.
      const consumidoEm = screen.getByText('Consumido em').closest('[aria-describedby]')
      expect(consumidoEm).toBeNull()
    })

    it('outra origem, truncada (linha legada): ausência atribuída à lista parcial', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...espelhado,
        origin: 'INTERNAL',
        consumedAt: '2026-09-20T10:00:00.000Z',
      })
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: true, items: [ITEM, recusa] })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Não registrado')
      expect(campo('Consumido em')).not.toContain('Não registrado')
      expect(screen.getByText(/não veio na linha do tempo \(lista parcial\)/)).toBeInTheDocument()
      expect(screen.queryByText(/Nenhum consumo foi registrado/)).toBeNull()
    })

    it('voucher não consumido: "Ainda não consumido" e nenhuma linha de consumo', async () => {
      vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'AVAILABLE' })
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: false, items: [ITEM, recusa] })
      renderPage()
      await screen.findByText('Emitido por')
      expect(campo('Consumido em')).toContain('Ainda não consumido')
      expect(screen.queryByText('Operador')).toBeNull()
      expect(screen.queryByText('Método')).toBeNull()
      expect(screen.queryByText('Conexão')).toBeNull()
    })
  })

  describe('baixa feita no TSE (CONSUMED sem ator, MANUAL)', () => {
    // O ÚNICO item CONSUMED vigente da linha do tempo, pelo atributo estável
    // `data-kind` (e sem `data-superseded`) — não pelo primeiro texto achado.
    const consumoVigenteNaLinha = () => {
      const itens = screen
        .getAllByRole('listitem')
        .filter((li) => li.dataset.kind === 'CONSUMED' && li.dataset.superseded === undefined)
      expect(itens).toHaveLength(1)
      return itens[0]
    }
    const campo = (label: string) => screen.getByText(label).parentElement?.textContent ?? ''
    // `consumeFromTse`: CONSUMED de sistema — sem ator, method MANUAL,
    // offline false. Vale para o espelhado e para o write-through (INTERNAL).
    const baixa = {
      ...ITEM,
      kind: 'CONSUMED' as const,
      occurredAt: '2026-09-20T10:00:00.000Z',
      actor: null,
      method: 'MANUAL' as const,
      offline: false,
    }
    for (const origin of ['TSE_SYNC', 'INTERNAL'] as const) {
      it(`origem ${origin}: Operador "Não registrado", Método "Baixa no TSE", Conexão "Não se aplica"`, async () => {
        vi.mocked(getVoucher).mockResolvedValue({
          ...VOUCHER,
          origin,
          status: 'CONSUMED',
          consumedAt: baixa.occurredAt,
        })
        // Um CONSUMED substituído de balcão (MANUAL, com operador) ANTES do
        // vigente: o seletor não pode pegá-lo.
        const substituido = {
          ...baixa,
          occurredAt: '2026-09-19T10:00:00.000Z',
          actor: { id: 'u8', name: 'Hugo Substituído' },
          superseded: true,
        }
        vi.mocked(getVoucherTimeline).mockResolvedValue({
          truncated: false,
          items: [ITEM, substituido, baixa],
        })
        renderPage()
        await screen.findByText('Operador')
        expect(campo('Operador')).toContain('Não registrado')
        expect(campo('Método')).toContain('Baixa no TSE')
        expect(campo('Método')).not.toContain('Manual')
        expect(campo('Conexão')).toContain('Não se aplica')
        expect(campo('Conexão')).not.toContain('Online')
        // O item da linha do tempo concorda com o cartão.
        const item = consumoVigenteNaLinha()
        expect(item.textContent).toContain('Baixa no TSE')
        expect(item.textContent).not.toContain('Manual')
      })
    }

    it('MANUAL no balcão (com operador) segue "Manual" e "Online"', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        status: 'CONSUMED',
        consumedAt: baixa.occurredAt,
      })
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, { ...baixa, actor: { id: 'u5', name: 'Gil Balcão' } }],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Gil Balcão')
      expect(campo('Método')).toContain('Manual')
      expect(campo('Conexão')).toContain('Online')
      const item = consumoVigenteNaLinha()
      expect(item.textContent).toContain('Manual')
      expect(item.textContent).not.toContain('Baixa no TSE')
    })

    it('CONSUMED sem ator e não MANUAL: Operador "Não registrado", método e conexão como vieram', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        status: 'CONSUMED',
        consumedAt: baixa.occurredAt,
      })
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, { ...baixa, method: 'QR' as const, offline: true }],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Não registrado')
      expect(campo('Método')).toContain('QR Code')
      expect(campo('Conexão')).toContain('Offline')
    })
  })

  describe('sem a linha do tempo, depois de a seção assentar', () => {
    // Espera o getVoucherTimeline falhar e o estado assentar (a seção some ou
    // mostra o erro) antes de afirmar — no `loading` tudo isso já é verdade.
    const consumido = {
      ...VOUCHER,
      origin: 'TSE_SYNC' as const,
      status: 'CONSUMED' as const,
      consumedAt: null,
      consumedPeriod: null,
    }
    const semCamposDaTimeline = () => {
      expect(screen.queryByText('Operador')).toBeNull()
      expect(screen.queryByText('Método')).toBeNull()
      expect(screen.queryByText('Conexão')).toBeNull()
      expect(screen.queryByText('Emitido por')).toBeNull()
      expect(screen.queryByText(/Nenhum consumo foi registrado/)).toBeNull()
    }

    for (const status of [403, 404]) {
      it(`${status}: seção some e não mostra operador, método nem conexão`, async () => {
        vi.mocked(getVoucher).mockResolvedValue(consumido)
        vi.mocked(getVoucherTimeline).mockRejectedValue(new ApiError({ message: 'x', status }))
        renderPage()
        await screen.findByRole('heading', { name: 'K7M2QX' })
        await waitFor(() => expect(getVoucherTimeline).toHaveBeenCalled())
        await waitFor(() =>
          expect(screen.queryByRole('heading', { name: 'Linha do tempo' })).toBeNull(),
        )
        semCamposDaTimeline()
      })
    }

    it('500: seção com erro e não mostra operador, método nem conexão', async () => {
      vi.mocked(getVoucher).mockResolvedValue(consumido)
      vi.mocked(getVoucherTimeline).mockRejectedValue(new ApiError({ message: 'x', status: 500 }))
      renderPage()
      expect(await screen.findByText('Não foi possível carregar esta seção.')).toBeInTheDocument()
      semCamposDaTimeline()
    })
  })

  it('reenviar o e-mail recarrega a seção Envios', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'AVAILABLE' })
    vi.mocked(getVoucherNotifications).mockResolvedValue([])
    vi.mocked(sendVoucherEmail).mockResolvedValue({ notificationId: 'n9' })
    renderPage()

    await screen.findByRole('heading', { name: 'Envios' })
    expect(getVoucherNotifications).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar Envio' }))

    await waitFor(() => expect(getVoucherNotifications).toHaveBeenCalledTimes(2))
  })

  it('reenviar agenda mais duas recargas de Envios, exatamente em 4 s e 12 s após o 202', async () => {
    // Determinístico: tudo que depende de tempo roda com timers falsos SEM
    // `shouldAdvanceTime` — o relógio só anda quando o teste manda. A página
    // carrega e o modal abre com timers reais; só o envio em diante é falso.
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'AVAILABLE' })
    vi.mocked(getVoucherNotifications).mockResolvedValue([])
    vi.mocked(sendVoucherEmail).mockResolvedValue({ notificationId: 'n9' })
    renderPage()
    await screen.findByRole('heading', { name: 'Envios' })
    await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
    const confirmar = await screen.findByRole('button', { name: 'Confirmar Envio' })
    expect(getVoucherNotifications).toHaveBeenCalledTimes(1)

    vi.useFakeTimers()
    try {
      const avancar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
      fireEvent.click(confirmar)
      await avancar(0) // resolve o 202 e a recarga imediata
      expect(getVoucherNotifications).toHaveBeenCalledTimes(2)
      await avancar(3999)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(2)
      await avancar(1)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(3)
      await avancar(7999)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(3)
      await avancar(1)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(4)
      await avancar(60000)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
    }
  })

  describe('modal de e-mail e troca de voucher (componente reaproveitado)', () => {
    const B = { ...VOUCHER, id: 'v-2', code: 'B2B2B2', status: 'AVAILABLE' as const }
    const renderAB = () => {
      vi.mocked(getVoucher).mockImplementation(async (idOrCode) =>
        idOrCode === 'B2B2B2' ? B : { ...VOUCHER, status: 'AVAILABLE' },
      )
      renderWithProviders(
        <Routes>
          <Route
            path="/vouchers/:idOrCode"
            element={
              <>
                <VoucherDetails />
                <Link to="/vouchers/B2B2B2">ir para B</Link>
                <Link to="/vouchers/K7M2QX">ir para A</Link>
              </>
            }
          />
        </Routes>,
        {
          user: paganaUser({ permissions: ['canIssueVouchers'] }),
          initialEntries: ['/vouchers/K7M2QX'],
        },
      )
    }
    // Pelo título: com o envio pendente o botão vira "Enviando...".
    const modalAberto = () => screen.queryByRole('heading', { name: 'Enviar Voucher por E-mail' })

    it('A→B fecha o modal aberto em A', async () => {
      renderAB()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      expect(await screen.findByRole('button', { name: 'Confirmar Envio' })).toBeInTheDocument()
      await userEvent.click(screen.getByRole('link', { name: 'ir para B' }))
      await screen.findByRole('heading', { name: 'B2B2B2' })
      expect(modalAberto()).toBeNull()
      expect(screen.queryByText('Enviar Voucher por E-mail')).toBeNull()
    })

    it('A→B→A: o modal de A NÃO reabre sozinho ao voltar', async () => {
      renderAB()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      await screen.findByRole('button', { name: 'Confirmar Envio' })
      await userEvent.click(screen.getByRole('link', { name: 'ir para B' }))
      await screen.findByRole('heading', { name: 'B2B2B2' })
      await userEvent.click(screen.getByRole('link', { name: 'ir para A' }))
      await screen.findByRole('heading', { name: 'K7M2QX' })
      expect(modalAberto()).toBeNull()
    })

    // Envio de A fica pendente; o teste resolve o 202 quando quiser.
    const envioPendente = () => {
      let resolver: (v: { notificationId: string }) => void = () => undefined
      vi.mocked(sendVoucherEmail).mockImplementationOnce(
        () => new Promise((resolve) => (resolver = resolve)),
      )
      return (v: { notificationId: string }) => resolver(v)
    }
    const resolverEsperandoToast = async (resolver: (v: { notificationId: string }) => void) => {
      const sucesso = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
      await act(async () => resolver({ notificationId: 'n-antigo' }))
      await waitFor(() => expect(sucesso).toHaveBeenCalled())
    }

    it('envio de A pendente → fecha → reabre em A e digita → o 202 antigo NÃO fecha o modal novo', async () => {
      const resolverA = envioPendente()
      renderAB()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      await userEvent.click(await screen.findByRole('button', { name: 'Confirmar Envio' }))
      await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(modalAberto()).toBeNull()

      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      const campo = await screen.findByLabelText('E-mail alternativo (opcional)')
      expect(campo).toHaveValue('') // instância nova
      await userEvent.type(campo, 'novo@example.com')

      await resolverEsperandoToast(resolverA)
      expect(modalAberto()).toBeInTheDocument()
      expect(screen.getByLabelText('E-mail alternativo (opcional)')).toHaveValue('novo@example.com')
    })

    it('envio de A pendente → A→B→A → reabre e digita → o 202 antigo NÃO fecha o modal novo', async () => {
      const resolverA = envioPendente()
      renderAB()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      await userEvent.click(await screen.findByRole('button', { name: 'Confirmar Envio' }))
      await userEvent.click(screen.getByRole('link', { name: 'ir para B' }))
      await screen.findByRole('heading', { name: 'B2B2B2' })
      await userEvent.click(screen.getByRole('link', { name: 'ir para A' }))
      await screen.findByRole('heading', { name: 'K7M2QX' })

      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      const campo = await screen.findByLabelText('E-mail alternativo (opcional)')
      await userEvent.type(campo, 'novo@example.com')

      await resolverEsperandoToast(resolverA)
      expect(modalAberto()).toBeInTheDocument()
      expect(screen.getByLabelText('E-mail alternativo (opcional)')).toHaveValue('novo@example.com')
    })

    it('o sucesso do envio da instância ATUAL fecha o modal normalmente', async () => {
      const resolverA = envioPendente()
      renderAB()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      await userEvent.click(await screen.findByRole('button', { name: 'Confirmar Envio' }))
      expect(modalAberto()).toBeInTheDocument()
      await resolverEsperandoToast(resolverA)
      await waitFor(() => expect(modalAberto()).toBeNull())
    })

    it('o 202 de A chegando depois de abrir o modal em B NÃO fecha o modal de B', async () => {
      let resolverA: (v: { notificationId: string }) => void = () => undefined
      vi.mocked(sendVoucherEmail).mockImplementationOnce(
        () => new Promise((resolve) => (resolverA = resolve)),
      )
      renderAB()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      await userEvent.click(await screen.findByRole('button', { name: 'Confirmar Envio' }))
      expect(sendVoucherEmail).toHaveBeenCalledTimes(1) // envio de A pendente

      await userEvent.click(screen.getByRole('link', { name: 'ir para B' }))
      await screen.findByRole('heading', { name: 'B2B2B2' })
      await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
      const campo = await screen.findByLabelText('E-mail alternativo (opcional)')
      await userEvent.type(campo, 'b@example.com')

      const sucesso = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
      await act(async () => resolverA({ notificationId: 'nA' }))
      // O onSuccess de A rodou (toast), com o modal de B aberto.
      await waitFor(() => expect(sucesso).toHaveBeenCalled())

      expect(modalAberto()).toBeInTheDocument()
      expect(screen.getByLabelText('E-mail alternativo (opcional)')).toHaveValue('b@example.com')
    })
  })

  it('fechado ANTES do 202: o toast aparece e Envios do mesmo voucher recarrega em 4 s e 12 s', async () => {
    // `onSent` não depende da instância estar montada: o envio aconteceu.
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'AVAILABLE' })
    vi.mocked(getVoucherNotifications).mockResolvedValue([])
    let resolver: (v: { notificationId: string }) => void = () => undefined
    vi.mocked(sendVoucherEmail).mockImplementationOnce(
      () => new Promise((resolve) => (resolver = resolve)),
    )
    const sucesso = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
    renderPage()
    await screen.findByRole('heading', { name: 'Envios' })
    await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar Envio' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('heading', { name: 'Enviar Voucher por E-mail' })).toBeNull()
    expect(getVoucherNotifications).toHaveBeenCalledTimes(1)

    vi.useFakeTimers()
    try {
      const avancar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
      await act(async () => {
        resolver({ notificationId: 'n-fechado' })
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(sucesso).toHaveBeenCalledWith('Envio solicitado', expect.stringContaining('K7M2QX'))
      expect(getVoucherNotifications).toHaveBeenCalledTimes(2) // recarga imediata
      await avancar(3999)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(2)
      await avancar(1)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(3)
      await avancar(7999)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(3)
      await avancar(1)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(4)
      await avancar(60000)
      expect(getVoucherNotifications).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
      sucesso.mockRestore()
    }
  })

  it('confirmar sem digitar NÃO manda o e-mail cadastrado como override', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'AVAILABLE' })
    vi.mocked(sendVoucherEmail).mockResolvedValue({ notificationId: 'n9' })
    renderPage()

    await screen.findByRole('heading', { name: 'K7M2QX' })
    await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
    // o cadastrado aparece como destinatário padrão
    expect(await screen.findByText('Destinatário padrão')).toBeInTheDocument()
    expect(screen.getByText('Destinatário padrão').parentElement?.textContent).toContain(
      'p@example.com',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar Envio' }))

    await waitFor(() => expect(sendVoucherEmail).toHaveBeenCalledTimes(1))
    expect(vi.mocked(sendVoucherEmail).mock.calls[0][0]).toStrictEqual({
      voucherId: 'v-1',
      email: undefined,
    })
  })

  it('com e-mail alternativo digitado, manda o digitado (aparado)', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'AVAILABLE' })
    vi.mocked(sendVoucherEmail).mockResolvedValue({ notificationId: 'n9' })
    renderPage()

    await screen.findByRole('heading', { name: 'K7M2QX' })
    await userEvent.click(screen.getByRole('button', { name: /reenviar e-mail/i }))
    await userEvent.type(
      await screen.findByLabelText('E-mail alternativo (opcional)'),
      '  outro@example.com ',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar Envio' }))

    await waitFor(() => expect(sendVoucherEmail).toHaveBeenCalledTimes(1))
    expect(vi.mocked(sendVoucherEmail).mock.calls[0][0]).toStrictEqual({
      voucherId: 'v-1',
      email: 'outro@example.com',
    })
  })
  describe('consumo: operador/método/conexão do consumo VIGENTE', () => {
    // Reatribuição (ADR-0011): a leitura online consumiu primeiro no servidor;
    // o offline sincronizado depois aconteceu ANTES no aparelho e vence. A
    // timeline traz os dois CONSUMED (occurredAt sempre no relógio do aparelho)
    // e a API marca o deslocado — o posterior — com `superseded: true`.
    const DEVICE = '2026-09-10T09:00:00.000Z'
    const superseded = {
      ...ITEM,
      kind: 'CONSUMED' as const,
      occurredAt: '2026-09-10T09:05:00.000Z',
      actor: { id: 'u-online', name: 'Carla Online' },
      method: 'CODE' as const,
      offline: false,
      superseded: true,
    }
    const winner = {
      ...ITEM,
      kind: 'CONSUMED' as const,
      occurredAt: DEVICE,
      actor: { id: 'u-offline', name: 'Davi Offline' },
      method: 'QR' as const,
      offline: true,
    }
    const reattributed = {
      ...ITEM,
      kind: 'CONSUMPTION_REATTRIBUTED' as const,
      occurredAt: '2026-09-10T11:00:00.000Z',
      actor: { id: 'u-offline', name: 'Davi Offline' },
      method: 'QR' as const,
      offline: true,
    }
    const consumed = { ...VOUCHER, status: 'CONSUMED' as const, consumedAt: DEVICE }
    const campo = (label: string) => screen.getByText(label).parentElement?.textContent ?? ''
    // Itens da linha do tempo (<li>) cujo rótulo é exatamente `rotulo` — o
    // status do voucher também pode dizer "Consumido" fora da lista.
    const itensDaLinha = (rotulo: string) =>
      screen
        .queryAllByText(rotulo)
        .map((el) => el.closest('li'))
        .filter((li): li is HTMLLIElement => li !== null)

    it('sem reatribuição usa o único CONSUMED e não rotula nada como substituído', async () => {
      const unico = { ...superseded, superseded: false }
      vi.mocked(getVoucher).mockResolvedValue({ ...consumed, consumedAt: unico.occurredAt })
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: false, items: [ITEM, unico] })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Carla Online')
      expect(campo('Método')).toContain('Código')
      expect(campo('Conexão')).toContain('Online')
      expect(itensDaLinha('Consumo substituído')).toHaveLength(0)
      expect(itensDaLinha('Consumido')).toHaveLength(1)
    })

    it('com reatribuição, o vencedor offline anterior manda e o substituído aparece rotulado', async () => {
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, winner, superseded, reattributed],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Davi Offline')
      expect(campo('Operador')).not.toContain('Carla Online')
      expect(campo('Método')).toContain('QR Code')
      expect(campo('Conexão')).toContain('Offline')
      // Na linha do tempo: o vencedor segue "Consumido"; o deslocado ganha
      // rótulo próprio em texto (não só cor), no item da Carla.
      const rotulados = itensDaLinha('Consumo substituído')
      expect(rotulados).toHaveLength(1)
      expect(rotulados[0].textContent).toContain('Carla Online')
      expect(rotulados[0].textContent).toMatch(/não é o consumo vigente/i)
      const vigentes = itensDaLinha('Consumido')
      expect(vigentes).toHaveLength(1)
      expect(vigentes[0].textContent).toContain('Davi Offline')
    })

    it('reatribuição sem o CONSUMPTION_REATTRIBUTED ainda: o CONSUMED não substituído vence', async () => {
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, winner, superseded],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Davi Offline')
      expect(campo('Conexão')).toContain('Offline')
    })

    it('dois CONSUMED não substituídos (não deveria): o de maior occurredAt', async () => {
      const posterior = {
        ...winner,
        occurredAt: '2026-09-10T10:00:00.000Z',
        actor: { id: 'u3', name: 'Eva Posterior' },
      }
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, winner, posterior],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Eva Posterior')
    })

    it('mais recente é cronológico, não por texto: offset e precisão diferentes', async () => {
      // 08:00-03:00 é 11:00Z — depois de 10:00:00.000Z, embora "08" < "10"
      // no texto. E 10:00:00.500Z é depois de 10:00:00Z, embora "." < "Z".
      const comOffset = {
        ...winner,
        occurredAt: '2026-09-10T08:00:00-03:00',
        actor: { id: 'u-off', name: 'Ivo Offset' },
      }
      const emZ = {
        ...winner,
        occurredAt: '2026-09-10T10:00:00.000Z',
        actor: { id: 'u-z', name: 'Zeca Zulu' },
      }
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, emZ, comOffset],
      })
      const { unmount } = renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Ivo Offset')
      unmount()

      const semMs = { ...emZ, occurredAt: '2026-09-10T10:00:00Z' }
      const comMs = {
        ...winner,
        occurredAt: '2026-09-10T10:00:00.500Z',
        actor: { id: 'u-ms', name: 'Mia Milissegundo' },
      }
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, comMs, semMs],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Mia Milissegundo')
    })

    it('item sem o campo `offline` (API anterior): não afirma "Online"', async () => {
      const { offline: _omit, ...semOffline } = winner
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [ITEM, semOffline as unknown as typeof winner],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Davi Offline')
      expect(screen.queryByText('Conexão')).toBeNull()
    })

    it('truncada, com o vigente fora da janela: usa o CONSUMPTION_REATTRIBUTED', async () => {
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: true,
        items: [superseded, reattributed],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Davi Offline')
      expect(campo('Método')).toContain('QR Code')
      expect(campo('Conexão')).toContain('Offline')
    })

    it('truncada só com o CONSUMED substituído: não o mostra como vigente', async () => {
      // Linha legada (sem consumingEventId) cujo vencedor caiu da janela: a
      // linha do tempo rotula o item como "Consumo substituído", então o
      // cartão não pode apresentar o operador dele como o do consumo.
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({ truncated: true, items: [superseded] })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).not.toContain('Carla Online')
      expect(campo('Operador')).toContain('Não registrado')
      expect(campo('Método')).not.toContain('Código')
      expect(campo('Conexão')).not.toContain('Online')
      expect(screen.getByText(/não veio na linha do tempo \(lista parcial\)/)).toBeInTheDocument()
      expect(itensDaLinha('Consumo substituído')).toHaveLength(1)
    })

    it('API antiga, sem o campo `superseded`: conta como não substituído e não quebra', async () => {
      // Compatibilidade defensiva: o item sem o campo é tratado como
      // `superseded: false` — o CONSUMED dele é o vigente, mesmo havendo um
      // CONSUMPTION_REATTRIBUTED, e nada é rotulado como substituído.
      const semCampo = <T extends { superseded: boolean }>(item: T) => {
        const { superseded: _omit, ...rest } = item
        return rest as unknown as T
      }
      const antigo = semCampo({ ...superseded, superseded: false })
      vi.mocked(getVoucher).mockResolvedValue(consumed)
      vi.mocked(getVoucherTimeline).mockResolvedValue({
        truncated: false,
        items: [semCampo(ITEM), antigo, semCampo(reattributed)],
      })
      renderPage()
      await screen.findByText('Operador')
      expect(campo('Operador')).toContain('Carla Online')
      expect(itensDaLinha('Consumo substituído')).toHaveLength(0)
      expect(itensDaLinha('Consumido')).toHaveLength(1)
    })
  })

  it('origem desconhecida aparece crua em vez de sumir', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      origin: 'FUTURA' as unknown as Voucher['origin'],
    })
    renderPage()
    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(screen.getByText('Origem').parentElement?.textContent).toContain('FUTURA')
  })

  it('valor do voucher fora da lista atual do benefício aparece numa nota própria', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, valueSnapshotCents: 12000 })
    renderPage()
    await screen.findByRole('heading', { name: 'K7M2QX' })
    expect(screen.queryByText('Deste voucher')).toBeNull()
    const nota = screen.getByText(/Valor do voucher \(fora da lista atual\)/)
    expect(plain(nota.textContent ?? '')).toBe('Valor do voucher (fora da lista atual): R$ 120,00')
  })

  it('cortesia (quantitativeReference) não mostra "fora da lista atual: R$ 0,00"', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      valueSnapshotCents: 0,
      quantitativeReference: true,
    })
    renderPage()
    expect(await screen.findByText('Cortesia')).toBeInTheDocument()
    expect(screen.queryByText(/fora da lista atual/)).toBeNull()
  })

  it('valor dentro da lista não mostra a nota de fora da lista', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    renderPage()
    await screen.findByText('Deste voucher')
    expect(screen.queryByText(/fora da lista atual/)).toBeNull()
  })

  it('desmontar logo após copiar limpa o timer do ícone de "copiado"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    const { unmount } = renderPage()
    await screen.findByRole('heading', { name: 'K7M2QX' })
    const set = vi.spyOn(globalThis, 'setTimeout')
    const clear = vi.spyOn(globalThis, 'clearTimeout')
    await userEvent.click(screen.getByRole('button', { name: 'Copiar código' }))
    await waitFor(() => expect(set.mock.calls.some((c) => c[1] === 2000)).toBe(true))
    const idx = set.mock.calls.findIndex((c) => c[1] === 2000)
    const timer = set.mock.results[idx].value as unknown
    unmount()
    expect(clear.mock.calls.some((c) => c[0] === timer)).toBe(true)
    set.mockRestore()
    clear.mockRestore()
  })

  describe('cancelamento (PP-131/PP-448)', () => {
    it('sem canCancelVouchers não há botão "Cancelar"', async () => {
      vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
      renderPage(paganaUser({ permissions: ['canIssueVouchers'] }))
      await screen.findByRole('heading', { name: 'K7M2QX' })
      expect(screen.queryByRole('button', { name: /cancelar/i })).toBeNull()
    })

    it('com canCancelVouchers, o botão existe e é desabilitado fora de ISSUED/AVAILABLE', async () => {
      vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'CONSUMED' })
      renderPage(paganaUser({ permissions: ['canCancelVouchers'] }))
      await screen.findByRole('heading', { name: 'K7M2QX' })
      expect(screen.getByRole('button', { name: /cancelar/i })).toBeDisabled()
    })

    it('VALIDATED (reservado no balcão): Cancelar desabilitado com a frase do VOUCHER_IN_USE', async () => {
      vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'VALIDATED' })
      renderPage(paganaUser({ permissions: ['canCancelVouchers'] }))
      await screen.findByRole('heading', { name: 'K7M2QX' })
      const botao = screen.getByRole('button', { name: /cancelar/i })
      expect(botao).toBeDisabled()
      expect(botao).toHaveAttribute('title', VOUCHER_IN_USE_MESSAGE)
    })

    it('AVAILABLE já vencido (a varredura ainda não passou): Cancelar desabilitado', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        status: 'AVAILABLE',
        expiresAt: '2020-01-01T00:00:00.000Z',
      })
      renderPage(paganaUser({ permissions: ['canCancelVouchers'] }))
      await screen.findByRole('heading', { name: 'K7M2QX' })
      const botao = screen.getByRole('button', { name: /cancelar/i })
      expect(botao).toBeDisabled()
      expect(botao).toHaveAttribute('title', 'Voucher vencido: não pode mais ser cancelado.')
    })

    it('abre o modal, cancela e o toast de sucesso aparece', async () => {
      const user = userEvent.setup()
      vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, status: 'AVAILABLE' })
      vi.mocked(cancelVoucher).mockResolvedValueOnce({ ...VOUCHER, status: 'CANCELLED' })
      const sucesso = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
      renderPage(paganaUser({ permissions: ['canCancelVouchers'] }))
      await screen.findByRole('heading', { name: 'K7M2QX' })

      await user.click(screen.getByRole('button', { name: /cancelar/i }))
      await user.type(
        await screen.findByLabelText('Motivo do cancelamento'),
        'Cliente desistiu da viagem',
      )
      await user.click(screen.getByRole('button', { name: 'Cancelar voucher' }))

      await waitFor(() => expect(sucesso).toHaveBeenCalled())
      expect(screen.queryByText('Cancelar Voucher')).toBeNull()
      sucesso.mockRestore()
    })

    it('409 no cancelamento recarrega o detalhe e o modal fecha quando o voucher deixa de ser cancelável', async () => {
      const user = userEvent.setup()
      vi.mocked(getVoucher)
        .mockResolvedValueOnce({ ...VOUCHER, status: 'AVAILABLE' })
        .mockResolvedValue({ ...VOUCHER, status: 'CONSUMED' })
      vi.mocked(cancelVoucher).mockRejectedValueOnce(
        new ApiError({ message: 'x', status: 409, code: 'VOUCHER_ALREADY_CONSUMED' }),
      )
      const erro = vi.spyOn(notify, 'error').mockImplementation(() => undefined as never)
      renderPage(paganaUser({ permissions: ['canCancelVouchers'] }))
      await screen.findByRole('heading', { name: 'K7M2QX' })

      await user.click(screen.getByRole('button', { name: /cancelar/i }))
      await user.type(
        await screen.findByLabelText('Motivo do cancelamento'),
        'Cliente desistiu da viagem',
      )
      await user.click(screen.getByRole('button', { name: 'Cancelar voucher' }))

      await waitFor(() => expect(screen.queryByText('Cancelar Voucher')).toBeNull())
      expect(screen.getByRole('button', { name: /cancelar/i })).toBeDisabled()
      erro.mockRestore()
    })

    it('voucher CANCELLED mostra motivo, data e justificativa', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        status: 'CANCELLED',
        cancellation: {
          reason: 'ELO_CANCELLED',
          at: '2026-10-10T12:00:00.000Z',
          byUserId: 'u-central',
          replacedBy: null,
          justification: 'Cliente desistiu da viagem',
        },
      })
      renderPage()
      await screen.findByRole('heading', { name: 'Cancelamento' })
      expect(screen.getByText('Motivo').parentElement?.textContent).toContain(
        'Cancelado pela central',
      )
      expect(screen.getByText('Justificativa')).toBeInTheDocument()
      expect(screen.getByText('Cliente desistiu da viagem')).toBeInTheDocument()
    })

    it('voucher cancelado e substituído mostra o link para o voucher que o trocou', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        status: 'CANCELLED',
        cancellation: {
          reason: 'ELO_REPLACED',
          at: '2026-10-10T12:00:00.000Z',
          byUserId: 'u-central',
          replacedBy: { id: 'v-novo', code: 'NEW999' },
          justification: null,
        },
      })
      renderPage()
      await screen.findByRole('heading', { name: 'Cancelamento' })
      expect(screen.getByRole('link', { name: /NEW999/ })).toHaveAttribute(
        'href',
        '/vouchers/v-novo',
      )
    })

    it('voucher que substituiu outro mostra "Substitui o voucher X"', async () => {
      vi.mocked(getVoucher).mockResolvedValue({
        ...VOUCHER,
        replaces: { id: 'v-antigo', code: 'OLD111' },
      })
      renderPage()
      await screen.findByRole('heading', { name: 'K7M2QX' })
      expect(screen.getByRole('link', { name: /OLD111/ })).toHaveAttribute(
        'href',
        '/vouchers/v-antigo',
      )
    })
  })
})

describe('VoucherDetails — referência quantitativa e valor oculto (PP-95)', () => {
  beforeEach(() => {
    vi.mocked(getVoucherTimeline).mockImplementation(forbidden)
    vi.mocked(getVoucherNotifications).mockImplementation(forbidden)
    vi.mocked(getVoucherTse).mockImplementation(forbidden)
  })
  afterEach(() => vi.resetAllMocks())

  it('quantitativo: "Valor oficial" mostra "—" com o selo, e "R$ 0,00" não aparece', async () => {
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      benefit: { id: 'b-1', name: 'Cortesia', valueOptionsCents: [], quantitativeReference: true },
      valueSnapshotCents: 0,
      quantitativeReference: true,
    })
    renderPage()

    const linha = (await screen.findByText(/Valor oficial:/)).closest('p') as HTMLElement
    expect(linha.textContent).toContain('—')
    expect(screen.getByRole('button', { name: 'Cortesia' })).toBeInTheDocument()
    expect(plain(document.body.textContent ?? '')).not.toMatch(/R\$ 0,00/)
  })

  it('quantitativo cujo benefício ganhou valores depois: nada de "fora da lista" nem "R$ 0,00"', async () => {
    // A ingestão do TSE pode reclassificar o benefício (preço positivo vence),
    // mas o carimbo quantitativo é do voucher e continua valendo.
    vi.mocked(getVoucher).mockResolvedValue({
      ...VOUCHER,
      benefit: { id: 'b-1', name: 'Jantar', valueOptionsCents: [5000, 10000] },
      valueSnapshotCents: 0,
      quantitativeReference: true,
    })
    renderPage()

    await screen.findByText('Valores do benefício')
    expect(screen.queryByText(/fora da lista atual/)).toBeNull()
    expect(screen.queryByText('Deste voucher')).toBeNull()
    expect(plain(document.body.textContent ?? '')).not.toMatch(/R\$ 0,00/)
  })

  it('showsValue false: o valor continua visível e o selo "Valor oculto ao cliente" aparece', async () => {
    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, showsValue: false })
    renderPage()

    const linha = (await screen.findByText(/Valor oficial:/)).closest('p') as HTMLElement
    expect(plain(linha.textContent ?? '')).toContain('R$ 100,00')
    expect(screen.getByText('Valor oculto ao cliente')).toBeInTheDocument()
  })

  it('sem showsValue (API anterior ao PP-156) ou com true: sem selo', async () => {
    vi.mocked(getVoucher).mockResolvedValue(VOUCHER)
    const { unmount } = renderPage()
    await screen.findByText(/Valor oficial:/)
    expect(screen.queryByText('Valor oculto ao cliente')).not.toBeInTheDocument()
    expect(screen.queryByText('Cortesia')).not.toBeInTheDocument()
    unmount()

    vi.mocked(getVoucher).mockResolvedValue({ ...VOUCHER, showsValue: true })
    renderPage()
    await screen.findByText(/Valor oficial:/)
    expect(screen.queryByText('Valor oculto ao cliente')).not.toBeInTheDocument()
  })
})
