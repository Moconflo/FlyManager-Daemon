/**
 * 覆盖率补充测试：instances/lifecycle/instance-base 的构造归一化、参数写回、
 * 重启保护与终端关键字等分支。仅通过公开导出与公开方法驱动，不访问私有状态。
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

interface PresetExecutor {
  exec(owner: unknown, value: unknown): Promise<unknown>;
}

interface PresetManagerLike {
  setPreset(name: string, executor: PresetExecutor): void;
  getPreset(name: string): PresetExecutor | undefined;
  clearPreset(): void;
  execPreset(action: string, value?: unknown): Promise<unknown>;
}

interface DispatchExecutor {
  exec(instance: unknown): Promise<unknown>;
}

interface RestartProtectionLike {
  enabled: boolean;
  restartHistory: number[];
  protectionTriggered: boolean;
  triggeredAt: number | undefined;
  totalRestarts: number;
}

interface RestartProtectionOverridesLike {
  enabled?: boolean | undefined;
  timeWindowMinutes?: unknown;
  maxRestarts?: unknown;
}

interface RestartProtectionResult {
  enabled: boolean;
  timeWindowMinutes: number;
  maxRestarts: number;
}

interface RestartProtectionStatus extends RestartProtectionResult {
  totalRestarts: number;
  protectionTriggered: boolean;
  triggeredAt: number | undefined;
  recentRestarts: number;
}

interface EventTaskLike {
  autoStart: boolean;
  autoRestart: boolean;
  autoRestartMaxTimes: number;
  ignore: boolean;
  restartProtection: RestartProtectionLike | undefined;
  [key: string]: unknown;
}

interface TerminalOptionLike {
  pty: boolean;
  ptyWindowCol: number;
  ptyWindowRow: number;
  haveColor: boolean;
  [key: string]: unknown;
}

interface ProxyLike {
  policy: string;
  customProxy: {
    server: string;
    protocol: string | undefined;
    username: string;
    password: string;
  };
  noProxy: string;
  [key: string]: unknown;
}

interface DockerLike {
  containerName?: string;
  image?: string;
  env?: unknown[];
  ports?: unknown[];
  workingDir?: string;
  changeWorkdir?: boolean;
  isResetDockerCfg?: boolean;
  [key: string]: unknown;
}

interface InstanceConfigLike {
  nickname: string;
  cwd: string;
  type: string;
  processType: string;
  runAs: string;
  startCommand: string;
  stopCommand: string;
  updateCommand: string;
  assignmentLimit: number;
  basePort: number;
  crlf: number;
  ie: string;
  oe: string;
  enableRcon: boolean;
  tag: unknown[];
  docker: DockerLike;
  eventTask: EventTaskLike;
  terminalOption: TerminalOptionLike;
  proxy: ProxyLike;
  pingConfig: Record<string, unknown>;
  extraServiceConfig: Record<string, unknown>;
  [key: string]: unknown;
}

interface WatcherLike {
  terminalSize: { w: number; h: number };
}

interface InstanceInfoLike {
  mcPingOnline: boolean;
  currentPlayers: number;
  maxPlayers: number;
  version: string;
  fileLock: number;
  playersChart: unknown[];
  openFrpStatus: boolean;
  latency: number;
  allocatedPorts: unknown[];
  dockerHealth?: unknown;
  [key: string]: unknown;
}

interface InstanceApi {
  config: InstanceConfigLike;
  instanceUuid: string;
  instanceStatus: number;
  lock: boolean;
  startCount: number;
  autoRestartCount: number;
  startTimestamp: number;
  info: InstanceInfoLike;
  watchers: Map<string, WatcherLike>;
  keywordTriggerLastHit: Map<string, number>;
  isTerminalLineStart: boolean;
  process: FakeProcess | undefined;
  presetCommandManager: PresetManagerLike | undefined;
  outputBuffer: {
    pushLog(items: string): void;
    getCache(): { items: (string | undefined)[]; wasDeleted: boolean };
  };
  on(event: string, listener: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): boolean;
  isStoppedOrBusy(): boolean;
  parameters(value: Record<string, unknown>, flag?: boolean): void;
  allocatePort(config: InstanceConfigLike): void;
  resetConfigWithoutDocker(): void;
  setLock(lock: boolean): void;
  forceExec(value: DispatchExecutor): Promise<unknown>;
  status(status?: number): number;
  started(process: FakeProcess): void;
  failure(err: unknown): never;
  stopped(value?: number): void;
  ignoreEventTaskOnce(): void;
  println(level: string, message: string): void;
  print(value: unknown): void;
  releaseResources(): void;
  detachProcess(reason?: string): Promise<void>;
  resetInstanceRuntimeInfo(): void;
  destroy(): void;
  fullTime(): string;
  hasCwdPath(): boolean;
  absoluteCwdPath(): string;
  execPreset(action: string, value?: unknown): Promise<unknown>;
  setPreset(name: string, executor: PresetExecutor): void;
  getPreset(name: string): PresetExecutor | undefined;
  clearPreset(): void;
  computeTerminalSize(): { w: number; h: number };
  resetPingInfo(): void;
  parseTextParams(value: unknown): string;
  getCrlfValue(): string;
  generateEnv(): Record<string, string>;
  initRestartProtection(): void;
  shouldTriggerRestartProtection(): boolean;
  triggerRestartProtection(): void;
  recordRestartAttempt(): void;
  getRestartProtectionConfig(value?: RestartProtectionOverridesLike | null): RestartProtectionResult;
  resetRestartProtection(value?: RestartProtectionOverridesLike, silent?: { silent?: boolean }): void;
  getRestartProtectionStatus(value?: RestartProtectionOverridesLike): RestartProtectionStatus;
  getRestartStopMessage(value?: unknown): string;
  pushOutput(value: string): void;
  buildKeywordTriggerOutput(value: string): string;
  startOutputLoop(): void;
  stopOutputLoop(): void;
}

interface InstanceConstructor {
  new (uuid: string, config: InstanceConfigLike | null | undefined, globalConfiguration?: unknown): InstanceApi;
  STATUS_BUSY: number;
  STATUS_STOP: number;
  STATUS_RUNNING: number;
  TYPE_UNIVERSAL: string;
  TYPE_MINECRAFT_JAVA: string;
}

interface InstanceBaseModule {
  default: InstanceConstructor;
  MAX_RESTART_HISTORY_ENTRIES: number;
}

interface InstanceConfigConstructor {
  new (): unknown;
}

interface GlobalConfigData {
  [key: string]: unknown;
  allocatablePortRange: number[];
  currentAllocatablePort: number;
  portAssignInterval: number;
  port: number;
  restartProtectionConfig: Record<string, unknown> | undefined;
  restartStopMessage: unknown;
  terminalKeywordTriggers: Record<string, unknown> | undefined;
}

interface GlobalConfigModule {
  MAX_RESTART_WINDOW_MINUTES: number;
  createGlobalConfiguration(): {
    config: GlobalConfigData;
    store(): void;
    load(): void;
  };
}

interface StorageLike {
  readFile(filePath: string): string;
}

interface I18nModule {
  $t(key: string): string;
}

class FakeProcess {
  pid: number | undefined;
  destroyed = false;
  destroyError: Error | undefined;
  killed: string[] = [];
  private readonly emitter = { listeners: new Map<string, Array<(...args: unknown[]) => void>>() };

  constructor(pid?: number) {
    this.pid = pid;
  }

  on(event: string, listener: (...args: unknown[]) => void): this {
    const existing = this.emitter.listeners.get(event) ?? [];
    existing.push(listener);
    this.emitter.listeners.set(event, existing);
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    const listeners = this.emitter.listeners.get(event) ?? [];
    for (const listener of listeners) {
      listener(...args);
    }
    return listeners.length > 0;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.destroyError) {
      throw this.destroyError;
    }
  }

  kill(signal?: string): void {
    this.killed.push(signal ?? "");
  }
}

class DetachingProcess extends FakeProcess {
  detachReasons: string[] = [];
  detachError: Error | undefined;

  async detach(reason: string): Promise<void> {
    this.detachReasons.push(reason);
    if (this.detachError) {
      throw this.detachError;
    }
  }
}

let req: (spec: string) => unknown;
let instanceBase: InstanceBaseModule;
let InstanceCtor: InstanceConstructor;
let InstanceConfigCtor: InstanceConfigConstructor;
let globalConfig: GlobalConfigModule;
let globalConfiguration: ReturnType<GlobalConfigModule["createGlobalConfiguration"]>;
let storage: StorageLike;
let i18n: I18nModule;
let tempRoot = "";
let originalCwd = "";
let originalMasterKeyEnv: string | undefined;

beforeAll(() => {
  originalCwd = process.cwd();
  originalMasterKeyEnv = process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "fly-daemon-cb3-base-"));
  process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = path.join(tempRoot, "pqc-master.key");
  process.chdir(tempRoot);
  req = runtime.createIsolatedTestLoader();
  instanceBase = req("instances/lifecycle/instance-base") as InstanceBaseModule;
  InstanceConfigCtor = (req("instances/lifecycle/instance-module") as { default: InstanceConfigConstructor }).default;
  globalConfig = req("platform/global-config") as GlobalConfigModule;
  globalConfiguration = globalConfig.createGlobalConfiguration();
  const RawInstanceCtor = instanceBase.default;
  const BoundInstanceCtor = function (uuid: string, config: InstanceConfigLike | null | undefined): InstanceApi {
    return new RawInstanceCtor(uuid, config, globalConfiguration);
  } as unknown as InstanceConstructor;
  Object.assign(BoundInstanceCtor, RawInstanceCtor);
  InstanceCtor = BoundInstanceCtor;
  storage = (req("platform/subsystem-new") as { default: StorageLike }).default;
  i18n = req("platform/i18next-translate") as I18nModule;
});

afterAll(() => {
  process.chdir(originalCwd);
  if (originalMasterKeyEnv === undefined) {
    delete process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
  } else {
    process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = originalMasterKeyEnv;
  }
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

beforeEach(() => {
  vi.useFakeTimers();
  const data = globalConfiguration.config;
  data.allocatablePortRange = [10010, 65500];
  data.currentAllocatablePort = 10010;
  data.portAssignInterval = 5;
  data.port = 11522;
  data.restartProtectionConfig = { enabled: true, timeWindowMinutes: 5, maxRestarts: 5 };
  data.restartStopMessage = "实例在短时间内频繁重启，自动重启保护已启动";
  data.terminalKeywordTriggers = { enabled: false, rules: [] };
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

function makeConfig(overrides: Record<string, unknown> = {}): InstanceConfigLike {
  const config = new InstanceConfigCtor() as InstanceConfigLike;
  Object.assign(config, overrides);
  return config;
}

function makeInstance(uuid = "inst-1", overrides: Record<string, unknown> = {}): InstanceApi {
  return new InstanceCtor(uuid, makeConfig(overrides));
}

function protectionOf(instance: InstanceApi): RestartProtectionLike {
  const protection = instance.config.eventTask.restartProtection;
  if (!protection) {
    throw new Error("expected restart protection");
  }
  return protection;
}

function setKeywords(enabled: boolean, rules: unknown): void {
  globalConfiguration.config.terminalKeywordTriggers = { enabled, rules };
}

function setRestartWindow(
  value: { enabled?: boolean; timeWindowMinutes?: unknown; maxRestarts?: unknown } | undefined
): void {
  globalConfiguration.config.restartProtectionConfig = value as Record<string, unknown> | undefined;
}

function collectData(instance: InstanceApi): string[] {
  const chunks: string[] = [];
  instance.on("data", (...args: unknown[]) => {
    chunks.push(String(args[0]));
  });
  return chunks;
}

describe("覆盖率补充：Instance constructor normalization", () => {
  it("缺少 uuid 或配置时抛错", () => {
    expect(() => new InstanceCtor("", makeConfig())).toThrow();
    expect(() => new InstanceCtor("u", undefined)).toThrow();
    expect(() => new InstanceCtor("u", null)).toThrow();
  });

  it("assignmentLimit 归一化到 1..100 的整数", () => {
    const cases: Array<[unknown, number]> = [
      [0, 1],
      [101, 1],
      [1.5, 1],
      ["bad", 1],
      [1, 1],
      [100, 100],
    ];
    for (const [value, expected] of cases) {
      const instance = new InstanceCtor("u", makeConfig({ assignmentLimit: value }));
      expect(instance.config.assignmentLimit).toBe(expected);
    }
  });

  it("补齐缺失的 eventTask / terminalOption / proxy 默认值", () => {
    const instance = new InstanceCtor(
      "u-missing",
      makeConfig({ eventTask: undefined, terminalOption: undefined, proxy: undefined })
    );
    expect(instance.config.eventTask.autoStart).toBe(false);
    expect(instance.config.terminalOption.pty).toBe(true);
    expect(instance.config.proxy.policy).toBe("inherit");
  });

  it("合并已有 proxy 与其 customProxy 字段", () => {
    const instance = new InstanceCtor(
      "u-proxy",
      makeConfig({
        proxy: {
          policy: "enabled",
          customProxy: { server: "proxy.local", protocol: "http", username: "u", password: "p" },
          noProxy: "localhost",
        },
      })
    );
    expect(instance.config.proxy.policy).toBe("enabled");
    expect(instance.config.proxy.customProxy.server).toBe("proxy.local");
    expect(instance.config.proxy.customProxy.protocol).toBe("http");
    expect(instance.config.proxy.customProxy.username).toBe("u");
    expect(instance.config.proxy.noProxy).toBe("localhost");
  });

  it("缺失的 restartProtection 会被创建", () => {
    const instance = new InstanceCtor(
      "u-rp-missing",
      makeConfig({
        eventTask: { autoStart: false, autoRestart: false, autoRestartMaxTimes: -1, ignore: false },
      })
    );
    const protection = protectionOf(instance);
    expect(protection.enabled).toBe(true);
    expect(protection.restartHistory).toEqual([]);
    expect(protection.totalRestarts).toBe(0);
  });

  it("restartProtection 现有字段被归一化", () => {
    const many = Array.from({ length: 1005 }, (_value, index) => index);
    const instance = new InstanceCtor(
      "u-rp-normalize",
      makeConfig({
        eventTask: {
          autoStart: false,
          autoRestart: false,
          autoRestartMaxTimes: -1,
          ignore: false,
          restartProtection: {
            enabled: true,
            restartHistory: many,
            protectionTriggered: 1,
            totalRestarts: 12.9,
          },
        },
      })
    );
    const protection = protectionOf(instance);
    expect(protection.restartHistory).toHaveLength(1000);
    expect(protection.restartHistory[0]).toBe(5);
    expect(protection.totalRestarts).toBe(12);
    expect(protection.protectionTriggered).toBe(false);

    const filtered = new InstanceCtor(
      "u-rp-filter",
      makeConfig({
        eventTask: {
          autoStart: false,
          autoRestart: false,
          autoRestartMaxTimes: -1,
          ignore: false,
          restartProtection: {
            enabled: true,
            restartHistory: [1, -2, Number.NaN, Number.POSITIVE_INFINITY, "x", 5],
            protectionTriggered: true,
            totalRestarts: "not-a-number",
          },
        },
      })
    );
    expect(protectionOf(filtered).restartHistory).toEqual([1, 5]);
    expect(protectionOf(filtered).protectionTriggered).toBe(true);
    expect(protectionOf(filtered).totalRestarts).toBe(0);
  });

  it("restartProtection 非法历史/计数归一化", () => {
    const variants: Array<[unknown, number]> = [
      [-3, 0],
      [Number.NaN, 0],
      [Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER],
      [Number.MAX_SAFE_INTEGER + 10, Number.MAX_SAFE_INTEGER],
    ];
    for (const [totalRestarts, expected] of variants) {
      const instance = new InstanceCtor(
        "u-rp-variant",
        makeConfig({
          eventTask: {
            autoStart: false,
            autoRestart: false,
            autoRestartMaxTimes: -1,
            ignore: false,
            restartProtection: {
              enabled: true,
              restartHistory: "not-an-array",
              protectionTriggered: false,
              totalRestarts,
            },
          },
        })
      );
      expect(protectionOf(instance).restartHistory).toEqual([]);
      expect(protectionOf(instance).totalRestarts).toBe(expected);
    }
  });
});

describe("覆盖率补充：Instance.parameters 分支", () => {
  it("type / enableRcon / processType 在停止状态可修改，同值不触发", () => {
    const instance = makeInstance("u-params-1", {
      type: null,
      enableRcon: null,
      processType: null,
    });
    instance.parameters({ type: "minecraft/java" }, false);
    expect(instance.config.type).toBe("minecraft/java");
    instance.parameters({ type: "universal" }, false);
    expect(instance.config.type).toBe("minecraft/java");
    instance.parameters({ type: "minecraft/java" }, false);
    instance.parameters({ enableRcon: true }, false);
    expect(instance.config.enableRcon).toBe(true);
    instance.parameters({ enableRcon: true }, false);
    instance.parameters({ processType: "docker" }, false);
    expect(instance.config.processType).toBe("docker");
    instance.parameters({ processType: "docker" }, false);
  });

  it("运行中禁止修改 type / enableRcon / processType / pty", () => {
    const payloads: Record<string, unknown>[] = [
      { type: "minecraft/java" },
      { enableRcon: true },
      { processType: "docker" },
      { terminalOption: { pty: false } },
    ];
    for (const payload of payloads) {
      const instance = makeInstance("u-running");
      instance.status(InstanceCtor.STATUS_RUNNING);
      expect(() => instance.parameters(payload, false)).toThrow();
    }
  });

  it("busy 状态仍允许修改参数", () => {
    const instance = makeInstance("u-busy", { type: null });
    instance.status(InstanceCtor.STATUS_BUSY);
    instance.parameters({ type: "minecraft/java" }, false);
    expect(instance.config.type).toBe("minecraft/java");
  });

  it("terminalOption 的 pty/尺寸/颜色写回", () => {
    const instance = makeInstance("u-terminal", {
      terminalOption: { pty: null, ptyWindowCol: null, ptyWindowRow: null, haveColor: null },
    });
    instance.parameters(
      { terminalOption: { pty: false, ptyWindowCol: 120, ptyWindowRow: 30, haveColor: true } },
      false
    );
    expect(instance.config.terminalOption.pty).toBe(false);
    expect(instance.config.terminalOption.ptyWindowCol).toBe(120);
    expect(instance.config.terminalOption.ptyWindowRow).toBe(30);
    expect(instance.config.terminalOption.haveColor).toBe(true);

    instance.parameters({ terminalOption: { pty: false, ptyWindowCol: 80, ptyWindowRow: 20 } }, false);
    expect(instance.config.terminalOption.ptyWindowCol).toBe(120);
    instance.parameters({ terminalOption: { haveColor: false } }, false);
    expect(instance.config.terminalOption.haveColor).toBe(true);
  });

  it("tag 数组会被 trim/字符串化，非数组被忽略", () => {
    const instance = makeInstance("u-tag");
    instance.parameters({ tag: [" alpha ", 2, null] }, false);
    expect(instance.config.tag).toEqual(["alpha", "2", "null"]);
    instance.parameters({ tag: "not-an-array" }, false);
    expect(instance.config.tag).toEqual(["alpha", "2", "null"]);
  });

  it("extraServiceConfig / pingConfig / docker / eventTask / haveColor 批量写回", () => {
    const instance = makeInstance("u-batch", {
      extraServiceConfig: { isOpenFrp: null, openFrpToken: null, openFrpTunnelId: null },
      pingConfig: { ip: null, port: null, type: null },
      docker: { image: null, privileged: null },
      eventTask: { autoStart: null, autoRestart: null, autoRestartMaxTimes: null, ignore: null },
      terminalOption: { haveColor: null, pty: null, ptyWindowCol: null, ptyWindowRow: null },
      nickname: null,
      crlf: null,
      rconPort: null,
      basePort: null,
    });
    instance.parameters(
      {
        extraServiceConfig: { isOpenFrp: true, openFrpToken: "tok", openFrpTunnelId: "tunnel" },
        pingConfig: { ip: "127.0.0.1", port: 25565, type: 2 },
        docker: {
          updateCommandImage: "img:latest",
          containerName: "container-a",
          image: "img",
          memory: 512,
          ports: [25565],
          extraVolumes: ["/data"],
          maxSpace: 10,
          io: 2,
          network: 3,
          networkMode: "host",
          networkAliases: ["a"],
          cpusetCpus: "0-1",
          cpuUsage: 50,
          env: ["A=1"],
          workingDir: "/workspace",
          changeWorkdir: false,
          memorySwappiness: 10,
          memorySwap: 2048,
          labels: ["x=y"],
          capAdd: ["NET_ADMIN"],
          capDrop: ["MKNOD"],
          devices: ["/dev/null"],
          privileged: true,
          uploadSpeedLimit: 1,
          downloadSpeedLimit: 2,
          gpuEnabled: true,
          gpuCount: 1,
          gpuDeviceIds: ["0"],
          gpuDriver: "nvidia",
          deviceReadBps: [1],
          deviceWriteBps: [2],
        },
        eventTask: { autoStart: true, autoRestart: true, autoRestartMaxTimes: 2, ignore: false },
        terminalOption: { haveColor: true },
        nickname: "renamed",
        startCommand: "run",
        stopCommand: "stop",
        updateCommand: "update",
        runAs: "tenant",
        cwd: "/srv/inst",
        ie: "utf-8",
        oe: "utf-8",
        crlf: 2,
        endTime: 123,
        fileCode: "utf8",
        rconPassword: "pw",
        rconPort: 25575,
        rconIp: "127.0.0.1",
        category: 1,
        basePort: 20000,
      },
      false
    );
    expect(instance.config.extraServiceConfig.isOpenFrp).toBe(true);
    expect(instance.config.extraServiceConfig.openFrpToken).toBe("tok");
    expect(instance.config.pingConfig.ip).toBe("127.0.0.1");
    expect(instance.config.docker.image).toBe("img");
    expect(instance.config.docker.privileged).toBe(true);
    expect(instance.config.eventTask.autoStart).toBe(true);
    expect(instance.config.eventTask.autoRestart).toBe(true);
    expect(instance.config.terminalOption.haveColor).toBe(true);
    expect(instance.config.nickname).toBe("renamed");
    expect(instance.config.crlf).toBe(2);
    expect(instance.config.rconPort).toBe(25575);
    expect(instance.config.basePort).toBe(20000);
  });

  it("assignmentLimit 仅接受 1..100 的整数", () => {
    const instance = makeInstance("u-assign");
    expect(() => instance.parameters({ assignmentLimit: 1.5 }, false)).toThrow();
    expect(() => instance.parameters({ assignmentLimit: 0 }, false)).toThrow();
    expect(() => instance.parameters({ assignmentLimit: 101 }, false)).toThrow();
    instance.parameters({ assignmentLimit: 50 }, false);
    expect(instance.config.assignmentLimit).toBe(50);
    instance.parameters({}, false);
    expect(instance.config.assignmentLimit).toBe(50);
  });

  it("proxy policy / customProxy / noProxy 的取值与忽略规则", () => {
    const instance = makeInstance("u-proxy-params");
    instance.parameters({ proxy: { policy: "weird" } }, false);
    expect(instance.config.proxy.policy).toBe("inherit");
    instance.parameters({ proxy: { policy: "disabled" } }, false);
    expect(instance.config.proxy.policy).toBe("disabled");

    instance.parameters(
      { proxy: { customProxy: { server: "s1", protocol: "socks5", username: "u1", password: "p1" } } },
      false
    );
    expect(instance.config.proxy.customProxy).toMatchObject({
      server: "s1",
      protocol: "socks5",
      username: "u1",
      password: "p1",
    });
    instance.parameters(
      { proxy: { customProxy: { server: null, protocol: "ftp", username: null, password: null } } },
      false
    );
    expect(instance.config.proxy.customProxy.server).toBe("s1");
    expect(instance.config.proxy.customProxy.protocol).toBe("socks5");
    expect(instance.config.proxy.customProxy.username).toBe("u1");
    expect(instance.config.proxy.customProxy.password).toBe("p1");
    instance.parameters({ proxy: { customProxy: { protocol: null } } }, false);
    expect(instance.config.proxy.customProxy.protocol).toBeUndefined();
    instance.parameters({ proxy: { customProxy: { server: 123, username: 456, password: 789 } } }, false);
    expect(instance.config.proxy.customProxy.server).toBe("123");
    expect(instance.config.proxy.customProxy.username).toBe("456");
    expect(instance.config.proxy.customProxy.password).toBe("789");
    instance.parameters({ proxy: { noProxy: "localhost,127.0.0.1" } }, false);
    expect(instance.config.proxy.noProxy).toBe("localhost,127.0.0.1");
    instance.parameters({ proxy: { noProxy: null } }, false);
    expect(instance.config.proxy.noProxy).toBe("localhost,127.0.0.1");
    instance.parameters({ proxy: { customProxy: { server: "", username: "", password: "" }, noProxy: "" } }, false);
    expect(instance.config.proxy.customProxy.server).toBe("");
    expect(instance.config.proxy.customProxy.username).toBe("");
    expect(instance.config.proxy.customProxy.password).toBe("");
    expect(instance.config.proxy.noProxy).toBe("");
    instance.parameters({ proxy: { policy: "inherit" } }, false);
    expect(instance.config.proxy.policy).toBe("inherit");
  });

  it("eventTask.autoRestart 为 null 时写回 true 且不触发重置", () => {
    const instance = makeInstance("u-reset", { eventTask: { autoStart: false, autoRestart: null } });
    const protection = protectionOf(instance);
    protection.restartHistory = [123];
    protection.protectionTriggered = true;
    protection.triggeredAt = 456;
    instance.parameters({ eventTask: { autoRestart: true } }, false);
    expect(instance.config.eventTask.autoRestart).toBe(true);
    expect(protection.restartHistory).toEqual([123]);
    expect(protection.protectionTriggered).toBe(true);
    expect(protection.triggeredAt).toBe(456);
  });

  it("eventTask.autoRestart 未从 false 变化时不重置保护", () => {
    const instance = makeInstance("u-no-reset", {
      eventTask: { autoStart: false, autoRestart: true, restartProtection: protectionOfTemplate() },
    });
    const protection = protectionOf(instance);
    protection.restartHistory = [123];
    instance.parameters({ eventTask: { autoRestart: true } }, false);
    expect(protection.restartHistory).toEqual([123]);

    const second = makeInstance("u-no-reset-2");
    protectionOf(second).restartHistory = [456];
    second.parameters({ eventTask: { autoRestart: false } }, false);
    expect(protectionOf(second).restartHistory).toEqual([456]);
  });

  it("docker 默认容器名在缺失时补齐，已有/非 docker/uuid 为空时跳过", () => {
    const missingName = makeInstance("u-docker-1", {
      processType: "docker",
      docker: { containerName: "  " },
    });
    missingName.parameters({}, false);
    expect(missingName.config.docker.containerName).toBeTruthy();

    const existingName = makeInstance("u-docker-2", {
      processType: "docker",
      docker: { containerName: "keep-me" },
    });
    existingName.parameters({}, false);
    expect(existingName.config.docker.containerName).toBe("keep-me");

    const general = makeInstance("u-docker-3", {
      processType: "general",
      docker: { containerName: "" },
    });
    general.parameters({}, false);
    expect(general.config.docker.containerName).toBe("");

    const noDocker = makeInstance("u-docker-4", { processType: "docker", docker: undefined });
    noDocker.parameters({}, false);
    expect(noDocker.config.docker.containerName).toBeTruthy();

    const noUuid = makeInstance("u-docker-5", {
      processType: "docker",
      docker: { containerName: "" },
    });
    noUuid.instanceUuid = "";
    noUuid.parameters({}, false);
    expect(noUuid.config.docker.containerName).toBe("");
  });

  it("flag=true 时自动分配端口并持久化配置，flag=false 不落盘", () => {
    const instance = makeInstance("u-store", { nickname: null });
    instance.parameters({}, false);
    expect(globalConfiguration.config.currentAllocatablePort).toBe(10010);
    expect(instance.config.basePort).toBe(0);

    instance.parameters({ nickname: "saved-2" });
    expect(instance.config.basePort).toBe(10010);
    expect(globalConfiguration.config.currentAllocatablePort).toBe(10015);
    expect(storage.readFile("InstanceConfig/u-store.json")).toContain("saved-2");

    instance.parameters({});
    expect(globalConfiguration.config.currentAllocatablePort).toBe(10015);
    expect(storage.readFile("InstanceConfig/u-store.json")).toContain("saved-2");
  });
});

function protectionOfTemplate(): RestartProtectionLike {
  return {
    enabled: true,
    restartHistory: [],
    protectionTriggered: false,
    triggeredAt: undefined,
    totalRestarts: 0,
  };
}

describe("覆盖率补充：Instance basic methods", () => {
  it("status / isStoppedOrBusy / setLock", () => {
    const instance = makeInstance("u-basic");
    expect(instance.status()).toBe(InstanceCtor.STATUS_STOP);
    instance.status(InstanceCtor.STATUS_BUSY);
    expect(instance.isStoppedOrBusy()).toBe(true);
    instance.status(InstanceCtor.STATUS_RUNNING);
    expect(instance.isStoppedOrBusy()).toBe(false);
    instance.status(InstanceCtor.STATUS_STOP);
    expect(instance.status()).toBe(0);
    instance.setLock(true);
    expect(instance.lock).toBe(true);
    expect(() => instance.setLock(true)).toThrow();
    instance.setLock(false);
    expect(instance.lock).toBe(false);
  });

  it("forceExec 调用传入执行器", async () => {
    const instance = makeInstance("u-force");
    let seen: unknown;
    const result = await instance.forceExec({
      exec: (owner: unknown): Promise<unknown> => {
        seen = owner;
        return Promise.resolve("done");
      },
    });
    expect(result).toBe("done");
    expect(seen).toBe(instance);
  });

  it("fullTime / hasCwdPath / resetPingInfo", () => {
    const instance = makeInstance("u-misc");
    expect(typeof instance.fullTime()).toBe("string");
    expect(instance.hasCwdPath()).toBe(true);
    instance.config.cwd = "";
    expect(instance.hasCwdPath()).toBe(false);
    instance.config.cwd = "/srv/inst";
    instance.info.mcPingOnline = true;
    instance.info.currentPlayers = 3;
    instance.info.maxPlayers = 20;
    instance.info.version = "1.20";
    instance.info.latency = 100;
    instance.resetPingInfo();
    expect(instance.info.mcPingOnline).toBe(false);
    expect(instance.info.currentPlayers).toBe(0);
    expect(instance.info.maxPlayers).toBe(0);
    expect(instance.info.version).toBe("");
    expect(instance.info.latency).toBe(0);
  });

  it("absoluteCwdPath 绝对/相对/缺失 cwd", () => {
    const instance = makeInstance("u-cwd");
    instance.config.cwd = "/srv/inst";
    expect(instance.absoluteCwdPath()).toBe(path.normalize("/srv/inst"));
    instance.config.cwd = "relative/dir";
    expect(instance.absoluteCwdPath()).toBe(path.normalize(path.join(process.cwd(), "relative/dir")));
    instance.config.cwd = "";
    expect(() => instance.absoluteCwdPath()).toThrow();
    const missing = makeInstance("u-cwd-2");
    Reflect.set(missing, "config", undefined);
    expect(() => missing.absoluteCwdPath()).toThrow();
  });

  it("absoluteCwdPath 相对路径使用进程 cwd", () => {
    const instance = makeInstance("u-cwd-3", { cwd: "relative/only" });
    expect(instance.absoluteCwdPath()).toBe(path.normalize(path.join(process.cwd(), "relative/only")));
  });

  it("computeTerminalSize 取 watcher 最小值并忽略无效尺寸", () => {
    const instance = makeInstance("u-watchers");
    instance.watchers.set("zero", { terminalSize: { w: 0, h: 0 } });
    instance.watchers.set("half", { terminalSize: { w: 100, h: 0 } });
    instance.watchers.set("both", { terminalSize: { w: 100, h: 30 } });
    instance.watchers.set("lower-h", { terminalSize: { w: 200, h: 20 } });
    instance.watchers.set("larger", { terminalSize: { w: 500, h: 500 } });
    expect(instance.computeTerminalSize()).toEqual({ w: 100, h: 20 });
  });

  it("parseTextParams 占位符替换与端口占位", () => {
    const instance = makeInstance("u-text", {
      cwd: "/srv/inst",
      runAs: "tenant",
      nickname: "My Instance",
      basePort: 100,
    });
    globalConfiguration.config.portAssignInterval = 3;
    const result = instance.parseTextParams(
      "{mcsm_workspace}|{mcsm_cwd}|{mcsm_uuid}|{mcsm_random}|{mcsm_run_as}|{mcsm_steamcmd}|{mcsm_instance_id}|{mcsm_instance_name}|{mcsm_instance_base_port}|{rand}|{mcsm_port1}|{mcsm_port2}|{mcsm_port3}"
    );
    expect(result).not.toContain("{mcsm_");
    expect(result).not.toContain("{rand}");
    expect(result).toContain("/srv/inst");
    expect(result).toContain("u-text");
    expect(result).toContain("tenant");
    expect(result).toContain("My Instance");
    expect(result).toContain("100");
    expect(result).toContain("101");
    expect(result).toContain("102");
    expect(result).toContain("103");
    expect(instance.parseTextParams(123)).toBe("");
  });

  it("parseTextParams 在 portAssignInterval 为 0 时回退为 1", () => {
    globalConfiguration.config.portAssignInterval = 0;
    const instance = makeInstance("u-text-2", { basePort: 100 });
    const result = instance.parseTextParams("{mcsm_port1}|{mcsm_port2}");
    expect(result).toContain("101");
    expect(result).toContain("{mcsm_port2}");
  });

  it("getCrlfValue / generateEnv", () => {
    const instance = makeInstance("u-crlf");
    instance.config.crlf = 1;
    expect(instance.getCrlfValue()).toBe("\n");
    instance.config.crlf = 2;
    expect(instance.getCrlfValue()).toBe("\r\n");
    instance.config.runAs = "tenant";
    expect(instance.generateEnv().USER).toBe("tenant");
    instance.config.runAs = "";
    expect(instance.generateEnv().USER).toBeUndefined();
  });
});

describe("覆盖率补充：Instance port allocation and config reset", () => {
  it("allocatePort 按区间回绕、避让占用端口", () => {
    const instance = makeInstance("u-port");
    const config = instance.config;
    const data = globalConfiguration.config;

    data.allocatablePortRange = [10, 1000];
    data.currentAllocatablePort = 50;
    data.portAssignInterval = 5;
    data.port = 100;
    instance.allocatePort(config);
    expect(config.basePort).toBe(50);
    expect(data.currentAllocatablePort).toBe(55);

    data.currentAllocatablePort = 98;
    instance.allocatePort(config);
    expect(config.basePort).toBe(101);
    expect(data.currentAllocatablePort).toBe(106);

    data.allocatablePortRange = [10, 500];
    data.currentAllocatablePort = 1005;
    data.port = 200;
    instance.allocatePort(config);
    expect(config.basePort).toBe(1005);
    expect(data.currentAllocatablePort).toBe(10);

    data.allocatablePortRange = [10, 1000];
    data.currentAllocatablePort = 200;
    data.port = 100;
    instance.allocatePort(config);
    expect(config.basePort).toBe(200);
    expect(data.currentAllocatablePort).toBe(205);
  });

  it("resetConfigWithoutDocker 清除 docker 字段与命令，marker 为真时保留", () => {
    const instance = makeInstance("u-reset-docker");
    const config = instance.config;
    config.startCommand = "start";
    config.updateCommand = "update";
    config.type = "minecraft/java";
    config.stopCommand = "stop";
    config.docker.image = "img";
    config.docker.env = ["A=1"];
    config.docker.ports = [25565];
    config.docker.workingDir = "/workspace";
    config.docker.changeWorkdir = true;
    config.docker.containerName = "c1";
    instance.resetConfigWithoutDocker();
    expect(config.docker.image).toBeUndefined();
    expect(config.docker.env).toBeUndefined();
    expect(config.docker.ports).toBeUndefined();
    expect(config.docker.workingDir).toBeUndefined();
    expect(config.docker.changeWorkdir).toBeUndefined();
    expect(config.docker.containerName).toBeUndefined();
    expect(config.startCommand).toBe("");
    expect(config.stopCommand).toBe("^C");
    expect(config.updateCommand).toBe("");
    expect(config.type).toBe(InstanceCtor.TYPE_UNIVERSAL);

    const kept = makeInstance("u-reset-docker-2");
    kept.config.startCommand = "start";
    kept.config.docker.image = "keep";
    kept.config.docker.isResetDockerCfg = true;
    kept.resetConfigWithoutDocker();
    expect(kept.config.startCommand).toBe("start");
    expect(kept.config.docker.image).toBe("keep");
  });

  it("parameters(null) 进入空值判断后抛错", () => {
    const instance = makeInstance("u-param-null");
    expect(() => instance.parameters(null as unknown as Record<string, unknown>, false)).toThrow();
  });

  it("resetConfigWithoutDocker 在 docker 为 null 时抛错", () => {
    const instance = makeInstance("u-reset-docker-null");
    Reflect.set(instance.config, "docker", null);
    expect(() => instance.resetConfigWithoutDocker()).toThrow();
  });

  it("execPreset / getPreset / setPreset / clearPreset 与缺失管理器", async () => {
    const instance = makeInstance("u-presets");
    const seen: unknown[] = [];
    instance.setPreset("start", {
      exec: (owner, value) => {
        seen.push(owner, value);
        return Promise.resolve("ok");
      },
    });
    expect(instance.getPreset("start")).toBeTruthy();
    await expect(instance.execPreset("start", "arg")).resolves.toBe("ok");
    expect(seen).toEqual([instance, "arg"]);
    await expect(instance.execPreset("missing")).rejects.toThrow();
    instance.clearPreset();
    expect(instance.getPreset("start")).toBeUndefined();
    instance.presetCommandManager = undefined;
    await expect(instance.execPreset("start")).rejects.toThrow("Preset Manager does not exist");
  });

  it("resetInstanceRuntimeInfo 保留 allocatedPorts 或回退为空数组", () => {
    const instance = makeInstance("u-runtime");
    instance.info.currentPlayers = 3;
    instance.info.allocatedPorts = [10010];
    instance.resetInstanceRuntimeInfo();
    expect(instance.info.currentPlayers).toBe(0);
    expect(instance.info.allocatedPorts).toEqual([10010]);
    Reflect.deleteProperty(instance.info, "allocatedPorts");
    instance.resetInstanceRuntimeInfo();
    expect(instance.info.allocatedPorts).toEqual([]);
  });
});

describe("覆盖率补充：Instance process lifecycle", () => {
  it("started 绑定 data/exit/health 并启动输出循环", () => {
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const instance = makeInstance("u-started");
    const opened: unknown[] = [];
    const health: unknown[] = [];
    const data = collectData(instance);
    instance.on("open", (...args: unknown[]) => opened.push(args[0]));
    instance.on("dockerHealth", (...args: unknown[]) => health.push(args[0]));
    const process = new FakeProcess(123);
    instance.started(process);
    expect(instance.status()).toBe(InstanceCtor.STATUS_RUNNING);
    expect(instance.process).toBe(process);
    expect(opened).toHaveLength(1);
    expect(instance.config.lastDatetime).toBe(Date.now());

    process.emit("data", Buffer.from("hello"));
    vi.advanceTimersByTime(50);
    expect(data.join("")).toContain("hello");
    process.emit("health", { Status: "healthy" });
    expect(health).toHaveLength(1);
    expect(instance.info.dockerHealth).toEqual({ Status: "healthy" });

    instance.process = undefined;
    process.emit("health", "ignored");
    process.emit("exit", 1);
    expect(health).toHaveLength(1);
    expect(instance.status()).toBe(InstanceCtor.STATUS_RUNNING);
    instance.stopOutputLoop();
  });

  it("started 在 pty 关闭时使用配置的 oe", () => {
    const instance = makeInstance("u-started-pty-off", {
      terminalOption: { pty: false, ptyWindowCol: 164, ptyWindowRow: 40, haveColor: false },
      oe: "utf-8",
    });
    const data = collectData(instance);
    const process = new FakeProcess(124);
    instance.started(process);
    process.emit("data", Buffer.from("pty-off"));
    vi.advanceTimersByTime(50);
    expect(data.join("")).toContain("pty-off");
    instance.stopOutputLoop();
  });

  it("started 的 exit 在进程匹配时触发 stopped", () => {
    const instance = makeInstance("u-started-exit");
    const process = new FakeProcess(125);
    instance.started(process);
    const exits: unknown[] = [];
    instance.on("exit", (...args: unknown[]) => exits.push(args[0]));
    instance.startTimestamp = Date.now();
    process.emit("exit", 9);
    expect(instance.status()).toBe(InstanceCtor.STATUS_STOP);
    expect(exits).toEqual([9]);
  });

  it("started 的 exit 在退出码为空时归一化为 0", () => {
    const instance = makeInstance("u-started-exit-zero");
    const process = new FakeProcess(126);
    instance.started(process);
    const exits: unknown[] = [];
    instance.on("exit", (...args: unknown[]) => exits.push(args[0]));
    process.emit("exit", null);
    expect(exits).toEqual([0]);
  });

  it("print 接受字符串与非字符串，failure 抛出并输出", () => {
    const instance = makeInstance("u-print");
    const data = collectData(instance);
    instance.print("hello");
    instance.print(123);
    instance.print(null);
    instance.print(undefined);
    expect(data.join("")).toContain("123");

    const failures: unknown[] = [];
    instance.on("failure", (...args: unknown[]) => failures.push(args[0]));
    const error = new Error("boom");
    expect(() => instance.failure(error)).toThrow("boom");
    expect(failures).toEqual([error]);
    expect(data.join("")).toContain("boom");

    const odd = { message: undefined } as unknown;
    expect(() => instance.failure(odd)).toThrow();
    expect(data.join("")).toContain("[object Object]");
  });

  it("ignoreEventTaskOnce 在缺少 eventTask 时也不抛错", () => {
    const instance = makeInstance("u-ignore");
    instance.ignoreEventTaskOnce();
    expect(instance.config.eventTask.ignore).toBe(true);
    Reflect.deleteProperty(instance.config, "eventTask");
    expect(() => instance.ignoreEventTaskOnce()).not.toThrow();
  });

  it("releaseResources 销毁进程、吞掉销毁异常并清理状态", () => {
    const instance = makeInstance("u-release");
    instance.started(new FakeProcess(126));
    instance.releaseResources();
    expect(instance.process).toBeUndefined();

    const failing = makeInstance("u-release-fail");
    const process = new FakeProcess(127);
    process.destroyError = new Error("destroy failed");
    failing.started(process);
    expect(() => failing.releaseResources()).not.toThrow();
    expect(failing.process).toBeUndefined();

    const idle = makeInstance("u-release-idle");
    expect(() => idle.releaseResources()).not.toThrow();
  });

  it("detachProcess 走 detach / destroy / 无进程 / 异常路径", async () => {
    const detaching = makeInstance("u-detach");
    const detachProcess = new DetachingProcess(128);
    detaching.started(detachProcess);
    await detaching.detachProcess();
    expect(detachProcess.detachReasons).toEqual(["daemon shutdown"]);
    expect(detaching.process).toBeUndefined();
    detaching.stopOutputLoop();

    const destroying = makeInstance("u-detach-destroy");
    const process = new FakeProcess(129);
    destroying.started(process);
    await destroying.detachProcess("custom");
    expect(process.destroyed).toBe(true);
    destroying.stopOutputLoop();

    const idle = makeInstance("u-detach-idle");
    await expect(idle.detachProcess()).resolves.toBeUndefined();

    const failing = makeInstance("u-detach-fail");
    const bad = new DetachingProcess(130);
    bad.detachError = new Error("detach failed");
    failing.started(bad);
    await expect(failing.detachProcess("reason")).resolves.toBeUndefined();
    expect(failing.process).toBeUndefined();
    failing.stopOutputLoop();
  });

  it("destroy 仅在有关进程 pid 时 kill", () => {
    const withPid = makeInstance("u-destroy");
    const process = new FakeProcess(131);
    withPid.started(process);
    withPid.destroy();
    expect(process.killed).toEqual(["SIGKILL"]);
    expect(withPid.process).toBeUndefined();

    const noPid = makeInstance("u-destroy-2");
    const pidless = new FakeProcess(undefined);
    noPid.started(pidless);
    noPid.destroy();
    expect(pidless.killed).toEqual([]);

    const idle = makeInstance("u-destroy-3");
    expect(() => idle.destroy()).not.toThrow();
  });

  it("startOutputLoop 仅在缓冲有内容时输出，并在溢出时带标题", () => {
    setKeywords(false, []);
    const instance = makeInstance("u-output-loop");
    const data = collectData(instance);
    instance.startOutputLoop();
    vi.advanceTimersByTime(50);
    expect(data).toHaveLength(0);
    for (let index = 0; index < 70; index += 1) {
      instance.pushOutput("line-" + index);
    }
    vi.advanceTimersByTime(50);
    expect(data.join("")).toContain("line-69");
    instance.stopOutputLoop();
    instance.stopOutputLoop();
    const lengthAfterStop = data.length;
    vi.advanceTimersByTime(100);
    expect(data).toHaveLength(lengthAfterStop);
  });
});

function flushMicrotasks(): Promise<void> {
  let chain = Promise.resolve();
  for (let index = 0; index < 12; index += 1) {
    chain = chain.then(() => undefined);
  }
  return chain;
}

function addStartPreset(instance: InstanceApi, behavior: "resolve" | "reject"): void {
  instance.setPreset("start", {
    exec: () =>
      behavior === "resolve" ? Promise.resolve("started") : Promise.reject(new Error("auto restart failed")),
  });
}

describe("覆盖率补充：Instance.stopped branches", () => {
  it("状态为 STOP 且启动时间久远时不触发 exit 与 2 秒错误", () => {
    vi.setSystemTime(1_700_000_000_000);
    const instance = makeInstance("u-stop-old");
    const data = collectData(instance);
    instance.startTimestamp = 0;
    instance.stopped();
    expect(instance.status()).toBe(InstanceCtor.STATUS_STOP);
    expect(data.join("")).not.toContain(i18n.$t("TXT_CODE_aae2918f"));
  });

  it("状态为 STOP 且启动时间很近时打印 2 秒错误", () => {
    vi.setSystemTime(1_700_000_000_000);
    const instance = makeInstance("u-stop-new");
    const data = collectData(instance);
    instance.startTimestamp = Date.now();
    instance.stopped();
    expect(data.join("")).toContain(i18n.$t("TXT_CODE_aae2918f"));
  });

  it("运行中 stopped 会置 STOP、清时间并发出 exit", () => {
    const instance = makeInstance("u-stop-running");
    instance.status(InstanceCtor.STATUS_RUNNING);
    instance.startTimestamp = Date.now();
    const exits: unknown[] = [];
    instance.on("exit", (...args: unknown[]) => exits.push(args[0]));
    instance.stopped(5);
    expect(instance.status()).toBe(InstanceCtor.STATUS_STOP);
    expect(instance.startTimestamp).toBe(0);
    expect(exits).toEqual([5]);
    expect(instance.config.eventTask.ignore).toBe(false);
  });

  it("ignore 与 autoRestart=false 时不重启", () => {
    const instance = makeInstance("u-stop-ignore");
    instance.config.eventTask.ignore = true;
    instance.config.eventTask.autoRestart = true;
    instance.stopped();
    expect(protectionOf(instance).restartHistory).toEqual([]);
    expect(instance.config.eventTask.ignore).toBe(false);

    const noAuto = makeInstance("u-stop-noauto");
    noAuto.config.eventTask.autoRestart = false;
    noAuto.stopped();
    expect(protectionOf(noAuto).restartHistory).toEqual([]);
  });

  it("autoRestartMaxTimes=-1 时记录尝试并成功重启", async () => {
    const instance = makeInstance("u-restart-1");
    instance.config.eventTask.autoRestart = true;
    instance.config.eventTask.autoRestartMaxTimes = -1;
    addStartPreset(instance, "resolve");
    const data = collectData(instance);
    instance.stopped();
    await flushMicrotasks();
    expect(instance.autoRestartCount).toBe(1);
    expect(protectionOf(instance).restartHistory).toHaveLength(1);
    expect(protectionOf(instance).totalRestarts).toBe(1);
    expect(data.join("")).toContain(i18n.$t("TXT_CODE_instanceConf.autoRestart"));
  });

  it("autoRestartMaxTimes 尚未达到时允许重启", async () => {
    const instance = makeInstance("u-restart-2");
    instance.config.eventTask.autoRestart = true;
    instance.config.eventTask.autoRestartMaxTimes = 2;
    addStartPreset(instance, "resolve");
    instance.stopped();
    await flushMicrotasks();
    expect(instance.autoRestartCount).toBe(1);
  });

  it("autoRestartMaxTimes 达到后不再重启", () => {
    const instance = makeInstance("u-restart-3");
    instance.config.eventTask.autoRestart = true;
    instance.config.eventTask.autoRestartMaxTimes = 0;
    addStartPreset(instance, "resolve");
    const data = collectData(instance);
    instance.stopped();
    expect(instance.autoRestartCount).toBe(0);
    expect(protectionOf(instance).restartHistory).toEqual([]);
    expect(data.join("")).toContain(i18n.$t("TXT_CODE_894b8e52"));
  });

  it("自动重启失败时进入 catch", async () => {
    const instance = makeInstance("u-restart-4");
    instance.config.eventTask.autoRestart = true;
    instance.config.eventTask.autoRestartMaxTimes = -1;
    addStartPreset(instance, "reject");
    instance.stopped();
    await flushMicrotasks();
    expect(instance.autoRestartCount).toBe(0);
    expect(protectionOf(instance).restartHistory).toHaveLength(1);
  });

  it("重启保护已触发时直接启动保护", () => {
    const instance = makeInstance("u-restart-protect");
    instance.config.eventTask.autoRestart = true;
    const protection = protectionOf(instance);
    protection.protectionTriggered = true;
    const data = collectData(instance);
    instance.stopped();
    expect(protection.protectionTriggered).toBe(true);
    expect(protection.triggeredAt).not.toBeUndefined();
    expect(instance.config.eventTask.autoRestart).toBe(false);
    expect(data.join("")).toContain("重启保护已启动");
  });
});

describe("覆盖率补充：restart protection methods", () => {
  it("initRestartProtection 在缺失时重新创建", () => {
    const instance = makeInstance("u-rp-init");
    Reflect.deleteProperty(instance.config.eventTask, "restartProtection");
    instance.initRestartProtection();
    expect(protectionOf(instance).enabled).toBe(true);
  });

  it("shouldTriggerRestartProtection 窗口过滤与阈值", () => {
    vi.setSystemTime(1_000_000);
    setRestartWindow({ enabled: true, timeWindowMinutes: 5, maxRestarts: 2 });
    const instance = makeInstance("u-should-1");
    const protection = protectionOf(instance);
    protection.restartHistory = [1_000_000 - 60_000, 1_000_000 - 600_000];
    protection.protectionTriggered = false;
    expect(instance.shouldTriggerRestartProtection()).toBe(false);
    protection.restartHistory = [1_000_000 - 1_000, 1_000_000 - 2_000];
    expect(instance.shouldTriggerRestartProtection()).toBe(true);
  });

  it("shouldTriggerRestartProtection 在禁用时清理状态（保护触发/有历史/无状态）", () => {
    vi.setSystemTime(1_000_000);
    setRestartWindow({ enabled: false, timeWindowMinutes: 5, maxRestarts: 2 });
    const instance = makeInstance("u-should-2");
    const protection = protectionOf(instance);
    protection.restartHistory = [1_000_000 - 1_000];
    protection.protectionTriggered = true;
    protection.triggeredAt = 5;
    expect(instance.shouldTriggerRestartProtection()).toBe(false);
    expect(protection.protectionTriggered).toBe(false);
    expect(protection.triggeredAt).toBeUndefined();
    expect(protection.restartHistory).toEqual([]);

    protection.restartHistory = [1_000_000 - 1_000];
    expect(instance.shouldTriggerRestartProtection()).toBe(false);
    expect(protection.restartHistory).toEqual([]);

    expect(instance.shouldTriggerRestartProtection()).toBe(false);
  });

  it("shouldTriggerRestartProtection 在 protectionTriggered 时直接返回 true", () => {
    setRestartWindow({ enabled: true, timeWindowMinutes: 5, maxRestarts: 2 });
    const instance = makeInstance("u-should-3");
    protectionOf(instance).protectionTriggered = true;
    expect(instance.shouldTriggerRestartProtection()).toBe(true);
  });

  it("getRestartProtectionConfig 默认值、覆盖值与非法值回退", () => {
    const instance = makeInstance("u-rp-config");
    setRestartWindow(undefined);
    expect(instance.getRestartProtectionConfig()).toEqual({
      enabled: true,
      timeWindowMinutes: 5,
      maxRestarts: 5,
    });
    setRestartWindow({ enabled: true, timeWindowMinutes: 10, maxRestarts: 2 });
    expect(instance.getRestartProtectionConfig({ timeWindowMinutes: 0, maxRestarts: -1, enabled: false })).toEqual({
      enabled: false,
      timeWindowMinutes: 10,
      maxRestarts: 2,
    });
    expect(
      instance.getRestartProtectionConfig({ timeWindowMinutes: Number.NaN, maxRestarts: Number.POSITIVE_INFINITY })
    ).toEqual({ enabled: true, timeWindowMinutes: 10, maxRestarts: 2 });
    expect(
      instance.getRestartProtectionConfig({
        timeWindowMinutes: -1,
        maxRestarts: Number.NaN,
      })
    ).toEqual({ enabled: true, timeWindowMinutes: 10, maxRestarts: 2 });
    expect(instance.getRestartProtectionConfig(null)).toEqual({
      enabled: true,
      timeWindowMinutes: 10,
      maxRestarts: 2,
    });
    expect(instance.getRestartProtectionConfig({ enabled: undefined, timeWindowMinutes: 10, maxRestarts: 2 })).toEqual({
      enabled: true,
      timeWindowMinutes: 10,
      maxRestarts: 2,
    });

    setRestartWindow({ enabled: true, timeWindowMinutes: 0, maxRestarts: 0 });
    expect(instance.getRestartProtectionConfig({ timeWindowMinutes: -1, maxRestarts: -1 })).toEqual({
      enabled: true,
      timeWindowMinutes: 5,
      maxRestarts: 5,
    });

    setRestartWindow({ enabled: true, timeWindowMinutes: 999999, maxRestarts: 9999 });
    expect(instance.getRestartProtectionConfig()).toEqual({
      enabled: true,
      timeWindowMinutes: globalConfig.MAX_RESTART_WINDOW_MINUTES,
      maxRestarts: instanceBase.MAX_RESTART_HISTORY_ENTRIES,
    });
  });

  it("recordRestartAttempt 按开关记录并裁剪历史", () => {
    setRestartWindow({ enabled: false, timeWindowMinutes: 5, maxRestarts: 2 });
    const disabled = makeInstance("u-record-1");
    protectionOf(disabled).restartHistory = [1];
    protectionOf(disabled).totalRestarts = 0;
    disabled.recordRestartAttempt();
    expect(protectionOf(disabled).restartHistory).toEqual([1]);
    expect(protectionOf(disabled).totalRestarts).toBe(0);

    setRestartWindow({ enabled: true, timeWindowMinutes: 5, maxRestarts: 2 });
    const instance = makeInstance("u-record-2");
    const protection = protectionOf(instance);
    protection.restartHistory = [];
    instance.recordRestartAttempt();
    expect(protection.restartHistory).toHaveLength(1);
    expect(protection.totalRestarts).toBe(1);

    protection.restartHistory = Array.from({ length: 1000 }, (_value, index) => index);
    protection.totalRestarts = 0;
    instance.recordRestartAttempt();
    expect(protection.restartHistory).toHaveLength(1000);
    expect(protection.totalRestarts).toBe(1);
  });

  it("triggerRestartProtection 写入触发状态与日志", () => {
    vi.setSystemTime(1_000_000);
    const instance = makeInstance("u-trigger");
    instance.config.eventTask.autoRestart = true;
    const protection = protectionOf(instance);
    protection.restartHistory = [1_000_000 - 1_000];
    protection.totalRestarts = 7;
    const data = collectData(instance);
    instance.triggerRestartProtection();
    expect(protection.protectionTriggered).toBe(true);
    expect(protection.triggeredAt).toBe(1_000_000);
    expect(instance.config.eventTask.autoRestart).toBe(false);
    expect(data.join("")).toContain("重启保护已启动");
    expect(data.join("")).toContain("7");
  });

  it("resetRestartProtection 支持静默与恢复自动重启", () => {
    const instance = makeInstance("u-reset-rp");
    const protection = protectionOf(instance);
    protection.restartHistory = [1];
    protection.protectionTriggered = true;
    protection.triggeredAt = 5;
    instance.config.eventTask.autoRestart = false;
    const data = collectData(instance);
    instance.resetRestartProtection(undefined, { silent: true });
    expect(protection.protectionTriggered).toBe(false);
    expect(protection.triggeredAt).toBeUndefined();
    expect(protection.restartHistory).toEqual([]);
    expect(instance.config.eventTask.autoRestart).toBe(true);
    expect(data).toHaveLength(0);

    setRestartWindow({ enabled: true, timeWindowMinutes: 5, maxRestarts: 2 });
    instance.resetRestartProtection({ enabled: false });
    expect(protection.enabled).toBe(false);
    expect(instance.config.eventTask.autoRestart).toBe(true);
    expect(data.join("")).toContain("管理员已重置重启保护");
  });

  it("getRestartProtectionStatus 返回当前状态与窗口内次数", () => {
    vi.setSystemTime(1_000_000);
    setRestartWindow({ enabled: true, timeWindowMinutes: 5, maxRestarts: 5 });
    const instance = makeInstance("u-rp-status");
    const protection = protectionOf(instance);
    protection.restartHistory = [1_000_000 - 60_000, 1_000_000 - 600_000, 1_000_000 - 120_000];
    protection.totalRestarts = 7;
    protection.protectionTriggered = true;
    protection.triggeredAt = 5;
    expect(instance.getRestartProtectionStatus()).toEqual({
      enabled: true,
      totalRestarts: 7,
      protectionTriggered: true,
      triggeredAt: 5,
      recentRestarts: 2,
      timeWindowMinutes: 5,
      maxRestarts: 5,
    });
  });

  it("getRestartStopMessage 使用自定义文本或默认文本", () => {
    const instance = makeInstance("u-rp-message");
    globalConfiguration.config.restartStopMessage = "custom message";
    expect(instance.getRestartStopMessage()).toBe("custom message");
    globalConfiguration.config.restartStopMessage = "";
    expect(instance.getRestartStopMessage()).toBe("实例在短时间内频繁重启，自动重启保护已启动");
    globalConfiguration.config.restartStopMessage = 123;
    expect(instance.getRestartStopMessage()).toBe("实例在短时间内频繁重启，自动重启保护已启动");
    globalConfiguration.config.restartStopMessage = undefined;
    expect(instance.getRestartStopMessage()).toBe("实例在短时间内频繁重启，自动重启保护已启动");
  });
});

describe("覆盖率补充：terminal keyword triggers", () => {
  it("禁用/规则非数组/项目无效时返回空串", () => {
    const instance = makeInstance("u-kw-disabled");
    expect(instance.buildKeywordTriggerOutput("anything")).toBe("");
    setKeywords(false, [{ keyword: "a", message: "b" }]);
    expect(instance.buildKeywordTriggerOutput("a")).toBe("");
    globalConfiguration.config.terminalKeywordTriggers = undefined;
    expect(instance.buildKeywordTriggerOutput("a")).toBe("");
    setKeywords(true, "not-an-array");
    expect(instance.buildKeywordTriggerOutput("a")).toBe("");
    setKeywords(true, [
      null,
      123,
      { message: "missing keyword" },
      { keyword: "missing-message" },
      { keyword: "", message: "empty keyword" },
      { keyword: "bad", message: "" },
      { keyword: "((", message: "bad regex", matchMode: "regex" },
    ]);
    expect(instance.buildKeywordTriggerOutput("bad ((")).toBe("");
    expect(instance.buildKeywordTriggerOutput("")).toBe("");
  });

  it("规则归一化与各匹配模式", () => {
    vi.setSystemTime(2_000_000);
    const instance = makeInstance("u-kw-match");
    setKeywords(true, [
      {
        keyword: "ok1",
        message: "msg1",
        matchMode: "contains",
        caseSensitive: false,
        cooldownSeconds: 0,
      },
      {
        keyword: "equalskey",
        message: "msg2",
        matchMode: "equals",
        cooldownSeconds: 30,
      },
      {
        keyword: "RegexKey",
        message: "msg3",
        matchMode: "regex",
        caseSensitive: true,
        cooldownSeconds: 3.5,
      },
      {
        keyword: "rx\\d+",
        message: "msg4",
        matchMode: "regex",
        caseSensitive: false,
        cooldownSeconds: "bad",
      },
      {
        keyword: "disabled",
        message: "msg5",
        enabled: false,
        cooldownSeconds: 100,
      },
      {
        keyword: "hugecd",
        message: "msg6",
        cooldownSeconds: 99999,
      },
      {
        keyword: "negcd",
        message: "msg7",
        cooldownSeconds: -1,
      },
      {
        keyword: "weirdmode",
        message: "msg8",
        matchMode: "weird",
      },
      {
        keyword: "CaseExact",
        message: "caseexact-msg",
        matchMode: "contains",
        caseSensitive: true,
        cooldownSeconds: 0,
      },
      {
        keyword: "nl",
        message: "line1\r\nline2\rline3",
        cooldownSeconds: 0,
      },
    ]);

    const first = instance.buildKeywordTriggerOutput("xx \u001b[31mOK1\u001b[0m xx");
    expect(first).toContain("msg1");
    expect(first).toBeTruthy();
    expect(instance.buildKeywordTriggerOutput("")).toBe("");

    expect(instance.buildKeywordTriggerOutput("  EQUALSKEY  \nother")).toContain("msg2");
    expect(instance.buildKeywordTriggerOutput("RegexKey")).toContain("msg3");
    expect(instance.buildKeywordTriggerOutput("regexkey")).not.toContain("msg3");
    expect(instance.buildKeywordTriggerOutput("RX123")).toContain("msg4");
    expect(instance.buildKeywordTriggerOutput("disabled")).not.toContain("msg5");
    expect(instance.buildKeywordTriggerOutput("weirdmode")).toContain("msg8");
    expect(instance.buildKeywordTriggerOutput("CaseExact")).toContain("caseexact-msg");
    expect(instance.buildKeywordTriggerOutput("caseexact")).not.toContain("caseexact-msg");
    expect(instance.buildKeywordTriggerOutput("nl")).toContain("line1\nline2\nline3");
  });

  it("冷却时间内的重复命中被跳过，冷却为 0 时总是命中", () => {
    vi.setSystemTime(3_000_000);
    const instance = makeInstance("u-kw-cooldown");
    setKeywords(true, [{ keyword: "cd", message: "cdmsg", cooldownSeconds: 60 }]);
    expect(instance.buildKeywordTriggerOutput("cd")).toContain("cdmsg");
    expect(instance.buildKeywordTriggerOutput("cd")).toBe("");

    setKeywords(true, [{ keyword: "cd0", message: "cd0msg", cooldownSeconds: 0 }]);
    expect(instance.buildKeywordTriggerOutput("cd0")).toContain("cd0msg");
    expect(instance.buildKeywordTriggerOutput("cd0")).toContain("cd0msg");
  });

  it("超过 80 个关键字命中记录时裁剪最旧记录", () => {
    vi.setSystemTime(4_000_000);
    const instance = makeInstance("u-kw-cap");
    for (let round = 0; round < 5; round += 1) {
      const rules = Array.from({ length: 20 }, (_value, index) => ({
        keyword: "kw" + String(round * 20 + index),
        message: "cap",
        cooldownSeconds: 3600,
      }));
      setKeywords(true, rules);
      const text = rules.map((rule) => rule.keyword).join(" ");
      expect(instance.buildKeywordTriggerOutput(text)).not.toBe("");
    }
    expect(instance.keywordTriggerLastHit.size).toBe(80);
  });

  it("print 与 pushOutput 会追加关键字触发文本", () => {
    vi.setSystemTime(5_000_000);
    setKeywords(true, [{ keyword: "kw", message: "triggered", cooldownSeconds: 0 }]);
    const instance = makeInstance("u-kw-print");
    const data = collectData(instance);
    instance.print("kw");
    instance.pushOutput("kw");
    expect(data.join("")).toContain("triggered");
    expect(instance.outputBuffer.getCache().items.join("")).toContain("triggered");
  });
});
