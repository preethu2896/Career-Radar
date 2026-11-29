import { createClient } from "@libsql/client/web";
import { AssistantCatalogue, AssistantError } from "../src/mcp/catalogue.js";
import type { CatalogueTools } from "../src/mcp/server.js";
import type { CatalogueDatabase } from "../supabase/functions/_shared/publicCatalogue.js";

/** Public fields only. No account state is cached alongside catalogue responses. */
export function remoteCatalogue(
  db: CatalogueDatabase | undefined,
  clock = () => Date.now(),
): CatalogueTools {
  let blockedUntil = 0,
    active = 0,
    readyUntil = 0;
  let probe: Promise<void> | undefined;
  const unavailable = () =>
    new AssistantError(
      "CATALOGUE_UNAVAILABLE",
      "Live catalogue is unavailable. Wait before retrying; no historical fallback is served.",
    );
  const guard: CatalogueDatabase = {
    async execute(statement) {
      if (!db || clock() < blockedUntil) throw unavailable();
      if (active >= 2)
        throw new AssistantError(
          "BUSY",
          "Two catalogue reads are already running. Wait for them to finish.",
        );
      active++;
      try {
        return await db.execute(statement);
      } catch {
        blockedUntil = clock() + 300_000;
        readyUntil = 0;
        throw unavailable();
      } finally {
        active--;
      }
    },
  };
  const service = new AssistantCatalogue(guard, false, clock, 40);
  async function ready() {
    if (!db || clock() < blockedUntil) throw unavailable();
    if (clock() < readyUntil) return;
    if (!probe)
      probe = (async () => {
        const { rows } = await guard.execute({
          sql: "SELECT value FROM catalogue_meta WHERE key='import_state' LIMIT 1",
        });
        if (rows[0]?.value !== "ready") {
          blockedUntil = clock() + 300_000;
          throw unavailable();
        }
        readyUntil = clock() + 60_000;
      })().finally(() => {
        probe = undefined;
      });
    await probe;
  }
  return {
    status: () => ({
      mode: "remote",
      accountConnected: true,
      scope: "catalogue:read",
      catalogueAvailable:
        Boolean(db) && clock() < readyUntil && clock() >= blockedUntil,
      catalogueState: !db
        ? "DISABLED"
        : clock() < blockedUntil
          ? "TEMPORARILY_UNAVAILABLE"
          : clock() < readyUntil
            ? "READY"
            : "AWAITING_FIRST_QUERY",
      privateAccountTools: "COMING_NEXT",
      applicationLinks: "LOCKED",
      contacts: "PRIVATE",
      notice:
        "Read-only catalogue access; availability reflects recent health, not a fresh probe. No historical backup is exposed. Applications must use CareerRadar's existing access flow.",
    }),
    search: async (input) => {
      await ready();
      return service.search(input);
    },
    job: async (id) => {
      await ready();
      return {
        ...(await service.job(id)),
        applicationAccess: "LOCKED_USE_CAREERRADAR_ACCESS_FLOW",
      };
    },
    company: async (id) => {
      await ready();
      return {
        ...(await service.company(id)),
        careersAccess: "LOCKED_USE_CAREERRADAR_ACCESS_FLOW",
      };
    },
  };
}

/** No client, socket, local file or database probe until explicitly enabled. */
export function productionCatalogue(
  env: NodeJS.ProcessEnv = process.env,
): CatalogueTools {
  const url = env.TURSO_DATABASE_URL,
    authToken = env.TURSO_AUTH_TOKEN;
  if (env.CAREERRADAR_MCP_CATALOGUE_ENABLED !== "true" || !url || !authToken)
    return remoteCatalogue(undefined);
  try {
    const target = new URL(url);
    if (
      target.protocol !== "libsql:" ||
      !target.hostname.endsWith(".turso.io") ||
      target.username ||
      target.password ||
      target.port ||
      target.search ||
      target.hash ||
      !["", "/"].includes(target.pathname)
    )
      return remoteCatalogue(undefined);
    let client: ReturnType<typeof createClient> | undefined;
    return remoteCatalogue({
      async execute(statement) {
        client ??= createClient({
          url,
          authToken,
          fetch: (input: RequestInfo | URL, init?: RequestInit) =>
            fetch(input, {
              ...init,
              signal: init?.signal
                ? AbortSignal.any([init.signal, AbortSignal.timeout(8000)])
                : AbortSignal.timeout(8000),
            }),
        });
        return client.execute(statement);
      },
    });
  } catch {
    return remoteCatalogue(undefined);
  }
}
