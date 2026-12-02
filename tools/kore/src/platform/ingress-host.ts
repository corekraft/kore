import type { Runner } from "../runtime/index.js";
import { parseSwapUsedMiB } from "./footprint-parse.js";
import {
  parseAgentPaneCount,
  parseLinuxSwapUsedMiB,
  parseMemAvailableMiB,
} from "./ingress-host-parse.js";

export const agentPaneSource = "hc ls";

const hostMeminfo = "/proc/meminfo";

export type AgentPanes =
  | { count: number; source: string }
  | { count: null; source: string; missing: string };

export interface HostSnapshot {
  load: { oneMinute: number; fiveMinute: number; fifteenMinute: number };
  swapUsedMiB: number;
  vmFreeMiB: number;
  agentPanes: AgentPanes;
}

export interface HostDeps {
  loadAverages: () => readonly [number, number, number];
  platform: NodeJS.Platform;
  readFile: (path: string) => Promise<string>;
}

export interface HostReader {
  read(): Promise<HostSnapshot>;
}

export class HostConditions implements HostReader {
  constructor(
    private readonly runner: Runner,
    private readonly serverContainer: string,
    private readonly deps: HostDeps,
  ) {}

  async read(): Promise<HostSnapshot> {
    const [oneMinute, fiveMinute, fifteenMinute] = this.deps.loadAverages();
    const { swapUsedMiB, vmFreeMiB } =
      this.deps.platform === "linux"
        ? await this.linuxMemory()
        : await this.macosMemory();
    return {
      load: { oneMinute, fiveMinute, fifteenMinute },
      swapUsedMiB,
      vmFreeMiB,
      agentPanes: await this.agentPanes(),
    };
  }

  private async macosMemory(): Promise<{
    swapUsedMiB: number;
    vmFreeMiB: number;
  }> {
    const swapUsedMiB = await this.readValue(
      "the macOS swap usage",
      "this measurement needs macOS",
      () => this.capture("sysctl", ["vm.swapusage"]),
      parseSwapUsedMiB,
    );
    const vmFreeMiB = await this.readValue(
      `the free memory of the Docker VM, read in ${this.serverContainer}`,
      `check that Docker is running and ${this.serverContainer} exists`,
      () =>
        this.capture("docker", [
          "exec",
          this.serverContainer,
          "cat",
          "/proc/meminfo",
        ]),
      parseMemAvailableMiB,
    );
    return { swapUsedMiB, vmFreeMiB };
  }

  private async linuxMemory(): Promise<{
    swapUsedMiB: number;
    vmFreeMiB: number;
  }> {
    return this.readValue(
      "the host's swap and memory in /proc/meminfo",
      "check that /proc/meminfo is readable on this host",
      () => this.deps.readFile(hostMeminfo),
      (meminfo) => ({
        swapUsedMiB: parseLinuxSwapUsedMiB(meminfo),
        vmFreeMiB: parseMemAvailableMiB(meminfo),
      }),
    );
  }

  private async agentPanes(): Promise<AgentPanes> {
    try {
      const stdout = await this.capture("hc", ["ls", "--json"]);
      return { count: parseAgentPaneCount(stdout), source: agentPaneSource };
    } catch (error) {
      return {
        count: null,
        source: agentPaneSource,
        missing: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async capture(command: string, args: string[]): Promise<string> {
    const { stdout } = await this.runner.run(command, args, { capture: true });
    return stdout;
  }

  private async readValue<T>(
    subject: string,
    hint: string,
    read: () => Promise<string>,
    parse: (stdout: string) => T,
  ): Promise<T> {
    try {
      return parse(await read());
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(`reading ${subject} failed: ${cause}; ${hint}`);
    }
  }
}
