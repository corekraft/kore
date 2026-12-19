export const CERT_PEM = `-----BEGIN CERTIFICATE-----
MIIBsTCCAVagAwIBAgIUbdIv6QQ9O1RMenasz13REVXAI40wCgYIKoZIzj0EAwIw
GTEXMBUGA1UEAwwOKi5leGFtcGxlLnRlc3QwHhcNMjYwMTAxMDAwMDAwWhcNMzYx
MjE0MjE0MDU4WjAZMRcwFQYDVQQDDA4qLmV4YW1wbGUudGVzdDBZMBMGByqGSM49
AgEGCCqGSM49AwEHA0IABLRHNFFTOFyfYUJ3OtNPKhILMd/CjlmfCVHb4is6xnZg
QZfDXyn2ZIsbTw9QQg1rsyIm9D/npUCbtn+41phB2/2jfDB6MB0GA1UdDgQWBBRg
xG43jnusa8NMC+KjgVHgPKRH8DAfBgNVHSMEGDAWgBRgxG43jnusa8NMC+KjgVHg
PKRH8DAPBgNVHRMBAf8EBTADAQH/MCcGA1UdEQQgMB6CDiouZXhhbXBsZS50ZXN0
ggxleGFtcGxlLnRlc3QwCgYIKoZIzj0EAwIDSQAwRgIhALMYKd8JLcxIDfYIw0U9
3DevNfgxu45OYX1/+S1CiPtmAiEA6166BBIHk7pjWTluHs0OTEEAmflH2NsIewLR
tFS/078=
-----END CERTIFICATE-----
`;

export const CERT_NAMES = ["*.example.test", "example.test"];
export const CERT_END_DATE = "2036-12-14T21:40:58.000Z";
export const KEY_FIXTURE = "FAKE-KEY-FIXTURE-NOT-A-REAL-KEY";

function base64(value: string): string {
  return Buffer.from(value).toString("base64");
}

export function tlsSecret(name: string): Record<string, unknown> {
  return {
    metadata: {
      name,
      namespace: "kore-system",
      annotations: {
        "cert-manager.io/issuer-name": "letsencrypt-production",
        "cert-manager.io/issuer-kind": "ClusterIssuer",
        "cert-manager.io/issuer-group": "cert-manager.io",
      },
    },
    type: "kubernetes.io/tls",
    data: { "tls.crt": base64(CERT_PEM), "tls.key": base64(KEY_FIXTURE) },
  };
}

export const SECRET_FIXTURE_JSON = JSON.stringify(
  tlsSecret("kore-platform-wildcard-tls"),
);

export function kubectlList(items: unknown[]): string {
  return JSON.stringify({ kind: "List", items });
}
