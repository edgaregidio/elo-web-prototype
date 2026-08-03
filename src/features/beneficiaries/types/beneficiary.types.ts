export interface Beneficiary {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBeneficiaryInput {
  name: string;
  phone?: string | null;
  email?: string | null;
}

export interface UpdateBeneficiaryInput {
  name?: string;
  phone?: string | null;
  email?: string | null;
}
