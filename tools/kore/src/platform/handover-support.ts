import { vi } from "vitest";
import type * as config from "../config/index.js";
import type * as probe from "./probe.js";
import type * as argocd from "./readiness-argocd.js";
import type * as readiness from "./readiness.js";
import type * as reconcile from "./reconcile.js";
import type * as prerequisites from "./release-prerequisites.js";

export const configDeliveryRelease = "kore-config-delivery";
export const enabledComponents = vi.fn<typeof config.enabledComponents>();
export const helmInstalledComponents =
  vi.fn<typeof config.helmInstalledComponents>();
export const isLocalProvider = vi.fn<typeof config.isLocalProvider>();
export const namespacedEntry = vi.fn<typeof config.namespacedEntry>();
export const releaseOwner = vi.fn<typeof config.releaseOwner>();
export const startsAfterDelivery = vi.fn<typeof config.startsAfterDelivery>();
export const prepareConfigurationRelease =
  vi.fn<typeof prerequisites.prepareConfigurationRelease>();
export const helmReleaseStatus = vi.fn<typeof probe.helmReleaseStatus>();
export const reconcileConfiguration =
  vi.fn<typeof reconcile.reconcileConfiguration>();
export const readinessFailure = vi.fn<typeof readiness.readinessFailure>();
export const platformKeycloakRelease = "kore-platform-keycloak";
export const signinDeferred = vi.fn<typeof argocd.signinDeferred>();
export const waitForApplications = vi.fn<typeof argocd.waitForApplications>();
