import { createServer as createHttpsServer } from "node:https";

export interface KubernetesStandIn {
  url: string;
  stop: () => Promise<void>;
}

function tokenReviewAnswer(namespace: string): string {
  return JSON.stringify({
    apiVersion: "authentication.k8s.io/v1",
    kind: "TokenReview",
    status: {
      authenticated: true,
      audiences: ["openbao"],
      user: {
        username: `system:serviceaccount:${namespace}:secrets-api`,
        uid: "made-up-uid-0123456789ab",
        groups: [
          "system:serviceaccounts",
          `system:serviceaccounts:${namespace}`,
          "system:authenticated",
        ],
      },
    },
  });
}

export async function startKubernetesStandIn(
  namespace: string,
  tls: { cert: string; key: string },
): Promise<KubernetesStandIn> {
  const server = createHttpsServer(
    { cert: tls.cert, key: tls.key },
    (req, res) => {
      req.resume();
      req.on("end", () => {
        res.setHeader("Content-Type", "application/json");
        if (req.method !== "POST") {
          res.statusCode = 404;
          res.end(JSON.stringify({ message: "not found" }));
          return;
        }
        res.end(tokenReviewAnswer(namespace));
      });
    },
  );
  await new Promise<void>((resolve) => {
    server.listen(0, "0.0.0.0", resolve);
  });
  const address = server.address();
  const port =
    typeof address === "object" && address !== null ? address.port : 0;
  return {
    url: `https://host.docker.internal:${port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

function base64url(text: string): string {
  return Buffer.from(text).toString("base64url");
}

export function serviceAccountJwt(namespace: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: "https://kubernetes.default.svc",
      sub: `system:serviceaccount:${namespace}:secrets-api`,
      aud: ["openbao"],
      iat: now - 60,
      nbf: now - 60,
      exp: now + 600,
      "kubernetes.io": {
        namespace,
        pod: {
          name: "secrets-api-0123456789ab",
          uid: "made-up-pod-uid-0123456789ab",
        },
        serviceaccount: {
          name: "secrets-api",
          uid: "made-up-uid-0123456789ab",
        },
      },
    }),
  );
  return `${header}.${payload}.${base64url("made-up-signature")}`;
}
