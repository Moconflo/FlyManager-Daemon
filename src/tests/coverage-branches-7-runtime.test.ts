/**
 * 覆盖率补充测试：全局配置归一化/持久化、实例输出日志存取。
 *
 * 本文件在临时工作目录内运行，避免读写仓库 data/；全部依赖本地文件系统。
 */
import { afterAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const originalCwd = process.cwd();
const requireCjs = createRequire(path.join(originalCwd, "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}
const testGlobalConfiguration = api<{ createGlobalConfiguration(): unknown }>(
  "platform/global-config"
).createGlobalConfiguration();

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-branches-7-runtime-"));
const savedMasterKeyEnv = process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
process.chdir(tmpRoot);
process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = path.join(tmpRoot, "master.key");

afterAll(() => {
  process.chdir(originalCwd);
  if (savedMasterKeyEnv === undefined) delete process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
  else process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = savedMasterKeyEnv;
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

type JsonObject = Record<string, unknown>;
function asRecord(value: unknown): JsonObject {
  return value as JsonObject;
}
function asStrings(value: unknown): string[] {
  return value as string[];
}

describe("覆盖率补充：platform/global-config 归一化生长边界", () => {
  interface GlobalConfigModule {
    MAX_DAEMON_FILE_TASKS: number;
    MAX_DAEMON_PUBLIC_DOWNLOADS: number;
    MAX_PORT_ASSIGN_INTERVAL: number;
    Config: new () => JsonObject;
    normalizeDaemonConfigGrowthBounds(config: JsonObject): JsonObject;
  }
  const mod = api<GlobalConfigModule>("platform/global-config");

  it("默认值与整数上下界", () => {
    const config = new mod.Config();
    expect(config.version).toBe(3);
    expect(config.ip).toBe("127.0.0.1");
    expect(config.key).not.toBe(config.adminKey);
    expect(mod.normalizeDaemonConfigGrowthBounds(config)).toBe(config);
    expect(config.maxFileTask).toBe(2);
    expect(config.maxDownloadFromUrlFileCount).toBe(1);
    expect(config.portAssignInterval).toBe(5);

    config.maxFileTask = 999;
    config.maxDownloadFromUrlFileCount = -1;
    config.portAssignInterval = 0;
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.maxFileTask).toBe(mod.MAX_DAEMON_FILE_TASKS);
    expect(config.maxDownloadFromUrlFileCount).toBe(0);
    expect(config.portAssignInterval).toBe(1);

    config.maxFileTask = "bad";
    config.maxDownloadFromUrlFileCount = "bad";
    config.portAssignInterval = "bad";
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.maxFileTask).toBe(2);
    expect(config.maxDownloadFromUrlFileCount).toBe(1);
    expect(config.portAssignInterval).toBe(5);

    config.maxDownloadFromUrlFileCount = 9999;
    config.portAssignInterval = 9999;
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.maxDownloadFromUrlFileCount).toBe(mod.MAX_DAEMON_PUBLIC_DOWNLOADS);
    expect(config.portAssignInterval).toBe(mod.MAX_PORT_ASSIGN_INTERVAL);
  });

  it("端口范围与当前端口夹取", () => {
    const config = new mod.Config();
    config.allocatablePortRange = "bad";
    config.currentAllocatablePort = 0;
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.allocatablePortRange).toEqual([10010, 65500]);
    expect(config.currentAllocatablePort).toBe(10010);

    config.allocatablePortRange = [0, 70000];
    config.currentAllocatablePort = 999999;
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.allocatablePortRange).toEqual([1, 65535]);
    expect(config.currentAllocatablePort).toBe(65535);

    config.allocatablePortRange = [65534, "bad"];
    config.currentAllocatablePort = "bad";
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.allocatablePortRange).toEqual([10010, 65500]);
    expect(config.currentAllocatablePort).toBe(10010);
  });

  it("字符串列表去重/类型过滤/截断/条数上限", () => {
    const config = new mod.Config();
    config.whiteListPanelIps = "bad";
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.whiteListPanelIps).toEqual([]);

    config.whiteListPanelIps = ["dup", "dup", "", null, {}, 42, "x".repeat(600)];
    mod.normalizeDaemonConfigGrowthBounds(config);
    const list = asStrings(config.whiteListPanelIps);
    expect(list).toHaveLength(3);
    expect(list[0]).toBe("dup");
    expect(list[1]).toBe("42");
    expect(list[2]).toBe("x".repeat(512));

    config.whiteListPanelIps = Array.from({ length: 300 }, (_item, index) => "ip" + index);
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(asStrings(config.whiteListPanelIps)).toHaveLength(256);
  });

  it("forbiddenDownloadFiles 归一化", () => {
    const config = new mod.Config();
    config.forbiddenDownloadFiles = "bad";
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(asRecord(config.forbiddenDownloadFiles).global).toEqual([]);
    expect(asRecord(config.forbiddenDownloadFiles).dockerImages).toEqual({});

    config.forbiddenDownloadFiles = { global: "bad", dockerImages: [] };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(asRecord(config.forbiddenDownloadFiles).global).toEqual([]);
    expect(asRecord(config.forbiddenDownloadFiles).dockerImages).toEqual({});

    // 原型链继承属性、保留键、重复值与访问器属性。
    const source = Object.create({ inherited: ["inherited-value"] }) as JsonObject;
    source.own = ["a", "a", "b", 7];
    Object.defineProperty(source, "__proto__", { enumerable: true, value: ["p"] });
    source.prototype = ["p"];
    Object.defineProperty(source, "constructor", { enumerable: true, value: ["c"] });
    Object.defineProperty(source, "accessor", {
      enumerable: true,
      get() {
        return ["accessor-value"];
      },
    });
    config.forbiddenDownloadFiles = { global: ["g"], dockerImages: source };
    mod.normalizeDaemonConfigGrowthBounds(config);
    const images = asRecord(asRecord(config.forbiddenDownloadFiles).dockerImages);
    expect(Object.keys(images)).toEqual(["own"]);
    expect(images.own).toEqual(["a", "b", "7"]);
    expect(asRecord(config.forbiddenDownloadFiles).global).toEqual(["g"]);

    const many: JsonObject = {};
    for (let index = 0; index < 260; index += 1) many["img" + index] = ["v"];
    config.forbiddenDownloadFiles = { global: [], dockerImages: many };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(Object.keys(asRecord(asRecord(config.forbiddenDownloadFiles).dockerImages))).toHaveLength(256);

    const longKey = "k".repeat(2000);
    config.forbiddenDownloadFiles = { global: [], dockerImages: { [longKey]: ["v"] } };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(Object.keys(asRecord(asRecord(config.forbiddenDownloadFiles).dockerImages))[0]).toHaveLength(1024);

    config.forbiddenDownloadFiles = { global: [], dockerImages: { "": ["v"], valid: ["ok"] } };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(Object.keys(asRecord(asRecord(config.forbiddenDownloadFiles).dockerImages))).toEqual(["valid"]);
  });

  it("proxyService / restartProtection / terminalKeywordTriggers", () => {
    const config = new mod.Config();
    config.proxyService = { autoProxyImages: "bad" };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(asRecord(config.proxyService).autoProxyImages).toEqual([]);

    config.proxyService = { autoProxyImages: ["img", "img", 5, null] };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(asRecord(config.proxyService).autoProxyImages).toEqual(["img", "5"]);

    config.restartProtectionConfig = null;
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.restartProtectionConfig).toEqual({ enabled: true, timeWindowMinutes: 5, maxRestarts: 5 });

    config.restartProtectionConfig = { enabled: false, timeWindowMinutes: 0, maxRestarts: 99999 };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.restartProtectionConfig).toEqual({ enabled: false, timeWindowMinutes: 1, maxRestarts: 1000 });

    config.restartProtectionConfig = { enabled: true, timeWindowMinutes: 99999, maxRestarts: 0 };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.restartProtectionConfig).toEqual({
      enabled: true,
      timeWindowMinutes: 10080,
      maxRestarts: 1,
    });

    config.restartStopMessage = 123;
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.restartStopMessage).toBe("实例在短时间内频繁重启，自动重启保护已启动");
    config.restartStopMessage = "   ";
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.restartStopMessage).toBe("实例在短时间内频繁重启，自动重启保护已启动");
    config.restartStopMessage = "x".repeat(5000);
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.restartStopMessage).toHaveLength(4096);
    config.restartStopMessage = "keep";
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.restartStopMessage).toBe("keep");

    config.terminalKeywordTriggers = undefined;
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.terminalKeywordTriggers).toEqual({ enabled: false, rules: [] });

    config.terminalKeywordTriggers = { enabled: true, rules: "bad" };
    mod.normalizeDaemonConfigGrowthBounds(config);
    expect(config.terminalKeywordTriggers).toEqual({ enabled: true, rules: [] });

    config.terminalKeywordTriggers = {
      enabled: true,
      rules: Array.from({ length: 25 }, (_item, index) => ({
        keyword: "k" + index,
        message: "m" + index,
        enabled: index % 2 === 0,
        matchMode: index % 3 === 0 ? "regex" : "bad",
        caseSensitive: true,
        cooldownSeconds: 99999,
      })),
    };
    mod.normalizeDaemonConfigGrowthBounds(config);
    const trigger = asRecord(config.terminalKeywordTriggers);
    const rules = trigger.rules as JsonObject[];
    expect(rules).toHaveLength(20);
    expect(rules[0]).toMatchObject({
      keyword: "k0",
      message: "m0",
      enabled: true,
      matchMode: "regex",
      caseSensitive: true,
      cooldownSeconds: 3600,
    });
    expect(rules[1]).toMatchObject({ enabled: false, matchMode: "contains" });
    expect(rules[2]).toMatchObject({ enabled: true, matchMode: "contains" });

    config.terminalKeywordTriggers = {
      enabled: false,
      rules: [
        null,
        { keyword: 1, message: 2, matchMode: "equals", enabled: true, cooldownSeconds: -5 },
        { keyword: "k".repeat(1000), message: "m".repeat(5000), matchMode: "contains" },
        { matchMode: "regex", caseSensitive: false },
      ],
    };
    mod.normalizeDaemonConfigGrowthBounds(config);
    const mixed = asRecord(config.terminalKeywordTriggers);
    const mixedRules = mixed.rules as JsonObject[];
    expect(mixed.enabled).toBe(false);
    expect(mixedRules).toHaveLength(4);
    expect(mixedRules[0]).toEqual({
      keyword: "",
      message: "",
      enabled: true,
      matchMode: "contains",
      caseSensitive: false,
      cooldownSeconds: 30,
    });
    expect(mixedRules[1]).toMatchObject({
      keyword: "",
      message: "",
      enabled: true,
      matchMode: "equals",
      cooldownSeconds: 0,
    });
    expect(mixedRules[2]).toMatchObject({
      keyword: "k".repeat(640),
      message: "m".repeat(4096),
      enabled: true,
      matchMode: "contains",
    });
    expect(mixedRules[3]).toMatchObject({
      enabled: true,
      matchMode: "regex",
      caseSensitive: false,
      cooldownSeconds: 30,
    });
  });
});

describe("覆盖率补充：platform/global-config 加载/持久化", () => {
  interface StorageLike {
    store(moduleName: string, id: string, value: unknown): void;
  }
  interface ConfigManagerLike {
    config: JsonObject;
    persistedSnapshot: JsonObject | null;
    clone<T>(value: T): T;
    restoreInPlace(snapshot: JsonObject): void;
    persist(value: JsonObject): void;
    unseal(value: unknown): unknown;
    load(): void;
    store(): void;
  }
  interface GlobalConfigManagerModule {
    Config: new () => JsonObject;
    createGlobalConfiguration(): ConfigManagerLike;
  }
  const mod = api<GlobalConfigManagerModule>("platform/global-config");
  const storage = api<{ default: StorageLike }>("platform/subsystem-new").default;

  it("冷启动/重载/坏字段迁移/有效字段保留/内存快照", () => {
    const manager = mod.createGlobalConfiguration();
    fs.rmSync(path.join(tmpRoot, "data"), { recursive: true, force: true });
    manager.load();
    expect(Array.isArray(manager.config.whiteListPanelIps)).toBe(true);
    expect(typeof manager.config.key).toBe("string");
    expect(manager.persistedSnapshot).not.toBeNull();

    manager.load();
    expect(manager.persistedSnapshot).not.toBeNull();
    manager.store();
    expect(manager.persistedSnapshot).not.toBeNull();

    expect(manager.unseal(null)).toBeNull();
    expect(manager.unseal("plain")).toBe("plain");
    const unsealed = asRecord(manager.unseal({ key: "k", adminKey: "a" }));
    expect(unsealed.key).toBe("k");
    expect(unsealed.adminKey).toBe("a");

    const snapshot = manager.clone(manager.config);
    const originalMax = manager.config.maxFileTask;
    manager.config.maxFileTask = 1;
    manager.restoreInPlace(snapshot);
    expect(manager.config.maxFileTask).toBe(originalMax);

    // 几乎全字段非法的旧配置。
    storage.store("Config", "global", {
      adminKey: "",
      version: 2,
      key: "legacy-key",
      maxDownloadFromUrlFileCount: -1,
      whiteListPanelIp: "bad",
      whiteListPanelIps: "bad",
      ssl: "bad",
      sslPemPath: 1,
      sslKeyPath: 2,
      archiveSecurity: null,
      forbiddenDownloadFiles: null,
      proxyService: null,
      restartProtectionConfig: null,
      restartStopMessage: "   ",
      terminalKeywordTriggers: null,
    });
    manager.load();
    expect(manager.config.version).toBe(3);
    expect(manager.config.maxDownloadFromUrlFileCount).toBe(1);
    expect(manager.config.whiteListPanelIp).toBe(true);
    expect(Array.isArray(manager.config.whiteListPanelIps)).toBe(true);
    expect(manager.config.ssl).toBe(false);
    expect(manager.config.sslPemPath).toBe("");
    expect(manager.config.sslKeyPath).toBe("");
    expect(manager.config.archiveSecurity).toMatchObject({ maxEntries: 10000 });
    expect(asRecord(manager.config.forbiddenDownloadFiles).global).toEqual([]);
    expect(Object.keys(asRecord(asRecord(manager.config.forbiddenDownloadFiles).dockerImages))).toEqual([]);
    expect(asRecord(manager.config.proxyService).mode).toBe("disabled");
    expect(manager.config.restartProtectionConfig).toEqual({
      enabled: true,
      timeWindowMinutes: 5,
      maxRestarts: 5,
    });
    expect(manager.config.restartStopMessage).toBe("实例在短时间内频繁重启，自动重启保护已启动");
    expect(manager.config.terminalKeywordTriggers).toEqual({ enabled: false, rules: [] });

    // 字段类型合法、只需补齐嵌套默认值的旧配置。
    storage.store("Config", "global", {
      adminKey: "existing-admin",
      key: "existing-key",
      version: 3,
      maxDownloadFromUrlFileCount: 2,
      whiteListPanelIp: false,
      whiteListPanelIps: ["1.1.1.1"],
      ssl: true,
      sslPemPath: "pem",
      sslKeyPath: "key",
      archiveSecurity: {
        maxEntries: 10,
        maxExpandedBytes: 20,
        maxExpansionRatio: 2.5,
        allowLegacyNonZipExtraction: true,
      },
      forbiddenDownloadFiles: { global: ["a"], dockerImages: { img: ["x"] } },
      proxyService: {
        autoProxyImages: ["img"],
        tunnel: { key: "tunnel" },
        pool: { provider: { key: "provider" } },
        stats: {},
      },
      restartProtectionConfig: { enabled: false, timeWindowMinutes: 1, maxRestarts: 1 },
      restartStopMessage: "keep-message",
      terminalKeywordTriggers: {
        enabled: true,
        rules: [{ keyword: "k", message: "m", enabled: false, matchMode: "equals" }],
      },
    });
    manager.load();
    expect(manager.config.maxDownloadFromUrlFileCount).toBe(2);
    expect(manager.config.whiteListPanelIp).toBe(false);
    expect(manager.config.whiteListPanelIps).toEqual(["1.1.1.1"]);
    expect(manager.config.ssl).toBe(true);
    expect(manager.config.archiveSecurity).toEqual({
      maxEntries: 10,
      maxExpandedBytes: 20,
      maxExpansionRatio: 2.5,
      allowLegacyNonZipExtraction: true,
    });
    expect(asRecord(manager.config.forbiddenDownloadFiles).global).toEqual(["a"]);
    expect(asRecord(asRecord(manager.config.forbiddenDownloadFiles).dockerImages).img).toEqual(["x"]);
    expect(asRecord(asRecord(manager.config.proxyService).autoProxyImages)).toEqual(["img"]);
    expect(asRecord(manager.config.proxyService).mode).toBe("disabled");
    expect(asRecord(manager.config.proxyService).defaultPolicy).toBe("inherit");
    expect(manager.config.restartProtectionConfig).toEqual({
      enabled: false,
      timeWindowMinutes: 1,
      maxRestarts: 1,
    });
    expect(manager.config.restartStopMessage).toBe("keep-message");
    expect(asRecord(manager.config.terminalKeywordTriggers).enabled).toBe(true);
  });
});

describe("覆盖率补充：instances/output/output-log-store 实例日志存取", () => {
  interface LogStoreLike {
    maxBytes: number;
    logDir: string;
    fileName(name: string): string;
    fileManager(): unknown;
    assertLogDirectoryUnchanged(): void;
    tailBounded(value: string): Buffer;
    append(name: string, value: string): Promise<void>;
    read(name: string): Promise<string | undefined>;
    remove(name: string): Promise<boolean>;
  }
  interface OutputLogModule {
    INSTANCE_OUTPUT_LOG_MAX_BYTES: number;
    INSTANCE_OUTPUT_LOG_DIRECTORY: string;
    InstanceLogStore: new (filePath: string, maxBytes?: number, globalConfiguration?: unknown) => LogStoreLike;
    instanceOutputLogStore: LogStoreLike;
  }
  const mod = api<OutputLogModule>("instances/output/output-log-store");
  const BaseInstanceLogStore = mod.InstanceLogStore;
  mod.InstanceLogStore = class extends BaseInstanceLogStore {
    constructor(filePath: string, maxBytes?: number) {
      super(filePath, maxBytes, testGlobalConfiguration);
    }
  };

  it("构造限制/文件名校验/tailBounded", () => {
    const dir = path.join(tmpRoot, "log-bounds");
    for (const bad of [0, -1, 1.5, mod.INSTANCE_OUTPUT_LOG_MAX_BYTES + 1]) {
      expect(() => new mod.InstanceLogStore(dir, bad)).toThrow("invalid instance log size limit");
    }
    const store = new mod.InstanceLogStore(dir, 4);
    expect(store.fileName("abc_1-2")).toBe("abc_1-2.log");
    for (const bad of ["", "a/b", "a\\b", "a.b", "a b", "x".repeat(129)]) {
      expect(() => store.fileName(bad)).toThrow("DMN-07: illegal instance log path");
    }
    expect(store.tailBounded("abcdef").toString("utf8")).toBe("cdef");
    expect(store.tailBounded("😀a").toString("utf8")).toBe("a");
    const tiny = new mod.InstanceLogStore(dir, 2);
    expect(tiny.tailBounded("😀").toString("utf8")).toBe("");
    expect(tiny.tailBounded("abc").toString("utf8")).toBe("bc");
  });

  it("append/read/remove 与非法文件/链接防护", async () => {
    const dir = path.join(tmpRoot, "logs");
    const store = new mod.InstanceLogStore(dir, 8);
    await store.append("test", "hello");
    expect(await store.read("test")).toBe("hello");
    await store.append("test", "world");
    expect(await store.read("test")).toBe("world");
    expect(await store.read("missing")).toBeUndefined();
    expect(await store.remove("missing")).toBe(false);
    expect(await store.remove("test")).toBe(true);
    expect(await store.read("test")).toBeUndefined();

    fs.writeFileSync(path.join(dir, "big.log"), "x".repeat(20));
    await expect(store.read("big")).rejects.toThrow("exceeds its read limit");

    fs.mkdirSync(path.join(dir, "dir.log"));
    await expect(store.remove("dir")).rejects.toThrow("illegal instance log path");

    fs.writeFileSync(path.join(dir, "target.txt"), "target");
    fs.symlinkSync(path.join(dir, "target.txt"), path.join(dir, "sym.log"));
    await expect(store.remove("sym")).rejects.toThrow();
    await expect(store.read("sym")).rejects.toThrow();
  });

  it("目录身份/未初始化身份与替换目录防护", () => {
    const freshDir = path.join(tmpRoot, "logs-fresh");
    fs.mkdirSync(freshDir, { recursive: true });
    const fresh = new mod.InstanceLogStore(freshDir);
    expect(() => fresh.assertLogDirectoryUnchanged()).toThrow("illegal instance log path");

    const fileDir = path.join(tmpRoot, "logs-file");
    fs.writeFileSync(fileDir, "not a directory");
    const fileStore = new mod.InstanceLogStore(fileDir);
    expect(() => fileStore.assertLogDirectoryUnchanged()).toThrow("illegal instance log path");

    const replacedDir = path.join(tmpRoot, "logs-replaced");
    const replaced = new mod.InstanceLogStore(replacedDir, 8);
    replaced.fileManager();
    fs.renameSync(replacedDir, replacedDir + "-old");
    fs.mkdirSync(replacedDir, { recursive: true });
    expect(() => replaced.fileManager()).toThrow("illegal instance log path");

    const linkDir = path.join(tmpRoot, "logs-link");
    const linkTarget = path.join(tmpRoot, "logs-link-target");
    fs.mkdirSync(linkTarget, { recursive: true });
    fs.symlinkSync(linkTarget, linkDir);
    const linkStore = new mod.InstanceLogStore(linkDir);
    expect(() => linkStore.fileManager()).toThrow("illegal instance log path");
  });
});
