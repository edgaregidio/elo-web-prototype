import { fireEvent, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'
import { OverviewSection } from './OverviewSection'

describe('OverviewSection', () => {
  it('mostra nome, e-mail, perfil e vínculo direto da sessão', () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({
        name: 'Maria Silva',
        email: 'maria@exemplo.test',
        role: { name: 'Administrador GAV' },
        establishment: null,
        memberships: [{ company: { id: 'c1', name: 'GAV Resorts' }, allUnits: true, units: [] }],
      }),
    })

    expect(screen.getByText('Maria Silva')).toBeInTheDocument()
    expect(screen.getByText('maria@exemplo.test')).toBeInTheDocument()
    expect(screen.getByText('Administrador GAV')).toBeInTheDocument()
    expect(screen.getByText(/GAV Resorts/)).toBeInTheDocument()
  })

  it('parceiro (estabelecimento) mostra o vínculo pelo nome do estabelecimento', () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({
        name: 'Ana Operadora',
        email: null,
        establishment: { id: 'e1', name: 'Churrascaria Boi na Brasa' },
      }),
    })

    expect(screen.getByText('Churrascaria Boi na Brasa')).toBeInTheDocument()
    // Sem e-mail e sem perfil (role) definidos: as duas linhas caem no "—".
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2)
  })
})

// PP-250: movido de AccountPage.test.tsx (PP-45) quando a tela de e-mail
// passou a viver aqui — ver o docblock de OverviewSection sobre por que o
// selo/aviso ficam FORA do grid, perto do `InfoRow` de "E-mail" em vez de
// repetir o endereço. Os casos do aviso GLOBAL do topo (o mesmo texto, outro
// componente) continuam em `EmailVerificationBanner.test.tsx`.
describe('OverviewSection — e-mail (PP-250)', () => {
  const server = setupServer()
  beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
  afterEach(() => server.resetHandlers())
  afterAll(() => server.close())

  it('só leitura: diz que é o e-mail de entrar e que a troca é com um administrador', async () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({ email: 'eu@gav.com.br', emailVerified: true, pendingEmail: null }),
    })

    expect(await screen.findByText('eu@gav.com.br')).toBeInTheDocument()
    expect(screen.queryByTestId('pending-email-notice')).toBeNull()
  })

  it('com troca pendente pedida por um administrador: mostra o endereço novo e que o atual segue valendo', async () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({ email: 'eu@gav.com.br', pendingEmail: 'novo@gav.com.br' }),
    })

    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent('Aguardando confirmação: novo@gav.com.br')
    expect(notice).toHaveTextContent(
      'Até você abrir esse link, o e-mail atual continua valendo para entrar.',
    )
    expect(screen.getByText('eu@gav.com.br')).toBeInTheDocument()
  })

  it('com troca pendente: reenvia o link para o endereço novo dali mesmo (o atual já validado)', async () => {
    let resendCalls = 0
    server.use(
      http.post('*/auth/email-verification', () => {
        resendCalls++
        return HttpResponse.json({ message: 'ok', expiresInHours: 24 }, { status: 202 })
      }),
    )
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({ email: 'eu@gav.com.br', pendingEmail: 'novo@gav.com.br' }),
    })
    const notice = await screen.findByTestId('pending-email-notice')
    const button = within(notice).getByRole('button', { name: 'Enviar link de validação' })

    fireEvent.click(button)

    expect(
      await within(notice).findByText(
        'Link enviado para novo@gav.com.br. O link vale por 24 horas.',
      ),
    ).toBeInTheDocument()
    expect(resendCalls).toBe(1)
    expect(within(notice).getByRole('button', { name: 'Enviar link de validação' })).toBeDisabled()
  })

  it('PP-248: validação DESLIGADA no ambiente — sem selo e sem botão de reenvio', async () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({
        email: 'eu@gav.com.br',
        emailVerified: false,
        emailVerificationEnabled: false,
        pendingEmail: 'novo@gav.com.br',
      }),
    })

    expect(await screen.findByTestId('pending-email-notice')).toBeInTheDocument()
    expect(screen.queryByText('Não validado')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enviar link de validação' })).toBeNull()
  })

  it('PP-248: uma API sem o campo (anterior) conta como desligada', async () => {
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({
        email: 'eu@gav.com.br',
        emailVerified: false,
        emailVerificationEnabled: undefined,
      }),
    })

    expect(await screen.findByText('eu@gav.com.br')).toBeInTheDocument()
    expect(screen.queryByText('Não validado')).toBeNull()
  })

  it('sem e-mail atual, com um endereço pendente: o aviso fala de cadastro (não de troca) e reenvia dali', async () => {
    let resendCalls = 0
    server.use(
      http.post('*/auth/email-verification', () => {
        resendCalls++
        return HttpResponse.json({ message: 'ok', expiresInHours: 24 }, { status: 202 })
      }),
    )
    renderWithProviders(<OverviewSection />, {
      user: paganaUser({ email: null, emailVerified: false, pendingEmail: 'primeiro@gav.com.br' }),
    })

    const notice = await screen.findByTestId('pending-email-notice')
    expect(notice).toHaveTextContent('Aguardando confirmação: primeiro@gav.com.br')
    expect(notice).toHaveTextContent('Abra o link para concluir o cadastro do seu acesso.')
    expect(notice).not.toHaveTextContent('e-mail atual')
    expect(screen.queryByText(/Nenhum e-mail cadastrado/)).toBeNull()

    fireEvent.click(within(notice).getByRole('button', { name: 'Enviar link de validação' }))
    expect(
      await within(notice).findByText(
        'Link enviado para primeiro@gav.com.br. O link vale por 24 horas.',
      ),
    ).toBeInTheDocument()
    expect(resendCalls).toBe(1)
  })
})
