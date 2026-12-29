export interface Env {
  DB: D1Database;
  /** Private storage for the songs' sound. */
  SOUNDS: R2Bucket;
  /** Secrets; any of them may be missing until they are set up. */
  SITE_PASSCODE?: string;
  HELPER_TOKEN?: string;
  SESSION_SECRET?: string;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
}

/** The type every Hono router here uses: `new Hono<AppEnv>()`. */
export type AppEnv = { Bindings: Env };
