import { BlockList, isIPv4, isIPv6 } from "node:net";

// Users choose which addresses the worker fetches. Without this, they could make it read
// things that only the server can reach, such as a cloud provider's metadata service.

/** IPv4 ranges that aren't on the public internet (IANA's special-purpose registry). */
const PRIVATE_V4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  PRIVATE_V4.addSubnet(network, prefix, "ipv4");
}

/** All public IPv6 addresses are in here... */
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");

/** ...except these. Some of them carry an IPv4 address inside, which could be private. */
const PRIVATE_V6 = new BlockList();
for (const [network, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  PRIVATE_V6.addSubnet(network, prefix, "ipv6");
}

/** True for an IP address on the public internet. */
export function isPublicAddress(address: string): boolean {
  if (isIPv4(address)) return !PRIVATE_V4.check(address, "ipv4");
  if (isIPv6(address)) {
    return (
      GLOBAL_V6.check(address, "ipv6") && !PRIVATE_V6.check(address, "ipv6")
    );
  }
  return false;
}
