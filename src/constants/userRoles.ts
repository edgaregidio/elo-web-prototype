import type { UserRole } from "../types/user";

export interface RoleDefinition {
  id: string;
  value: UserRole;
  label: string;
  description: string;
  permissions: string[];
}

export const USER_ROLES: RoleDefinition[] = [
  {
    id: "3f1b6a2e-6d1a-4f7c-9a52-8c2f0f1d4d01",
    value: "GAV_CENTRAL",
    label: "GAV Central",
    description: "Acesso administrativo completo a todos os módulos e parceiros GAV Resorts",
    permissions: [
      "canReadQrCodeAndCode",
      "canViewMonthlyHistory",
      "canViewPartnerStatementPage",
      "canAttachFilesToGav",
      "canGenerateCorporateGifts",
      "canRegisterManualException",
      "canIssueVouchers",
      "canManageUsers",
      "canAdjudicateExceptions",
      "canReviewStatements",
      "canManageMasterData",
      "canViewSecurityEvents",
      "canViewAudit",
    ],
  },
  {
    id: "3f1b6a2e-6d1a-4f7c-9a52-8c2f0f1d4d02",
    value: "PARTNER_ADMIN",
    label: "Administrador de Parceiro",
    description: "Gestão completa do estabelecimento parceiro, emissão e validação de vouchers",
    permissions: [
      "canReadQrCodeAndCode",
      "canViewMonthlyHistory",
      "canViewPartnerStatementPage",
      "canAttachFilesToGav",
      "canGenerateCorporateGifts",
      "canRegisterManualException",
      "canValidateVouchers",
      "canIssueVouchers",
      "canManageUsers",
    ],
  },
  {
    id: "3f1b6a2e-6d1a-4f7c-9a52-8c2f0f1d4d03",
    value: "PARTNER_OPERATOR",
    label: "Operador de Parceiro",
    description: "Operação básica de validação e leitura de vouchers e registros manuais",
    permissions: [
      "canValidateVouchers",
      "canReadQrCodeAndCode",
      "canRegisterManualException",
    ],
  },
];

