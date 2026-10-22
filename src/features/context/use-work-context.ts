import { createContext, useContext } from 'react'
import type { ContextSupport } from './context-support'

/**
 * - `fixed`: um vínculo só (sem seletor);
 * - `choice`: mais de um vínculo;
 * - `all-allowed`: Pagana sem vínculo — o catálogo inteiro mais "Todas as empresas";
 * - `establishment`: conta de estabelecimento, sem empresa.
 */
export type CompanyContextMode = 'fixed' | 'choice' | 'all-allowed' | 'establishment'

export interface WorkContextOption {
  id: string
  name: string
}

export interface WorkContext {
  mode: CompanyContextMode
  companies: WorkContextOption[]
  /** `null` só em `all-allowed` ("Todas as empresas") e `establishment`. */
  companyId: string | null
  /**
   * `companyId` é uma escolha desta sessão (seletor ou `?empresa` vindo de
   * um link), e não só a guardada ou o padrão. Só então os links do menu
   * levam `?empresa` para telas que não filtram por empresa.
   */
  companyExplicit: boolean
  setCompanyId(id: string | null): void
  units: WorkContextOption[]
  unitsLoading: boolean
  unitIds: string[]
  setUnitIds(ids: string[]): void
  /** `YYYY-MM`; `null` = sem filtro de período. */
  period: string | null
  setPeriod(p: string | null): void
  supports: ContextSupport
}

export const WorkContextContext = createContext<WorkContext | null>(null)

export function useWorkContext(): WorkContext {
  const context = useContext(WorkContextContext)
  if (!context) {
    throw new Error('useWorkContext deve ser utilizado dentro de um WorkContextProvider')
  }
  return context
}
