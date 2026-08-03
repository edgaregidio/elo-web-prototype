import { apiRequest } from "../../../lib/api/api-client";
import type { ValidationRequestInput, ValidationResult, Voucher } from "../types/voucher.types";

export function listVouchers(): Promise<Voucher[]> {
  return apiRequest<Voucher[]>("/vouchers");
}

export function getVoucher(idOrCode: string): Promise<Voucher> {
  return apiRequest<Voucher>(`/vouchers/${idOrCode}`);
}

export function validateVoucher(input: ValidationRequestInput): Promise<ValidationResult> {
  return apiRequest<ValidationResult>("/validations", {
    method: "POST",
    body: input,
  });
}
