import { join } from "node:path";
import {
  hostRoot,
  withEnvironmentLock,
  type Runner,
} from "../runtime/index.js";

export const compose = "docker-cli-plugin-docker-compose";
export const project = "lanes-proof";
export const image = "kore-lanes-proof";
export const url = "http://127.0.0.1:18080/health";
export const identityUrl = "http://127.0.0.1:18081";
export const healthTries = 60;
export const notReady = [7, 22, 28, 52, 56];
export const notReached = [7, 28, 52, 56];
export const httpRefusal = 22;
export const buildLockWaitMs = 60 * 60_000;
export const checkoutPath = "tools/kore/src/lanes-proof";
export const workingDirLabel = "com.docker.compose.project.working_dir";

export interface LanesProofScope {
  root: string;
  runner: Runner;
  pause?: (ms: number) => Promise<void>;
  withLock?: <T>(operation: () => Promise<T>) => Promise<T>;
  withBuildLock?: <T>(operation: () => Promise<T>) => Promise<T>;
  announce?: (line: string) => void;
}

export const composeFile = (root: string) => join(root, checkoutPath, "compose.yaml");

export const hostLock = <T>(operation: () => Promise<T>) =>
  withEnvironmentLock(hostRoot(), project, operation);

export const hostBuildLock = <T>(operation: () => Promise<T>) =>
  withEnvironmentLock(hostRoot(), project, operation, {
    waitMs: buildLockWaitMs,
  });
