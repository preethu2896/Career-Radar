import { expect, it, vi } from "vitest";
const request = vi.hoisted(() => vi.fn());
vi.mock("../src/services/publicCatalogueClient.js", () => ({
  catalogueEnabled: true,
  catalogueRequest: request,
}));
import {
  loadOpportunity,
  loadOpportunityByPath,
  loadCompanyOpenings,
  type Opportunity,
} from "../src/services/candidateWorkspace.js";
it("propagates cancellation and explicit retry through the existing detail contract", async () => {
  const signal = new AbortController().signal;
  request.mockResolvedValue({ job: null });
  await expect(
    loadOpportunityByPath("/jobs/company/role", signal, true),
  ).resolves.toBeNull();
  expect(request).toHaveBeenLastCalledWith(
    "job",
    { company: "company", role: "role" },
    signal,
    true,
  );
  await loadOpportunity("controlled", signal);
  expect(request).toHaveBeenLastCalledWith(
    "job",
    { id: "controlled" },
    signal,
    false,
  );
});
it("keeps the bounded same-company query and does not mistake a blocked payload for no roles", async () => {
  const signal = new AbortController().signal;
  const job = {
    id: "role",
    company_id: "company",
    company_name: "Controlled",
  } as Opportunity;
  request.mockResolvedValue({ rows: [], total: 0 });
  await expect(loadCompanyOpenings(job, signal, true)).resolves.toEqual({
    jobs: [],
    total: 0,
  });
  expect(request).toHaveBeenLastCalledWith(
    "jobs",
    { companyId: "company", company: undefined, exclude: "role", limit: 6 },
    signal,
    true,
  );
  request.mockResolvedValue({
    rows: [],
    total: 0,
    code: "CATALOGUE_READS_BLOCKED",
  });
  await expect(loadCompanyOpenings(job, signal)).rejects.toThrow();
  request.mockResolvedValue({ job: null, code: "CATALOGUE_READS_BLOCKED" });
  await expect(
    loadOpportunityByPath("/jobs/company/role", signal),
  ).rejects.toThrow();
  request.mockResolvedValue({ code: "CATALOGUE_READS_BLOCKED" });
  await expect(loadOpportunity("controlled", signal)).rejects.toThrow();
});
