import __fly_ext_0 from "@flymanager/runtime-ports/dns-promises";
import __fly_ext_1 from "@flymanager/runtime-ports/net";
/**
 * 远端 URL 安全校验（DNS/私网/IP 黑名单）（security 模块）。
 */

import type * as NodeNetType from "node:net";

const SAFE_DNS_CACHE_TTL_MS = 60000;
const MAX_SAFE_DNS_CACHE_ENTRIES = 256;
const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const BLOCKED_LOCAL_NAMES = new Set(["localhost"]);
const VALID_FAMILIES = new Set([0, 4, 6]);
const UNSAFE_CODE = "ERR_UNSAFE_REMOTE_URL";

class UnsafeUrlError extends Error {
  code = UNSAFE_CODE;
  constructor(message: string = "Unsafe remote URL") {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

interface DnsAddress {
  address: string;
  family: number;
}
type DnsResolver = (hostname: string, family?: number) => Promise<DnsAddress[]>;
interface SafeDnsOptions {
  ttlMs?: unknown;
  maxEntries?: unknown;
  now?: () => number;
}
interface BlockListLike {
  addSubnet(address: string, prefix: number, type: "ipv4" | "ipv6"): void;
  check(address: string, type: "ipv4" | "ipv6"): boolean;
}

import __fly_dep_0 from "../shared/app-error.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
let __fly_exp_9;
let __fly_exp_10;
{
  const AppError = __fly_dep_0.AppError;

  const dnsPromises = __fly_ext_0;
  const net = __fly_ext_1 as unknown as typeof NodeNetType & { BlockList: new () => BlockListLike };

  __fly_exp_0 = SAFE_DNS_CACHE_TTL_MS;
  __fly_exp_1 = MAX_SAFE_DNS_CACHE_ENTRIES;
  __fly_exp_2 = UnsafeUrlError;

  const BlockListCtor = net.BlockList;
  const blockList = new BlockListCtor();
  const ipv4Ranges: Array<[string, number]> = [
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
  ];
  const ipv6Ranges: Array<[string, number]> = [
    ["::", 128],
    ["::1", 128],
    ["::", 96],
    ["64:ff9b::", 96],
    ["64:ff9b:1::", 48],
    ["100::", 64],
    ["2001:2::", 48],
    ["2001:db8::", 32],
    ["fc00::", 7],
    ["fe80::", 10],
    ["fec0::", 10],
    ["ff00::", 8],
  ];
  for (const [address, prefix] of ipv4Ranges) blockList.addSubnet(address, prefix, "ipv4");
  for (const [address, prefix] of ipv6Ranges) blockList.addSubnet(address, prefix, "ipv6");

  const defaultLookup = (hostname: string, options: Record<string, unknown>): Promise<DnsAddress[]> =>
    dnsPromises.lookup(hostname, { ...options, all: true });

  function unsafe(message: string): UnsafeUrlError {
    return new UnsafeUrlError(message);
  }

  function normalizeHostname(hostname: string): string {
    return (hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname)
      .replace(/\.$/, "")
      .toLowerCase();
  }

  function normalizeFamily(family: unknown): number {
    if (family === "IPv4") return 4;
    if (family === "IPv6") return 6;
    if (typeof family === "number" && VALID_FAMILIES.has(family)) return family;
    return 0;
  }

  function assertHostname(hostnameInput: string): string {
    const hostname = normalizeHostname(hostnameInput);
    if (!hostname) throw unsafe("URL hostname is empty");
    if (BLOCKED_LOCAL_NAMES.has(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
      throw unsafe('Hostname "' + hostname + '" is not allowed');
    }
    if (net.isIP(hostname) === 0 && !hostname.includes(".")) {
      throw unsafe('Hostname "' + hostname + '" is not allowed');
    }
    return hostname;
  }

  function isPublicIpAddress(addressInput: string): boolean {
    const address = normalizeHostname(addressInput);
    const family = net.isIP(address);
    if (family === 0) return false;
    if (family === 6 && address.startsWith("::ffff:")) return false;
    return !blockList.check(address, family === 4 ? "ipv4" : "ipv6");
  }

  function assertSafeRemoteUrlFormat(urlInput: string): URL {
    let url: URL;
    try {
      url = new URL(urlInput);
    } catch {
      throw unsafe("URL format is invalid");
    }
    if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
      throw unsafe('Protocol "' + url.protocol + '" is not allowed');
    }
    const hostname = assertHostname(url.hostname);
    if (net.isIP(hostname) !== 0 && !isPublicIpAddress(hostname)) {
      throw unsafe('IP address "' + hostname + '" is not allowed');
    }
    return url;
  }

  function positiveNumber(value: unknown, fallback: number): number {
    const numeric = Number(value);
    return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : fallback;
  }

  function createSafeDnsResolver(
    lookup: (hostname: string, options: Record<string, unknown>) => Promise<DnsAddress[]> = defaultLookup,
    options: SafeDnsOptions = {}
  ): DnsResolver {
    const cache = new Map<string, { promise: Promise<DnsAddress[]>; expiresAt: number }>();
    const ttlMs = positiveNumber(options.ttlMs, SAFE_DNS_CACHE_TTL_MS);
    const maxEntries = positiveNumber(options.maxEntries, MAX_SAFE_DNS_CACHE_ENTRIES);
    const nowFn: () => number = options.now ?? Date.now;
    return async (hostnameInput: string, familyInput: number = 0): Promise<DnsAddress[]> => {
      const hostname = assertHostname(hostnameInput);
      const family = normalizeFamily(familyInput);
      const literal = net.isIP(hostname);
      if (literal !== 0) {
        if (!isPublicIpAddress(hostname)) {
          throw unsafe('IP address "' + hostname + '" is not allowed');
        }
        return [{ address: hostname, family: literal }];
      }
      const nowMs = nowFn();
      let entry = cache.get(hostname);
      if (entry && entry.expiresAt <= nowMs) {
        cache.delete(hostname);
        entry = undefined;
      }
      if (entry) {
        if (Number.isFinite(entry.expiresAt)) entry.expiresAt = nowMs + ttlMs;
        cache.delete(hostname);
        cache.set(hostname, entry);
      } else {
        for (const [key, cached] of cache) {
          if (cached.expiresAt <= nowMs) cache.delete(key);
        }
        while (cache.size >= maxEntries) {
          const oldest = cache.keys().next().value;
          if (oldest === undefined) break;
          cache.delete(oldest);
        }
        const created: { promise: Promise<DnsAddress[]>; expiresAt: number } = {
          promise: Promise.resolve([]),
          expiresAt: Number.POSITIVE_INFINITY,
        };
        created.promise = (async (): Promise<DnsAddress[]> => {
          const result = await lookup(hostname, { all: true, family: 0, order: "verbatim" });
          if (!result.length) {
            throw new AppError("URL_DNS_ERROR", 'Hostname "' + hostname + '" did not resolve to any address');
          }
          for (const item of result) {
            if (!isPublicIpAddress(item.address)) {
              throw unsafe('Hostname "' + hostname + '" resolved to non-public address "' + item.address + '"');
            }
          }
          return result;
        })().then(
          (result) => {
            if (cache.get(hostname) === created) created.expiresAt = nowFn() + ttlMs;
            return result;
          },
          (err) => {
            if (cache.get(hostname) === created) cache.delete(hostname);
            throw err;
          }
        );
        cache.set(hostname, created);
        entry = created;
      }
      const resolved = await entry.promise;
      if (family === 0) return resolved;
      const filtered = resolved.filter((item) => item.family === family);
      if (!filtered.length) {
        throw new AppError("URL_DNS_ERROR", 'Hostname "' + hostname + '" did not resolve for IPv' + family);
      }
      return filtered;
    };
  }

  async function assertSafeRemoteUrl(urlInput: string, resolver: DnsResolver = createSafeDnsResolver()): Promise<URL> {
    const url = assertSafeRemoteUrlFormat(urlInput);
    await resolver(url.hostname);
    return url;
  }

  function createSafeLookup(
    resolver: DnsResolver = createSafeDnsResolver()
  ): (
    hostname: string,
    options: { family?: number; all?: boolean },
    callback: (err: Error | null, address?: string | DnsAddress[], family?: number) => void
  ) => void {
    return (
      hostname: string,
      options: { family?: number; all?: boolean },
      callback: (err: Error | null, address?: string | DnsAddress[], family?: number) => void
    ): void => {
      const family = normalizeFamily(options?.family);
      const all = options?.all === true;
      resolver(hostname, family)
        .then((result: DnsAddress[]) => {
          if (all) return callback(null, result);
          callback(null, result[0]!.address, result[0]!.family);
        })
        .catch((err: Error) => callback(err));
    };
  }

  function getCause(error: unknown): unknown {
    return error && typeof error === "object" && "cause" in error ? error.cause : null;
  }

  function getUnsafeUrlError(error: unknown): UnsafeUrlError | null {
    let current: unknown = error;
    for (let depth = 0; current && depth < 8; depth += 1) {
      if (current instanceof UnsafeUrlError) return current;
      current = getCause(current);
    }
    return null;
  }

  __fly_exp_3 = isPublicIpAddress;
  __fly_exp_4 = assertSafeRemoteUrlFormat;
  __fly_exp_5 = createSafeDnsResolver;
  __fly_exp_6 = assertSafeRemoteUrl;
  __fly_exp_7 = createSafeLookup;
  __fly_exp_8 = getUnsafeUrlError;
  __fly_exp_9 = (error: unknown): boolean => getUnsafeUrlError(error) != null;
  __fly_exp_10 = async function checkSafeUrl(
    url: string,
    resolver: DnsResolver = createSafeDnsResolver()
  ): Promise<boolean> {
    try {
      await assertSafeRemoteUrl(url, resolver);
      return true;
    } catch {
      return false;
    }
  };
}
const __fly_api = {
  SAFE_DNS_CACHE_TTL_MS: __fly_exp_0,
  MAX_SAFE_DNS_CACHE_ENTRIES: __fly_exp_1,
  UnsafeUrlError: __fly_exp_2,
  isPublicIpAddress: __fly_exp_3,
  assertSafeRemoteUrlFormat: __fly_exp_4,
  createSafeDnsResolver: __fly_exp_5,
  assertSafeRemoteUrl: __fly_exp_6,
  createSafeLookup: __fly_exp_7,
  getUnsafeUrlError: __fly_exp_8,
  isUnsafeUrlError: __fly_exp_9,
  checkSafeUrl: __fly_exp_10,
};
export default __fly_api;
