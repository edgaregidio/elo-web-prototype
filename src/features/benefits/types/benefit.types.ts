export interface Benefit {
  id: string;
  name: string;
  valueTierCents: number;
  establishmentId: string | null;
  defaultValidityDays: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBenefitInput {
  name: string;
  valueTierCents: number;
  establishmentId?: string | null;
  defaultValidityDays?: number | null;
}

export interface UpdateBenefitInput {
  name?: string;
  valueTierCents?: number;
  establishmentId?: string | null;
  defaultValidityDays?: number | null;
}
