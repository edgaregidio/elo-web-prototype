import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { normalizeError } from '../../../lib/errors'
import { useAuth } from '../../auth/context/use-auth'
import { updateMeApi } from '../../auth/api/auth-api'
import { presignAvatarUpload, uploadFileToPresignedUrl } from '../../uploads/api/uploads-api'
import { AVATAR_ACCEPTED_TYPES, AvatarImageError, resizeAvatar } from '../avatar-image'
import { initialsOf } from '../initials'

type AvatarChange = { kind: 'upload'; file: File } | { kind: 'remove' }

/** PP-736 — foto de perfil em `/conta`: redimensiona, envia e grava a chave. */
export function AvatarUpload() {
  const { user, refreshProfile } = useAuth()
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [imageFailed, setImageFailed] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async (change: AvatarChange) => {
      if (change.kind === 'remove') {
        await updateMeApi({ avatarKey: null })
        return
      }
      const resized = await resizeAvatar(change.file)
      const presign = await presignAvatarUpload({
        contentType: resized.type,
        sizeBytes: resized.size,
      })
      // O PUT sem progresso fica em `fetch`; só o `PATCH` grava a chave, e uma
      // falha aqui o impede.
      await uploadFileToPresignedUrl(presign.url, resized, { contentType: resized.type })
      await updateMeApi({ avatarKey: presign.key })
    },
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (_data, change) => {
      setError(null)
      await refreshProfile()
      notify.success(change.kind === 'remove' ? 'Foto removida' : 'Foto atualizada')
    },
    onError: (err) => {
      setError(err instanceof AvatarImageError ? err.userMessage : normalizeError(err).message)
    },
  })

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Permite escolher o mesmo arquivo de novo depois de uma falha.
    event.target.value = ''
    if (!file) return
    setError(null)
    save.mutate({ kind: 'upload', file })
  }

  const avatarUrl = user?.avatarUrl?.trim() || null
  const showImage = avatarUrl && imageFailed !== avatarUrl

  return (
    <section
      aria-labelledby="account-avatar-title"
      className="rounded-3xl border border-border bg-card p-8 shadow-sm flex flex-col gap-4"
    >
      <h2
        id="account-avatar-title"
        className="text-lg font-semibold uppercase tracking-tighter text-text-base"
      >
        Foto de perfil
      </h2>
      <div className="flex items-center gap-5">
        {showImage ? (
          <img
            src={avatarUrl}
            alt="Sua foto de perfil"
            onError={() => setImageFailed(avatarUrl)}
            className="w-20 h-20 rounded-full object-cover border-2 border-primary"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-20 h-20 rounded-full bg-primary/20 border-2 border-primary flex items-center justify-center text-xl font-semibold text-primary"
          >
            {initialsOf(user?.name || 'Usuário')}
          </div>
        )}
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={AVATAR_ACCEPTED_TYPES.join(',')}
            aria-label="Escolher foto"
            onChange={handleFile}
            disabled={save.isPending}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={save.isPending}
            className="rounded-2xl bg-primary px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
          >
            {save.isPending ? 'Enviando…' : avatarUrl ? 'Trocar foto' : 'Escolher foto'}
          </button>
          {avatarUrl && (
            <button
              type="button"
              onClick={() => save.mutate({ kind: 'remove' })}
              disabled={save.isPending}
              className="rounded-2xl border border-border px-5 py-2.5 text-sm font-bold text-text-base disabled:opacity-60 cursor-pointer"
            >
              Remover foto
            </button>
          )}
        </div>
      </div>
      <p className="text-sm font-medium text-text-muted">JPG, PNG ou WEBP, até 2 MB.</p>
      {error && (
        <p role="alert" className="text-sm font-bold text-red-500">
          {error}
        </p>
      )}
    </section>
  )
}
