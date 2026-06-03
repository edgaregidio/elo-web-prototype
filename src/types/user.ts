export type UserRole =
  | "ADMIN"
  | "PARTNER_MANAGER"
  | "PARTNER_OPERATOR"
  | "PARTNER_VIEWER";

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
