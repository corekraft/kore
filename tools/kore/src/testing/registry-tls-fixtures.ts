export const registryCaPem =
  "-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----\n";

export const registryTlsSecret = JSON.stringify({
  data: { "ca.crt": Buffer.from(registryCaPem).toString("base64") },
});
