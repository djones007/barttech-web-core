import { test } from "node:test";
import assert from "node:assert/strict";

import { clientIp, clientNetworkKey, networkKey, normaliseIp } from "./clientIp";

// Four local copies of this logic were written on 2026-12-12 and disagreed on
// edge cases — one missed the hex spelling of IPv4-mapped IPv6, so one IPv4
// caller could hold two keys and two allowances. Each case below pins a rule
// those copies got wrong or left out.

const hdrs = (h: Record<string, string>) => new Headers(h);

test("normaliseIp: IPv4 plain, with port, and rejects junk", () => {
  assert.equal(normaliseIp("203.0.113.9"), "203.0.113.9");
  assert.equal(normaliseIp("  203.0.113.9 "), "203.0.113.9");
  assert.equal(normaliseIp("203.0.113.9:5678"), "203.0.113.9");
  assert.equal(normaliseIp("256.1.1.1"), undefined);
  assert.equal(normaliseIp("01.2.3.4"), undefined, "leading zero is ambiguous (octal)");
  assert.equal(normaliseIp("1.2.3"), undefined);
  assert.equal(normaliseIp("unknown"), undefined);
  assert.equal(normaliseIp(""), undefined);
  assert.equal(normaliseIp(null), undefined);
  assert.equal(normaliseIp(undefined), undefined);
  assert.equal(normaliseIp("1.2.3.4".repeat(30)), undefined);
});

test("normaliseIp: IPv4-mapped IPv6 collapses to IPv4 in every spelling", () => {
  for (const s of [
    "::ffff:192.0.2.1",
    "::FFFF:192.0.2.1",
    "::ffff:c000:201",
    "::ffff:C000:0201",
    "0:0:0:0:0:ffff:c000:0201",
    "0000:0000:0000:0000:0000:ffff:192.0.2.1",
    "[::ffff:c000:201]:443",
  ]) {
    assert.equal(normaliseIp(s), "192.0.2.1", s);
  }
});

test("normaliseIp: IPv6 canonical RFC 5952 form", () => {
  assert.equal(normaliseIp("2001:0DB8:0000:0000:0000:0000:0000:0001"), "2001:db8::1");
  assert.equal(normaliseIp("2001:db8:0:0:1:0:0:1"), "2001:db8::1:0:0:1");
  assert.equal(normaliseIp("2001:db8:0:1:1:1:1:1"), "2001:db8:0:1:1:1:1:1", "single zero group is not compressed");
  assert.equal(normaliseIp("[2001:db8::1]"), "2001:db8::1");
  assert.equal(normaliseIp("[2001:db8::1]:8080"), "2001:db8::1");
  assert.equal(normaliseIp("fe80::1%eth0"), "fe80::1");
  assert.equal(normaliseIp("::1"), "::1");
  assert.equal(normaliseIp("::"), "::");
  assert.equal(normaliseIp("1::"), "1::");
});

test("normaliseIp: malformed IPv6 is rejected", () => {
  for (const s of ["1:2:3:4:5:6:7:8:9", "1::2::3", ":1", "1:", "12345::1", "g::1", "1.2.3.4::1", "::1.2.3.4:5", "[::1", "[::1]x"]) {
    assert.equal(normaliseIp(s), undefined, s);
  }
});

test("clientIp: x-real-ip first, then first x-forwarded-for hop", () => {
  assert.equal(clientIp(hdrs({ "x-real-ip": "198.51.100.7", "x-forwarded-for": "203.0.113.9" })), "198.51.100.7");
  assert.equal(clientIp(hdrs({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" })), "203.0.113.9");
  assert.equal(clientIp(hdrs({})), undefined);
});

test("clientIp: garbage in a trusted header is skipped, never returned", () => {
  assert.equal(clientIp(hdrs({ "x-real-ip": "unknown", "x-forwarded-for": "203.0.113.9" })), "203.0.113.9");
  assert.equal(clientIp(hdrs({ "x-forwarded-for": "<script>, 203.0.113.9" })), undefined, "only the first hop is the client");
});

test("clientIp: accepts a Request and custom header order", () => {
  const req = new Request("https://example.test/", { headers: { "x-forwarded-for": "::ffff:c000:201" } });
  assert.equal(clientIp(req), "192.0.2.1");
  assert.equal(clientIp(hdrs({ "cf-connecting-ip": "2001:db8::5", "x-real-ip": "1.1.1.1" }), { headers: ["cf-connecting-ip"] }), "2001:db8::5");
});

test("networkKey: IPv4 keys as the address, IPv6 as its /64", () => {
  assert.equal(networkKey("203.0.113.9"), "203.0.113.9");
  assert.equal(networkKey("::ffff:cb00:7109"), "203.0.113.9");
  assert.equal(networkKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), "2001:db8:1:2::/64");
  assert.equal(networkKey("2001:db8:1:2::1"), networkKey("2001:0db8:0001:0002:ffff:ffff:ffff:ffff"));
  assert.notEqual(networkKey("2001:db8:1:2::1"), networkKey("2001:db8:1:3::1"));
  assert.equal(networkKey("2001:db8:1:2::1", { v6Prefix: 48 }), "2001:db8:1::/48");
  assert.equal(networkKey("2001:db8:1:2ff::1", { v6Prefix: 56 }), "2001:db8:1:200::/56");
  assert.equal(networkKey("2001:db8::1", { v6Prefix: 128 }), "2001:db8::1/128");
  assert.equal(networkKey("nope"), undefined);
  assert.equal(networkKey(undefined), undefined);
  assert.throws(() => networkKey("2001:db8::1", { v6Prefix: 0 }), RangeError);
});

test("clientNetworkKey: composes clientIp and networkKey", () => {
  assert.equal(clientNetworkKey(hdrs({ "x-real-ip": "2001:db8:a:b:1:2:3:4" })), "2001:db8:a:b::/64");
  assert.equal(clientNetworkKey(hdrs({})), undefined);
});
