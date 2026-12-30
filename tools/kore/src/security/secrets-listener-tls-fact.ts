import type { FirstValueFactsPort } from "./secrets-first-value-gate.js";

export interface ListenerTlsPort {
  read(): Promise<boolean>;
}

export const noListenerTls: ListenerTlsPort = {
  async read() {
    return false;
  },
};

export function withListenerTlsFact(
  drillFacts: FirstValueFactsPort,
  listener: ListenerTlsPort,
): FirstValueFactsPort {
  return {
    async read(environment: string) {
      const [facts, speaksTls] = await Promise.all([
        drillFacts.read(environment),
        listener.read(),
      ]);
      return { ...facts, listenerSpeaksTls: speaksTls === true };
    },
  };
}
