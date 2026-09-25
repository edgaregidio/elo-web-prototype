import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  paganaUser,
  renderWithProviders,
  withCapabilities,
} from '../../../test/renderWithProviders'
import { Can } from './Can'

describe('Can — prop capability', () => {
  it('sem a prop capability, renderiza os filhos como antes (sem regressão)', () => {
    renderWithProviders(<Can>filho</Can>, { user: paganaUser() })
    expect(screen.getByText('filho')).toBeInTheDocument()
  })

  it('com a flag true, renderiza os filhos', () => {
    const user = paganaUser({ capabilities: withCapabilities('establishmentWrites') })
    renderWithProviders(
      <Can capability="establishmentWrites" fallback="oculto">
        filho
      </Can>,
      { user },
    )
    expect(screen.getByText('filho')).toBeInTheDocument()
    expect(screen.queryByText('oculto')).not.toBeInTheDocument()
  })

  it('com a flag false, renderiza o fallback (filhos não aparecem)', () => {
    const user = paganaUser({ capabilities: withCapabilities() })
    renderWithProviders(
      <Can capability="establishmentWrites" fallback="oculto">
        filho
      </Can>,
      { user },
    )
    expect(screen.getByText('oculto')).toBeInTheDocument()
    expect(screen.queryByText('filho')).not.toBeInTheDocument()
  })

  it('sem o bloco capabilities no usuário, renderiza o fallback', () => {
    const user = paganaUser({ capabilities: undefined })
    renderWithProviders(
      <Can capability="establishmentWrites" fallback="oculto">
        filho
      </Can>,
      { user },
    )
    expect(screen.getByText('oculto')).toBeInTheDocument()
    expect(screen.queryByText('filho')).not.toBeInTheDocument()
  })

  it('capability true mas perform/requirePagana falhando, ainda fica oculto', () => {
    const user = paganaUser({
      pagana: false,
      capabilities: withCapabilities('establishmentWrites'),
    })
    renderWithProviders(
      <Can capability="establishmentWrites" requirePagana fallback="oculto">
        filho
      </Can>,
      { user },
    )
    expect(screen.getByText('oculto')).toBeInTheDocument()
    expect(screen.queryByText('filho')).not.toBeInTheDocument()
  })

  it('respeita o requirement compartilhado com as rotas e ações', () => {
    renderWithProviders(
      <Can requirement="canReviewStatements" fallback="oculto">
        filho
      </Can>,
      { user: paganaUser({ permissions: ['canManageMasterData'] }) },
    )

    expect(screen.getByText('oculto')).toBeInTheDocument()
    expect(screen.queryByText('filho')).not.toBeInTheDocument()
  })
})
