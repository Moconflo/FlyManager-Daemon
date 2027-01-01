import __fly_ext_0 from "node:path";
/**
 * 容器端口/卷/资源/环境/健康检查规划（containers 模块）。
 */

/** 免凭据代理校验入参。 */
interface CredentialFreeProxyInput {
  url: string;
  username?: unknown;
  password?: unknown;
}

/** 端口规划结果项（docker HostConfig.PortBindings 形状）。 */
interface PortBinding {
  HostIp?: string;
  HostPort: string;
}

interface PublishedPort {
  host: string | number;
  container: number;
  protocol: string;
}

interface PortPlan {
  bindings: Record<string, PortBinding[]>;
  exposed: Record<string, Record<string, never>>;
  published: PublishedPort[];
}

/** 卷挂载规划项。 */
interface VolumeMountPlan {
  hostPath: string;
  containerPath: string;
}

/** 资源限制计算入参（实例 docker 配置）。 */
interface ResourceLimitConfig {
  memory?: unknown;
  cpuUsage?: unknown;
  cpusetCpus?: unknown;
  memorySwappiness?: unknown;
  memorySwap?: unknown;
}

interface ResourceLimits {
  memory: number | undefined;
  memorySwap: number | undefined;
  memorySwappiness: unknown;
  cpuQuota: number | undefined;
  cpuPeriod: number | undefined;
  cpusetCpus: unknown;
}

/** 容器健康检查配置（dockerode HealthConfig 子集）。 */
interface ContainerHealthcheck {
  Test: string[];
  Interval: number;
  Timeout: number;
  StartPeriod: number;
  Retries: number;
}

const TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE =
  "Credentialed proxy is unavailable for tenant instances until a secure relay or per-instance credential is configured";
const LOCAL_CONTAINER_HEALTHCHECK = {
  Test: ["CMD-SHELL", "kill -0 1"],
  Interval: 60000000000,
  Timeout: 5000000000,
  StartPeriod: 30000000000,
  Retries: 3,
};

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

  const path = __fly_ext_0;

  const positive = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value) && value > 0;

  function assertTenantProxyCredentialsAbsent(username: unknown, password: unknown): void {
    if (String(username ?? "") || String(password ?? "")) {
      throw new AppError("TENANT_PROXY_CREDENTIALS_ERROR", TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE);
    }
  }

  function assertCredentialFreeTenantProxy(value: CredentialFreeProxyInput): string {
    assertTenantProxyCredentialsAbsent(value.username, value.password);
    let url: URL;
    try {
      url = new URL(value.url);
    } catch {
      throw new AppError("TENANT_PROXY_CREDENTIALS_ERROR", "Tenant proxy URL is invalid");
    }
    assertTenantProxyCredentialsAbsent(url.username, url.password);
    return url.toString();
  }

  function compilePortPlan(
    entries: string[],
    mapPort: (item: string) => string,
    onFormatError: () => Error,
    onPortError: () => Error
  ): PortPlan {
    const bindings: Record<string, PortBinding[]> = {};
    const exposed: Record<string, Record<string, never>> = {};
    const published: PublishedPort[] = [];
    for (const entry of entries) {
      const value = mapPort(entry);
      const slash = value.lastIndexOf("/");
      if (slash <= 0 || slash === value.length - 1) throw onFormatError();
      const body = value.slice(0, slash);
      const protocol = value.slice(slash + 1);
      let hostIp: string | undefined;
      let hostPort: string;
      let containerPort: string;
      const withIp = body.match(/^(\[[^\]]+\]|[^:]+):([^:]+):([^:]+)$/);
      if (withIp) {
        hostIp = withIp[1]!.replace(/^\[|\]$/g, "");
        hostPort = withIp[2]!;
        containerPort = withIp[3]!;
      } else {
        const colon = body.indexOf(":");
        if (colon <= 0 || colon === body.length - 1) throw onPortError();
        hostPort = body.slice(0, colon);
        containerPort = body.slice(colon + 1);
      }
      if (!hostPort || !containerPort) throw onPortError();
      const key = containerPort + "/" + protocol;
      bindings[key] = [{ ...(hostIp ? { HostIp: hostIp } : {}), HostPort: hostPort }];
      exposed[key] = {};
      published.push({
        host: hostIp ? hostIp + ":" + hostPort : Number(hostPort),
        container: Number(containerPort),
        protocol,
      });
    }
    return { bindings, exposed, published };
  }

  function compileVolumePlan(entries: string[], onEmpty: () => Error, onFormat: () => Error): VolumeMountPlan[] {
    return entries.map((entry) => {
      if (!entry) throw onEmpty();
      const pipe = entry.indexOf("|");
      if (pipe <= 0 || pipe === entry.length - 1) throw onFormat();
      return {
        hostPath: path.normalize(entry.slice(0, pipe)),
        containerPath: path.normalize(entry.slice(pipe + 1)),
      };
    });
  }

  function calculateResourceLimits(
    config: ResourceLimitConfig,
    onCpusetError: (value: string) => Error
  ): ResourceLimits {
    const memory = positive(config.memory) ? config.memory * 1024 * 1024 : undefined;
    const cpuUsage = positive(config.cpuUsage) ? config.cpuUsage : undefined;
    const cpusetCpus = (() => {
      if (!config.cpusetCpus) return undefined;
      for (const part of String(config.cpusetCpus).split(",")) {
        if (!part.trim() || !Number.isInteger(Number(part))) throw onCpusetError(part);
      }
      return config.cpusetCpus;
    })();
    const swappinessValid =
      memory &&
      typeof config.memorySwappiness === "number" &&
      config.memorySwappiness >= 0 &&
      config.memorySwappiness <= 100;
    return {
      memory,
      memorySwap:
        memory && typeof config.memorySwap === "number" ? memory + config.memorySwap * 1024 * 1024 : undefined,
      memorySwappiness: swappinessValid ? config.memorySwappiness : undefined,
      cpuQuota: cpuUsage !== undefined ? cpuUsage * 10000 : undefined,
      cpuPeriod: cpuUsage !== undefined ? 1000000 : undefined,
      cpusetCpus,
    };
  }

  function collectEnvironment(values: unknown[]): { values: Map<string, string>; passthrough: string[] } {
    const mapped = new Map<string, string>();
    const passthrough: string[] = [];
    for (const item of values) {
      if (typeof item !== "string") continue;
      const index = item.indexOf("=");
      if (index <= 0) passthrough.push(item);
      else mapped.set(item.slice(0, index), item.slice(index + 1));
    }
    return { values: mapped, passthrough };
  }

  function addProxyEnvironment(
    target: Map<string, string>,
    url: string,
    noProxy?: string,
    credentials?: { username?: unknown; password?: unknown }
  ): void {
    const credentialFree = assertCredentialFreeTenantProxy({ url });
    const parsed = new URL(credentialFree);
    if (credentials) {
      parsed.username = String(credentials.username ?? "");
      parsed.password = String(credentials.password ?? "");
    }
    const proxyUrl = parsed.toString();
    for (const key of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) {
      target.set(key, proxyUrl);
    }
    if (noProxy) {
      target.set("NO_PROXY", noProxy);
      target.set("no_proxy", noProxy);
    }
  }

  function serializeEnvironment(values: Map<string, string>, extra: string[]): string[] {
    return [...values, ...extra.map((item): [string, string | undefined] => [item, undefined])].map(([key, value]) =>
      value === undefined ? key : key + "=" + value
    );
  }

  __fly_exp_0 = TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE;
  __fly_exp_1 = assertTenantProxyCredentialsAbsent;
  __fly_exp_2 = assertCredentialFreeTenantProxy;
  __fly_exp_3 = compilePortPlan;
  __fly_exp_4 = compileVolumePlan;
  __fly_exp_5 = calculateResourceLimits;
  __fly_exp_6 = collectEnvironment;
  __fly_exp_7 = addProxyEnvironment;
  __fly_exp_8 = serializeEnvironment;
  __fly_exp_9 = LOCAL_CONTAINER_HEALTHCHECK;
  __fly_exp_10 = (): ContainerHealthcheck => ({
    ...LOCAL_CONTAINER_HEALTHCHECK,
    Test: [...LOCAL_CONTAINER_HEALTHCHECK.Test],
  });
}
const __fly_api = {
  TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE: __fly_exp_0,
  assertTenantProxyCredentialsAbsent: __fly_exp_1,
  assertCredentialFreeTenantProxy: __fly_exp_2,
  compilePortPlan: __fly_exp_3,
  compileVolumePlan: __fly_exp_4,
  calculateResourceLimits: __fly_exp_5,
  collectEnvironment: __fly_exp_6,
  addProxyEnvironment: __fly_exp_7,
  serializeEnvironment: __fly_exp_8,
  LOCAL_CONTAINER_HEALTHCHECK: __fly_exp_9,
  getMcsManagerHealthcheck: __fly_exp_10,
};
export default __fly_api;
