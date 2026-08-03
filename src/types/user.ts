export type UserRole =
  | "GAV_CENTRAL"
  | "PARTNER_ADMIN"
  | "PARTNER_OPERATOR";

export interface Partner {
  id: string;
  name: string;
}

export interface UserFormData {
  partnerId: string;
  name: string;
  email: string;
  phone: string;
  roles: UserRole[];
  isActive: boolean;
  permissions: Record<string, boolean>;
}

export interface User extends UserFormData {
  id: string;
}
