import type { UserRole } from "../types/user";

export const USER_ROLES: {
  value: UserRole;
  label: string;
  description: string;
}[] = [
  {
    value: "ADMIN",
    label: "Administrador",
    description: "Acesso total ao parceiro",
  },
  {
    value: "PARTNER_MANAGER",
    label: "Gerente",
    description: "Gestão operacional e relat?rios",
  },
  {
    value: "PARTNER_OPERATOR",
    label: "Operador",
    description: "Validação de vouchers",
  },
  {
    value: "PARTNER_VIEWER",
    label: "Consulta",
    description: "Somente visualização",
  },
];
