import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../../lib/api/api-client";
import {
  createBeneficiary,
  getBeneficiary,
  listBeneficiaries,
  removeBeneficiary,
  updateBeneficiary,
} from "./beneficiaries-api";

vi.mock("../../../lib/api/api-client", () => ({ apiRequest: vi.fn() }));

describe("beneficiariesApi", () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset());

  it("mapeia as rotas de consulta de beneficiários", () => {
    void listBeneficiaries();
    void getBeneficiary("ben-id-123");

    expect(apiRequest).toHaveBeenNthCalledWith(1, "/beneficiaries");
    expect(apiRequest).toHaveBeenNthCalledWith(2, "/beneficiaries/ben-id-123");
  });

  it("mapeia criação, atualização e remoção de beneficiários", () => {
    const createInput = { name: "Maria Silva", email: "maria@example.com", phone: "+5562999990001" };
    const updateInput = { name: "Maria Silva Santos" };

    void createBeneficiary(createInput);
    void updateBeneficiary("ben-id-123", updateInput);
    void removeBeneficiary("ben-id-123");

    expect(apiRequest).toHaveBeenNthCalledWith(1, "/beneficiaries", {
      method: "POST",
      body: createInput,
    });
    expect(apiRequest).toHaveBeenNthCalledWith(2, "/beneficiaries/ben-id-123", {
      method: "PATCH",
      body: updateInput,
    });
    expect(apiRequest).toHaveBeenNthCalledWith(3, "/beneficiaries/ben-id-123", {
      method: "DELETE",
    });
  });
});
