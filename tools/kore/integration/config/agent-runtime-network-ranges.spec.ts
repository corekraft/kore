import { expect, test } from "vitest";
import {
  allow,
  https,
  policy,
  serviceRules,
} from "./agent-runtime-network-support.js";

function range(cidr: string): unknown {
  return { to: [{ ipBlock: { cidr } }], ports: https };
}

test("refuses a range in egressAllow that is wider than the limit of the settings", async () => {
  await Promise.all(
    [
      "0.0.0.0/1",
      "128.0.0.0/1",
      "10.0.0.0/15",
      "169.254.0.0/15",
      "::/1",
      "fd00::/47",
    ].map((cidr) =>
      expect(policy(...allow(range(cidr))), cidr).rejects.toThrow(
        /Entry 0 of egressAllow .* egressAllowMinPrefix\.ipv[46]/,
      ),
    ),
  );
});

test("accepts a range at the limit of the settings", async () => {
  const entries = [range("10.20.0.0/16"), range("fd00::/48")];
  const { spec } = await policy(...allow(...entries));
  expect(spec.egress).toEqual([...serviceRules, ...entries]);
});

test("takes the limit of a range from the settings", async () => {
  await expect(
    policy(
      ...allow(range("10.20.0.0/16")),
      "--set",
      "egressAllowMinPrefix.ipv4=24",
    ),
  ).rejects.toThrow(/wider than \/24/);
});

test("refuses each range when the settings hold no limit", async () => {
  await expect(
    policy(
      ...allow(range("0.0.0.0/1")),
      "--set",
      "egressAllowMinPrefix.ipv4=null",
    ),
  ).rejects.toThrow(/Set egressAllowMinPrefix\.ipv4/);
});

async function refuses(
  cidrs: string[],
  message: RegExp,
  ...args: string[]
): Promise<void> {
  await Promise.all(
    cidrs.map((cidr) =>
      expect(policy(...allow(range(cidr)), ...args), cidr).rejects.toThrow(
        message,
      ),
    ),
  );
}

test("refuses a range with a prefix that no address has", async () => {
  await refuses(
    ["10.0.0.0/33", "10.0.0.0/99", "10.0.0.0/+16", "fd00::/129"],
    /Entry 0 of egressAllow .* the chart does not accept/,
  );
});

test("refuses a range that overlaps the link-local range of the cloud metadata address", async () => {
  await refuses(
    [
      "169.254.0.0/16",
      "169.254.0.0/17",
      "169.254.169.254/32",
      "169.254.1.0/24",
    ],
    /overlaps 169\.254\.0\.0\/16/,
  );
});

test("accepts a range next to the link-local range", async () => {
  const entries = [range("169.253.0.0/16"), range("169.255.0.0/16")];
  const { spec } = await policy(...allow(...entries));
  expect(spec.egress).toEqual([...serviceRules, ...entries]);
});

test("refuses an IPv6 range that can stand for an IPv4 address", async () => {
  await refuses(
    [
      "::ffff:0.0.0.0/96",
      "::ffff:0:0/48",
      "0:0:0:0:0:ffff:a9fe:a9fe/128",
      "::FFFF:10.0.0.1/128",
      "64:ff9b::/96",
    ],
    /Entry 0 of egressAllow .* the chart does not accept/,
  );
});

test("refuses IPv6 text that is not an address", async () => {
  await refuses(
    [
      "2001:::::::/64",
      "2001:db8:::/64",
      "2001:/48",
      "2001:db8/64",
      "2001:fffff::/64",
      "2001:db8::1::/64",
      "2001:1:2:3:4:5:6:7:8:9/128",
      "2001:1:2:3::4:5:6:7/128",
    ],
    /Entry 0 of egressAllow .* the chart does not accept/,
  );
});

test("accepts each written form of an IPv6 range", async () => {
  const entries = [
    "2001:db8:1:2:3:4:5:6/128",
    "2001:db8::1/128",
    "2001:db8:1::/48",
    "fd00:ec3::/48",
  ].map(range);
  const { spec } = await policy(...allow(...entries));
  expect(spec.egress).toEqual([...serviceRules, ...entries]);
});

test("refuses a range that overlaps a cloud metadata address of IPv6", async () => {
  await refuses(
    ["fd00:ec2::254/128", "FD00:0EC2::/48", "fd20:ce::254/128"],
    /hold cloud metadata addresses/,
  );
});

test("refuses a shortest prefix setting below the floor of the chart or above the address length", async () => {
  await Promise.all(
    [
      ["0.0.0.0/1", "ipv4=1"],
      ["10.0.0.0/8", "ipv4=-1"],
      ["fd00::/16", "ipv6=16"],
      ["10.0.0.0/32", "ipv4=33"],
      ["fd00::/128", "ipv6=129"],
      ["10.0.0.0/32", "ipv4=0"],
    ].map(([cidr, setting]) =>
      refuses(
        [cidr!],
        /must be a whole number from (16 to 32|48 to 128)/,
        "--set",
        `egressAllowMinPrefix.${setting}`,
      ),
    ),
  );
});
