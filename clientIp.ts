// ---------------------------------------------------------------------------
// Shared client-IP helpers: one trusted way to read the caller's IP off a
// request, and one way to group addresses into a network key for rate limits,
// fraud checks and per-visitor caps.
//
// Why this exists: on 2026-12-12 four separate security fixes each wrote their
// own IP normaliser, and they did not agree. One missed the hex form of an
// IPv4-mapped IPv6 address (`::ffff:c000:201` is 192.0.2.1), so the same IPv4
// caller could appear as two different keys and get two allowances. Grouping
// IPv6 by full address is equally wrong: a single home connection is handed a
// whole /64, so a per-address cap is a per-connection cap times 2^64.
//
// Dependency-free and runtime-agnostic (no Node `crypto`, no DOM), so it is
// safe in Edge middleware as well as Node routes. Import as
// `@/web-core/clientIp`.
// ---------------------------------------------------------------------------

/** Anything with a `get(name)` header lookup: `Headers`, `Request`, a Next `headers()` result. */
export interface HeaderSource {
  get(name: string): string | null;
}

/** Headers read by {@link clientIp}, most trusted first. */
export const DEFAULT_CLIENT_IP_HEADERS = ["x-real-ip", "x-forwarded-for"] as const;

export interface ClientIpOptions {
  /**
   * Headers to try, in order. Defaults to {@link DEFAULT_CLIENT_IP_HEADERS}.
   * Only list headers your edge platform SETS or OVERWRITES — a header the
   * platform passes through untouched is caller-controlled and can be spoofed.
   * For a comma-separated chain (`x-forwarded-for`) the FIRST entry is used.
   */
  headers?: readonly string[];
}

export interface NetworkKeyOptions {
  /** Prefix length used to group IPv6 addresses. Defaults to 64 (one subscriber allocation). */
  v6Prefix?: number;
}

type ParsedIp = { family: 4; parts: number[] } | { family: 6; parts: number[] };

function parseIpv4(s: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const parts: number[] = [];
  for (let i = 1; i <= 4; i++) {
    const seg = m[i];
    // A leading zero is ambiguous (some parsers read it as octal), so refuse it.
    if (seg.length > 1 && seg.startsWith("0")) return null;
    const n = Number(seg);
    if (n > 255) return null;
    parts.push(n);
  }
  return parts;
}

function parseIpv6(s: string): number[] | null {
  if (!/^[0-9a-f:.]+$/.test(s)) return null;
  const halves = s.split("::");
  if (halves.length > 2) return null;

  const toGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    const segs = part.split(":");
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (seg.includes(".")) {
        // An embedded IPv4 tail is only legal as the very last segment.
        if (i !== segs.length - 1) return null;
        const v4 = parseIpv4(seg);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
        out.push(parseInt(seg, 16));
      }
    }
    return out;
  };

  const head = toGroups(halves[0]);
  if (!head) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;

  const tail = toGroups(halves[1]);
  if (!tail) return null;
  // An embedded IPv4 may only end the address, never the part before `::`.
  if (halves[0].includes(".")) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 1) return null;
  return [...head, ...new Array<number>(missing).fill(0), ...tail];
}

/** Strip brackets, ports and a zone id, then lowercase. Returns "" when nothing usable remains. */
function stripDecorations(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (s.startsWith("[")) {
    // `[2001:db8::1]` or `[2001:db8::1]:443`
    const end = s.indexOf("]");
    if (end === -1) return "";
    const rest = s.slice(end + 1);
    if (rest !== "" && !/^:\d{1,5}$/.test(rest)) return "";
    s = s.slice(1, end);
  } else if (/^[\d.]+:\d{1,5}$/.test(s)) {
    // `1.2.3.4:5678` — a single colon after a dotted quad is a port.
    s = s.slice(0, s.lastIndexOf(":"));
  }
  const zone = s.indexOf("%");
  if (zone !== -1) s = s.slice(0, zone);
  return s;
}

function parseIp(raw: string): ParsedIp | null {
  const s = stripDecorations(raw);
  if (!s) return null;
  const v4 = parseIpv4(s);
  if (v4) return { family: 4, parts: v4 };
  const v6 = parseIpv6(s);
  if (!v6) return null;
  // IPv4-mapped (::ffff:0:0/96) in ANY spelling — dotted `::ffff:1.2.3.4`, hex
  // `::ffff:102:304`, or fully expanded — is the IPv4 caller and must key as one.
  if (v6[0] === 0 && v6[1] === 0 && v6[2] === 0 && v6[3] === 0 && v6[4] === 0 && v6[5] === 0xffff) {
    return { family: 4, parts: [v6[6] >> 8, v6[6] & 0xff, v6[7] >> 8, v6[7] & 0xff] };
  }
  return { family: 6, parts: v6 };
}

/** RFC 5952 text form: lowercase, no leading zeros, longest zero run (>=2) compressed. */
function formatIpv6(groups: number[]): string {
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (groups[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && groups[j] === 0) j++;
    if (j - i > bestLen) {
      bestStart = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = groups.map((g) => g.toString(16));
  if (bestLen < 2) return hex.join(":");
  return `${hex.slice(0, bestStart).join(":")}::${hex.slice(bestStart + bestLen).join(":")}`;
}

function format(ip: ParsedIp): string {
  return ip.family === 4 ? ip.parts.join(".") : formatIpv6(ip.parts);
}

/**
 * Validate and canonicalise one IP string. Returns `undefined` for anything
 * that is not an IP address.
 *
 * Canonical means: IPv4 as a plain dotted quad; IPv4-mapped IPv6 in any
 * spelling collapsed to its IPv4; other IPv6 in RFC 5952 form; brackets,
 * ports and zone ids stripped. Two spellings of one address always compare equal.
 */
export function normaliseIp(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string" || raw.length > 100) return undefined;
  const ip = parseIp(raw);
  return ip ? format(ip) : undefined;
}

/**
 * The caller's IP from a request, canonicalised by {@link normaliseIp}, or
 * `undefined` when no trusted header carries a valid address.
 *
 * Reads `x-real-ip` first, then the first hop of `x-forwarded-for`. Both are
 * set (overwritten, not appended) by the hosting edge, so a caller cannot
 * forge them; pass `opts.headers` on a platform where that is not true. A
 * header holding garbage is skipped, never returned — callers can store or
 * compare the result without re-validating it.
 */
export function clientIp(source: HeaderSource | { headers: HeaderSource }, opts: ClientIpOptions = {}): string | undefined {
  const headers: HeaderSource = "headers" in source && typeof source.headers?.get === "function" ? source.headers : (source as HeaderSource);
  for (const name of opts.headers ?? DEFAULT_CLIENT_IP_HEADERS) {
    const value = headers.get(name);
    if (!value) continue;
    const ip = normaliseIp(value.split(",")[0]);
    if (ip) return ip;
  }
  return undefined;
}

/**
 * Group an address into the key a rate limit, fraud check or per-visitor cap
 * should count against. IPv4 keys as the address itself (including
 * IPv4-mapped IPv6 in any spelling); IPv6 keys as its /64 network
 * (`2001:db8:1:2::/64`), because one connection owns the whole /64.
 * Returns `undefined` for anything that is not an IP address.
 */
export function networkKey(raw: string | null | undefined, opts: NetworkKeyOptions = {}): string | undefined {
  if (typeof raw !== "string" || raw.length > 100) return undefined;
  const ip = parseIp(raw);
  if (!ip) return undefined;
  if (ip.family === 4) return format(ip);
  const prefix = opts.v6Prefix ?? 64;
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 128) {
    throw new RangeError(`networkKey: v6Prefix must be an integer 1-128, got ${String(prefix)}`);
  }
  const masked = ip.parts.map((g, i) => {
    const bits = Math.max(0, Math.min(16, prefix - i * 16));
    return bits === 0 ? 0 : g & ((0xffff << (16 - bits)) & 0xffff);
  });
  return `${formatIpv6(masked)}/${prefix}`;
}

/** Convenience: {@link networkKey} of {@link clientIp}. */
export function clientNetworkKey(
  source: HeaderSource | { headers: HeaderSource },
  opts: ClientIpOptions & NetworkKeyOptions = {},
): string | undefined {
  return networkKey(clientIp(source, opts), opts);
}
