import { apiRequest } from "../../../lib/api/api-client";
import type { ValidationRequestInput, ValidationResult, Voucher } from "../types/voucher.types";

export interface IssueVoucherInput {
  beneficiaryId: string;
  benefitId: string;
  origin?: "INTERNAL" | "MANUAL_EXCEPTION" | "CORPORATE";
}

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

export function issueVoucher(input: IssueVoucherInput): Promise<Voucher> {
  return apiRequest<Voucher>("/vouchers", {
    method: "POST",
    body: {
      ...input,
      origin: input.origin ?? "CORPORATE",
    },
  });
}

