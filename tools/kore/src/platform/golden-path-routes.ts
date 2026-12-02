import type { LoadRoute } from "./route-load.js";

export const goldenPathRoutes: readonly LoadRoute[] = [
  { path: "/", status: 200 },
  { path: "/healthz", status: 200 },
  { path: "/api", status: 404 },
];

export const goldenPathRouteSet = {
  name: "golden-path",
  routes: goldenPathRoutes,
} as const;
