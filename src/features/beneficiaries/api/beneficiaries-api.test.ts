import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../lib/api/api-client'
import {
  createBeneficiary,
  getBeneficiary,
  listBeneficiaries,
  removeBeneficiary,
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

  it('mapeia criação, atualização e remoção de beneficiários', () => {
    const createInput = {
      kind: 'COUPLE' as const,
      name: 'Maria Silva',
      email: 'maria@example.com',
      phone: '+5562999990001',
    }
    const updateInput = { name: 'Maria Silva Santos' }

    void createBeneficiary(createInput)
    void updateBeneficiary('ben-id-123', updateInput)
    void removeBeneficiary('ben-id-123')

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
    expect(apiRequest).toHaveBeenNthCalledWith(3, '/beneficiaries/ben-id-123', {
      op: 'beneficiary.remove',
      method: 'DELETE',
    })
  })
})
