import type { UserRole } from "../types/user";

export const USER_ROLES: {
  value: UserRole;
  label: string;
  description: string;
}[] = [
  {
    value: "USER_GAV_RESORTS",
    label: "Usu?rio GAV Resorts",
    description: "Acesso a painel GAV Resorts",
  },
  {
    value: "PARTNER_OPERATOR",
    label: "Usuário para parceiro",
    description: "Acesso ao App Voucher",
  },
];
