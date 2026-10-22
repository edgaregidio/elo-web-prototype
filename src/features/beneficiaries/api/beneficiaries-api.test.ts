import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import type { Beneficiary } from '../types/beneficiary.types'
import {
  createBeneficiary,
  getBeneficiary,
  listBeneficiaries,
  updateBeneficiary,
} from './beneficiaries-api'

vi.mock('../../../lib/api/api-client', () => ({ apiRequest: vi.fn() }))

describe('beneficiariesApi', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset())

  it('mapeia as rotas de consulta de beneficiários', () => {
    void listBeneficiaries()
    void getBeneficiary('ben-id-123')

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/beneficiaries', { op: 'beneficiary.list' })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/beneficiaries/ben-id-123', {
      op: 'beneficiary.get',
    })
  })

  it('leva os filtros de tipo e classificação para a query', () => {
    void listBeneficiaries({ kind: 'COMPANY', classification: 'EMPLOYEE' })

    expect(apiRequest).toHaveBeenCalledWith('/beneficiaries?kind=COMPANY&classification=EMPLOYEE', {
      op: 'beneficiary.list',
    })
  })

  it('serializa classification como parâmetro repetido', async () => {
    await listBeneficiaries({ kind: 'COMPANY', classification: ['PARTNER', 'UNKNOWN'] })
    expect(vi.mocked(apiRequest).mock.calls[0][0]).toBe(
      '/beneficiaries?kind=COMPANY&classification=PARTNER&classification=UNKNOWN',
    )
  })

  it('mantém valor único como antes', async () => {
    await listBeneficiaries({ classification: 'EMPLOYEE' })
    expect(vi.mocked(apiRequest).mock.calls[0][0]).toBe('/beneficiaries?classification=EMPLOYEE')
  })

  it('omite os filtros quando não informados — não manda chave vazia', () => {
    void listBeneficiaries({ search: 'maria' })

    expect(apiRequest).toHaveBeenCalledWith('/beneficiaries?search=maria', {
      op: 'beneficiary.list',
    })
  })

  it('cria beneficiário PJ com kind e o perfil da empresa', () => {
    void createBeneficiary({
      kind: 'COMPANY',
      name: 'KELVENY ROBSON',
      companyProfile: {
        document: '00000000000191',
        legalName: '00.000.000 KELVENY ROBSON',
        classification: 'EMPLOYEE',
      },
    })

    expect(apiRequest).toHaveBeenCalledWith('/beneficiaries', {
      op: 'beneficiary.create',
      method: 'POST',
      body: {
        kind: 'COMPANY',
        name: 'KELVENY ROBSON',
        companyProfile: {
          document: '00000000000191',
          legalName: '00.000.000 KELVENY ROBSON',
          classification: 'EMPLOYEE',
        },
      },
    })
  })

  it('mapeia criação e atualização de beneficiários', () => {
    const createInput = {
      kind: 'COUPLE' as const,
      name: 'Maria Silva',
      email: 'maria@example.com',
      phone: '+5562999990001',
    }
    const updateInput = { name: 'Maria Silva Santos' }

    void createBeneficiary(createInput)
    void updateBeneficiary('ben-id-123', updateInput)

    expect(apiRequest).toHaveBeenNthCalledWith(1, '/beneficiaries', {
      op: 'beneficiary.create',
      method: 'POST',
      body: createInput,
    })
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/beneficiaries/ben-id-123', {
      op: 'beneficiary.update',
      method: 'PATCH',
      body: updateInput,
    })
  })

  // Estes dois casos pinam o TIPO, não o runtime: `listBeneficiaries` só
  // repassa `response.items` e `getBeneficiary` devolve o `apiRequest`
  // verbatim, então o `toEqual` nunca poderia falhar. O que de fato protege
  // o contrato é a anotação `: Beneficiary` na fixture — se o elo-api
  // deixasse de mandar `source`/`sync`, ou se alguém afrouxasse o tipo para
  // opcional, é o COMPILADOR que reclama aqui, não o expect.
  it('tipa um casal do TSE com source/sync como Beneficiary — asserção de compilação', async () => {
    const tseCouple: Beneficiary = {
      id: 'ben-tse-1',
      kind: 'COUPLE',
      name: 'Maria Silva e João Souza',
      phone: null,
      email: 'maria@example.com',
      profile: { partnerOneName: 'Maria Silva', partnerTwoName: 'João Souza' },
      source: 'TSE',
      sync: { status: 'SYNCED', requestedAt: null, error: null },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    vi.mocked(apiRequest).mockResolvedValueOnce({
      items: [tseCouple],
      total: 1,
      limit: 50,
      offset: 0,
    })

    const result = await listBeneficiaries()

    expect(result.items[0]).toEqual(tseCouple)
  })

  it('tipa um beneficiário INTERNAL com sync.status null como Beneficiary — asserção de compilação', async () => {
    const internalCompany: Beneficiary = {
      id: 'ben-internal-1',
      kind: 'COMPANY',
      name: 'KELVENY ROBSON',
      phone: null,
      email: null,
      profile: {
        document: '00000000000191',
        legalName: '00.000.000 KELVENY ROBSON',
        classification: 'EMPLOYEE',
      },
      source: 'INTERNAL',
      sync: { status: null, requestedAt: null, error: null },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    vi.mocked(apiRequest).mockResolvedValueOnce(internalCompany)

    const result = await getBeneficiary('ben-internal-1')

    expect(result).toEqual(internalCompany)
    expect(result.sync.status).toBeNull()
  })
})
