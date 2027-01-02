// Review-only adapters. Production source and API clients are untouched.
export default {
  esbuild: { jsx: "automatic" },
  plugins: [
    {
      name: "offline-jobs",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/services/discovery.ts"))
          return source.slice(
            source.indexOf("export const EMPTY_JOB_FILTERS"),
            source.indexOf("export function filterOpenings"),
          );
        if (id.endsWith("/services/recentSearches.ts"))
          return "export const readRecentSearches=()=>[],rememberSearch=()=>[],removeRecentSearch=()=>[]";
        if (id.endsWith("/services/publicCatalogueClient.ts"))
          return 'export const catalogueEnabled=false;export function catalogueJobs(){throw Error("offline")}';
        if (id.endsWith("/services/searchCatalog.ts"))
          return "export const loadCompanySearchNames=async()=>[]";
        if (id.endsWith("/services/jobsPageState.ts"))
          return source.replaceAll('"/jobs"', '"/story2/jobs/"');
        if (id.endsWith("/ui/jobsPage.css"))
          return source.replace(/@font-face\s*\{[^}]+\}/g, "");
      },
    },
  ],
};
