import { describe, expect, it } from 'vitest'
import { canUseRequirement, type RemotePermissionDefinition } from './permission-requirement'

const catalog = new Map<
  RemotePermissionDefinition['name'],
  Pick<RemotePermissionDefinition, 'channel'>
>([
  ['canIssueVouchers', { channel: 'web' }],
  ['canAttachFilesToGav', { channel: 'app' }],
  ['canReviewStatements', { channel: 'both' }],
])

describe('canUseRequirement', () => {
  const user = {
    permissions: ['canIssueVouchers', 'canAttachFilesToGav', 'canReviewStatements'],
    pagana: false,
  }

  it('never releases an app-only permission through the web', () => {
    expect(canUseRequirement('canAttachFilesToGav', user, catalog)).toBe(false)
  })

  it('supports single, any and all requirements', () => {
    expect(canUseRequirement('canIssueVouchers', user, catalog)).toBe(true)
    expect(
      canUseRequirement({ any: ['canAttachFilesToGav', 'canReviewStatements'] }, user, catalog),
    ).toBe(true)
    expect(
      canUseRequirement({ all: ['canIssueVouchers', 'canReviewStatements'] }, user, catalog),
    ).toBe(true)
  })
})
