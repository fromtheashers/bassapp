import { Hono } from "hono";
import type { AppEnv } from "../env";
import { helper } from "./helper";
import { spotify } from "./spotify";
import { videoInfo } from "./videoInfo";

export const routes = new Hono<AppEnv>();

// Mounted at /api, behind the passcode. Add routes here.
routes.route("/", helper);
routes.route("/", spotify);
routes.route("/", videoInfo);
