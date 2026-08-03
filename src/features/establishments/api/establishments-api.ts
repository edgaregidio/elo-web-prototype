import { apiRequest } from "../../../lib/api/api-client";
import type {
  CreateEstablishmentInput,
  Establishment,
  UpdateEstablishmentInput,
} from "../types/establishment.types";

export function listEstablishments(): Promise<Establishment[]> {
  return apiRequest<Establishment[]>("/establishments");
}

export function getEstablishment(id: string): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`);
}

export function createEstablishment(
  input: CreateEstablishmentInput,
): Promise<Establishment> {
  return apiRequest<Establishment>("/establishments", {
    method: "POST",
    body: input,
  });
}

export function updateEstablishment(
  id: string,
  input: UpdateEstablishmentInput,
): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function deactivateEstablishment(id: string): Promise<Establishment> {
  return apiRequest<Establishment>(`/establishments/${id}`, {
    method: "DELETE",
  });
}
