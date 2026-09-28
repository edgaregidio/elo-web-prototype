import { describe, expect, it } from 'vitest'
import { PERMISSION_CATALOG } from '../auth/permissions/permissions.catalog'
import { PERMISSION_PRESENTATION } from './permission-presentation'

describe('PERMISSION_PRESENTATION', () => {
  it('covers every backend permission with a Portuguese label and channel', () => {
    expect(Object.keys(PERMISSION_PRESENTATION).sort()).toEqual(Object.keys(PERMISSION_CATALOG).sort())
    expect(PERMISSION_PRESENTATION.canAttachFilesToGav.channel).toBe('app')
    expect(PERMISSION_PRESENTATION.canIssueVouchers.channel).toBe('web')
  })
})
