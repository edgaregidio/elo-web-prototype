import { apiRequest } from "../../../lib/api/api-client";
import type {
  Beneficiary,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
} from "../types/beneficiary.types";

export function listBeneficiaries(): Promise<Beneficiary[]> {
  return apiRequest<Beneficiary[]>("/beneficiaries");
}

export function getBeneficiary(id: string): Promise<Beneficiary> {
  return apiRequest<Beneficiary>(`/beneficiaries/${id}`);
}

export function createBeneficiary(input: CreateBeneficiaryInput): Promise<Beneficiary> {
  return apiRequest<Beneficiary>("/beneficiaries", {
    method: "POST",
    body: input,
  });
}

export function updateBeneficiary(
  id: string,
  input: UpdateBeneficiaryInput
): Promise<Beneficiary> {
  return apiRequest<Beneficiary>(`/beneficiaries/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function removeBeneficiary(id: string): Promise<Beneficiary> {
  return apiRequest<Beneficiary>(`/beneficiaries/${id}`, {
    method: "DELETE",
  });
}
