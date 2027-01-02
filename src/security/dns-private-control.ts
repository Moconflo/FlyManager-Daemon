import __fly_ext_0 from "@flymanager/runtime-ports/dns-promises";
import __fly_ext_1 from "@flymanager/runtime-ports/net";
/**
 * 实例控制目标解析（DNS/私网策略）（security 模块）。
 */

interface ResolvedAddress {
  address: string;
  family: number | string;
}

interface ResolveOptions {
  allowPrivate?: boolean;
  resolver?: (host: string) => Promise<ResolvedAddress[]>;
}

const PRIVATE_INSTANCE_CONTROL_TARGETS_ENV = "FLYMANAGER_ALLOW_PRIVATE_INSTANCE_CONTROL_TARGETS";

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "./url-dns.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const AppError = __fly_dep_0.AppError;

  const dnsPromises = __fly_ext_0 as unknown as {
    lookup(host: string, options: { all: boolean; order: string }): Promise<ResolvedAddress[]>;
  };
  const net = __fly_ext_1 as unknown as { isIP(value: string): number };
  const network = __fly_dep_1;

  const defaultResolver = (host: string): Promise<ResolvedAddress[]> =>
    dnsPromises.lookup(host, { all: true, order: "verbatim" });

  function resolveFamily(input: ResolvedAddress): number {
    const family = net.isIP(String(input.address || ""));
    if ((family !== 4 && family !== 6) || Number(input.family) !== family) {
      throw new AppError("DNS_PRIVATE_CONTROL_ERROR", "Instance control target resolved to an invalid address");
    }
    return family;
  }

  function isPrivateInstanceControlTargetPolicyEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const value = String(env[PRIVATE_INSTANCE_CONTROL_TARGETS_ENV] || "")
      .trim()
      .toLowerCase();
    return value === "1" || value === "true";
  }

  function normalizeHost(value: unknown): string {
    const text = String(value || "localhost").trim();
    const host = (text.startsWith("[") && text.endsWith("]") ? text.slice(1, -1) : text)
      .replace(/\.$/, "")
      .toLowerCase();
    if (!host || host.length > 253 || /[\0\s/\\?#@]/.test(host) || (net.isIP(host) === 0 && host.includes(":"))) {
      throw new AppError("DNS_PRIVATE_CONTROL_ERROR", "Instance control target host is invalid");
    }
    return host;
  }

  function normalizePort(value: unknown): number {
    const port = Number(value);
    if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
      throw new AppError(
        "DNS_PRIVATE_CONTROL_ERROR",
        "Instance control target port must be an integer between 1 and 65535"
      );
    }
    return port;
  }

  __fly_exp_0 = PRIVATE_INSTANCE_CONTROL_TARGETS_ENV;
  __fly_exp_1 = isPrivateInstanceControlTargetPolicyEnabled;

  __fly_exp_2 = async function resolveInstanceControlTarget(
    hostInput: unknown,
    portInput: unknown,
    options: ResolveOptions = {}
  ): Promise<{ host: string; address: string; family: number; port: number }> {
    const host = normalizeHost(hostInput);
    const port = normalizePort(portInput);
    const allowPrivate = options.allowPrivate ?? isPrivateInstanceControlTargetPolicyEnabled();
    const literalFamily = net.isIP(host);
    const addresses: ResolvedAddress[] = literalFamily
      ? [{ address: host, family: literalFamily }]
      : await (options.resolver || defaultResolver)(host);
    if (addresses.length === 0) {
      throw new AppError("DNS_PRIVATE_CONTROL_ERROR", "Instance control target did not resolve to an address");
    }
    for (const item of addresses) {
      resolveFamily(item);
      if (!allowPrivate && !network.isPublicIpAddress(item.address)) {
        throw new AppError("DNS_PRIVATE_CONTROL_ERROR", "Instance control target resolved to a non-public address");
      }
    }
    const first = addresses[0]!;
    return { host, address: first.address, family: resolveFamily(first), port };
  };
}
const __fly_api = {
  PRIVATE_INSTANCE_CONTROL_TARGETS_ENV: __fly_exp_0,
  isPrivateInstanceControlTargetPolicyEnabled: __fly_exp_1,
  resolveInstanceControlTarget: __fly_exp_2,
};
export default __fly_api;
