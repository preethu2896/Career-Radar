/**
 * Zero-dependency shared catalogue usage constants & snapshot type (Phase R5A).
 * Decouples public Worker bundles from day1RecoveryControl.ts, catalogueRunBudget.ts,
 * and catalogueWriteTransport.ts.
 */

export const MONTHLY_PLANNING_READ_CEILING = 125_000_000;
export const HISTORICAL_PARTIAL_REQUEST_ID =
  "day1-2026-12-04T09-38-58-963Z-database";
export const HISTORICAL_PARTIAL_READS = 3_683;

export type UsageEvidenceSnapshot = {
  month: string;
  rowsRead: number;
  cap: number;
  incomplete: boolean;
  partialEventCount: number;
  partialEvents: Array<{
    requestId: string;
    action: string;
    rowsRead: number;
    at: string;
  }>;
  truncated: boolean;
};
