/**
 * Zero-dependency edge MCP error class & strict tool-argument validators (Phase R5B).
 *
 * - ZERO imports of zod, @modelcontextprotocol/server, or node:*.
 * - Mirrors src/mcp/catalogue.ts searchSchema and ID validation contracts exactly.
 */

export class EdgeAssistantError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "EdgeAssistantError";
  }
}

export type EdgeJobSearchInput = {
  query?: string | undefined;
  location?: string | undefined;
  companyId?: string | undefined;
  workplace?: "Remote" | "Hybrid" | "Onsite" | undefined;
  experience?: "internship" | "freshers" | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
};

const SEARCH_ALLOWED_KEYS = new Set([
  "query",
  "location",
  "companyId",
  "workplace",
  "experience",
  "limit",
  "cursor",
]);

const WORKPLACE_VALUES = new Set(["Remote", "Hybrid", "Onsite"]);
const EXPERIENCE_VALUES = new Set(["internship", "freshers"]);

function optionalTrimmedString(
  obj: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
): string | undefined {
  if (!(key in obj) || obj[key] === undefined) return undefined;
  if (typeof obj[key] !== "string") {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      `Field "${key}" must be a string.`,
    );
  }
  const trimmed = obj[key].trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      `Field "${key}" must be between ${min} and ${max} characters.`,
    );
  }
  return trimmed;
}

export function validateEmptyArgs(raw: unknown): Record<string, never> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      "Tool arguments must be an object.",
    );
  }
  if (Object.keys(raw).length > 0) {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      "This tool does not accept any arguments.",
    );
  }
  return {};
}

export function validateIdArgs(raw: unknown): { id: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      "Tool arguments must be an object with an \"id\" field.",
    );
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key !== "id") {
      throw new EdgeAssistantError(
        "INVALID_ARGUMENTS",
        `Unexpected argument: "${key}".`,
      );
    }
  }
  if (typeof obj.id !== "string" || obj.id.length < 1 || obj.id.length > 160) {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      "Field \"id\" must be a non-empty string up to 160 characters.",
    );
  }
  return { id: obj.id };
}

export function validateSearchArgs(raw: unknown): EdgeJobSearchInput & { limit: number } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      "Search arguments must be an object.",
    );
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!SEARCH_ALLOWED_KEYS.has(key)) {
      throw new EdgeAssistantError(
        "INVALID_ARGUMENTS",
        `Unexpected search argument: "${key}".`,
      );
    }
  }

  const query = optionalTrimmedString(obj, "query", 1, 160);
  const location = optionalTrimmedString(obj, "location", 1, 160);
  const companyId = optionalTrimmedString(obj, "companyId", 1, 160);

  let workplace: EdgeJobSearchInput["workplace"];
  if (obj.workplace !== undefined) {
    if (typeof obj.workplace !== "string" || !WORKPLACE_VALUES.has(obj.workplace)) {
      throw new EdgeAssistantError(
        "INVALID_ARGUMENTS",
        "Field \"workplace\" must be Remote, Hybrid, or Onsite.",
      );
    }
    workplace = obj.workplace as EdgeJobSearchInput["workplace"];
  }

  let experience: EdgeJobSearchInput["experience"];
  if (obj.experience !== undefined) {
    if (typeof obj.experience !== "string" || !EXPERIENCE_VALUES.has(obj.experience)) {
      throw new EdgeAssistantError(
        "INVALID_ARGUMENTS",
        "Field \"experience\" must be internship or freshers.",
      );
    }
    experience = obj.experience as EdgeJobSearchInput["experience"];
  }

  let limit = 5;
  if (obj.limit !== undefined) {
    if (
      typeof obj.limit !== "number" ||
      !Number.isInteger(obj.limit) ||
      obj.limit < 1 ||
      obj.limit > 10
    ) {
      throw new EdgeAssistantError(
        "INVALID_ARGUMENTS",
        "Field \"limit\" must be an integer between 1 and 10.",
      );
    }
    limit = obj.limit;
  }

  let cursor: string | undefined;
  if (obj.cursor !== undefined) {
    if (typeof obj.cursor !== "string" || obj.cursor.length > 600) {
      throw new EdgeAssistantError(
        "INVALID_ARGUMENTS",
        "Field \"cursor\" must be a string up to 600 characters.",
      );
    }
    cursor = obj.cursor;
  }

  if (!query && !location) {
    throw new EdgeAssistantError(
      "INVALID_ARGUMENTS",
      "Provide a role, skill, or location.",
    );
  }

  return { query, location, companyId, workplace, experience, limit, cursor };
}
