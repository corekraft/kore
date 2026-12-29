import { vi, type Mock } from "vitest";

export const dashboardSidecarModule: Record<string, Mock> = {
  dashboardSidecarHelmArgs: vi.fn(),
  backupAlertDataSourceHelmArgs: vi.fn(),
};
export const prometheusModule: Record<string, Mock> = {
  prometheusPortalHelmArgs: vi.fn(),
};
