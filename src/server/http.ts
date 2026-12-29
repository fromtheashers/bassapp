import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "./env";

/** An error the person can read. The browser shows `error` as it is. */
export function problem(c: Context<AppEnv>, message: string, status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503 | 507) {
  return c.json({ error: message }, status);
}

/** The request's JSON body as an object, or an empty object when it isn't one. */
export async function readJson(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await c.req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const maxBody = (maxSize: number, message: string) =>
  bodyLimit({ maxSize, onError: (c) => problem(c as Context<AppEnv>, message, 413) });
