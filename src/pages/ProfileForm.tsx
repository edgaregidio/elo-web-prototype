import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArrowLeft, Save } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  PERMISSION_CATALOG,
  type PermissionFlag,
} from '../features/auth/permissions/permissions.catalog'
import {
  archiveProfile,
  createProfile,
  getProfile,
  updateProfile,
} from '../features/profiles/api/profiles-api'
import { PERMISSION_PRESENTATION } from '../features/profiles/permission-presentation'
import { describeApiError } from '../lib/api/describe-api-error'
import { notify } from '../components/@core/CustomToast'

export function ProfileForm() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { id } = useParams()
  const editing = Boolean(id)
  const [name, setName] = useState('')
  const [label, setLabel] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<'gav' | 'partner'>('gav')
  const [permissions, setPermissions] = useState<PermissionFlag[]>([])
  const profile = useQuery({
    queryKey: ['profiles', id],
    queryFn: () => getProfile(id!),
    enabled: editing,
  })
  /* eslint-disable react-hooks/set-state-in-effect -- hydrate the editable draft only when its remote profile changes. */
  useEffect(() => {
    if (profile.data) {
      setName(profile.data.name)
      setLabel(profile.data.label)
      setDescription(profile.data.description)
      setKind(profile.data.kind)
      setPermissions(profile.data.permissions ?? [])
    }
  }, [profile.data])
  /* eslint-enable react-hooks/set-state-in-effect */
  const save = useMutation({
    mutationFn: () =>
      editing
        ? updateProfile(id!, { label, description, permissions })
        : createProfile({ name, label, description, kind, permissions }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profiles'] })
      notify.success('Perfil salvo')
      navigate('/perfis')
    },
    onError: () => notify.error('Não foi possível salvar o perfil'),
  })
  const archive = useMutation({
    mutationFn: () => archiveProfile(id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profiles'] })
      notify.success('Perfil arquivado')
      navigate('/perfis')
    },
    onError: (error) =>
      notify.error(
        'Não foi possível arquivar',
        describeApiError(error, {
          byCode: { PROFILE_IN_USE: 'Este perfil está em uso e não pode ser arquivado.' },
          fallback: 'Tente novamente em instantes.',
        }),
      ),
  })
  const immutable = Boolean(profile.data?.immutable)
  const flags = Object.entries(PERMISSION_CATALOG) as [
    PermissionFlag,
    (typeof PERMISSION_CATALOG)[PermissionFlag],
  ][]
  const toggle = (flag: PermissionFlag) =>
    setPermissions((current) =>
      current.includes(flag) ? current.filter((item) => item !== flag) : [...current, flag],
    )
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 lg:p-10">
      <button
        type="button"
        onClick={() => navigate('/perfis')}
        className="inline-flex items-center gap-2 text-sm font-bold text-text-muted"
      >
        <ArrowLeft size={16} /> Perfis
      </button>
      <header>
        <h1 className="text-3xl font-black text-text-base">
          {editing ? 'Editar perfil' : 'Novo perfil'}
        </h1>
        {immutable && (
          <p className="mt-2 text-sm font-bold text-amber-600">
            Perfil fixo — definido pelo contrato.
          </p>
        )}
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
        className="space-y-6"
      >
        <section className="grid gap-4 rounded-3xl border border-border bg-card p-6 md:grid-cols-2">
          <label className="text-sm font-bold">
            Nome
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value.toUpperCase())}
              className="mt-2 w-full rounded-xl border border-border bg-input p-3"
              disabled={editing || immutable}
            />
          </label>
          <label className="text-sm font-bold">
            Rótulo
            <input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-2 w-full rounded-xl border border-border bg-input p-3"
              disabled={immutable}
            />
          </label>
          <label className="md:col-span-2 text-sm font-bold">
            Descrição
            <textarea
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-2 w-full rounded-xl border border-border bg-input p-3"
              rows={3}
              disabled={immutable}
            />
          </label>
          <label className="text-sm font-bold">
            Tipo
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'gav' | 'partner')}
              disabled={editing || immutable}
              className="mt-2 w-full rounded-xl border border-border bg-input p-3"
            >
              <option value="gav">Central GAV</option>
              <option value="partner">Parceiro</option>
            </select>
          </label>
        </section>
        <section className="rounded-3xl border border-border bg-card p-6">
          <h2 className="font-black text-text-base">Permissões</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {flags.map(([flag, definition]) => (
              <label
                key={flag}
                className={`flex gap-3 rounded-xl border p-4 ${kind === 'partner' && definition.scope === 'gav' ? 'opacity-40' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={permissions.includes(flag)}
                  disabled={immutable || (kind === 'partner' && definition.scope === 'gav')}
                  onChange={() => toggle(flag)}
                />
                <span>
                  <strong className="block text-sm">{PERMISSION_PRESENTATION[flag].label}</strong>
                  <small className="mr-2 rounded bg-page px-1.5">
                    {PERMISSION_PRESENTATION[flag].channel}
                  </small>
                  {definition.exposesMonetaryTotals && (
                    <small className="text-amber-700">Mostra totais</small>
                  )}
                  <small className="text-text-muted">{definition.description}</small>
                </span>
              </label>
            ))}
          </div>
        </section>
        {!immutable && (
          <div className="flex gap-3">
            <button
              disabled={save.isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 font-bold text-white"
            >
              <Save size={18} /> Salvar perfil
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => window.confirm('Arquivar este perfil?') && archive.mutate()}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-5 py-3 font-bold text-red-600"
              >
                <Archive size={18} /> Arquivar
              </button>
            )}
          </div>
        )}
      </form>
    </main>
  )
}
