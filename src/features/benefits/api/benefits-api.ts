import { apiRequest } from "../../../lib/api/api-client";
import type {
  Benefit,
  CreateBenefitInput,
  UpdateBenefitInput,
} from "../types/benefit.types";

export function listBenefits(): Promise<Benefit[]> {
  return apiRequest<Benefit[]>("/benefits");
}

export function getBenefit(id: string): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`);
}

export function createBenefit(input: CreateBenefitInput): Promise<Benefit> {
  return apiRequest<Benefit>("/benefits", {
    method: "POST",
    body: input,
  });
}

export function updateBenefit(
  id: string,
  input: UpdateBenefitInput
): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function removeBenefit(id: string): Promise<Benefit> {
  return apiRequest<Benefit>(`/benefits/${id}`, {
    method: "DELETE",
  });
}
