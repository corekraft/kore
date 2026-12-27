import { describe, expect, test } from "vitest";
import { serviceRequestOptions } from "./ticket-work-transport.js";

const pem = ["-----BEGIN", "CERTIFICATE-----"].join(" ");
const target = {
  service: "https://agent-runtime.kore.example/base/",
  address: "127.0.0.1:8443",
  ca: "ca.pem",
};

describe("serviceRequestOptions", () => {
  test("connects to the port-forward address and checks the certificate against the service name", () => {
    expect(
      serviceRequestOptions(target, pem, "/api/v1/agent-sandboxes/sbx-1/work", {
        accept: "application/json",
      }),
    ).toMatchObject({
      host: "127.0.0.1",
      port: 8443,
      servername: "agent-runtime.kore.example",
      ca: pem,
      method: "POST",
      path: "/base/api/v1/agent-sandboxes/sbx-1/work",
      headers: { accept: "application/json" },
    });
  });

  test("connects to the port that the address names, whatever the service URL says", () => {
    expect(
      serviceRequestOptions(
        {
          ...target,
          service: "https://agent-runtime.kore.example",
          address: "10.0.0.5:443",
        },
        pem,
        "/r",
        {},
      ),
    ).toMatchObject({ host: "10.0.0.5", port: 443, path: "/r" });
  });

  test("refuses a service URL that is not https and says the form to send", () => {
    expect(() =>
      serviceRequestOptions(
        { ...target, service: "http://agent-runtime.kore.example" },
        pem,
        "/r",
        {},
      ),
    ).toThrow("Send --service https://<host>[:<port>].");
  });

  test("refuses an address with no port and says the form to send", () => {
    expect(() =>
      serviceRequestOptions({ ...target, address: "localhost" }, pem, "/r", {}),
    ).toThrow("Send --address <host>:<port>.");
  });
});
