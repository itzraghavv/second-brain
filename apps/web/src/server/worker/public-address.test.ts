import { expect, it } from "vitest";
import { isPublicAddress } from "./public-address";

it.each([
  "0.0.0.0",
  "10.1.2.3",
  "100.100.100.200", // a cloud provider's metadata service
  "127.0.0.1",
  "127.8.8.8",
  "169.254.169.254", // the other clouds' metadata service
  "172.16.0.1",
  "172.31.255.255",
  "192.168.1.1",
  "198.18.0.1",
  "224.0.0.1",
  "255.255.255.255",
  "::",
  "::1",
  "::ffff:127.0.0.1",
  "::ffff:7f00:1",
  "64:ff9b::7f00:1",
  "fc00::1",
  "fd12:3456::1",
  "fe80::1",
  "fe80::1%eth0",
  "ff02::1",
  "2001:db8::1",
  "2002:7f00:1::",
  "not an address",
])("refuses %s", (address) => {
  expect(isPublicAddress(address)).toBe(false);
});

it.each([
  "1.1.1.1",
  "100.63.255.255",
  "172.15.0.1",
  "172.32.0.1",
  "192.0.1.1",
  "2606:4700:4700::1111",
  "2a00:1450:4001::200e",
])("allows %s", (address) => {
  expect(isPublicAddress(address)).toBe(true);
});
