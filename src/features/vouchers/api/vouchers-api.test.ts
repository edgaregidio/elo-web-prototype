import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../../lib/api/api-client";
import { getVoucher, listVouchers, validateVoucher } from "./vouchers-api";

vi.mock("../../../lib/api/api-client", () => ({ apiRequest: vi.fn() }));

describe("vouchersApi", () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset());

  it("mapeia as rotas de consulta de vouchers", () => {
    void listVouchers();
    void getVoucher("K7M2QX");

    expect(apiRequest).toHaveBeenNthCalledWith(1, "/vouchers");
    expect(apiRequest).toHaveBeenNthCalledWith(2, "/vouchers/K7M2QX");
  });

  it("mapeia a rota de validação de voucher", () => {
    const input = { voucherCode: "K7M2QX" };
    void validateVoucher(input);

    expect(apiRequest).toHaveBeenCalledWith("/validations", {
      method: "POST",
      body: input,
    });
  });
});
