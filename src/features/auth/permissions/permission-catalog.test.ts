import { describe, expect, it } from 'vitest'
import {
  API_PERMISSION_CATALOG,
  API_PERMISSION_CATEGORIES,
} from '../../../test/permission-catalog.fixture'
import {
  OTHER_GROUP_KEY,
  UNGROUPED_KEY,
  groupPermissions,
  indexCatalog,
  isGrantable,
  dependentsOf,
  missingPrerequisites,
  permissionIncludes,
  permissionLabel,
  resolveCategory,
  type RemotePermissionDefinition,
} from './permission-catalog'
import { PERMISSION_FLAGS } from './permissions.catalog'
import { LEGACY_PERMISSION_LABELS } from './legacy-permission-labels'

const catalog = indexCatalog(API_PERMISSION_CATALOG)
const grantable = API_PERMISSION_CATALOG.filter(isGrantable).map((item) => item.name)

describe('o contrato da API (PP-472) que a web lê', () => {
  it('56 chaves v2 em 17 categorias, e as legadas depois', () => {
    expect(API_PERMISSION_CATEGORIES).toHaveLength(17)
    expect(API_PERMISSION_CATALOG.filter((item) => item.deprecated === false)).toHaveLength(56)
  })

  it('só as legadas são concedíveis (PP-474 ainda recusa v2)', () => {
    expect(grantable.every((name) => name.startsWith('can'))).toBe(true)
    expect(grantable).not.toContain('voucher.view')
  })

  it('API anterior ao PP-472 (sem `deprecated`) continua concedível', () => {
    expect(
      isGrantable({
        name: 'canViewAudit',
        channel: 'web',
        exposesMonetaryTotals: false,
        description: '',
      }),
    ).toBe(true)
  })

  it('statement.viewTenantWide não expõe totais (catalog #547)', () => {
    const entry = API_PERMISSION_CATALOG.find((item) => item.name === 'statement.viewTenantWide')
    expect(entry?.exposesMonetaryTotals).toBe(false)
  })

  it('toda flag que a web declara existe no catálogo da API', () => {
    const names = new Set(API_PERMISSION_CATALOG.map((item) => item.name))
    expect(PERMISSION_FLAGS.filter((flag) => !names.has(flag))).toEqual([])
  })
})

describe('canCancelVouchers (PP-131/PP-448) no catálogo v2', () => {
  it('é conhecida pela web, concedível e sai no grupo Vouchers com o rótulo pt-BR', () => {
    expect(PERMISSION_FLAGS).toContain('canCancelVouchers')
    expect(grantable).toContain('canCancelVouchers')
    expect(resolveCategory('canCancelVouchers', catalog)).toBe('voucher')
    expect(permissionLabel('canCancelVouchers', catalog)).toBe('Cancelar vouchers')
  })
})

describe('resolveCategory', () => {
  it('v2: a própria categoria', () => {
    expect(resolveCategory('voucher.issueCorporate', catalog)).toBe('voucher')
  })

  it('legada: a categoria do PRIMEIRO replacedBy', () => {
    expect(resolveCategory('canValidateVouchers', catalog)).toBe('validation')
    expect(resolveCategory('canViewMonthlyHistory', catalog)).toBe('dashboard')
    expect(resolveCategory('canManageUsers', catalog)).toBe('user')
    expect(resolveCategory('canManageGlobalSyncConfig', catalog)).toBe('tseSync')
  })

  it('desconhecida ou sem replacedBy: nenhuma', () => {
    expect(resolveCategory('canInvented', catalog)).toBeUndefined()
    const old = indexCatalog([
      { name: 'canViewAudit', channel: 'web', exposesMonetaryTotals: false, description: '' },
    ])
    expect(resolveCategory('canViewAudit', old)).toBeUndefined()
  })
})

describe('groupPermissions', () => {
  it('agrupa na ordem das categorias da API, não na ordem de chegada', () => {
    const groups = groupPermissions(
      ['canViewAudit', 'canValidateVouchers', 'canReadQrCodeAndCode', 'canIssueVouchers'],
      catalog,
      API_PERMISSION_CATEGORIES,
    )
    expect(groups.map((group) => [group.label, group.names])).toEqual([
      ['Vouchers', ['canReadQrCodeAndCode', 'canIssueVouchers']],
      ['Validação', ['canValidateVouchers']],
      ['Auditoria', ['canViewAudit']],
    ])
  })

  it('o que não tem categoria conhecida vai para "Outras", no fim, sem ser descartado', () => {
    const extra: RemotePermissionDefinition = {
      name: 'canFlagSintetica',
      category: null,
      channel: 'web',
      exposesMonetaryTotals: false,
      description: 'Synthetic flag.',
      deprecated: true,
      replacedBy: ['voucher.cancel'],
    }
    const withExtra = indexCatalog([
      ...API_PERMISSION_CATALOG,
      extra,
      { ...extra, name: 'novo.chave', category: 'categoriaNova', replacedBy: [] },
    ])
    const groups = groupPermissions(
      ['canNuncaVista', 'novo.chave', 'canFlagSintetica', 'canViewAudit'],
      withExtra,
      API_PERMISSION_CATEGORIES,
    )
    expect(groups.map((group) => [group.key, group.names])).toEqual([
      ['voucher', ['canFlagSintetica']],
      ['audit', ['canViewAudit']],
      [OTHER_GROUP_KEY, ['canNuncaVista', 'novo.chave']],
    ])
    expect(groups.at(-1)?.label).toBe('Outras')
  })

  it('sem categorias (a rota falhou), um grupo único sem cabeçalho, com tudo', () => {
    for (const categories of [undefined, []]) {
      expect(groupPermissions(['canViewAudit', 'canX'], catalog, categories)).toEqual([
        { key: UNGROUPED_KEY, label: null, names: ['canViewAudit', 'canX'] },
      ])
    }
  })

  it('categorias carregadas mas catálogo vazio: grupo único, nunca tudo em "Outras"', () => {
    expect(groupPermissions(['canViewAudit'], indexCatalog([]), API_PERMISSION_CATEGORIES)).toEqual(
      [{ key: UNGROUPED_KEY, label: null, names: ['canViewAudit'] }],
    )
  })

  it('sem nomes, nenhum grupo', () => {
    expect(groupPermissions([], catalog, API_PERMISSION_CATEGORIES)).toEqual([])
  })

  it('nenhuma concedível se perde no agrupamento', () => {
    const groups = groupPermissions(grantable, catalog, API_PERMISSION_CATEGORIES)
    expect(groups.flatMap((group) => group.names).sort()).toEqual([...grantable].sort())
    expect(groups.some((group) => group.key === OTHER_GROUP_KEY)).toBe(false)
  })
})

describe('missingPrerequisites (fecho transitivo, PP-473 AC2)', () => {
  const requiresOf = (name: string) => catalog.get(name)?.requires ?? []

  it('fecha a cadeia de três das v2', () => {
    expect([...missingPrerequisites(['voucher.issueCorporate'], new Set(), requiresOf)]).toEqual([
      ['voucher.issue', 'voucher.issueCorporate'],
      ['voucher.view', 'voucher.issue'],
    ])
  })

  it('não repete o que já é tido nem o que já foi escolhido', () => {
    expect(
      missingPrerequisites(['canValidateVouchers'], new Set(['canReadQrCodeAndCode']), requiresOf)
        .size,
    ).toBe(0)
    expect(
      missingPrerequisites(['canValidateVouchers', 'canReadQrCodeAndCode'], new Set(), requiresOf)
        .size,
    ).toBe(0)
  })
})

describe('dependentsOf', () => {
  it('as que deixam de valer, em qualquer nível', () => {
    const requires: Record<string, string[]> = { b: ['a'], c: ['b'], d: [] }
    const requiresOf = (name: string) => requires[name] ?? []
    expect([...dependentsOf(['a'], ['a', 'b', 'c', 'd'], requiresOf)].sort()).toEqual(['b', 'c'])
  })
})

describe('rótulos', () => {
  it('legada: rótulo pt-BR local; v2: o description da API; desconhecida: o nome', () => {
    expect(permissionLabel('canViewAudit', catalog)).toBe('Ver trilha de auditoria')
    expect(permissionLabel('voucher.view', catalog)).toBe('Ver vouchers e seu histórico')
    expect(permissionLabel('canNuncaVista', catalog)).toBe('canNuncaVista')
  })

  it('legada mostra o que inclui, pelas v2 do replacedBy', () => {
    expect(permissionIncludes('canValidateVouchers', catalog)).toBe(
      `Inclui: ${catalog.get('validation.consume')!.description}; ${catalog.get('voucher.view')!.description}.`,
    )
  })

  it('toda flag declarada pela web tem rótulo pt-BR', () => {
    expect(
      PERMISSION_FLAGS.filter((flag) => !Object.hasOwn(LEGACY_PERMISSION_LABELS, flag)),
    ).toEqual([])
  })

  it('toda legada que a API serve (inclusive as de outras releases) tem rótulo pt-BR', () => {
    expect(
      API_PERMISSION_CATALOG.filter(
        (entry) => entry.deprecated && !Object.hasOwn(LEGACY_PERMISSION_LABELS, entry.name),
      ).map((entry) => entry.name),
    ).toEqual([])
  })

  it('legada sem rótulo local usa o rótulo da v2 principal, nunca o inglês', () => {
    const extra = indexCatalog([
      ...API_PERMISSION_CATALOG,
      {
        name: 'canFooBar',
        category: null,
        channel: 'web',
        exposesMonetaryTotals: false,
        description: 'Allows foo bar',
        deprecated: true,
        replacedBy: ['voucher.cancel'],
      },
    ])
    expect(permissionLabel('canFooBar', extra)).toBe(catalog.get('voucher.cancel')!.description)
  })

  it('API anterior ao PP-472 (sem `deprecated`): legada sem rótulo local mostra o código, não o inglês', () => {
    const old = indexCatalog([
      { name: 'canFoo', channel: 'web', exposesMonetaryTotals: false, description: 'Allows foo' },
    ])
    expect(permissionLabel('canFoo', old)).toBe('canFoo')
  })

  it('nome que coincide com o protótipo do objeto não vira função', () => {
    expect(permissionLabel('constructor', catalog)).toBe('constructor')
    expect(permissionLabel('toString')).toBe('toString')
  })

  it('legada sem replacedBy (API antiga) não mostra o description inglês', () => {
    const old = indexCatalog([
      {
        name: 'canViewAudit',
        channel: 'web',
        exposesMonetaryTotals: false,
        description: 'Read the audit trail.',
      },
    ])
    expect(permissionIncludes('canViewAudit', old)).toBeUndefined()
  })
})
