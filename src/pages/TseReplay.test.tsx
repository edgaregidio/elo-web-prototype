import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../test/renderWithProviders'
import { RequirePermission } from '../routes'
import { WorkContextProvider } from '../features/context/WorkContextProvider'
import { SidebarLeft } from '../components/@core/SidebarLeft'
import { TseReplay } from './TseReplay'
import {
  getReplayContext,
  getReplayJob,
  requestReplay,
} from '../features/sync-ops/api/sync-ops-api'
import type { ReplayContext, ReplayJob } from '../features/sync-ops/types/sync-ops.types'
import { httpError, timeoutError } from '../lib/errors/factory'
import { REPLAY_JOB_POLL_MS } from '../features/sync-ops/hooks/use-replay-job'
import { notify } from '../components/@core/CustomToast'

vi.mock('../features/sync-ops/api/sync-ops-api', () => ({
  getReplayContext: vi.fn(),
  requestReplay: vi.fn(),
  getReplayJob: vi.fn(),
}))

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const mockContext = vi.mocked(getReplayContext)
const mockRequest = vi.mocked(requestReplay)
const mockJob = vi.mocked(getReplayJob)

const JOB_ID = '5d1f5a0e-2b8c-4f7a-9a3e-0c6b8e2d4f10'
const COM_FLAG = paganaUser({ permissions: ['canReplayTseRecords'] })
const SEM_FLAG = paganaUser({ permissions: ['canManageMasterData'] })
/** Tem a flag mas não é superadmin Pagana: a API responderia 403. */
const FLAG_SEM_PAGANA = paganaUser({ permissions: ['canReplayTseRecords'], pagana: false })

const CONTEXT: ReplayContext = {
  resources: [
    { value: 'couple', label: 'Casais (beneficiários B2C)' },
    { value: 'gift', label: 'Brindes' },
    { value: 'supplier', label: 'Fornecedores' },
  ],
  maxKeys: 500,
  reasonMinLength: 10,
  reasonMaxLength: 500,
  emailFlags: { voucherIssuedEmail: true, voucherCancelledEmail: false },
  issuedEmailTargets: [
    {
      kind: 'COMPANY',
      id: 'c1',
      name: 'SPE Aurora',
      companyName: 'SPE Aurora',
      exceptUnits: ['Aurora Sul'],
    },
    {
      kind: 'BUSINESS_UNIT',
      id: 'u1',
      name: 'Boreal Centro',
      companyName: 'SPE Boreal',
      exceptUnits: [],
    },
  ],
}

function job(overrides: Partial<ReplayJob> = {}): ReplayJob {
  return {
    jobId: JOB_ID,
    resource: 'gift',
    status: 'running',
    estimated: 2,
    total: 2,
    processed: 1,
    emitted: 1,
    skipped: 0,
    terminal: false,
    startedAt: '2026-10-08T12:00:00.000Z',
    finishedAt: null,
    error: null,
    ...overrides,
  }
}

function renderScreen(user = COM_FLAG) {
  return renderWithProviders(
    <Routes>
      <Route element={<RequirePermission requirement={{ pagana: true }} />}>
        <Route element={<RequirePermission requirement="canReplayTseRecords" />}>
          <Route path="/sincronizacao/reenviar-tse" element={<TseReplay />} />
        </Route>
      </Route>
      <Route path="*" element={<div>fora do reenvio</div>} />
    </Routes>,
    { user, initialEntries: ['/sincronizacao/reenviar-tse'] },
  )
}

const keysBox = () => screen.getByLabelText(/chaves do tse/i)
const reasonBox = () => screen.getByLabelText(/motivo/i)
const reviewButton = () => screen.getByRole('button', { name: /revisar e reenviar/i })

async function fillValidForm(keys = '10, 20\n20') {
  await screen.findByRole('heading', { name: /reenviar do tse/i })
  await waitFor(() => expect(screen.getByLabelText(/recurso/i)).not.toBeDisabled())
  fireEvent.change(screen.getByLabelText(/recurso/i), { target: { value: 'gift' } })
  fireEvent.change(keysBox(), { target: { value: keys } })
  fireEvent.change(reasonBox(), { target: { value: 'Brindes de 27/08 não chegaram' } })
}

beforeEach(() => {
  mockContext.mockResolvedValue(CONTEXT)
  window.sessionStorage.clear()
})

async function confirmWith(count = '2') {
  fireEvent.click(reviewButton())
  const dialog = await screen.findByRole('dialog')
  fireEvent.change(
    within(dialog).getByLabelText(new RegExp(`digite ${count} para confirmar`, 'i')),
    {
      target: { value: count },
    },
  )
  return dialog
}

afterEach(() => {
  vi.useRealTimers()
  // `reset`, não `clear`: um `mockResolvedValueOnce` não consumido por um
  // teste que falhou cedo vazaria para o próximo.
  vi.resetAllMocks()
})

describe('TseReplay — gate (R2.2)', () => {
  it('sem a flag, a tela não renderiza, a rota redireciona e nada é pedido', async () => {
    renderScreen(SEM_FLAG)

    expect(await screen.findByText('fora do reenvio')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /reenviar do tse/i })).not.toBeInTheDocument()
    expect(mockContext).not.toHaveBeenCalled()
  })

  it('com a flag mas sem pagana, a tela também não abre', async () => {
    renderScreen(FLAG_SEM_PAGANA)

    expect(await screen.findByText('fora do reenvio')).toBeInTheDocument()
    expect(mockContext).not.toHaveBeenCalled()
  })

  it('o item de menu só aparece com a flag', () => {
    const props = {
      isOpen: true,
      isRetracted: false,
      toggleMobile: () => {},
      toggleRetract: () => {},
    }
    // O item mora no grupo "Administração" do menu (PP-98), recolhido fora
    // das rotas dele: abrir o grupo antes de procurar.
    const openAdmin = () => {
      const header = screen.queryByRole('button', { name: /Administração/ })
      if (header) fireEvent.click(header)
    }
    const withFlag = renderWithProviders(
      <WorkContextProvider>
        <SidebarLeft {...props} />
      </WorkContextProvider>,
      { user: COM_FLAG },
    )
    openAdmin()
    expect(screen.getByText('Reenviar do TSE')).toBeInTheDocument()
    withFlag.unmount()

    const semFlag = renderWithProviders(
      <WorkContextProvider>
        <SidebarLeft {...props} />
      </WorkContextProvider>,
      { user: SEM_FLAG },
    )
    openAdmin()
    expect(screen.queryByText('Reenviar do TSE')).not.toBeInTheDocument()
    semFlag.unmount()

    renderWithProviders(
      <WorkContextProvider>
        <SidebarLeft {...props} />
      </WorkContextProvider>,
      { user: FLAG_SEM_PAGANA },
    )
    openAdmin()
    expect(screen.queryByText('Reenviar do TSE')).not.toBeInTheDocument()
  })
})

describe('TseReplay — formulário (R2.9)', () => {
  it('conta válidas, duplicadas e inválidas, e só habilita com tudo válido', async () => {
    renderScreen()
    await screen.findByRole('heading', { name: /reenviar do tse/i })
    await waitFor(() => expect(screen.getByLabelText(/recurso/i)).not.toBeDisabled())

    fireEvent.change(screen.getByLabelText(/recurso/i), { target: { value: 'gift' } })
    fireEvent.change(keysBox(), { target: { value: '10, 20\n20 abc 0' } })

    const summary = screen.getByTestId('replay-keys-summary')
    expect(summary).toHaveTextContent('2 válidas')
    expect(summary).toHaveTextContent('1 repetida removida')
    expect(summary).toHaveTextContent('2 inválidas')
    expect(screen.getByTestId('replay-keys-invalid')).toHaveTextContent('abc, 0')

    fireEvent.change(reasonBox(), { target: { value: 'Brindes de 27/08 não chegaram' } })
    expect(reviewButton()).toBeDisabled()

    fireEvent.change(keysBox(), { target: { value: '10, 20\n20' } })
    fireEvent.change(reasonBox(), { target: { value: 'curto' } })
    expect(reviewButton()).toBeDisabled()

    fireEvent.change(reasonBox(), { target: { value: 'Brindes de 27/08 não chegaram' } })
    expect(reviewButton()).toBeEnabled()
  })

  it('acima do limite do servidor, avisa e não habilita', async () => {
    mockContext.mockResolvedValue({ ...CONTEXT, maxKeys: 2 })
    renderScreen()
    await fillValidForm('1 2 3')

    expect(screen.getByTestId('replay-keys-summary')).toHaveTextContent('1 acima do limite de 2')
    expect(reviewButton()).toBeDisabled()
  })
})

describe('TseReplay — confirmação (R2.10, R2.13)', () => {
  it('mostra N, recurso, irreversível, o estado real das flags e os alvos; exige digitar N', async () => {
    renderScreen()
    await fillValidForm()
    fireEvent.click(reviewButton())

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/reenviar 2 registros de Brindes/i)
    expect(dialog).toHaveTextContent(/irreversível/i)
    expect(within(dialog).getByTestId('flag-voucherIssuedEmail')).toHaveTextContent('LIGADO')
    expect(within(dialog).getByTestId('flag-voucherCancelledEmail')).toHaveTextContent('DESLIGADO')
    expect(dialog).toHaveTextContent('SPE Aurora (exceto Aurora Sul)')
    // A lista vem só da política: o filtro global (/sync-config) não entra,
    // então o aviso diz que ela é um teto.
    expect(within(dialog).getByTestId('replay-email-targets')).toHaveTextContent(
      /filtro global de sincronização pode excluir algumas/i,
    )
    expect(dialog).toHaveTextContent('Boreal Centro (SPE Boreal)')
    expect(dialog).toHaveTextContent(/fora do escopo/i)

    const confirm = within(dialog).getByRole('button', { name: /confirmar reenvio/i })
    expect(confirm).toBeDisabled()
    const typed = within(dialog).getByLabelText(/digite 2 para confirmar/i)
    fireEvent.change(typed, { target: { value: '3' } })
    expect(confirm).toBeDisabled()
    fireEvent.change(typed, { target: { value: '2' } })
    expect(confirm).toBeEnabled()
  })

  it('sem alvos de e-mail, diz "nenhuma"', async () => {
    mockContext.mockResolvedValue({ ...CONTEXT, issuedEmailTargets: [] })
    renderScreen()
    await fillValidForm()
    fireEvent.click(reviewButton())

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('replay-email-targets')).toHaveTextContent(/nenhuma/i)
  })
})

describe('TseReplay — envio e acompanhamento (R2.11)', () => {
  it('envia o corpo exato e acompanha até concluir, parando o polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockRequest.mockResolvedValue({ jobId: JOB_ID, resource: 'gift', requested: 2, estimated: 2 })
    mockJob.mockResolvedValueOnce(job()).mockResolvedValueOnce(
      job({
        status: 'succeeded',
        processed: 2,
        emitted: 1,
        skipped: 1,
        terminal: true,
        finishedAt: '2026-10-08T12:00:05.000Z',
      }),
    )

    renderScreen()
    await fillValidForm()
    fireEvent.click(reviewButton())
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/digite 2 para confirmar/i), {
      target: { value: '2' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: /confirmar reenvio/i }))

    await waitFor(() =>
      expect(mockRequest).toHaveBeenCalledWith({
        resource: 'gift',
        keys: ['10', '20'],
        reason: 'Brindes de 27/08 não chegaram',
      }),
    )
    const panel = await screen.findByTestId('replay-job-panel')
    await waitFor(() => expect(panel).toHaveTextContent('Em andamento'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REPLAY_JOB_POLL_MS)
    })
    await waitFor(() => expect(panel).toHaveTextContent('Concluído'))
    expect(within(panel).getByTestId('count-requested')).toHaveTextContent('2')
    expect(within(panel).getByTestId('count-processed')).toHaveTextContent('2 / 2')
    expect(within(panel).getByTestId('count-emitted')).toHaveTextContent('1')
    expect(within(panel).getByTestId('count-skipped')).toHaveTextContent('1')
    expect(within(panel).getByTestId('count-outside-ledger')).toHaveTextContent('0')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REPLAY_JOB_POLL_MS * 3)
    })
    expect(mockJob).toHaveBeenCalledTimes(2)
  })

  it('502 no POST: mensagem dentro do diálogo, sem toast e sem painel', async () => {
    mockRequest.mockRejectedValue(
      httpError('syncOps.replay', 502, {
        technicalMessage: 'gav-tse recusou 404: unknown resource',
        code: 'TSE_REPLAY_REJECTED',
      }),
    )
    renderScreen()
    await fillValidForm()
    fireEvent.click(reviewButton())
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/digite 2 para confirmar/i), {
      target: { value: '2' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: /confirmar reenvio/i }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'O gav-tse recusou o reenvio. Nada foi reenviado.',
    )
    expect(dialog).not.toHaveTextContent('unknown resource')
    expect(notify.error).not.toHaveBeenCalled()
    expect(screen.queryByTestId('replay-job-panel')).not.toBeInTheDocument()
  })

  it('404 no andamento: mensagem do código e o polling para', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockRequest.mockResolvedValue({ jobId: JOB_ID, resource: 'gift', requested: 2, estimated: 2 })
    mockJob.mockRejectedValue(
      httpError('syncOps.replayJob', 404, {
        technicalMessage: 'not found',
        code: 'TSE_REPLAY_JOB_NOT_FOUND',
      }),
    )
    renderScreen()
    await fillValidForm()
    fireEvent.click(reviewButton())
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/digite 2 para confirmar/i), {
      target: { value: '2' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: /confirmar reenvio/i }))

    const panel = await screen.findByTestId('replay-job-panel')
    await waitFor(() => expect(panel).toHaveTextContent(/100 mais recentes/))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REPLAY_JOB_POLL_MS * 2)
    })
    expect(mockJob).toHaveBeenCalledTimes(1)
  })

  it('503 durante o polling: aviso não bloqueante, mantém a última leitura e segue', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockRequest.mockResolvedValue({ jobId: JOB_ID, resource: 'gift', requested: 2, estimated: 1 })
    mockJob
      .mockResolvedValueOnce(job({ estimated: 1 }))
      .mockRejectedValueOnce(
        httpError('syncOps.replayJob', 503, {
          technicalMessage: 'gav-tse respondeu 429',
          code: 'TSE_REPLAY_UNAVAILABLE',
        }),
      )
      .mockResolvedValueOnce(job({ estimated: 1, status: 'orphaned', terminal: true }))

    renderScreen()
    await fillValidForm()
    fireEvent.click(reviewButton())
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/digite 2 para confirmar/i), {
      target: { value: '2' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: /confirmar reenvio/i }))

    const panel = await screen.findByTestId('replay-job-panel')
    await waitFor(() => expect(panel).toHaveTextContent('Em andamento'))
    expect(within(panel).getByTestId('count-outside-ledger')).toHaveTextContent('1')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REPLAY_JOB_POLL_MS)
    })
    await waitFor(() => expect(panel).toHaveTextContent(/o reenvio continua/i))
    expect(panel).toHaveTextContent('Em andamento')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(REPLAY_JOB_POLL_MS)
    })
    await waitFor(() => expect(panel).toHaveTextContent('Interrompido'))
    expect(panel).toHaveTextContent(/reenvie/i)
  })

  it('504 não confirmado no POST: avisa que pode ter rodado e TRAVA o confirmar', async () => {
    mockRequest.mockRejectedValue(
      httpError('syncOps.replay', 504, {
        technicalMessage: 'x',
        code: 'TSE_REPLAY_UNCONFIRMED',
      }),
    )
    renderScreen()
    await fillValidForm()
    const dialog = await confirmWith()
    fireEvent.click(within(dialog).getByRole('button', { name: /confirmar reenvio/i }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/pode ter sido aceito/)
    expect(within(dialog).getByRole('button', { name: /confirmar reenvio/i })).toBeDisabled()
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it('timeout do navegador no POST também trava (o pedido pode ter saído)', async () => {
    mockRequest.mockRejectedValue(timeoutError('syncOps.replay', 15_000))
    renderScreen()
    await fillValidForm()
    const dialog = await confirmWith()
    fireEvent.click(within(dialog).getByRole('button', { name: /confirmar reenvio/i }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Não repita/)
    expect(within(dialog).getByRole('button', { name: /confirmar reenvio/i })).toBeDisabled()
  })

  it('duplo clique em confirmar manda UM pedido só', async () => {
    let resolve: (value: Awaited<ReturnType<typeof requestReplay>>) => void = () => {}
    mockRequest.mockReturnValue(new Promise((r) => (resolve = r)))
    mockJob.mockResolvedValue(job())
    renderScreen()
    await fillValidForm()
    const dialog = await confirmWith()
    const confirm = within(dialog).getByRole('button', { name: /confirmar reenvio/i })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await act(async () => {
      resolve({ jobId: JOB_ID, resource: 'gift', requested: 2, estimated: 2 })
    })
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it('o job aceito sobrevive a sair da tela e voltar', async () => {
    mockRequest.mockResolvedValue({ jobId: JOB_ID, resource: 'gift', requested: 2, estimated: 2 })
    mockJob.mockResolvedValue(job())
    const first = renderScreen()
    await fillValidForm()
    const dialog = await confirmWith()
    fireEvent.click(within(dialog).getByRole('button', { name: /confirmar reenvio/i }))
    await screen.findByTestId('replay-job-panel')
    first.unmount()

    renderScreen()
    const panel = await screen.findByTestId('replay-job-panel')
    expect(panel).toHaveTextContent(JOB_ID)

    fireEvent.click(within(panel).getByRole('button', { name: /novo reenvio/i }))
    expect(screen.queryByTestId('replay-job-panel')).not.toBeInTheDocument()
    expect(window.sessionStorage.length).toBe(0)
  })
})
