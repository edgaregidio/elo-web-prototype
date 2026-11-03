import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AvatarUpload } from './AvatarUpload'
import { presignAvatarUpload, uploadFileToPresignedUrl } from '../../uploads/api/uploads-api'
import { updateMeApi } from '../../auth/api/auth-api'
import { AVATAR_MESSAGES, AvatarImageError, resizeAvatar } from '../avatar-image'
import { ApiError } from '../../../lib/api/api-error'

const refreshProfile = vi.fn()
let currentUser: { name: string; avatarUrl?: string | null } = { name: 'Maria Souza' }

vi.mock('../../auth/context/use-auth', () => ({
  useAuth: () => ({ user: currentUser, refreshProfile }),
}))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))
vi.mock('../../uploads/api/uploads-api', () => ({
  presignAvatarUpload: vi.fn(),
  uploadFileToPresignedUrl: vi.fn(),
}))
vi.mock('../../auth/api/auth-api', () => ({ updateMeApi: vi.fn() }))
vi.mock('../avatar-image', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../avatar-image')>()),
  resizeAvatar: vi.fn(),
}))

const resized = new File(['jpeg'], 'avatar.jpg', { type: 'image/jpeg' })

function renderUpload() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AvatarUpload />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  currentUser = { name: 'Maria Souza' }
  refreshProfile.mockResolvedValue(undefined)
  vi.mocked(resizeAvatar).mockResolvedValue(resized)
  vi.mocked(presignAvatarUpload).mockResolvedValue({
    key: 'avatars/u1/a.jpg',
    url: 'https://storage/put',
    expiresAt: '2026-01-01T00:00:00Z',
  })
  vi.mocked(uploadFileToPresignedUrl).mockResolvedValue(undefined)
  vi.mocked(updateMeApi).mockResolvedValue({} as never)
})

describe('AvatarUpload (PP-736)', () => {
  it('envia na ordem presign → PUT → PATCH e relê o perfil', async () => {
    const order: string[] = []
    vi.mocked(presignAvatarUpload).mockImplementation(async () => {
      order.push('presign')
      return { key: 'avatars/u1/a.jpg', url: 'https://storage/put', expiresAt: 'x' }
    })
    vi.mocked(uploadFileToPresignedUrl).mockImplementation(async () => {
      order.push('put')
    })
    vi.mocked(updateMeApi).mockImplementation(async () => {
      order.push('patch')
      return {} as never
    })
    renderUpload()
    await userEvent.upload(
      screen.getByLabelText('Escolher foto', { selector: 'input' }),
      new File(['x'], 'foto.png', { type: 'image/png' }),
    )
    await waitFor(() => expect(refreshProfile).toHaveBeenCalled())
    expect(order).toEqual(['presign', 'put', 'patch'])
    expect(presignAvatarUpload).toHaveBeenCalledWith({
      contentType: 'image/jpeg',
      sizeBytes: resized.size,
    })
    expect(uploadFileToPresignedUrl).toHaveBeenCalledWith('https://storage/put', resized, {
      contentType: 'image/jpeg',
    })
    expect(updateMeApi).toHaveBeenCalledWith({ avatarKey: 'avatars/u1/a.jpg' })
  })

  it('recusa tipo inválido antes do presign, com erro inline', async () => {
    vi.mocked(resizeAvatar).mockRejectedValue(new AvatarImageError(AVATAR_MESSAGES.invalidType))
    renderUpload()
    await userEvent.upload(
      screen.getByLabelText('Escolher foto', { selector: 'input' }),
      new File(['x'], 'a.gif', { type: 'image/gif' }),
      { applyAccept: false },
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(AVATAR_MESSAGES.invalidType)
    expect(presignAvatarUpload).not.toHaveBeenCalled()
    expect(updateMeApi).not.toHaveBeenCalled()
  })

  it('recusa arquivo acima de 2 MB depois de redimensionar', async () => {
    vi.mocked(resizeAvatar).mockRejectedValue(new AvatarImageError(AVATAR_MESSAGES.tooLarge))
    renderUpload()
    await userEvent.upload(
      screen.getByLabelText('Escolher foto', { selector: 'input' }),
      new File(['x'], 'a.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Arquivo maior que 2 MB não é permitido.',
    )
    expect(presignAvatarUpload).not.toHaveBeenCalled()
  })

  it('falha no PUT não chama o PATCH e mostra o texto do dicionário', async () => {
    vi.mocked(uploadFileToPresignedUrl).mockRejectedValue(
      new ApiError({
        op: 'upload.put',
        status: 403,
        technicalMessage: 'PUT 403',
        userMessage: 'Não foi possível enviar o arquivo. Verifique sua conexão e tente de novo.',
      } as never),
    )
    renderUpload()
    await userEvent.upload(
      screen.getByLabelText('Escolher foto', { selector: 'input' }),
      new File(['x'], 'a.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(updateMeApi).not.toHaveBeenCalled()
    expect(refreshProfile).not.toHaveBeenCalled()
  })

  it('"Remover foto" grava avatarKey: null e relê o perfil', async () => {
    currentUser = { name: 'Maria Souza', avatarUrl: 'https://cdn/a.jpg' }
    renderUpload()
    await userEvent.click(screen.getByRole('button', { name: 'Remover foto' }))
    await waitFor(() => expect(updateMeApi).toHaveBeenCalledWith({ avatarKey: null }))
    await waitFor(() => expect(refreshProfile).toHaveBeenCalled())
    expect(presignAvatarUpload).not.toHaveBeenCalled()
  })

  it('sem foto mostra as iniciais e não oferece remover', () => {
    renderUpload()
    expect(screen.getByText('MS')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remover foto' })).not.toBeInTheDocument()
  })
})
