import { describe, expect, it } from 'vitest'
import { PERMISSION_FLAGS } from '../auth/permissions/permissions.catalog'
import { PERMISSION_CHANNEL_LABEL, PERMISSION_PRESENTATION } from './permission-presentation'

describe('PERMISSION_PRESENTATION', () => {
  it('covers every backend permission with a Portuguese label and channel', () => {
    expect(Object.keys(PERMISSION_PRESENTATION).sort()).toEqual([...PERMISSION_FLAGS].sort())
    expect(PERMISSION_PRESENTATION.canAttachFilesToGav.channel).toBe('app')
    expect(PERMISSION_PRESENTATION.canIssueVouchers.channel).toBe('web')
    expect(PERMISSION_PRESENTATION.canManageUsers.description).toBe(
      'Permite criar, editar e desativar usuários.',
    )
    expect(PERMISSION_CHANNEL_LABEL.both).toBe('Aplicativo e portal web')
  })
})
