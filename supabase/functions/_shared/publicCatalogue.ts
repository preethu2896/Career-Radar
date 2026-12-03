export {
  hotCatalogueRead as catalogueRead,
  key as searchKey,
} from "./publicHotModel.ts";
export type CatalogueStatement = {
  sql: string;
  args?: Array<string | number | null>;
};
export type CatalogueDatabase = {
  publicIncremental?: boolean;
  dailyCounts?: boolean;
  filterCounts?: boolean;
  searchAliases?: boolean;
  cacheScope?: object;
  publicGeneration?: string | undefined;
  execute: (statement: CatalogueStatement) => Promise<{ rows: any[] }>;
  batch?: (
    statements: CatalogueStatement[],
    mode?: "write" | "read" | "deferred",
  ) => Promise<any>;
};
const invalidators = new Set<(db: CatalogueDatabase) => void>();
export function onCatalogueInvalidation(fn: (db: CatalogueDatabase) => void) {
  invalidators.add(fn);
  return () => invalidators.delete(fn);
}
export function invalidateCatalogueReadCache(db: CatalogueDatabase) {
  for (const fn of invalidators) fn(db);
}
