/**
 * 覆盖率补充测试：代理池服务（proxies/docker-proxy-service）。
 *
 * 通过 dist/ts 运行时加载真实模块；代理提供商 HTTP 请求用 axios 模块导出方法替身，
 * 代理可用性检测通过模块自带的 setProxyValidatorForTests 注入，全程离线、无真实网络/进程。
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createRequire } from "node:module";
import axiosModule from "axios";
import * as path from "node:path";
import type {
  ProxyRecord,
  ProxyServiceConfig,
  ProxyServiceStats,
  ProxySourceType,
  ProxyTaskRecord,
} from "@flymanager/contracts/types";
import type { ProxyId } from "@flymanager/contracts/brand-types";
import type { ProxyValidationResult } from "@flymanager/contracts/error-codes";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface ProxyValidationRequest {
  proxyId?: string;
  server: string;
  protocol: string;
  username: string;
  password: string;
  testUrl: string;
  timeoutMs: number;
}
type ProxyValidator = (request: ProxyValidationRequest) => Promise<ProxyValidationResult>;

interface StatusRecord {
  proxyId: string;
  fetchedAt: number;
  expiresAt: number | undefined;
  lastSuccessAt: number | undefined;
  lastCheckedAt: number | undefined;
  consecutiveFailures: number;
  status: string;
  assignedInstances: string[];
  lastError: string | undefined;
}
interface ServiceStatus extends ProxyServiceStats {
  records: StatusRecord[];
}
interface ConnectOptions {
  url: string;
  protocol: string;
  noProxy: string;
  credentials?: { username: string; password: string };
}
interface CustomProxyLike {
  server?: string | undefined;
  protocol?: string | undefined;
  username?: string | undefined;
  password?: string | undefined;
}
interface ConsumerInstance {
  instanceUuid: string;
  config: {
    proxy?: { policy?: string; customProxy?: CustomProxyLike; noProxy?: string };
    docker?: { image?: string };
  };
  once(event: string, listener: () => void): void;
}
interface TestInstance extends ConsumerInstance {
  exitListeners: Array<() => void>;
}

interface ProxyService {
  pool: ProxyRecord[];
  assigned: Map<string, ProxyRecord>;
  timers: ReturnType<typeof setInterval>[];
  status: ServiceStatus;
  queryCache: { lastUpdate: number; tasks: ProxyTaskRecord[] };
  poolFetchPromise: Promise<void> | null;
  init(): void;
  rebuild(): void;
  currentMode(): string;
  configuredPoolState(): string;
  configuredRefreshFailureMessage(): string;
  assertProviderHealthyForAllocation(): void;
  ensurePool(forceRefresh?: boolean): Promise<void>;
  fetchProxies(sourceType: ProxySourceType, requestCount?: number): Promise<void>;
  validateRecords(recordList: ProxyRecord[], validationMode: ProxySourceType): Promise<ProxyRecord[]>;
  validateRecord(poolRecord: ProxyRecord, recordMode: ProxySourceType): Promise<ProxyValidationResult>;
  refreshStatus(): void;
  recordFailure(failureKey: string | object, lastError?: string): void;
  updateStatusCounters(): void;
  cleanupExpired(): void;
  isExpired(expiringRecord: ProxyRecord, nowMs?: number): boolean;
  isAvailable(candidateRecord: ProxyRecord): boolean;
  quarantineAvailableRecords(lastError: string): void;
  resolveForInstance(instance: ConsumerInstance): Promise<ConnectOptions | null>;
  buildProxyResponse(proxyRecord: ProxyRecord, instanceInfo: ConsumerInstance): ConnectOptions;
  buildNoProxy(noProxyList: string): string;
  resolvePolicy(policyInstance: ConsumerInstance, defaultPolicy: string): string;
  releaseInstance(instanceUuid: string): void;
  releaseRecords(releasedRecords: ProxyRecord[]): Promise<void>;
  releaseAll(): Promise<void>;
  releaseByIps(ipsToRelease: string[]): Promise<void>;
  clearTimers(): void;
  getStatus(): ServiceStatus;
  queryTasks(forceQuery?: boolean): Promise<ProxyTaskRecord[]>;
}

interface ProxyServiceModule {
  DockerProxyService: new (globalConfiguration: unknown, httpClient: unknown) => ProxyService;
  setProxyValidatorForTests(validator?: ProxyValidator): void;
  TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE: string;
  MAX_PROXY_POOL_RECORDS: number;
  MAX_PROXY_QUERY_TASKS: number;
  MAX_PROXY_IPS_PER_TASK: number;
  MAX_PROXY_API_RESPONSE_BYTES: number;
}
interface GlobalConfigModule {
  createGlobalConfiguration(): { config: { proxyService: ProxyServiceConfig } };
}
interface AxiosModule {
  get(url: string, config?: Record<string, unknown>): Promise<unknown>;
}

const proxyModule = api<ProxyServiceModule>("proxies/docker-proxy-service");
const configModule = api<GlobalConfigModule>("platform/global-config");
const globalConfiguration = configModule.createGlobalConfiguration();
const httpClient = api<{ createHttpClient(): unknown }>("platform/http-client").createHttpClient();
const defaultProxyConfig = structuredClone(globalConfiguration.config.proxyService);

const ENV_KEYS = ["NO_PROXY", "no_proxy", "FLYMANAGER_PROXY_VALIDATION_URL"] as const;
const originalEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};
for (const key of ENV_KEYS) {
  const value = process.env[key];
  if (value !== undefined) originalEnv[key] = value;
}

let validatorResult: ProxyValidationResult = { ok: true };
const validatorRequests: ProxyValidationRequest[] = [];
const injectedValidator: ProxyValidator = (request) => {
  validatorRequests.push(request);
  return Promise.resolve(validatorResult);
};

const services: ProxyService[] = [];
function makeService(): ProxyService {
  const service = new proxyModule.DockerProxyService(globalConfiguration, httpClient);
  services.push(service);
  return service;
}
function proxyConfig(): ProxyServiceConfig {
  return globalConfiguration.config.proxyService;
}
function resetProxyConfig(): void {
  globalConfiguration.config.proxyService = structuredClone(defaultProxyConfig);
}

let recordSeq = 0;
function makeRecord(overrides: Partial<ProxyRecord> = {}): ProxyRecord {
  recordSeq += 1;
  const now = Date.now();
  return {
    id: ("rec-" + recordSeq) as ProxyId,
    server: "10.0.0.1:8080",
    fetchedAt: now,
    assignedInstances: [],
    consecutiveFailures: 0,
    status: "available",
    createdAt: now,
    ...overrides,
  };
}
function makeInstance(uuid: string, config: ConsumerInstance["config"] = {}): TestInstance {
  const exitListeners: Array<() => void> = [];
  return {
    instanceUuid: uuid,
    config,
    exitListeners,
    once(event, listener) {
      if (event === "exit") {
        exitListeners.push(listener);
      }
    },
  };
}
function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolveFn: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    resolveFn = resolve;
  });
  return { promise, resolve: resolveFn };
}
function flushAsync(): Promise<void> {
  return new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}
function providerResponse(ips: unknown[], taskId?: unknown): unknown {
  return {
    data: {
      code: "SUCCESS",
      info: "",
      message: "",
      data: {
        ips,
        task_id: taskId,
      },
    },
  };
}

let axiosGet!: MockInstance<AxiosModule["get"]>;

beforeEach(() => {
  resetProxyConfig();
  validatorResult = { ok: true };
  validatorRequests.length = 0;
  proxyModule.setProxyValidatorForTests(injectedValidator);
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
  axiosGet = vi.spyOn(axiosModule, "get").mockRejectedValue(new Error("unexpected axios request"));
});

afterEach(() => {
  for (const service of services.splice(0, services.length)) {
    service.clearTimers();
  }
  proxyModule.setProxyValidatorForTests(undefined);
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("覆盖率补充：docker-proxy-service 基础与状态", () => {
  it("导出常量与构造默认状态", () => {
    expect(proxyModule.MAX_PROXY_POOL_RECORDS).toBe(200);
    expect(proxyModule.MAX_PROXY_QUERY_TASKS).toBe(200);
    expect(proxyModule.MAX_PROXY_IPS_PER_TASK).toBe(200);
    expect(proxyModule.MAX_PROXY_API_RESPONSE_BYTES).toBe(1048576);
    expect(proxyModule.TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE.length).toBeGreaterThan(0);
    const service = makeService();
    expect(service.pool).toEqual([]);
    expect(service.assigned.size).toBe(0);
    expect(service.timers).toEqual([]);
    expect(service.status.mode).toBe("disabled");
    expect(service.status.poolState).toBe("ok");
    expect(service.status.failures).toBe(0);
    expect(service.status.records).toEqual([]);
    expect(service.queryCache).toEqual({ lastUpdate: 0, tasks: [] });
    expect(service.poolFetchPromise).toBeNull();

    service.init();
    expect(service.status.mode).toBe("disabled");
    expect(service.timers).toEqual([]);
  });

  it("resolvePolicy 继承/显式策略与 buildNoProxy 归一化", () => {
    const service = makeService();
    const inherit = makeInstance("a", {});
    expect(service.resolvePolicy(inherit, "enabled")).toBe("enabled");
    expect(service.resolvePolicy(inherit, "disabled")).toBe("disabled");
    expect(service.resolvePolicy(makeInstance("b", { proxy: { policy: "enabled" } }), "disabled")).toBe("enabled");
    expect(service.resolvePolicy(makeInstance("c", { proxy: { policy: "custom" } }), "disabled")).toBe("custom");

    expect(service.buildNoProxy("")).toBe("127.0.0.1,localhost");
    expect(service.buildNoProxy("  a.com , ,127.0.0.1, b.com ,a.com ")).toBe("127.0.0.1,localhost,a.com,b.com");
    const longHost = "x".repeat(300);
    expect(service.buildNoProxy(longHost)).toContain("x".repeat(256));
    expect(
      service.buildNoProxy(Array.from({ length: 300 }, (_, i) => "h" + i).join(",")).split(",").length
    ).toBeLessThan(260);
  });

  it("isExpired / isAvailable 覆盖 deadline、expiresAt 与分配状态", () => {
    const service = makeService();
    const now = 1_000_000;
    expect(service.isExpired(makeRecord({ deadline: now - 1 }), now)).toBe(true);
    expect(service.isExpired(makeRecord({ deadline: now + 1 }), now)).toBe(false);
    expect(service.isExpired(makeRecord({ deadline: 0 }), now)).toBe(false);
    expect(service.isExpired(makeRecord({ expiresAt: now - 1 }), now)).toBe(true);
    expect(service.isExpired(makeRecord({ expiresAt: now + 1 }), now)).toBe(false);
    expect(service.isExpired(makeRecord({ expiresAt: 0 }), now)).toBe(false);
    expect(service.isExpired(makeRecord({}), now)).toBe(false);

    expect(service.isAvailable(makeRecord())).toBe(true);
    expect(service.isAvailable(makeRecord({ assignedTo: "i" }))).toBe(false);
    expect(service.isAvailable(makeRecord({ status: "failed" }))).toBe(false);
    expect(service.isAvailable(makeRecord({ deadline: Date.now() - 1000 }))).toBe(false);
  });

  it("recordFailure 对象去重、字符串键与首次失败时间", () => {
    const service = makeService();
    const error = new Error("boom");
    service.recordFailure(error, "first");
    expect(service.status.failures).toBe(1);
    expect(service.status.lastError).toBe("first");
    expect(service.status.lastFailure?.message).toBe("first");
    const firstFailureAt = service.status.firstFailureAt;
    expect(typeof firstFailureAt).toBe("number");

    service.recordFailure(error, "second");
    expect(service.status.failures).toBe(1);

    service.recordFailure("string-key");
    expect(service.status.failures).toBe(2);
    expect(service.status.lastError).toBe("Proxy configuration failed");
    expect(service.status.firstFailureAt).toBe(firstFailureAt);
    expect(service.status.lastFailure?.consecutiveFailures).toBe(2);
  });

  it("updateStatusCounters / refreshStatus 覆盖池、过期、隧道与刷新失败", () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "disabled";
    const assignedRecord = makeRecord({ assignedTo: "i1", lastSuccessAt: 5, lastCheckedAt: 6 });
    const statusAssigned = makeRecord({ status: "assigned" });
    const available = makeRecord({ deadline: Date.now() + 60_000, expiresAt: 0, lastSuccessAt: 7 });
    const expired = makeRecord({ deadline: Date.now() - 1000, proxyIp: "1.2.3.4", lastError: "old" });
    service.pool = [assignedRecord, statusAssigned, available, expired];
    service.refreshStatus();
    expect(service.status.assigned).toBe(2);
    expect(service.status.available).toBe(1);
    expect(service.status.total).toBe(4);
    expect(service.status.mode).toBe("disabled");
    expect(service.status.poolState).toBe("ok");
    expect(service.status.records.length).toBe(4);
    const expiredStatus = service.status.records.find((item) => item.proxyId === expired.id);
    expect(expiredStatus?.status).toBe("expired");
    const availableStatus = service.status.records.find((item) => item.proxyId === available.id);
    expect(availableStatus?.expiresAt).toBe(available.deadline);
    expect(availableStatus?.lastSuccessAt).toBe(7);

    ps.stats.poolState = "paused";
    ps.stats.lastError = " provider down ";
    service.refreshStatus();
    expect(service.status.poolState).toBe("paused");
    expect(service.status.available).toBe(0);
    expect(service.status.lastError).toBe("provider down");

    ps.stats.poolState = "ok";
    ps.stats.lastError = undefined;
    ps.mode = "tunnel";
    ps.tunnel.server = "127.0.0.1:9";
    service.status.lastError = "外部代理连接失败：x";
    service.pool = [makeRecord()];
    service.refreshStatus();
    expect(service.status.total).toBe(1);
    expect(service.status.available).toBe(0);

    service.status.lastError = "other error";
    service.refreshStatus();
    expect(service.status.available).toBe(1);

    service.status.lastError = undefined;
    service.refreshStatus();
    expect(service.status.available).toBe(1);

    ps.tunnel.server = "   ";
    service.status.lastError = "外部代理连接失败：x";
    service.refreshStatus();
    expect(service.status.total).toBe(1);
    expect(service.status.available).toBe(1);
  });

  it("configuredPoolState / currentMode 可选配置与回退", () => {
    const service = makeService();
    const ps = proxyConfig();
    expect(service.currentMode()).toBe("disabled");
    ps.mode = "pool";
    expect(service.currentMode()).toBe("pool");
    ps.mode = "" as unknown as typeof ps.mode;
    expect(service.currentMode()).toBe("disabled");

    ps.mode = "tunnel";
    ps.stats.poolState = "refresh_failed";
    expect(service.configuredPoolState()).toBe("ok");

    ps.mode = "pool";
    ps.stats.poolState = "refresh_failed";
    expect(service.configuredPoolState()).toBe("refresh_failed");
    ps.stats.poolState = "paused";
    expect(service.configuredPoolState()).toBe("paused");
    ps.stats.poolState = "weird" as unknown as typeof ps.stats.poolState;
    expect(service.configuredPoolState()).toBe("ok");

    const savedStats = ps.stats;
    delete (ps as unknown as { stats?: ProxyServiceStats }).stats;
    service.status.poolState = "paused";
    expect(service.configuredPoolState()).toBe("paused");
    service.status.poolState = "" as unknown as typeof service.status.poolState;
    expect(service.configuredPoolState()).toBe("ok");
    ps.stats = savedStats;

    const savedProxyService = globalConfiguration.config.proxyService;
    delete (globalConfiguration.config as unknown as { proxyService?: ProxyServiceConfig }).proxyService;
    expect(service.currentMode()).toBe("disabled");
    globalConfiguration.config.proxyService = savedProxyService;
  });

  it("configuredRefreshFailureMessage 逐级回退", () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.stats.lastError = "  provider down  ";
    expect(service.configuredRefreshFailureMessage()).toBe("provider down");
    ps.stats.lastError = "";
    ps.stats.lastFailure = {
      failedAt: 1,
      firstFailedAt: undefined,
      consecutiveFailures: 2,
      message: " last failure ",
    };
    expect(service.configuredRefreshFailureMessage()).toBe("last failure");
    ps.stats.lastError = "   ";
    ps.stats.lastFailure = undefined;
    expect(service.configuredRefreshFailureMessage()).toBe("代理池刷新失败");
    ps.stats.lastError = undefined;
    ps.stats.lastFailure = { failedAt: 1, firstFailedAt: 2, consecutiveFailures: 1, message: "  " };
    expect(service.configuredRefreshFailureMessage()).toBe("代理池刷新失败");
    const savedStats = ps.stats;
    delete (ps as unknown as { stats?: ProxyServiceStats }).stats;
    expect(service.configuredRefreshFailureMessage()).toBe("代理池刷新失败");
    ps.stats = savedStats;
  });

  it("assertProviderHealthyForAllocation 校验失败抛错、隧道跳过", () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.stats.poolState = "ok";
    expect(() => service.assertProviderHealthyForAllocation()).not.toThrow();

    ps.stats.poolState = "paused";
    ps.stats.lastError = "pool down";
    expect(() => service.assertProviderHealthyForAllocation()).toThrow("代理池刷新失败：pool down");
    expect(service.status.lastError).toBe("pool down");
    expect(service.status.poolState).toBe("paused");

    ps.mode = "tunnel";
    ps.stats.poolState = "refresh_failed";
    expect(() => service.assertProviderHealthyForAllocation()).not.toThrow();
  });

  it("quarantineAvailableRecords 只隔离未分配且 available 的记录", () => {
    const service = makeService();
    const assigned = makeRecord({ assignedTo: "i" });
    const available = makeRecord();
    const failed = makeRecord({ status: "failed" });
    const quarantined = makeRecord({ status: "quarantined" });
    service.pool = [assigned, available, failed, quarantined];
    service.quarantineAvailableRecords("provider failed");
    expect(available.status).toBe("quarantined");
    expect(available.lastError).toBe("provider failed");
    expect(typeof available.lastCheckedAt).toBe("number");
    expect(assigned.status).toBe("available");
    expect(failed.status).toBe("failed");
    expect(quarantined.status).toBe("quarantined");
  });

  it("rebuild 覆盖 disabled、pool、tunnel 定时器与刷新失败隔离", () => {
    const service = makeService();
    const ps = proxyConfig();

    ps.mode = "disabled";
    const available = makeRecord();
    const assigned = makeRecord({ assignedTo: "i1" });
    service.pool = [available, assigned];
    service.rebuild();
    expect(service.timers).toEqual([]);
    expect(service.status.mode).toBe("disabled");
    expect(available.status).toBe("available");

    ps.mode = "pool";
    ps.pool.refreshIntervalSeconds = 0;
    service.rebuild();
    expect(service.timers.length).toBe(1);
    expect(service.status.mode).toBe("pool");
    ps.pool.refreshIntervalSeconds = 60;
    service.rebuild();
    expect(service.timers.length).toBe(1);
    service.clearTimers();
    expect(service.timers).toEqual([]);

    ps.mode = "tunnel";
    ps.tunnel.minLiveSeconds = 0;
    service.rebuild();
    expect(service.timers.length).toBe(1);
    ps.tunnel.minLiveSeconds = 10;
    service.rebuild();
    expect(service.timers.length).toBe(1);
    service.clearTimers();

    ps.mode = "pool";
    ps.stats.poolState = "refresh_failed";
    ps.stats.lastError = "refresh broke";
    const unassignedAvailable = makeRecord();
    const assignedAvailable = makeRecord({ assignedTo: "i2" });
    const unassignedFailed = makeRecord({ status: "failed" });
    service.pool = [unassignedAvailable, assignedAvailable, unassignedFailed];
    service.rebuild();
    expect(unassignedAvailable.status).toBe("quarantined");
    expect(unassignedAvailable.lastError).toBe("refresh broke");
    expect(assignedAvailable.status).toBe("available");
    expect(unassignedFailed.status).toBe("failed");
    expect(service.status.poolState).toBe("refresh_failed");
    expect(service.status.lastError).toBe("refresh broke");
  });

  it("cleanupExpired 清理过期记录、解除分配并刷新状态", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "disabled";
    const expired = makeRecord({ assignedTo: "i1", deadline: Date.now() - 1000 });
    const fresh = makeRecord();
    service.pool = [expired, fresh];
    service.assigned.set("i1", expired);
    service.cleanupExpired();
    expect(service.pool.map((item) => item.id)).toEqual([fresh.id]);
    expect(service.assigned.size).toBe(0);
    expect(expired.status).toBe("expired");

    service.pool = [fresh];
    service.cleanupExpired();
    expect(service.pool.length).toBe(1);
    await flushAsync();
  });

  it("releaseInstance 释放、过期与未分配场景", () => {
    const service = makeService();
    service.releaseInstance("missing");
    expect(service.assigned.size).toBe(0);

    const active = makeRecord({ assignedTo: "i1", assignedInstances: ["i1", "other"] });
    service.assigned.set("i1", active);
    service.pool = [active];
    service.releaseInstance("i1");
    expect(service.assigned.size).toBe(0);
    expect(active.assignedTo).toBeUndefined();
    expect(active.status).toBe("available");
    expect(active.assignedInstances).toEqual(["other"]);
    expect(typeof active.lastUsedAt).toBe("number");

    const expired = makeRecord({ assignedTo: "i2", assignedInstances: ["i2"], deadline: Date.now() - 1000 });
    service.assigned.set("i2", expired);
    service.releaseInstance("i2");
    expect(expired.status).toBe("expired");
    expect(expired.assignedTo).toBeUndefined();
  });
});

describe("覆盖率补充：docker-proxy-service 响应构建", () => {
  it("buildProxyResponse 池模式、noProxy 合并与凭据分支", () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.protocol = undefined;
    ps.pool.provider.key = "";
    process.env.NO_PROXY = "env-proxy:1";
    process.env.no_proxy = "lower-proxy:1";
    const record = makeRecord({ server: "10.0.0.2:3128" });
    const instance = makeInstance("i1", { proxy: { noProxy: "custom:1,localhost" } });
    const options = service.buildProxyResponse(record, instance);
    expect(options.url).toBe("http://10.0.0.2:3128/");
    expect(options.protocol).toBe("http");
    expect(options.noProxy).toBe("127.0.0.1,localhost,custom:1,env-proxy:1,lower-proxy:1");
    expect(options.credentials).toBeUndefined();

    ps.pool.provider.protocol = "socks5";
    const socksOptions = service.buildProxyResponse(record, instance);
    expect(socksOptions.url).toBe("socks5://10.0.0.2:3128");
    expect(socksOptions.protocol).toBe("socks5");

    ps.pool.provider.key = "provider-key";
    expect(() => service.buildProxyResponse(record, instance)).toThrow(
      proxyModule.TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE
    );
  });

  it("buildProxyResponse 隧道模式与协议回退", () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "tunnel";
    ps.pool.provider.protocol = "socks4";
    ps.tunnel.protocol = undefined;
    ps.tunnel.key = "";
    ps.tunnel.password = "";
    const record = makeRecord({ server: "10.0.0.3:1080" });
    const instance = makeInstance("i1", {});
    const fallback = service.buildProxyResponse(record, instance);
    expect(fallback.url).toBe("socks4://10.0.0.3:1080");
    expect(fallback.credentials).toBeUndefined();

    ps.tunnel.protocol = "https";
    ps.tunnel.key = "tunnel-key";
    ps.tunnel.password = "tunnel-password";
    const tunnelOptions = service.buildProxyResponse(record, instance);
    expect(tunnelOptions.url).toBe("https://10.0.0.3:1080/");
    expect(tunnelOptions.credentials).toEqual({ username: "tunnel-key", password: "tunnel-password" });

    ps.tunnel.key = "only-key";
    ps.tunnel.password = "";
    const keyOnly = service.buildProxyResponse(record, instance);
    expect(keyOnly.credentials).toEqual({ username: "only-key", password: "" });
  });

  it("buildProxyResponse 自定义代理（含协议、无协议、凭据与内嵌凭据）", () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.protocol = "http";
    ps.pool.provider.key = "";

    const withScheme = service.buildProxyResponse(
      makeRecord(),
      makeInstance("i1", {
        proxy: { customProxy: { server: "https://custom:8443", protocol: "socks5", username: "u", password: "p" } },
      })
    );
    expect(withScheme.url).toBe("https://custom:8443/");
    expect(withScheme.protocol).toBe("socks5");
    expect(withScheme.credentials).toEqual({ username: "u", password: "p" });

    const noScheme = service.buildProxyResponse(
      makeRecord(),
      makeInstance("i2", {
        proxy: { customProxy: { server: "custom:8443", protocol: undefined, username: "", password: "" } },
      })
    );
    expect(noScheme.url).toBe("http://custom:8443/");
    expect(noScheme.protocol).toBe("http");
    expect(noScheme.credentials).toBeUndefined();

    const passwordOnly = service.buildProxyResponse(
      makeRecord(),
      makeInstance("i3", {
        proxy: { customProxy: { server: "custom:8443", protocol: "socks5", username: "", password: "p" } },
      })
    );
    expect(passwordOnly.credentials).toEqual({ username: "", password: "p" });

    expect(() =>
      service.buildProxyResponse(
        makeRecord(),
        makeInstance("i4", {
          proxy: {
            customProxy: { server: "http://user:pass@custom:8443", protocol: "http", username: "", password: "" },
          },
        })
      )
    ).toThrow(proxyModule.TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE);

    expect(() =>
      service.buildProxyResponse(
        makeRecord(),
        makeInstance("i5", {
          proxy: { customProxy: { server: "not a url", protocol: "http", username: "", password: "" } },
        })
      )
    ).toThrow("Tenant proxy URL is invalid");
  });
});

describe("覆盖率补充：docker-proxy-service 供应商抓取", () => {
  it("fetchProxies 归一化 IP 字段并写入池", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-1";
    ps.pool.provider.area = "gz";
    ps.pool.provider.isp = 3;
    const deadline = "2035-01-01T00:00:00.000Z";
    axiosGet.mockResolvedValue(
      providerResponse(
        [
          { server: " 1.1.1.1:8080 ", proxy_ip: "1.1.1.1", deadline },
          { server: "2.2.2.2:8080", proxy_ip: "", deadline: "not-a-date" },
          { server: "3.3.3.3:8080" },
          { server: "4.4.4.4:8080", deadline: 0 },
          { server: "" },
          { server: "   " },
          { proxy_ip: "no-server" },
          null,
        ],
        " task-1 "
      )
    );
    await service.fetchProxies("pool", 5);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    const url = axiosGet.mock.calls[0]?.[0];
    expect(url).toContain("key=key-1");
    expect(url).toContain("area=gz");
    expect(url).toContain("isp=3");
    expect(url).toContain("num=5");
    expect(service.pool.length).toBe(4);

    const first = service.pool.find((item) => item.server === "1.1.1.1:8080")!;
    expect(first.proxyIp).toBe("1.1.1.1");
    expect(first.deadline).toBe(Date.parse(deadline));
    expect(first.expiresAt).toBe(Date.parse(deadline));
    expect(first.taskId).toBe("task-1");
    expect(first.status).toBe("available");
    expect(first.assignedInstances).toEqual([]);
    expect(first.id).toBe("1.1.1.1:8080_" + first.fetchedAt);

    const second = service.pool.find((item) => item.server === "2.2.2.2:8080")!;
    expect(second.proxyIp).toBeUndefined();
    expect(second.deadline).toBeUndefined();
    expect(second.expiresAt).toBeUndefined();

    const third = service.pool.find((item) => item.server === "3.3.3.3:8080")!;
    expect(third.deadline).toBeUndefined();

    expect(service.status.mode).toBe("pool");
    expect(service.status.poolState).toBe("ok");
    expect(service.status.lastFetchedAt).toBeTypeOf("number");
    expect(service.status.failures).toBe(0);
    expect(service.status.lastError).toBeUndefined();
    expect(service.status.firstFailureAt).toBeUndefined();
    expect(service.status.lastFailure).toBeUndefined();
  });

  it("fetchProxies 缺省区域/ISP、缺失 task_id 与空响应参数分支", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-2";
    ps.pool.provider.area = "";
    ps.pool.provider.isp = 0;
    axiosGet.mockResolvedValue(providerResponse([{ server: "5.5.5.5:8080" }]));
    await service.fetchProxies("pool", 1);
    const url = axiosGet.mock.calls[0]?.[0] ?? "";
    expect(url).not.toContain("area=");
    expect(url).toContain("isp=0");
    expect(service.pool[0]?.taskId).toBeUndefined();
  });

  it("fetchProxies 校验失败记录与部分可用", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-3";
    proxyModule.setProxyValidatorForTests((request) => {
      if (request.server.startsWith("6.")) {
        return Promise.resolve({ ok: true });
      }
      if (request.server.startsWith("7.")) {
        return Promise.resolve({ ok: false, reason: "bad" });
      }
      return Promise.resolve({ ok: false });
    });
    axiosGet.mockResolvedValue(
      providerResponse([
        { server: "6.6.6.6:8080", proxy_ip: "6.6.6.6" },
        { server: "7.7.7.7:8080" },
        { server: "8.8.8.8:8080", proxy_ip: "8.8.8.8" },
      ])
    );
    await service.fetchProxies("pool", 1);
    expect(service.pool.map((item) => item.server)).toEqual(["6.6.6.6:8080"]);
  });

  it("fetchProxies 错误响应、NaN 请求数与网络异常", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-4";
    const failures: unknown[] = [
      null,
      {},
      { data: { code: "SUCCESS" } },
      { data: { code: "SUCCESS", data: "not-an-object" } },
      { data: { code: "ERR", info: "info-text" } },
      { data: { code: "ERR", info: "", message: "message-text" } },
      { data: { code: "ERR", info: "", message: "" } },
    ];
    for (const failure of failures) {
      axiosGet.mockResolvedValue(failure);
      await expect(service.fetchProxies("pool", 1)).rejects.toThrow("Proxy provider request failed");
      expect(service.status.lastError).toBe("Proxy provider request failed");
    }
    expect(service.status.failures).toBe(failures.length);
    axiosGet.mockRejectedValue(new Error("network down"));
    await expect(service.fetchProxies("pool", 1)).rejects.toThrow("Proxy provider request failed");
    await flushAsync();
  });

  it("fetchProxies 无 IP、全部校验失败、provider key 缺失", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-5";
    axiosGet.mockResolvedValue({ data: { code: "SUCCESS", data: { ips: [] } } });
    await expect(service.fetchProxies("pool", 1)).rejects.toThrow("Proxy provider request failed");

    axiosGet.mockResolvedValue(providerResponse([{ server: "9.9.9.9:8080" }]));
    validatorResult = { ok: false };
    await expect(service.fetchProxies("pool", 1)).rejects.toThrow("Proxy provider request failed");

    ps.pool.provider.key = "";
    await expect(service.fetchProxies("pool", 1)).rejects.toThrow("Proxy provider key is empty");
    ps.mode = "tunnel";
    ps.tunnel.key = "";
    await expect(service.fetchProxies("tunnel", 1)).rejects.toThrow("Proxy provider key is empty");
    await flushAsync();
  });

  it("fetchProxies 池满时直接返回 / 请求数 NaN 回退", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-6";
    service.pool = Array.from({ length: proxyModule.MAX_PROXY_POOL_RECORDS }, () => makeRecord());
    await service.fetchProxies("pool", 10);
    expect(axiosGet).not.toHaveBeenCalled();

    service.pool = [];
    axiosGet.mockResolvedValue(providerResponse([{ server: "1.1.1.1:8080" }]));
    await service.fetchProxies("pool", Number.NaN);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    const url = axiosGet.mock.calls[0]?.[0] ?? "";
    expect(url).toContain("num=1");
  });

  it("fetchProxies 池容量溢出一律释放", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-7";
    service.pool = Array.from({ length: proxyModule.MAX_PROXY_POOL_RECORDS - 1 }, () => makeRecord());
    axiosGet.mockImplementation((url) =>
      Promise.resolve(
        url.includes("/delete")
          ? { data: {} }
          : providerResponse([{ server: "1.1.1.1:8080" }, { server: "2.2.2.2:8080" }])
      )
    );
    await service.fetchProxies("pool", 1);
    await flushAsync();
    expect(service.pool.length).toBe(proxyModule.MAX_PROXY_POOL_RECORDS);
    expect(axiosGet).toHaveBeenCalledTimes(2);
    expect(axiosGet.mock.calls[1]?.[0]).toContain("/delete");
  });

  it("fetchProxies 隧道模式只保留一条并释放其余", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "tunnel";
    ps.tunnel.key = "tunnel-key";
    axiosGet.mockImplementation((url) =>
      Promise.resolve(
        url.includes("/delete")
          ? { data: {} }
          : providerResponse([{ server: "1.1.1.1:8080" }, { server: "2.2.2.2:8080" }])
      )
    );
    await service.fetchProxies("tunnel", 1);
    await flushAsync();
    expect(service.pool.map((item) => item.server)).toEqual(["1.1.1.1:8080"]);
    expect(axiosGet).toHaveBeenCalledTimes(2);
    expect(axiosGet.mock.calls[1]?.[0]).toContain("/delete");
  });

  it("ensurePool 模式/provider/缓存早退与成功抓取", async () => {
    const service = makeService();
    const ps = proxyConfig();

    ps.mode = "disabled";
    await service.ensurePool(true);
    expect(axiosGet).not.toHaveBeenCalled();

    ps.mode = "pool";
    ps.pool.provider.key = "";
    await service.ensurePool(true);
    expect(axiosGet).not.toHaveBeenCalled();

    ps.pool.provider.key = "key-8";
    ps.pool.minAvailable = 1;
    ps.pool.targetSize = 1;
    ps.pool.fetchBatch = 1;
    service.pool = [makeRecord()];
    await service.ensurePool();
    expect(axiosGet).not.toHaveBeenCalled();

    service.pool = Array.from({ length: proxyModule.MAX_PROXY_POOL_RECORDS }, () => makeRecord());
    await service.ensurePool(true);
    expect(axiosGet).not.toHaveBeenCalled();

    service.pool = [];
    axiosGet.mockResolvedValue(providerResponse([{ server: "1.1.1.1:8080" }]));
    await service.ensurePool();
    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(service.pool.length).toBe(1);
    expect(service.poolFetchPromise).toBeNull();
  });

  it("ensurePool 并发去重与非法配置回退默认值", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-9";
    ps.pool.minAvailable = 1;
    ps.pool.targetSize = 1;
    ps.pool.fetchBatch = 1;
    const gate = deferred<unknown>();
    axiosGet.mockImplementation(() => gate.promise);
    const first = service.ensurePool(true);
    const second = service.ensurePool(true);
    gate.resolve(providerResponse([{ server: "1.1.1.1:8080" }]));
    await Promise.all([first, second]);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(service.pool.length).toBe(1);

    const service2 = makeService();
    service2.pool = [];
    ps.pool.minAvailable = Number.NaN;
    ps.pool.targetSize = Number.NaN;
    ps.pool.fetchBatch = Number.NaN;
    axiosGet.mockResolvedValue(providerResponse([{ server: "2.2.2.2:8080" }]));
    await service2.ensurePool(true);
    expect(axiosGet).toHaveBeenCalledTimes(2);
    const url = axiosGet.mock.calls[1]?.[0] ?? "";
    expect(url).toContain("num=10");
  });

  it("validateRecord 覆盖协议、凭据、环境变量与成功/失败结果", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "pool-key";
    ps.pool.provider.protocol = undefined;
    ps.mode = "pool";
    const record = makeRecord({ status: "failed", consecutiveFailures: 3, lastError: "old" });
    const result = await service.validateRecord(record, "pool");
    expect(result.ok).toBe(true);
    expect(record.status).toBe("available");
    expect(record.consecutiveFailures).toBe(0);
    expect(record.lastError).toBeUndefined();
    expect(record.lastCheckedAt).toBeTypeOf("number");
    expect(record.lastSuccessAt).toBe(record.lastCheckedAt);
    const request = validatorRequests[0]!;
    expect(request.protocol).toBe("http");
    expect(request.username).toBe("pool-key");
    expect(request.password).toBe("");
    expect(request.testUrl).toBe("https://sw.glax.top/api/fangtian.php");
    expect(request.timeoutMs).toBe(8000);

    ps.pool.provider.protocol = "socks5";
    process.env.FLYMANAGER_PROXY_VALIDATION_URL = "https://validation.example/test";
    await service.validateRecord(makeRecord(), "pool");
    expect(validatorRequests[1]?.protocol).toBe("socks5");
    expect(validatorRequests[1]?.testUrl).toBe("https://validation.example/test");

    ps.mode = "tunnel";
    ps.tunnel.protocol = "https";
    ps.tunnel.key = "tunnel-key";
    ps.tunnel.password = "tunnel-password";
    await service.validateRecord(makeRecord(), "tunnel");
    const tunnelRequest = validatorRequests[2]!;
    expect(tunnelRequest.protocol).toBe("https");
    expect(tunnelRequest.username).toBe("tunnel-key");
    expect(tunnelRequest.password).toBe("tunnel-password");

    ps.tunnel.protocol = undefined;
    ps.mode = "tunnel";
    await service.validateRecord(makeRecord(), "tunnel");
    expect(validatorRequests[3]?.protocol).toBe("socks5");

    ps.pool.provider.protocol = undefined;
    await service.validateRecord(makeRecord(), "tunnel");
    expect(validatorRequests[4]?.protocol).toBe("http");

    validatorResult = { ok: false, reason: "nope" };
    const failedRecord = makeRecord({ status: "available", consecutiveFailures: 2 });
    const failed = await service.validateRecord(failedRecord, "pool");
    expect(failed).toEqual({ ok: false, reason: "nope" });
    expect(failedRecord.status).toBe("available");
    expect(failedRecord.consecutiveFailures).toBe(2);
  });

  it("validateRecords 标记失败项并保留失败原因/代理 IP 分支", async () => {
    const service = makeService();
    const okRecord = makeRecord({ server: "1.1.1.1:8080" });
    const failWithReason = makeRecord({ server: "2.2.2.2:8080", proxyIp: "2.2.2.2" });
    const failDefault = makeRecord({ server: "3.3.3.3:8080" });
    proxyModule.setProxyValidatorForTests((request) => {
      if (request.server.startsWith("1.")) {
        return Promise.resolve({ ok: true });
      }
      if (request.server.startsWith("2.")) {
        return Promise.resolve({ ok: false, reason: "custom-reason" });
      }
      return Promise.resolve({ ok: false });
    });
    const valid = await service.validateRecords([okRecord, failWithReason, failDefault], "pool");
    expect(valid).toEqual([okRecord]);
    expect(failWithReason.status).toBe("failed");
    expect(failWithReason.consecutiveFailures).toBe(1);
    expect(failWithReason.lastError).toBe("custom-reason");
    expect(failDefault.status).toBe("failed");
    expect(failDefault.lastError).toBe("代理可用性检测失败");
  });
});

describe("覆盖率补充：docker-proxy-service 查询与释放", () => {
  it("queryTasks 成功、缓存、强制刷新与各种响应结构", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "pool-key";
    const deadline = "2035-02-02T00:00:00.000Z";
    axiosGet.mockResolvedValue({
      data: {
        code: "SUCCESS",
        data: {
          tasks: [
            {
              task_id: "t1",
              ips: [{ server: "1.1.1.1:1", deadline }, { server: "2.2.2.2:2" }, { server: "" }, { server: "   " }],
            },
            { task_id: "", ips: [{ server: "x:1" }] },
            { task_id: "t2", ips: "not-array" },
            { task_id: "t3" },
          ],
        },
      },
    });
    const first = await service.queryTasks();
    expect(first.length).toBe(3);
    expect(first[0]?.taskId).toBe("t1");
    expect(first[0]?.ips).toEqual(["1.1.1.1:1", "2.2.2.2:2"]);
    expect(first[0]?.deadline).toBe(Date.parse(deadline));
    expect(first[1]?.taskId).toBe("t2");
    expect(first[1]?.ips).toEqual([]);
    expect(first[1]?.deadline).toBeUndefined();
    expect(first[2]?.taskId).toBe("t3");
    expect(first[2]?.ips).toEqual([]);
    expect(service.queryCache.tasks).toEqual(first);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(axiosGet.mock.calls[0]?.[0]).toContain("/query");

    await service.queryTasks();
    expect(axiosGet).toHaveBeenCalledTimes(1);

    service.queryCache.lastUpdate = Date.now() - 20_000;
    await service.queryTasks();
    expect(axiosGet).toHaveBeenCalledTimes(2);

    await service.queryTasks(true);
    expect(axiosGet).toHaveBeenCalledTimes(3);

    const status = service.getStatus();
    expect(status.tasks).toEqual(first);
    expect(status.lastQueryAt).toBe(service.queryCache.lastUpdate);
    const statusTasks = status.tasks;
    if (statusTasks[0]?.ips) {
      statusTasks[0].ips.push("mutated");
    }
  });

  it("queryTasks provider 选择、空结果与非 SUCCESS/异常响应", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "disabled";
    ps.pool.provider.key = "pool-key";
    delete (ps as unknown as { tunnel?: typeof ps.tunnel }).tunnel;
    axiosGet.mockResolvedValue({ data: { code: "SUCCESS", data: { tasks: "not-array" } } });
    expect(await service.queryTasks(true)).toEqual([]);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(axiosGet.mock.calls[0]?.[0]).toContain("key=pool-key");

    ps.tunnel = { ...defaultProxyConfig.tunnel, key: "tunnel-key" };
    ps.mode = "tunnel";
    axiosGet.mockResolvedValue({ data: { code: "SUCCESS", data: { tasks: [{ task_id: "t", ips: [] }] } } });
    const tunnelTasks = await service.queryTasks(true);
    expect(tunnelTasks.length).toBe(1);
    expect(axiosGet.mock.calls[1]?.[0]).toContain("key=tunnel-key");

    ps.mode = "disabled";
    ps.tunnel.key = "";
    delete (ps as unknown as { tunnel?: typeof ps.tunnel }).tunnel;
    delete (ps.pool as unknown as { provider?: typeof ps.pool.provider }).provider;
    expect(await service.queryTasks(true)).toEqual([]);

    ps.tunnel = { ...defaultProxyConfig.tunnel };
    ps.pool.provider = { ...defaultProxyConfig.pool.provider, key: "pool-key" };
    ps.mode = "pool";
    axiosGet.mockResolvedValue({ data: { code: "FAIL", message: "no" } });
    expect((await service.queryTasks(true)).length).toBe(1);
    axiosGet.mockResolvedValue({ data: undefined });
    expect((await service.queryTasks(true)).length).toBe(1);
    axiosGet.mockResolvedValue(null);
    expect((await service.queryTasks(true)).length).toBe(1);

    ps.pool.provider.key = "";
    expect(await service.queryTasks(true)).toEqual([]);
  });

  it("releaseRecords 空列表、缺 key、IP 缺失与请求失败", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "";
    await service.releaseRecords([]);
    expect(axiosGet).not.toHaveBeenCalled();
    await service.releaseRecords([makeRecord()]);
    expect(axiosGet).not.toHaveBeenCalled();

    ps.pool.provider.key = "key-r";
    await service.releaseRecords([makeRecord({ server: "" })]);
    expect(axiosGet).not.toHaveBeenCalled();
    const noServer = makeRecord();
    delete (noServer as unknown as { server?: string }).server;
    await service.releaseRecords([noServer]);
    expect(axiosGet).not.toHaveBeenCalled();

    axiosGet.mockResolvedValue({ data: {} });
    await service.releaseRecords([makeRecord({ server: "1.2.3.4:8080" })]);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    const url = axiosGet.mock.calls[0]?.[0] ?? "";
    expect(url).toContain("/delete");
    expect(url).toContain("ip=1.2.3.4");

    axiosGet.mockRejectedValue(new Error("delete failed"));
    await expect(service.releaseRecords([makeRecord({ server: "1.2.3.4:8080" })])).resolves.toBeUndefined();
  });

  it("releaseRecords 非池模式回退选择隧道或池 provider", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "disabled";
    ps.tunnel.key = "";
    ps.pool.provider.key = "pool-key";
    delete (ps as unknown as { tunnel?: typeof ps.tunnel }).tunnel;
    axiosGet.mockResolvedValue({ data: {} });
    await service.releaseRecords([makeRecord({ server: "1.2.3.4:8080" })]);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    expect(axiosGet.mock.calls[0]?.[0]).toContain("key=pool-key");

    delete (ps.pool as unknown as { provider?: typeof ps.pool.provider }).provider;
    await service.releaseRecords([makeRecord({ server: "1.2.3.4:8080" })]);
    expect(axiosGet).toHaveBeenCalledTimes(1);
  });

  it("releaseByIps 过滤、删除分配与释放", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-r2";
    const matching = makeRecord({ server: "1.2.3.4:8080", assignedTo: "i1", assignedInstances: ["i1"] });
    const matching2 = makeRecord({ server: "1.2.3.4:9090" });
    const other = makeRecord({ server: "5.6.7.8:8080" });
    const noServer = makeRecord();
    delete (noServer as unknown as { server?: string }).server;
    service.pool = [matching, matching2, other, noServer];
    service.assigned.set("i1", matching);
    axiosGet.mockResolvedValue({ data: {} });
    await service.releaseByIps([]);
    expect(axiosGet).not.toHaveBeenCalled();
    await service.releaseByIps([" 1.2.3.4 ", "1.2.3.4"]);
    await flushAsync();
    expect(service.pool.map((item) => item.id)).toEqual([other.id, noServer.id]);
    expect(service.assigned.size).toBe(0);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    const url = axiosGet.mock.calls[0]?.[0] ?? "";
    expect(url).toContain("/delete");
  });

  it("releaseAll 清空池与分配并触发释放", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.pool.provider.key = "key-r3";
    const record = makeRecord({ server: "1.2.3.4:8080", assignedTo: "i1" });
    service.pool = [record];
    service.assigned.set("i1", record);
    axiosGet.mockResolvedValue({ data: {} });
    await service.releaseAll();
    expect(service.pool).toEqual([]);
    expect(service.assigned.size).toBe(0);
    expect(axiosGet).toHaveBeenCalledTimes(1);
    await service.releaseAll();
    expect(axiosGet).toHaveBeenCalledTimes(1);
  });
});

describe("覆盖率补充：docker-proxy-service 实例解析", () => {
  it("resolveForInstance 池模式成功分配与退出释放", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.defaultPolicy = "enabled";
    ps.pool.provider.key = "";
    ps.pool.provider.protocol = undefined;
    const record = makeRecord({ server: "10.0.0.4:3128" });
    service.pool = [record];
    const instance = makeInstance("inst-1", {});
    const options = await service.resolveForInstance(instance);
    expect(options?.url).toBe("http://10.0.0.4:3128/");
    expect(options?.credentials).toBeUndefined();
    expect(record.assignedTo).toBe("inst-1");
    expect(record.status).toBe("assigned");
    expect(record.assignedInstances).toEqual(["inst-1"]);
    expect(service.assigned.get("inst-1")).toBe(record);
    expect(instance.exitListeners.length).toBe(1);
    expect(service.status.assigned).toBe(1);
    instance.exitListeners[0]!();
    expect(record.assignedTo).toBeUndefined();
    expect(record.status).toBe("available");
    expect(service.assigned.size).toBe(0);
  });

  it("resolveForInstance 策略禁用、模式禁用与实例显式策略", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.defaultPolicy = "disabled";
    ps.pool.provider.key = "";
    service.pool = [makeRecord()];
    expect(await service.resolveForInstance(makeInstance("i1", {}))).toBeNull();

    ps.mode = "disabled";
    ps.defaultPolicy = "enabled";
    expect(await service.resolveForInstance(makeInstance("i2", {}))).toBeNull();

    ps.mode = "pool";
    ps.defaultPolicy = "disabled";
    const enabled = await service.resolveForInstance(makeInstance("i3", { proxy: { policy: "enabled" } }));
    expect(enabled).not.toBeNull();
  });

  it("resolveForInstance 自动代理镜像匹配并强制启用", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.defaultPolicy = "inherit";
    ps.pool.provider.key = "";
    const images: unknown[] = [" docker/IMAGE ", "", " ", "other/image", 0, null];
    ps.autoProxyImages = images as string[];
    service.pool = [makeRecord()];
    const withImage = await service.resolveForInstance(makeInstance("i1", { docker: { image: "Docker/Image" } }));
    expect(withImage).not.toBeNull();
    const noImage = await service.resolveForInstance(makeInstance("i2", {}));
    expect(noImage).toBeNull();

    ps.defaultPolicy = "disabled";
    const blockedService = makeService();
    blockedService.pool = [makeRecord()];
    expect(
      await blockedService.resolveForInstance(makeInstance("i3", { docker: { image: "Docker/Image" } }))
    ).toBeNull();
  });

  it("resolveForInstance 自定义代理与已分配上下文", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.defaultPolicy = "enabled";
    ps.pool.provider.key = "";

    const custom = await service.resolveForInstance(
      makeInstance("i1", {
        proxy: {
          customProxy: { server: "custom:3128", protocol: "socks5", username: "u", password: "p" },
          noProxy: "internal:1",
        },
      })
    );
    expect(custom?.url).toBe("socks5://custom:3128");
    expect(custom?.credentials).toEqual({ username: "u", password: "p" });
    expect(custom?.noProxy).toContain("internal:1");

    const assignedRecord = makeRecord({ server: "10.0.0.5:8080", assignedTo: "i2", lastUsedAt: 1 });
    service.assigned.set("i2", assignedRecord);
    const reused = await service.resolveForInstance(makeInstance("i2", {}));
    expect(reused?.url).toBe("http://10.0.0.5:8080/");
    expect(assignedRecord.lastUsedAt).toBeGreaterThan(1);
  });

  it("resolveForInstance 过期/失败/隔离的已分配记录会重新分配", async () => {
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.defaultPolicy = "enabled";
    ps.pool.provider.key = "";
    const variants: ProxyRecord[] = [
      makeRecord({ deadline: Date.now() - 1000 }),
      makeRecord({ status: "failed" }),
      makeRecord({ status: "quarantined" }),
    ];
    for (const variant of variants) {
      const service = makeService();
      service.assigned.set("inst", variant);
      service.pool = [];
      await expect(service.resolveForInstance(makeInstance("inst", {}))).rejects.toThrow("Proxy pool is empty");
      expect(service.status.lastError).toBe("Proxy configuration failed");
    }
  });

  it("resolveForInstance 池为空与刷新失败错误传播", async () => {
    const service = makeService();
    const ps = proxyConfig();
    ps.mode = "pool";
    ps.defaultPolicy = "enabled";
    ps.pool.provider.key = "";
    ps.stats.poolState = "ok";
    await expect(service.resolveForInstance(makeInstance("i1", {}))).rejects.toThrow("Proxy pool is empty");
    expect(service.status.failures).toBe(1);
    expect(service.status.lastError).toBe("Proxy configuration failed");

    ps.stats.poolState = "refresh_failed";
    ps.stats.lastError = "pool down";
    await expect(service.resolveForInstance(makeInstance("i2", {}))).rejects.toThrow("代理池刷新失败：pool down");
    expect(service.status.lastError).toBe("pool down");
    expect(service.status.failures).toBe(2);
  });

  it("resolveForInstance 隧道模式成功、失败、无地址与非 Error 异常", async () => {
    const ps = proxyConfig();
    ps.mode = "tunnel";
    ps.defaultPolicy = "enabled";
    ps.tunnel.server = "127.0.0.1:9";
    ps.tunnel.protocol = "socks5";
    ps.tunnel.key = "tunnel-key";
    ps.tunnel.password = "tunnel-password";

    const okService = makeService();
    const options = await okService.resolveForInstance(makeInstance("i1", {}));
    expect(options?.url).toBe("socks5://127.0.0.1:9");
    expect(options?.credentials).toEqual({ username: "tunnel-key", password: "tunnel-password" });

    validatorResult = { ok: false, reason: "refused" };
    const failService = makeService();
    await expect(failService.resolveForInstance(makeInstance("i2", {}))).rejects.toThrow("外部代理连接失败：refused");
    expect(failService.status.lastError).toContain("外部代理连接失败：refused");
    expect(failService.status.failures).toBeGreaterThan(0);

    validatorResult = { ok: false };
    const noReasonService = makeService();
    await expect(noReasonService.resolveForInstance(makeInstance("i3", {}))).rejects.toThrow(
      "外部代理连接失败：代理可用性检测失败"
    );

    ps.tunnel.server = "";
    const noServerService = makeService();
    await expect(noServerService.resolveForInstance(makeInstance("i4", {}))).rejects.toThrow("未配置长效隧道代理地址");
    expect(noServerService.status.lastError).toBe("Proxy configuration failed");

    ps.tunnel.server = "127.0.0.1:9";
    const rawError: unknown = "raw-provider-error";
    proxyModule.setProxyValidatorForTests(() => Promise.reject(rawError));
    const rawService = makeService();
    await expect(rawService.resolveForInstance(makeInstance("i5", {}))).rejects.toBe(rawError);
    expect(rawService.status.lastError).toBe("Proxy configuration failed");
  });
});
