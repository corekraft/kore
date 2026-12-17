import { expect, test } from "vitest";
import {
  assertCurrentCertificate,
  controllerCertificatePath,
} from "./app-secret-certificate.js";

test("keeps each environment's controller certificate in its own folder, under one name", () => {
  expect(controllerCertificatePath("nonprod")).toBe(
    "infra/environments/nonprod/sealed-secrets-cert.pem",
  );
  expect(controllerCertificatePath("prod")).toBe(
    "infra/environments/prod/sealed-secrets-cert.pem",
  );
});

test("refuses a file that holds no PEM certificate, and names the file to export again", () => {
  expect(() =>
    assertCurrentCertificate(
      "not a certificate",
      "infra/environments/nonprod/sealed-secrets-cert.pem",
      new Date(),
    ),
  ).toThrow(
    "the file infra/environments/nonprod/sealed-secrets-cert.pem is not a PEM certificate",
  );
});
