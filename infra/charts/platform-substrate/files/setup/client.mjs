const connection = [
  "--endpoint",
  "api.ate-system.svc:443",
  "--token-file",
  "/var/run/secrets/ate/token",
];

export const client = (execute) => (args) =>
  new Promise((resolve) => {
    execute(
      "/tools/kubectl-ate",
      [...connection, ...args, "-o", "json"],
      (error, stdout, stderr) =>
        resolve({
          code: error ? 1 : 0,
          stdout,
          stderr: stderr || (error?.message ?? ""),
        }),
    );
  });
