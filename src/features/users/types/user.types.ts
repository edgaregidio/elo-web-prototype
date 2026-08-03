export interface User {
  id: string;
  login: string;
  name: string | null;
  email: string | null;
  roleId: string;
  role: string;
  permissions: string[];
  establishmentId: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  login: string;
  password: string;
  roleId: string;
  name?: string | null;
  email?: string | null;
  establishmentId?: string | null;
}

export interface UpdateUserInput {
  login?: string;
  password?: string;
  roleId?: string;
  name?: string | null;
  email?: string | null;
  establishmentId?: string | null;
  active?: boolean;
}
