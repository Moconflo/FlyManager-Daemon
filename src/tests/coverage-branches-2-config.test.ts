/**
 * 覆盖率补充测试：代理服务配置路由（server/proxy-service-config）。
 *
 * 通过 server/router-navigation 的 routerApp 触发真实注册的 info/setting 与 info/overview 处理器，
 * 会话对象为内存替身；配置持久化、i18next、fs-extra 均以模块导出方法替身隔离，不写文件、不联网。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import i18nextModule from "i18next";
import * as path from "node:path";
import type { ProxyServiceStats, RestartProtectionConfig } from "@flymanager/contracts/types";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface ConfigShape {
  language: string;
  uploadSpeedRate: number;
  downloadSpeedRate: number;
  maxDownloadFromUrlFileCount: number;
  allocatablePortRange: number[];
  currentAllocatablePort: number;
  portAssignInterval: number;
  port: number;
  forbiddenDownloadFiles: unknown;
  proxyService: {
    mode: string;
    defaultPolicy: string;
    autoProxyImages: string[];
    tunnel: {
      key: string;
      password: string;
      server: string;
      area: string;
      isp: number;
      protocol: string | undefined;
      minLiveSeconds: number;
      maxRequestsPerMinute: number;
    };
    pool: {
      fetchBatch: number;
      targetSize: number;
      minAvailable: number;
      refreshIntervalSeconds: number;
      provider: { key: string; area: string; isp: number; protocol: string | undefined };
    };
    stats: ProxyServiceStats;
  };
  restartProtectionConfig: RestartProtectionConfig;
  terminalKeywordTriggers: { enabled: boolean; rules: unknown[] };
  restartStopMessage: string;
  adminKey: string;
}
interface GlobalConfigModule {
  MAX_AUTO_PROXY_IMAGES: number;
  createGlobalConfiguration(): { config: ConfigShape; store(): void; load(): void };
}
interface RouterModule {
  createNavigationRuntime(services?: unknown): {
    routerApp: {
      emitRouter(eventName: string, session: unknown, data: unknown): unknown;
    };
  };
}
interface ProxyModule {
  DockerProxyService: new (
    globalConfiguration: unknown,
    httpClient: unknown
  ) => {
    getStatus(): ProxyServiceStats;
    rebuild(): void;
    clearTimers(): void;
  };
}
interface InstanceTasksModule {
  createInstanceTasks(globalConfiguration?: unknown): { getInstances(): Array<{ status(): number }> };
}
interface InstanceBaseModule {
  default: { STATUS_RUNNING: number };
}
interface I18nextModule {
  changeLanguage(language: string): Promise<unknown>;
}
interface FsExtraModule {
  remove(target: string, callback?: () => void): Promise<void>;
}

interface Emitted {
  event: string;
  data: unknown;
}
interface FakeSession {
  uuid: string;
  event: string;
  socket: { id: string; handshake: { address: string }; emit(event: string, data: unknown): void };
}

const instanceTasksModule = api<InstanceTasksModule>("instances/lifecycle/instance-tasks");
const configModule = api<GlobalConfigModule>("platform/global-config");
const globalConfiguration = configModule.createGlobalConfiguration();
const httpClient = api<{ createHttpClient(): unknown }>("platform/http-client").createHttpClient();
const instanceTasksService = instanceTasksModule.createInstanceTasks(globalConfiguration);
const proxyModule = api<ProxyModule>("proxies/docker-proxy-service");
const proxyService = new proxyModule.DockerProxyService(globalConfiguration, httpClient);
const uploadManager = new (api<{
  UploadManager: new (janitor?: boolean) => unknown;
}>("files/upload/upload-manager").UploadManager)(false);
const publicDownloadService = new (api<{
  PublicDownloadService: new () => unknown;
}>("files/download/max-concurrent-public").PublicDownloadService)();
const routerModule = api<RouterModule>("server/router-navigation").createNavigationRuntime({
  instanceTasks: instanceTasksService,
  globalConfiguration,
  proxyService,
  uploadManager,
  publicDownloadService,
});
const fsExtraModule = api<FsExtraModule>("fs-extra");
const instanceBaseModule = api<InstanceBaseModule>("instances/lifecycle/instance-base");

const config = globalConfiguration.config;
const initialConfig = structuredClone({
  language: config.language,
  uploadSpeedRate: config.uploadSpeedRate,
  downloadSpeedRate: config.downloadSpeedRate,
  maxDownloadFromUrlFileCount: config.maxDownloadFromUrlFileCount,
  allocatablePortRange: config.allocatablePortRange,
  currentAllocatablePort: config.currentAllocatablePort,
  portAssignInterval: config.portAssignInterval,
  port: config.port,
  forbiddenDownloadFiles: config.forbiddenDownloadFiles,
  proxyService: config.proxyService,
  restartProtectionConfig: config.restartProtectionConfig,
  terminalKeywordTriggers: config.terminalKeywordTriggers,
  restartStopMessage: config.restartStopMessage,
});
const originalStore = globalConfiguration.store;
let storeCalls = 0;

function makeSession(event: string, emitted: Emitted[]): FakeSession {
  return {
    uuid: "req-1",
    event,
    socket: {
      id: "socket-1",
      handshake: { address: "127.0.0.1" },
      emit(name, data) {
        emitted.push({ event: name, data });
      },
    },
  };
}
function flushAsync(): Promise<void> {
  return new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}
interface PacketLike {
  status?: number;
  data?: unknown;
}
function packetOf(emitted: Emitted[]): PacketLike {
  const last = emitted[emitted.length - 1];
  const packet = last?.data as PacketLike | undefined;
  return packet ?? {};
}

async function triggerSetting(ack: Record<string, unknown>, withAdmin = true): Promise<Emitted[]> {
  const emitted: Emitted[] = [];
  const session = makeSession("info/setting", emitted);
  const payload = withAdmin ? { ...ack, adminCapability: config.adminKey } : ack;
  routerModule.routerApp.emitRouter("info/setting", session, payload);
  await flushAsync();
  return emitted;
}
async function triggerOverview(): Promise<Emitted[]> {
  const emitted: Emitted[] = [];
  const session = makeSession("info/overview", emitted);
  routerModule.routerApp.emitRouter("info/overview", session, null);
  await flushAsync();
  return emitted;
}

beforeEach(() => {
  Object.assign(config, structuredClone(initialConfig));
  storeCalls = 0;
  globalConfiguration.store = () => {
    storeCalls += 1;
  };
  vi.spyOn(i18nextModule as unknown as I18nextModule, "changeLanguage").mockResolvedValue("en_us");
  vi.spyOn(fsExtraModule, "remove").mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  proxyService.clearTimers();
  globalConfiguration.store = originalStore;
  vi.restoreAllMocks();
});

describe("覆盖率补充：proxy-service-config info/setting 通用字段", () => {
  it("语言分支、权限校验与 store/响应", async () => {
    const ok = await triggerSetting({ language: "zh_cn" });
    expect(packetOf(ok).status).toBe(200);
    expect(packetOf(ok).data).toBe(true);
    expect(config.language).toBe("zh_cn");
    expect(i18nextModule.changeLanguage).toHaveBeenCalledWith("zh_cn");
    expect(fsExtraModule.remove).toHaveBeenCalledTimes(1);
    expect(storeCalls).toBe(1);

    const emptyLanguage = await triggerSetting({ language: "" });
    expect(packetOf(emptyLanguage).status).toBe(200);
    expect(config.language).toBe("zh_cn");
    expect(i18nextModule.changeLanguage).toHaveBeenCalledTimes(1);
    expect(fsExtraModule.remove).toHaveBeenCalledTimes(1);
    expect(storeCalls).toBe(2);

    const denied = await triggerSetting({ nickname: "x" }, false);
    expect(packetOf(denied).status).toBe(500);
    expect(storeCalls).toBe(2);

    const wrong = await triggerSetting({ nickname: "x", adminCapability: "wrong" }, false);
    expect(packetOf(wrong).status).toBe(500);
    expect(storeCalls).toBe(2);

    const allowed = await triggerSetting({ proxyService: {} });
    expect(packetOf(allowed).status).toBe(200);
    expect(storeCalls).toBe(3);
  });

  it("数值类全局设置成功/非法/部分缺失分支", async () => {
    const ok = await triggerSetting({
      uploadSpeedRate: 123,
      downloadSpeedRate: 456,
      maxDownloadFromUrlFileCount: 7,
      portRangeStart: 20000,
      portRangeEnd: 21000,
      portAssignInterval: 8,
      port: 12345,
    });
    expect(packetOf(ok).status).toBe(200);
    expect(config.uploadSpeedRate).toBe(123);
    expect(config.downloadSpeedRate).toBe(456);
    expect(config.maxDownloadFromUrlFileCount).toBe(7);
    expect(config.allocatablePortRange).toEqual([20000, 21000]);
    expect(config.currentAllocatablePort).toBe(20000);
    expect(config.portAssignInterval).toBe(8);
    expect(config.port).toBe(12345);

    await triggerSetting({
      uploadSpeedRate: -1,
      downloadSpeedRate: "not-a-number",
      maxDownloadFromUrlFileCount: -3,
      portRangeStart: 30000,
      portRangeEnd: 20000,
      portAssignInterval: 0,
      port: 70000,
    });
    expect(config.uploadSpeedRate).toBe(123);
    expect(config.downloadSpeedRate).toBe(456);
    expect(config.maxDownloadFromUrlFileCount).toBe(7);
    expect(config.allocatablePortRange).toEqual([20000, 21000]);
    expect(config.portAssignInterval).toBe(8);
    expect(config.port).toBe(12345);

    await triggerSetting({ portRangeStart: 15000 });
    expect(config.allocatablePortRange).toEqual([20000, 21000]);
    await triggerSetting({ portRangeEnd: 16000 });
    expect(config.allocatablePortRange).toEqual([20000, 21000]);
    await triggerSetting({ portRangeStart: 15000, portRangeEnd: 15000 });
    expect(config.allocatablePortRange).toEqual([20000, 21000]);

    await triggerSetting({ port: 0 });
    expect(config.port).toBe(12345);
    await triggerSetting({ port: -1 });
    expect(config.port).toBe(12345);
    await triggerSetting({ port: 65535 });
    expect(config.port).toBe(12345);
    await triggerSetting({ port: "not-a-number" });
    expect(config.port).toBe(12345);

    await triggerSetting({ portAssignInterval: -2 });
    expect(config.portAssignInterval).toBe(8);

    const forbidden = { global: ["a"], dockerImages: { "img:1": ["b"] } };
    await triggerSetting({ forbiddenDownloadFiles: forbidden });
    expect(config.forbiddenDownloadFiles).toBe(forbidden);
    await triggerSetting({ forbiddenDownloadFiles: null });
    expect(config.forbiddenDownloadFiles).toBe(forbidden);

    await triggerSetting({ uploadSpeedRate: 0, downloadSpeedRate: 0, maxDownloadFromUrlFileCount: 0 });
    expect(config.uploadSpeedRate).toBe(0);
    expect(config.downloadSpeedRate).toBe(0);
    expect(config.maxDownloadFromUrlFileCount).toBe(0);
  });

  it("restartProtectionConfig 与 restartStopMessage 分支", async () => {
    await triggerSetting({
      restartProtectionConfig: { enabled: false, timeWindowMinutes: "10", maxRestarts: "20" },
    });
    expect(config.restartProtectionConfig).toEqual({ enabled: false, timeWindowMinutes: 10, maxRestarts: 20 });

    await triggerSetting({
      restartProtectionConfig: { enabled: "yes", timeWindowMinutes: 0, maxRestarts: -1 },
    });
    expect(config.restartProtectionConfig).toEqual({ enabled: false, timeWindowMinutes: 10, maxRestarts: 20 });

    await triggerSetting({
      restartProtectionConfig: { enabled: true, timeWindowMinutes: Number.NaN, maxRestarts: Number.NaN },
    });
    expect(config.restartProtectionConfig.enabled).toBe(true);
    expect(config.restartProtectionConfig.timeWindowMinutes).toBe(10);
    expect(config.restartProtectionConfig.maxRestarts).toBe(20);

    await triggerSetting({ restartProtectionConfig: null });
    await triggerSetting({ restartProtectionConfig: { enabled: true, timeWindowMinutes: 5, maxRestarts: 5 } });
    expect(config.restartProtectionConfig).toEqual({ enabled: true, timeWindowMinutes: 5, maxRestarts: 5 });

    await triggerSetting({ restartStopMessage: "  custom stop message  " });
    expect(config.restartStopMessage).toBe("custom stop message");
    await triggerSetting({ restartStopMessage: "   " });
    expect(config.restartStopMessage).toBe("custom stop message");
    await triggerSetting({ restartStopMessage: null });
    expect(config.restartStopMessage).toBe("custom stop message");
  });
});

describe("覆盖率补充：proxy-service-config proxyService 规范化", () => {
  it("模式、默认策略与隧道字段", async () => {
    const ok = await triggerSetting({
      proxyService: {
        mode: "pool",
        defaultPolicy: "enabled",
        tunnel: {
          key: "k",
          password: "p",
          server: "server:1",
          area: "gz",
          isp: "5",
          protocol: "SOCKS5",
          minLiveSeconds: "12",
          maxRequestsPerMinute: "30",
        },
      },
    });
    expect(packetOf(ok).status).toBe(200);
    const ps = config.proxyService;
    expect(ps.mode).toBe("pool");
    expect(ps.defaultPolicy).toBe("enabled");
    expect(ps.tunnel.key).toBe("k");
    expect(ps.tunnel.password).toBe("p");
    expect(ps.tunnel.server).toBe("server:1");
    expect(ps.tunnel.area).toBe("gz");
    expect(ps.tunnel.isp).toBe(5);
    expect(ps.tunnel.protocol).toBe("socks5");
    expect(ps.tunnel.minLiveSeconds).toBe(12);
    expect(ps.tunnel.maxRequestsPerMinute).toBe(30);

    await triggerSetting({
      proxyService: {
        mode: "bogus",
        defaultPolicy: "bogus",
        tunnel: {
          key: null,
          password: null,
          server: null,
          area: null,
          isp: null,
          protocol: null,
          minLiveSeconds: null,
          maxRequestsPerMinute: null,
        },
      },
    });
    expect(ps.mode).toBe("pool");
    expect(ps.defaultPolicy).toBe("enabled");
    expect(ps.tunnel.key).toBe("k");
    expect(ps.tunnel.protocol).toBe("socks5");
    expect(ps.tunnel.minLiveSeconds).toBe(12);

    await triggerSetting({ proxyService: { tunnel: { protocol: "ftp" } } });
    expect(ps.tunnel.protocol).toBe("socks5");
    await triggerSetting({ proxyService: { tunnel: { protocol: "" } } });
    expect(ps.tunnel.protocol).toBeUndefined();
    await triggerSetting({ proxyService: { tunnel: { protocol: "SOCKS4" } } });
    expect(ps.tunnel.protocol).toBe("socks4");
    await triggerSetting({ proxyService: { tunnel: { protocol: null } } });
    expect(ps.tunnel.protocol).toBe("socks4");

    await triggerSetting({ proxyService: { tunnel: { minLiveSeconds: 0, maxRequestsPerMinute: -1 } } });
    expect(ps.tunnel.minLiveSeconds).toBe(12);
    expect(ps.tunnel.maxRequestsPerMinute).toBe(30);
    await triggerSetting({ proxyService: { tunnel: { minLiveSeconds: "7", maxRequestsPerMinute: "8" } } });
    expect(ps.tunnel.minLiveSeconds).toBe(7);
    expect(ps.tunnel.maxRequestsPerMinute).toBe(8);
    await triggerSetting({
      proxyService: { tunnel: { minLiveSeconds: Number.NaN, maxRequestsPerMinute: Number.NaN } },
    });
    expect(ps.tunnel.minLiveSeconds).toBe(7);
    expect(ps.tunnel.maxRequestsPerMinute).toBe(8);

    await triggerSetting({ proxyService: { mode: "tunnel", tunnel: null, pool: null } });
    expect(ps.mode).toBe("tunnel");
    expect(ps.tunnel.server).toBe("server:1");
  });

  it("池字段与 provider 组合短路分支", async () => {
    await triggerSetting({
      proxyService: {
        pool: {
          fetchBatch: "3",
          targetSize: "4",
          minAvailable: "0",
          refreshIntervalSeconds: "5",
          provider: { key: "pk", area: "pa", isp: "2", protocol: "HTTPS" },
        },
      },
    });
    const ps = config.proxyService;
    expect(ps.pool.fetchBatch).toBe(3);
    expect(ps.pool.targetSize).toBe(4);
    expect(ps.pool.minAvailable).toBe(0);
    expect(ps.pool.refreshIntervalSeconds).toBe(5);
    expect(ps.pool.provider).toEqual({ key: "pk", area: "pa", isp: 2, protocol: "https" });

    await triggerSetting({
      proxyService: {
        pool: {
          fetchBatch: 0,
          targetSize: -1,
          minAvailable: -1,
          refreshIntervalSeconds: 0,
          provider: { key: null, area: null, isp: null, protocol: null },
        },
      },
    });
    expect(ps.pool.fetchBatch).toBe(3);
    expect(ps.pool.targetSize).toBe(4);
    expect(ps.pool.minAvailable).toBe(0);
    expect(ps.pool.refreshIntervalSeconds).toBe(5);
    expect(ps.pool.provider).toEqual({ key: "pk", area: "pa", isp: 2, protocol: "https" });

    await triggerSetting({
      proxyService: { pool: { provider: { key: "k2", area: "a2", isp: "9", protocol: null } } },
    });
    expect(ps.pool.provider).toEqual({ key: "k2", area: "a2", isp: 9, protocol: "https" });

    await triggerSetting({
      proxyService: { pool: { provider: { key: "", area: "", isp: "NaN", protocol: "" } } },
    });
    expect(ps.pool.provider).toEqual({ key: "", area: "", isp: 0, protocol: undefined });

    await triggerSetting({
      proxyService: { pool: { provider: { key: "k3", area: "a3", isp: "5", protocol: "ftp" } } },
    });
    expect(ps.pool.provider).toEqual({ key: "k3", area: "a3", isp: 5, protocol: undefined });

    await triggerSetting({
      proxyService: { pool: { provider: { key: "k4", area: "a4", isp: "7", protocol: "SOCKS5" } } },
    });
    expect(ps.pool.provider).toEqual({ key: "k4", area: "a4", isp: 7, protocol: "socks5" });

    await triggerSetting({ proxyService: { pool: { fetchBatch: "2" } } });
    expect(ps.pool.fetchBatch).toBe(2);
    expect(ps.pool.provider).toEqual({ key: "k4", area: "a4", isp: 7, protocol: "socks5" });
  });

  it("autoProxyImages 数组/字符串/非法值/上限归一化", async () => {
    await triggerSetting({
      proxyService: { autoProxyImages: [" A ", "a", "", "b", 123, null] },
    });
    expect(config.proxyService.autoProxyImages).toEqual(["a", "b", "123"]);

    await triggerSetting({ proxyService: { autoProxyImages: " A, b ,,c " } });
    expect(config.proxyService.autoProxyImages).toEqual(["a", "b", "c"]);

    await triggerSetting({ proxyService: { autoProxyImages: null } });
    expect(config.proxyService.autoProxyImages).toEqual(["a", "b", "c"]);

    await triggerSetting({ proxyService: { autoProxyImages: 42 } });
    expect(config.proxyService.autoProxyImages).toEqual(["42"]);

    const many = Array.from({ length: configModule.MAX_AUTO_PROXY_IMAGES + 20 }, (_, i) => " image-" + i + " ");
    await triggerSetting({ proxyService: { autoProxyImages: many } });
    expect(config.proxyService.autoProxyImages.length).toBe(configModule.MAX_AUTO_PROXY_IMAGES);
  });

  it("stats 字段归一化、上限截断与非法值", async () => {
    const getStatusSpy = vi.spyOn(proxyService, "getStatus");
    getStatusSpy.mockReturnValue({} as ProxyServiceStats);

    const longError = "x".repeat(1500);
    const lastFailure = {
      failedAt: 1,
      firstFailedAt: 2,
      consecutiveFailures: 3,
      message: "failure",
      nested: { a: 1 },
    };
    await triggerSetting({
      proxyService: {
        stats: {
          poolState: "paused",
          lastError: longError,
          failures: "3",
          available: "4",
          total: "5",
          firstFailureAt: "123",
          lastFailure,
        },
      },
    });
    let stats = config.proxyService.stats;
    expect(stats.poolState).toBe("paused");
    expect(stats.lastError).toBe("x".repeat(1000));
    expect(stats.failures).toBe(3);
    expect(stats.available).toBe(4);
    expect(stats.total).toBe(5);
    expect(stats.firstFailureAt).toBe(123);
    expect(stats.lastFailure).toEqual(lastFailure);
    expect(stats.lastFailure).not.toBe(lastFailure);

    await triggerSetting({
      proxyService: {
        stats: {
          poolState: "weird",
          lastError: null,
          failures: "-1",
          available: "abc",
          total: "NaN",
          firstFailureAt: "abc",
          lastFailure: "not-object",
        },
      },
    });
    stats = config.proxyService.stats;
    expect(stats.poolState).toBe("paused");
    expect(stats.lastError).toBe("x".repeat(1000));
    expect(stats.failures).toBe(3);
    expect(stats.available).toBe(4);
    expect(stats.total).toBe(5);
    expect(stats.firstFailureAt).toBeUndefined();
    expect(stats.lastFailure).toEqual(lastFailure);

    await triggerSetting({
      proxyService: {
        stats: {
          poolState: "refresh_failed",
          lastError: "",
          failures: "0.9",
          available: "0",
          total: "7.9",
          firstFailureAt: 0,
          lastFailure: null,
        },
      },
    });
    stats = config.proxyService.stats;
    expect(stats.poolState).toBe("refresh_failed");
    expect(stats.lastError).toBe("");
    expect(stats.failures).toBe(0);
    expect(stats.available).toBe(0);
    expect(stats.total).toBe(7);
    expect(stats.firstFailureAt).toBe(0);
    expect(stats.lastFailure).toEqual(lastFailure);

    await triggerSetting({ proxyService: { stats: { poolState: "ok" } } });
    expect(config.proxyService.stats.poolState).toBe("ok");
    await triggerSetting({ proxyService: { stats: null } });
    await triggerSetting({ proxyService: { stats: "not-object" } });
    await triggerSetting({ proxyService: { stats: [] } });
    expect(storeCalls).toBeGreaterThan(0);
  });

  it("terminalKeywordTriggers 规则归一化与上限", async () => {
    await triggerSetting({
      terminalKeywordTriggers: {
        enabled: true,
        rules: [
          null,
          "not-object",
          { keyword: "", message: "m" },
          { keyword: "k", message: "" },
          {
            keyword: "  hello  ",
            message: "  hi  ",
            matchMode: "regex",
            cooldownSeconds: "5",
            enabled: false,
            caseSensitive: true,
          },
          { keyword: "bad[", message: "x", matchMode: "regex" },
          { keyword: "eq", message: "m", matchMode: "equals", cooldownSeconds: -1 },
          { keyword: "cont", message: "m", matchMode: "other", cooldownSeconds: "abc" },
          { keyword: 123, message: 456, matchMode: "equals", cooldownSeconds: 0 },
          { keyword: "long".repeat(50), message: "m".repeat(1200), cooldownSeconds: "999999" },
        ],
      },
    });
    expect(config.terminalKeywordTriggers.enabled).toBe(true);
    const rules = config.terminalKeywordTriggers.rules as Array<Record<string, unknown>>;
    expect(rules.length).toBe(5);
    expect(rules[0]).toEqual({
      keyword: "hello",
      message: "hi",
      enabled: false,
      matchMode: "regex",
      caseSensitive: true,
      cooldownSeconds: 5,
    });
    expect(rules[1]).toEqual({
      keyword: "eq",
      message: "m",
      enabled: true,
      matchMode: "equals",
      caseSensitive: false,
      cooldownSeconds: 30,
    });
    expect(rules[2]?.matchMode).toBe("contains");
    expect(rules[2]?.cooldownSeconds).toBe(30);
    expect(rules[3]).toEqual({
      keyword: "123",
      message: "456",
      enabled: true,
      matchMode: "equals",
      caseSensitive: false,
      cooldownSeconds: 0,
    });
    expect(String(rules[4]?.keyword).length).toBe(160);
    expect(String(rules[4]?.message).length).toBe(1000);
    expect(rules[4]?.cooldownSeconds).toBe(3600);

    await triggerSetting({ terminalKeywordTriggers: { enabled: false, rules: [] } });
    expect(config.terminalKeywordTriggers).toEqual({ enabled: false, rules: [] });

    await triggerSetting({ terminalKeywordTriggers: { enabled: "yes", rules: "not-array" } });
    expect(config.terminalKeywordTriggers).toEqual({ enabled: false, rules: [] });

    const manyRules = Array.from({ length: 25 }, (_, i) => ({ keyword: "keyword-" + i, message: "msg-" + i }));
    await triggerSetting({ terminalKeywordTriggers: { rules: manyRules } });
    expect(config.terminalKeywordTriggers.rules.length).toBe(20);
    await triggerSetting({ terminalKeywordTriggers: null });
    expect(config.terminalKeywordTriggers.rules.length).toBe(20);
  });
});

describe("覆盖率补充：proxy-service-config info/overview", () => {
  it("统计运行实例并返回概览", async () => {
    const running = instanceBaseModule.default.STATUS_RUNNING;
    const getInstances = vi
      .spyOn(instanceTasksService, "getInstances")
      .mockReturnValue([{ status: () => running }, { status: () => running + 1 }]);
    const emitted = await triggerOverview();
    expect(packetOf(emitted).status).toBe(200);
    expect(getInstances).toHaveBeenCalledTimes(1);

    getInstances.mockReturnValue([]);
    const emptyEmitted = await triggerOverview();
    expect(packetOf(emptyEmitted).status).toBe(200);
  });
});
