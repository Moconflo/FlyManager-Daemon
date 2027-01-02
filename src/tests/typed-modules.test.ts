import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(
    config?: { entry: string },
    modulesRoot?: string
  ): ((spec: string) => unknown) & Record<string, unknown>;
  resolveModulePath(spec: string, modulesRoot?: string): string | null;
};

const req = runtime.createIsolatedTestLoader();

function api<T>(spec: string): T {
  return req(spec) as T;
}

const globalConfiguration = api<{ createGlobalConfiguration(): unknown }>(
  "platform/global-config"
).createGlobalConfiguration();
const instanceTasksService = api<{ createInstanceTasks(globalConfiguration?: unknown): unknown }>(
  "instances/lifecycle/instance-tasks"
).createInstanceTasks(globalConfiguration);
const uploadManager = new (api<{
  UploadManager: new (janitor?: boolean) => unknown;
}>("files/upload/upload-manager").UploadManager)(false);
const publicDownloadService = new (api<{
  PublicDownloadService: new () => unknown;
}>("files/download/max-concurrent-public").PublicDownloadService)();

interface RouterAppLike {
  on(...args: unknown[]): unknown;
  listenerCount(eventName: string): number;
  eventNames(): string[];
}

interface RouterNavigationModule {
  createNavigationRuntime(services?: unknown): {
    routerApp: RouterAppLike;
    navigation: (...args: unknown[]) => unknown;
  };
}

interface ResponseInstance {
  uuid: string;
  socket: string;
  session: string;
  event: string;
  response(value: unknown): unknown;
}

interface CircularBufferLike {
  push(value: unknown): void;
  snapshot(): unknown[];
  getCache(): { items: unknown[]; wasDeleted: boolean };
  pushLog(text: string): void;
}

interface ThrottleTransformLike {
  on(event: "data", listener: (chunk: Buffer) => void): unknown;
  on(event: "end", listener: () => void): unknown;
  on(event: "error", listener: (err: unknown) => void): unknown;
  end(data: string): void;
}

interface BaseCommandLike {
  info: unknown;
  exec(value: unknown): Promise<unknown>;
  stop(value: unknown): Promise<unknown>;
}

interface PresetExecutor {
  exec(owner: unknown, value: unknown): Promise<{ owner: unknown; value: unknown }>;
}

interface PresetCommandManagerLike {
  setPreset(name: string, executor: PresetExecutor): void;
  getPreset(name: string): PresetExecutor | undefined;
  execPreset(name: string, value?: unknown): Promise<unknown>;
  clearPreset(): void;
}

interface TtyResizeCommandLike {
  exec(ctx: {
    process: { resize?: (w: number, h: number) => unknown };
    computeTerminalSize(): { w: number; h: number };
  }): Promise<unknown>;
}

interface ImageUpdateContext {
  config: { processType: string; docker?: { image?: string } };
  status(): number;
  process?: {
    container?: { inspect(): Promise<{ State?: { Running?: boolean }; Image?: string }> };
  };
}

interface LifeCycleTaskLike {
  status: number;
  start(): void;
  stop(): void;
}

interface LifeCycleTaskManagerLike {
  registerLifeCycleTask(task: LifeCycleTaskLike): void;
  execLifeCycleTask(value: number): void;
  clearLifeCycleTask(): void;
}

interface TtyResizeContainerCommandLike {
  exec(ctx: {
    process: { container: { resize(size: { h: number; w: number }): unknown } };
    computeTerminalSize(): { h: number; w: number };
  }): Promise<unknown>;
}

interface RedactedInstanceConfig {
  rconPassword?: unknown;
  rconPasswordConfigured?: unknown;
  extraServiceConfig: { openFrpToken?: unknown; openFrpTokenConfigured?: unknown };
  proxy: { customProxy: { password?: unknown; passwordConfigured?: unknown } };
}

interface RedactedProxyService {
  tunnel: { keyConfigured?: unknown };
  pool: { provider: { keyConfigured?: unknown } };
}

interface DownloadProgressMeterLike {
  readonly snapshot: { percentage: number; speed: number };
  setTotalBytes(value: number): void;
  addChunk(value: number, time: number): void;
  finish(): void;
}

interface UpdateCommandContext {
  setLock(value: boolean): void;
  locked: boolean;
  asynchronousTask?: unknown;
  status(value: number): void;
  current?: number;
}

interface GeneralUpdateCommandLike {
  stopped(ctx: UpdateCommandContext): void;
}

interface DispatcherLike {
  info: string;
  exec(value: unknown): Promise<void>;
}

interface ProcessConfigLike {
  read(): Promise<unknown>;
  write(value: unknown): Promise<unknown>;
  exists(): boolean;
  parse(value: unknown): unknown;
}

interface CpuNewLike {
  requestCount: number;
  getSystemChartArray(): unknown[];
  emitCountEvent(name: string): void;
  eventCount(name: string): number;
  addRequestCount(): void;
}

interface StreamListenerSocket {
  id: string;
  connected: boolean;
  emitted: Array<[string, unknown]>;
  emit(eventName: string, data: unknown): void;
}

interface StreamListenerRegistryLike {
  requestForward(socket: StreamListenerSocket, uuid: string): void;
  forward(uuid: string, log: string): void;
  hasListenInstance(uuid: string): boolean;
  cannelForward(socket: StreamListenerSocket, uuid: string): boolean;
}

interface DownloadTicketMonitorLike {
  register(ticket: { password: string; instanceUuid: string; expiresAt: number }): boolean;
  getStatus(query: { password: string; instanceUuid: string }): { state: string };
  markAccepted(password: string): boolean;
}

interface DockerManagerLike {
  getDocker(): unknown;
}

interface DockerManagerConstructor {
  new (): DockerManagerLike;
  setBuilderProgress(name: string, value: number): void;
  getBuilderProgress(name: string): number;
}

interface DownloadSessionManagerLike {
  begin(ctx: { instanceUuid: string; accessGrantUuid: string }): unknown;
  count(ctx?: { instanceUuid: string }): number;
  revoke(ctx: { instanceUuid: string; accessGrantUuid: string }): number;
}

interface PacketLike {
  uuid: string | null;
  status: number;
  event: string | null;
  data: unknown;
}

interface SocketSessionLike {
  uuid: string;
  event: string;
  socket: { emit(eventName: string, data: { data: unknown }): void };
}

interface StopCommandModule {
  STOP_FORCE_KILL_TIMEOUT_MS: number;
  default: new () => { info: string };
}

interface RestartPollModule {
  RESTART_POLL_INTERVAL_MS: number;
  default: new () => { info: string };
}

interface LegacyPingCommandLike {
  createOfflineStatus(): { online: boolean };
  parseLegacyListPing(buffer: Buffer): { version: string; motd: string; online: boolean };
}

interface MinecraftPingCommandLike {
  exec(ctx: { config: { pingConfig: Record<string, unknown> } }): Promise<unknown>;
}

interface QueryMapWrapperLike {
  select(predicate: (item: { id: number }) => boolean): unknown[];
  page(
    items: unknown[],
    page: number,
    pageSize: number
  ): { page: number; pageSize: number; maxPage: number; data: unknown[] };
}

interface LocalFileSourceLike {
  selectPage(query: Record<string, unknown>, page: number, pageSize: number): { total: number; data: unknown[] };
}

interface UploadSessionManagerLike {
  begin(ctx: { instanceUuid: string; accessGrantUuid: string }, expiresAt: number): unknown;
  count(): number;
  cancel(session: unknown): boolean;
}

type StreamLeaseSession = Record<string, unknown>;

interface InstanceConfigLike {
  nickname: string;
  processType: string;
  docker: { networkMode: string };
}

interface AsyncTaskLike {
  taskId: string;
  start(): Promise<void>;
  stop(): Promise<void>;
  isStopped(): boolean;
}

interface OutputLogBufferLike {
  pending: Map<string, string>;
  append(instanceUuid: string, text: string): void;
  discard(instanceUuid: string): void;
}

interface MissionLike {
  name: string;
  parameter: { instanceUuid: string };
  count: number;
  start: number;
  end: number;
}

interface MissionPassportLike {
  registerMission(password: string, mission: MissionLike): void;
  peekMission(password: string, name: string): { count: number };
  consumeMission(password: string, name: string): { count: number };
  revokeDownloadMissions(grant: { instanceUuid: string; accessGrantUuid: string }): number;
  deleteMission(password: string): boolean;
}

interface DockerCpuMaxStatsModule {
  calculateContainerUsage(stats: unknown): number | undefined;
  selectDockerNetworkStats(network: unknown): {
    shouldSample: boolean;
    counters: { rxBytes: number; txBytes: number };
  };
  buildDockerStatsSnapshot(
    stats: unknown,
    network: unknown,
    idle: number
  ): {
    memoryUsagePercent: number;
  };
}

interface DockerPlanModule {
  compilePortPlan(
    ports: string[],
    map: (value: string) => string,
    error1: () => Error,
    error2: () => Error
  ): { published: Array<{ host: number; container: number; protocol: string }> };
  compileVolumePlan(
    volumes: string[],
    error1: () => Error,
    error2: () => Error
  ): Array<{ hostPath: string; containerPath: string }>;
  calculateResourceLimits(config: unknown, error: (value: string) => Error): { memory: number };
  collectEnvironment(entries: unknown[]): { values: Map<string, string>; passthrough: string[] };
}

interface GlobalConfigSnapshot {
  ip: string;
  port: number;
  version: number;
  proxyService: { mode: string; [key: string]: unknown };
  [key: string]: unknown;
}

interface NormalizedGlobalConfig {
  maxFileTask: number;
  maxDownloadFromUrlFileCount: number;
  portAssignInterval: number;
  whiteListPanelIps: string[];
  forbiddenDownloadFiles: { global: string[]; dockerImages: Record<string, string[]> };
  proxyService: { autoProxyImages: string[] };
  terminalKeywordTriggers: { rules: Array<{ matchMode: string }> };
}

interface GlobalConfigModule {
  Config: new () => GlobalConfigSnapshot;
  normalizeDaemonConfigGrowthBounds(value: Record<string, unknown>): NormalizedGlobalConfig;
  createGlobalConfiguration(): { load(): void };
}

interface ProcessWrapperLike {
  on(event: "data", listener: (chunk: string) => void): unknown;
  start(): Promise<boolean>;
}

interface StartErrorProcessModule {
  ProcessWrapper: new (command: string, args: string[], cwd: string) => ProcessWrapperLike;
  killProcess(pid: unknown, processRef: { kill: () => boolean }): boolean;
}

interface QuickInstallModule {
  MAX_QUICK_INSTALL_DOWNLOAD_BYTES: number;
  QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS: number;
  QuickInstallTask: { TYPE: string };
  createQuickInstallTask(url: string, name: string): unknown;
}

interface UploadWriterLike {
  isLeaseActive(): boolean;
  ownsMission(instanceUuid: string, token: string): boolean;
  matchesAccessGrant(grant: unknown): boolean;
  getAffectedPaths(): string[];
}

interface UploadLeaseModule {
  UPLOAD_LEASE_EXPIRED_MESSAGE: string;
  UPLOAD_ACCESS_REVOKED_MESSAGE: string;
  default: new (...args: unknown[]) => UploadWriterLike;
}

interface ScheduleManagerModule {
  ScheduleActionTypeEnum: { Delay: string };
  ScheduleTypeEnum: { Interval: number };
  MAX_SCHEDULED_TASKS: number;
  MAX_SCHEDULE_DELAY_MS: number;
  createScheduleManager(instanceTasks?: unknown): {
    listScheduleJob(name: string): unknown[];
    normalizeTask(value: unknown): unknown;
  };
}

interface PqcCryptoModule {
  getPqcStatus(): { node: string };
  isSealed(value: unknown): boolean;
  openField(value: unknown, context?: unknown): unknown;
  SEALED_PREFIX: string;
  PQ_TLS_GROUPS: string;
}

interface StorageExportModule {
  default: { DATA_PATH: string; PRIVATE_FILE_MODE: number };
  MAX_STORAGE_FILE_BYTES: number;
  assertStorageTextSize(value: unknown, label?: string): unknown;
}

interface UploadManagerModule {
  UploadManager: { timeout: number; new (janitor?: boolean): { getByPathInside(...args: unknown[]): unknown } };
}

interface InstanceTasksModule {
  createInstanceTasks(globalConfiguration?: unknown): {
    getInstances(...args: unknown[]): unknown;
    loadInstances(...args: unknown[]): unknown;
    exit(...args: unknown[]): unknown;
  };
}

interface DockerProxyServiceModule {
  DockerProxyService: new (globalConfiguration: unknown) => {
    getStatus(...args: unknown[]): unknown;
    init(...args: unknown[]): unknown;
  };
}

interface FileManagerClassModule {
  default: {
    checkFileName(...args: unknown[]): unknown;
    prototype: { checkPath(...args: unknown[]): unknown };
    DANGEROUS_REAL_PREFIXES: string[];
  };
}

interface InstanceBaseClassModule {
  default: {
    STATUS_STOP: number;
    STATUS_RUNNING: number;
    TYPE_MINECRAFT_JAVA: string;
    prototype: { execPreset(...args: unknown[]): unknown };
  };
}

describe("模块契约测试（基础模块）", () => {
  it("formatTime / sleep", async () => {
    const mod = api<{ formatTime(v: number): string; sleep(ms: number): Promise<void> }>("shared/sleep-format-time");
    expect(mod.formatTime(59)).toBe("59s");
    expect(mod.formatTime(61)).toBe("1m 1s");
    await expect(mod.sleep(1)).resolves.toBeUndefined();
  });

  it("arrayUnique 支持无索引与按字段去重", () => {
    const mod = api<{
      arrayUnique<T>(value: T[], index?: keyof T): T[];
    }>("shared/array-unique");
    expect(mod.arrayUnique([1, 1, 2])).toEqual([1, 2]);
    expect(
      mod.arrayUnique(
        [
          { id: 1, n: "a" },
          { id: 1, n: "b" },
          { id: 2, n: "c" },
        ],
        "id"
      )
    ).toEqual([
      { id: 1, n: "a" },
      { id: 2, n: "c" },
    ]);
  });

  it("removeTrail 仅在结尾匹配时截断", () => {
    const mod = api<{ removeTrail(text: string, suffix: string): string }>("shared/remove-trail");
    expect(mod.removeTrail("abc/", "/")).toBe("abc");
    expect(mod.removeTrail("abc", "/")).toBe("abc");
  });

  it("密钥打码与错误元数据白名单", () => {
    const mod = api<{
      secretConfiguredLogValue(value: unknown): string;
      safeErrorLogMetadata(value: unknown): { name: string; code?: string };
    }>("security/secret-configured-log");
    expect(mod.secretConfiguredLogValue("x")).toBe("[configured]");
    expect(mod.secretConfiguredLogValue("")).toBe("[not-configured]");
    expect(mod.safeErrorLogMetadata({ name: "TypeError", code: "ENOENT" })).toEqual({
      name: "TypeError",
      code: "ENOENT",
    });
    expect(mod.safeErrorLogMetadata({ name: "bad name!", code: "no code" })).toEqual({
      name: "Error",
    });
  });

  it("错误载荷脱敏（路径/URL 凭据/密钥/敏感字段/深度）", () => {
    const mod = api<{
      sanitizeClientErrorPayload(value: unknown, secrets?: unknown[]): unknown;
    }>("shared/sanitize-client-error");
    const sanitized = mod.sanitizeClientErrorPayload(
      {
        message: 'read "/home/user/secret.txt" failed https://u:p@example.com/x?token=abc',
        password: "plain",
        token: "tok",
        nested: { apiKey: "k", ok: 1 },
      },
      ["tok"]
    ) as Record<string, unknown>;
    expect(sanitized.password).toBe("[redacted-secret]");
    expect(sanitized.token).toBe("[redacted-secret]");
    expect(sanitized.nested).toEqual({ apiKey: "[redacted-secret]", ok: 1 });
    const message = String(sanitized.message);
    expect(message).toContain("[redacted-path]");
    expect(message).toContain("[redacted-credentials]@");
    expect(message).not.toContain("/home/user/secret.txt");
    expect(message).toContain("token=abc");
    let deep: unknown = "leaf";
    for (let i = 0; i < 10; i += 1) deep = { child: deep };
    expect(JSON.stringify(mod.sanitizeClientErrorPayload(deep))).toContain("redacted-error-detail");
  });

  it("safeRemove 删除文件并对不存在路径幂等", async () => {
    const mod = api<{ safeRemove(target: string, retries?: number): Promise<void> }>("shared/safe-remove");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safe-remove-"));
    const file = path.join(dir, "a.txt");
    fs.writeFileSync(file, "x");
    await mod.safeRemove(file);
    expect(fs.existsSync(file)).toBe(false);
    await expect(mod.safeRemove(file)).resolves.toBeUndefined();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("runAs 参数校验与非 Windows 启用逻辑", async () => {
    const mod = api<{
      getLinuxSystemId(name: string): Promise<{ uid: number; gid: number }>;
      getRunAsUserParams(value: {
        config: { runAs?: string };
      }): Promise<{ uid?: number; gid?: number; isEnableRunAs: boolean; runAsName?: string }>;
    }>("shared/get-linux-system");
    await expect(mod.getLinuxSystemId("bad name; rm -rf /")).rejects.toThrow(/unsafe/);
    const disabled = await mod.getRunAsUserParams({ config: {} });
    expect(disabled.isEnableRunAs).toBe(false);
    expect(disabled.uid).toBeUndefined();
  });

  it("运行时可解析语义化模块 specifier", () => {
    for (const spec of ["shared/sleep-format-time", "platform/daemon-bootstrap", "platform/i18n-dictionary"]) {
      expect(runtime.resolveModulePath(spec)).toBe(path.resolve("dist/ts", spec + ".js"));
    }
    expect(runtime.resolveModulePath("core/does-not-exist")).toBeNull();
  });
});

describe("模块契约测试（核心常量与安全/文件工具）", () => {
  it("协议版本判断", () => {
    const mod = api<{
      PROTOCOL_VERSION: number;
      MIN_SUPPORTED_PROTOCOL_VERSION: number;
      isSupportedProtocolVersion(v: number): boolean;
    }>("shared/protocol-version-min");
    expect(mod.PROTOCOL_VERSION).toBe(1);
    expect(mod.MIN_SUPPORTED_PROTOCOL_VERSION).toBe(1);
    expect(mod.isSupportedProtocolVersion(1)).toBe(true);
    expect(mod.isSupportedProtocolVersion(0)).toBe(false);
    expect(mod.isSupportedProtocolVersion(2)).toBe(false);
  });

  it("协议/实例流事件常量", () => {
    const mod = api<{
      DaemonProtocolEvent: Record<string, string>;
      InstanceStreamEvent: Record<string, string>;
    }>("shared/daemon-protocol-event");
    expect(mod.DaemonProtocolEvent.ProxyStatus).toBe("proxy/status");
    expect(mod.InstanceStreamEvent.Stdout).toBe("instance/stdout");
    expect(Object.isFrozen(mod.DaemonProtocolEvent)).toBe(false);
  });

  it("capability 常量与兼容集合", () => {
    const mod = api<{
      DaemonCapability: Record<string, string>;
      FLYSHOP_BRAND_ID: string;
      FLYSHOP_CAPABILITIES: string[];
      LEGACY_FLYSHOP_CAPABILITIES: string[];
      COMPAT_CAPABILITIES: string[];
    }>("shared/daemon-capability");
    expect(mod.DaemonCapability.BASE).toBe("base");
    expect(mod.FLYSHOP_BRAND_ID).toBe("flyshop");
    expect(mod.FLYSHOP_CAPABILITIES).toContain("file_download_ticket_status");
    expect(mod.COMPAT_CAPABILITIES).toEqual(["base"]);
    expect(mod.LEGACY_FLYSHOP_CAPABILITIES).toHaveLength(3);
  });

  it("全局实例 UUID 识别（含嵌套 parameter）", () => {
    const mod = api<{
      GLOBAL_INSTANCE_UUID: string;
      isGlobalInstanceUuid(v: unknown): boolean;
      requestTargetsGlobalInstance(v: unknown): boolean;
    }>("shared/uuid-global-is");
    expect(mod.GLOBAL_INSTANCE_UUID).toBe("global0001");
    expect(mod.isGlobalInstanceUuid("global0001")).toBe(true);
    expect(mod.isGlobalInstanceUuid("x")).toBe(false);
    expect(mod.requestTargetsGlobalInstance({ instanceUuid: "global0001" })).toBe(true);
    expect(mod.requestTargetsGlobalInstance({ parameter: { instanceUuids: ["global0001"] } })).toBe(true);
    expect(mod.requestTargetsGlobalInstance({ parameter: { instanceUuids: ["a"] } })).toBe(false);
  });

  it("值转换与 configureEntityParams", () => {
    const mod = api<{
      toText(v: unknown): string | null;
      toNumber(v: unknown): number | null;
      toBoolean(v: unknown): boolean | null;
      isEmpty(v: unknown): boolean;
      supposeValue<T>(v: T | null | undefined, fallback: T): T;
      configureEntityParams(
        target: Record<string, unknown>,
        source: Record<string, unknown>,
        index: string,
        callback?: unknown
      ): void;
    }>("shared/is-empty-to");
    expect(mod.toText(0)).toBe("0");
    expect(mod.toText(null)).toBeNull();
    expect(mod.toNumber("42")).toBe(42);
    expect(mod.toNumber("x")).toBeNull();
    expect(mod.toBoolean(0)).toBe(false);
    expect(mod.toBoolean(undefined)).toBeNull();
    expect(mod.isEmpty(null)).toBe(true);
    expect(mod.supposeValue(null, "d")).toBe("d");
    expect(mod.supposeValue(0, 9)).toBe(0);
    const target: Record<string, unknown> = { n: null, t: null };
    mod.configureEntityParams(target, { n: "7" }, "n", Number);
    expect(target.n).toBe(7);
    expect(() => mod.configureEntityParams({ n: null }, { n: "x" }, "n", Number)).toThrow(/Expected type to be Number/);
  });

  it("commandStringToArray 支持引号与空格", () => {
    const mod = api<{ commandStringToArray(v: string): string[] }>("shared/command-string-to");
    expect(mod.commandStringToArray("java -jar a.jar")).toEqual(["java", "-jar", "a.jar"]);
    expect(mod.commandStringToArray('sh -c "echo hello world"')).toEqual(["sh", "-c", "echo hello world"]);
    expect(() => mod.commandStringToArray('sh "unterminated')).toThrow();
  });

  it("敏感字段过滤（实例/docker/允许列表/原型污染键）", () => {
    const mod = api<{
      filterSensitiveConfig(config: unknown, allowed?: unknown): unknown;
    }>("security/control-target-fields");
    const filtered = mod.filterSensitiveConfig({
      cwd: "/srv",
      name: "n",
      __proto__: { polluted: true },
      docker: { image: "img", memory: "1g", containerName: "c", extra: 1 },
    }) as Record<string, unknown>;
    expect(filtered.cwd).toBeUndefined();
    expect(filtered.name).toBe("n");
    expect("polluted" in filtered).toBe(false);
    expect(filtered.docker).toEqual({ extra: 1 });
    const allowed = mod.filterSensitiveConfig({ cwd: "/srv", docker: { image: "i" } }, [
      "cwd",
      "docker.image",
    ]) as Record<string, unknown>;
    expect(allowed.cwd).toBe("/srv");
    expect(allowed.docker).toEqual({ image: "i" });
  });

  it("有界读取常规文件、拒绝超限与符号链接", () => {
    const mod = api<{
      readBoundedRegularFileSync(path: string, maxBytes: number, label: string): Buffer;
    }>("shared/read-bounded-descriptor");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bounded-read-"));
    const file = path.join(dir, "a.txt");
    fs.writeFileSync(file, "hello");
    expect(mod.readBoundedRegularFileSync(file, 1024, "test file").toString()).toBe("hello");
    expect(() => mod.readBoundedRegularFileSync(file, 2, "test file")).toThrow(/bounded regular file/);
    const link = path.join(dir, "link.txt");
    fs.symlinkSync(file, link);
    expect(() => mod.readBoundedRegularFileSync(link, 1024, "test file")).toThrow(/bounded regular file/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("模块契约测试（核心类/安全能力/存储/i18n/流）", () => {
  it("Response 包装类字段与链式 response()", () => {
    const mod = api<{
      default: new (uuid: string, socket: string, session: string, event: string) => ResponseInstance;
    }>("shared/response");
    const res = new mod.default("uuid-1", "sock-1", "sess-1", "evt");
    expect(res.uuid).toBe("uuid-1");
    expect(res.socket).toBe("sock-1");
    expect(res.session).toBe("sess-1");
    expect(res.event).toBe("evt");
    expect(res.response(123)).toBe(res);
  });

  it("静态 Map set/get/del 与默认值", () => {
    const mod = api<{
      default: {
        set(k: unknown, v: unknown): void;
        get(k: unknown, fallback?: unknown): unknown;
        del(k: unknown): boolean;
      };
    }>("shared/map-set-get");
    mod.default.set("a", 1);
    expect(mod.default.get("a", null)).toBe(1);
    expect(mod.default.get("missing", "fallback")).toBe("fallback");
    expect(mod.default.del("a")).toBe(true);
    expect(mod.default.get("a", null)).toBeNull();
  });

  it("CircularBuffer 覆盖、快照与 getCache 重置", () => {
    const mod = api<{ CircularBuffer: new (limit: number) => CircularBufferLike }>("shared/circular-buffer");
    expect(() => new mod.CircularBuffer(0)).toThrow(/Capacity must be a positive integer/);
    const buffer = new mod.CircularBuffer(2);
    buffer.push("a");
    buffer.push("b");
    expect(buffer.snapshot()).toEqual(["a", "b"]);
    buffer.push("c");
    expect(buffer.snapshot()).toEqual(["b", "c"]);
    const cache = buffer.getCache();
    expect(cache.items).toEqual(["b", "c"]);
    expect(cache.wasDeleted).toBe(true);
    expect(buffer.snapshot()).toEqual([]);
    const logBuffer = new mod.CircularBuffer(10);
    logBuffer.pushLog("x".repeat(600));
    expect(logBuffer.snapshot().join("")).toBe("x".repeat(600));
  });

  it("流访问撤销器注册与委派", () => {
    const mod = api<{
      registerStreamAccessGrantRevoker(fn: (value: unknown) => unknown): void;
      revokeStreamAccessGrant(value: unknown): unknown;
    }>("security/register-stream-access");
    expect(mod.revokeStreamAccessGrant({})).toEqual({ activeSessions: 0, activeBindings: 0 });
    mod.registerStreamAccessGrantRevoker((value) => ({ revoked: value }));
    expect(mod.revokeStreamAccessGrant("x")).toEqual({ revoked: "x" });
  });

  it("admin capability 校验/敏感字段/字段剥离", () => {
    const mod = api<{
      verifyAdminCapability(a: unknown, b: unknown): boolean;
      requireAdminCapability(req: unknown, expected: unknown): void;
      requireSensitiveFieldCapability(req: unknown, expected: unknown): string[];
      stripAdminCapabilityFields(value: Record<string, unknown>): Record<string, unknown>;
    }>("security/daemon-admin-capability");
    expect(mod.verifyAdminCapability("cap", "cap")).toBe(true);
    expect(mod.verifyAdminCapability("cap", "cap2")).toBe(false);
    expect(mod.verifyAdminCapability("", "")).toBe(false);
    expect(() => mod.requireAdminCapability({ adminCapability: "x" }, "")).toThrow(/not configured/);
    expect(() => mod.requireAdminCapability({ adminCapability: "x" }, "y")).toThrow(/required/);
    expect(mod.requireAdminCapability({ adminCapability: "cap" }, "cap")).toBeUndefined();
    expect(mod.requireSensitiveFieldCapability({}, "")).toEqual([]);
    expect(
      mod.requireSensitiveFieldCapability({ allowSensitiveFields: ["cwd"], adminCapability: "cap" }, "cap")
    ).toEqual(["cwd"]);
    expect(mod.stripAdminCapabilityFields({ adminCapability: "x", allowSensitiveFields: ["a"], ok: 1 })).toEqual({
      ok: 1,
    });
  });

  it("StorageSubsystem 单例导出", () => {
    const mod = api<{ default: unknown }>("platform/subsystem-new");
    expect(mod.default).toBeTruthy();
    expect(typeof mod.default).toBe("object");
  });

  it("i18next 初始化与 $t", () => {
    const mod = api<{ i18next: { t: (key: string) => unknown }; $t: (key: string) => string }>(
      "platform/i18next-translate"
    );
    expect(typeof mod.$t).toBe("function");
    expect(typeof mod.i18next.t).toBe("function");
    expect(mod.$t("TXT_CODE_command.quotes").length).toBeGreaterThan(0);
  });

  it("ThrottleTransform 限速流仍能完成数据传递", async () => {
    const mod = api<{ ThrottleTransform: new (count: number) => ThrottleTransformLike }>(
      "files/download/transform-count"
    );
    const transform = new mod.ThrottleTransform(1000);
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      transform.on("data", (chunk: Buffer) => chunks.push(chunk));
      transform.on("end", resolve);
      transform.on("error", reject);
      transform.end("hello");
    });
    expect(Buffer.concat(chunks).toString()).toBe("hello");
  });
});

describe("模块契约测试（instance/docker/files/logging 模块）", () => {
  it("命令基类字段与空实现", async () => {
    const mod = api<{ default: new (info: unknown) => BaseCommandLike }>("instances/lifecycle/base-command");
    const base = new mod.default("Base");
    expect(base.info).toBe("Base");
    await expect(base.exec(1)).resolves.toBeUndefined();
    await expect(base.stop(2)).resolves.toBeUndefined();
  });

  it("docker 容器标签与命名", () => {
    const mod = api<{
      FLYMANAGER_CONTAINER_LABEL: string;
      LEGACY_CONTAINER_LABEL: string;
      FLYMANAGER_CONTAINER_PREFIX: string;
      formatDefaultContainerName(value: string): string;
      getFlyManagerContainerLabel(labels?: Record<string, string>): string | undefined;
    }>("containers/flymanager-container-label");
    expect(mod.formatDefaultContainerName("1234567890")).toBe("FM-123456");
    expect(mod.getFlyManagerContainerLabel({ [mod.FLYMANAGER_CONTAINER_LABEL]: "a" })).toBe("a");
    expect(mod.getFlyManagerContainerLabel({ [mod.LEGACY_CONTAINER_LABEL]: "legacy" })).toBe("legacy");
    expect(mod.getFlyManagerContainerLabel({})).toBeUndefined();
  });

  it("实例类型模块注册与应用", () => {
    const mod = api<{
      registerInstanceTypeModule(m: { match(v: unknown): boolean; apply(v: unknown): void }): void;
      applyInstanceTypeModules(v: unknown): void;
    }>("instances/lifecycle/register-apply-modules");
    const applied: unknown[] = [];
    mod.registerInstanceTypeModule({ match: (v) => v === "x", apply: (v) => applied.push(v) });
    mod.applyInstanceTypeModules("x");
    mod.applyInstanceTypeModules("y");
    expect(applied).toEqual(["x"]);
  });

  it("空转时长累计", () => {
    const mod = api<{
      accumulateIdleMs(
        a: unknown,
        b: unknown,
        zeroSince: number | null | undefined,
        now: number
      ): {
        zeroSince: number | null;
        idleNetMs: number;
      };
    }>("instances/lifecycle/accumulate-idle-ms");
    expect(mod.accumulateIdleMs(1, 0, null, 100)).toEqual({ zeroSince: null, idleNetMs: 0 });
    expect(mod.accumulateIdleMs(0, 0, 100, 150)).toEqual({ zeroSince: 100, idleNetMs: 50 });
    expect(mod.accumulateIdleMs(0, 0, null, 200)).toEqual({ zeroSince: 200, idleNetMs: 0 });
  });

  it("停止/强杀超时与 ^C 判断", () => {
    const mod = api<{
      STOP_FORCE_KILL_TIMEOUT_MS: number;
      DOCKER_INTERRUPT_STOP_FORCE_KILL_TIMEOUT_MS: number;
      isInterruptStopCommand(v: unknown): boolean;
      resolveStopForceKillTimeoutMs(v: { processType?: unknown; stopCommand?: unknown }): number;
    }>("instances/commands/stop-force-kill");
    expect(mod.STOP_FORCE_KILL_TIMEOUT_MS).toBe(600000);
    expect(mod.isInterruptStopCommand("^c\n^c")).toBe(true);
    expect(mod.isInterruptStopCommand("")).toBe(true);
    expect(mod.isInterruptStopCommand("stop")).toBe(false);
    expect(mod.resolveStopForceKillTimeoutMs({ processType: "docker", stopCommand: "^c" })).toBe(
      mod.DOCKER_INTERRUPT_STOP_FORCE_KILL_TIMEOUT_MS
    );
    expect(mod.resolveStopForceKillTimeoutMs({ processType: "docker", stopCommand: "stop" })).toBe(
      mod.STOP_FORCE_KILL_TIMEOUT_MS
    );
  });

  it("NullCommand 继承基类", async () => {
    const mod = api<{ default: new () => { info: string; exec(): Promise<unknown> } }>(
      "instances/commands/null-command"
    );
    const command = new mod.default();
    expect(command.info).toBe("NullCommand");
    await expect(command.exec()).resolves.toBeUndefined();
  });

  it("受限环境变量白名单", () => {
    const mod = api<{
      createSafeInstanceEnvironment(
        env: Record<string, unknown> | null | undefined,
        runAs?: string,
        platform?: string
      ): Record<string, string>;
    }>("instances/lifecycle/create-safe-environment");
    const posix = mod.createSafeInstanceEnvironment(
      { PATH: "/bin", LANG: "C", SECRET: "x", JAVA_HOME: "/jdk" },
      "alice",
      "linux"
    );
    expect(posix).toEqual({
      PATH: "/bin",
      LANG: "C",
      JAVA_HOME: "/jdk",
      USER: "alice",
      LOGNAME: "alice",
      HOME: "/home/alice",
    });
    const win = mod.createSafeInstanceEnvironment({ Path: "C:\\", SECRET: "x" }, "alice", "win32");
    expect(win).toEqual({ Path: "C:\\" });
  });

  it("进程输出解码", () => {
    const mod = api<{ decodeProcessOutput(text: unknown, encoding: string): string }>("platform/iconv-lite");
    expect(mod.decodeProcessOutput("hello", "utf8")).toBe("hello");
    expect(mod.decodeProcessOutput(Buffer.from("hi"), "utf8")).toBe("hi");
    expect(mod.decodeProcessOutput(new Uint8Array([104, 105]), "utf8")).toBe("hi");
    const err = new Error("boom");
    expect(mod.decodeProcessOutput(err, "utf8")).toContain("[Process stream error]");
    expect(mod.decodeProcessOutput(123, "utf8")).toBe("123");
  });

  it("预设命令管理器", async () => {
    const mod = api<{ PresetCommandManager: new (owner: unknown) => PresetCommandManagerLike }>(
      "instances/lifecycle/preset-command-manager"
    );
    const manager = new mod.PresetCommandManager({ id: 1 });
    const executor = { exec: async (owner: unknown, value: unknown) => ({ owner, value }) };
    manager.setPreset("echo", executor);
    expect(manager.getPreset("echo")).toBe(executor);
    await expect(manager.execPreset("echo", 42)).resolves.toEqual({ owner: { id: 1 }, value: 42 });
    await expect(manager.execPreset("missing", 1)).rejects.toThrow();
    manager.clearPreset();
    expect(manager.getPreset("echo")).toBeUndefined();
  });

  it("ResizeTTY 调用终端 resize", async () => {
    const mod = api<{ default: new () => TtyResizeCommandLike }>("instances/pty/tty-resize");
    const command = new mod.default();
    const resized: Array<[number, number]> = [];
    await command.exec({
      process: { resize: (w: number, h: number) => resized.push([w, h]) },
      computeTerminalSize: () => ({ w: 120, h: 40 }),
    });
    expect(resized).toEqual([[120, 40]]);
    await expect(command.exec({ process: {}, computeTerminalSize: () => ({ w: 1, h: 1 }) })).resolves.toBeUndefined();
  });

  it("镜像更新检查分支", async () => {
    const mod = api<{
      inspectInstanceImageUpdate(
        ctx: ImageUpdateContext,
        callback: (image: string) => Promise<{ Id?: string }>
      ): Promise<{ status: string; currentImageId?: string; latestImageId?: string }>;
    }>("containers/inspect-image-update");
    expect(
      await mod.inspectInstanceImageUpdate({ config: { processType: "docker" }, status: () => 2 }, async () => ({}))
    ).toEqual({ status: "not_applicable" });
    const makeCtx = (imageId: string, _latestId: string) => {
      const container = { inspect: async () => ({ State: { Running: true }, Image: imageId }) };
      return {
        config: { processType: "docker", docker: { image: "img:1" } },
        status: () => 3,
        process: { container },
      };
    };
    expect(await mod.inspectInstanceImageUpdate(makeCtx("a", "a"), async () => ({ Id: "a" }))).toEqual({
      status: "current",
      currentImageId: "a",
      latestImageId: "a",
    });
    expect(await mod.inspectInstanceImageUpdate(makeCtx("a", "b"), async () => ({ Id: "b" }))).toEqual({
      status: "available",
      currentImageId: "a",
      latestImageId: "b",
    });
  });

  it("生命周期任务管理器", () => {
    const mod = api<{ LifeCycleTaskManager: new (self: unknown) => LifeCycleTaskManagerLike }>(
      "instances/lifecycle/life-cycle-task"
    );
    const events: string[] = [];
    const manager = new mod.LifeCycleTaskManager("self");
    manager.registerLifeCycleTask({
      status: 0,
      start: () => events.push("start"),
      stop: () => events.push("stop"),
    });
    manager.execLifeCycleTask(1);
    expect(events).toEqual(["start"]);
    manager.execLifeCycleTask(0);
    expect(events).toEqual(["start", "stop"]);
    manager.clearLifeCycleTask();
    expect(events).toEqual(["start", "stop"]);
  });

  it("进程信息（无 pid 返回零值）", async () => {
    const mod = api<{ default: new () => { exec(ctx: { process: unknown }): Promise<unknown> } }>(
      "instances/lifecycle/pidusage-process-info"
    );
    const command = new mod.default();
    expect(await command.exec({ process: {} })).toEqual({
      cpu: 0,
      memory: 0,
      ppid: 0,
      pid: 0,
      ctime: 0,
      elapsed: 0,
      timestamp: 0,
    });
  });

  it("容器 TTY resize", async () => {
    const mod = api<{ default: new () => TtyResizeContainerCommandLike }>("instances/pty/tty-resize-container");
    const command = new mod.default();
    const resized: Array<{ h: number; w: number }> = [];
    await command.exec({
      process: { container: { resize: (size: { h: number; w: number }) => resized.push(size) } },
      computeTerminalSize: () => ({ h: 30, w: 90 }),
    });
    expect(resized).toEqual([{ h: 30, w: 90 }]);
  });

  it("终端行起始检测与格式化", () => {
    const mod = api<{
      getTerminalLineStartAfterText(items: string, initial?: boolean): boolean;
      formatTerminalLine(count: number, text: string, firstLine?: boolean): string;
    }>("instances/pty/csi-osc");
    expect(mod.getTerminalLineStartAfterText("abc")).toBe(false);
    expect(mod.getTerminalLineStartAfterText("abc\n")).toBe(true);
    expect(mod.getTerminalLineStartAfterText("\u001b[31mred")).toBe(false);
    expect(mod.formatTerminalLine(1, "hi")).toBe("[1] hi\r\n");
    expect(mod.formatTerminalLine(2, "hi", false)).toBe("\r\n[2] hi\r\n");
  });

  it("docker 容器恢复入口为异步函数", () => {
    const mod = api<{ default: (...args: unknown[]) => Promise<Set<string>> }>("containers/async");
    expect(typeof mod.default).toBe("function");
  }, 30_000);

  it("文件名与路径工具", () => {
    const mod = api<{
      checkFileName(v: string): boolean;
      normalizedJoin(...segments: string[]): string;
    }>("files/manager/check-name-clear");
    expect(mod.checkFileName("a.txt")).toBe(true);
    expect(mod.checkFileName("a/b")).toBe(false);
    expect(mod.checkFileName("a|b")).toBe(false);
    expect(mod.normalizedJoin("a", "b", "..", "c")).toBe(path.join("a", "c"));
  });

  it("实例文件属主解析/应用", async () => {
    const mod = api<{
      resolveInstanceFileOwner(value: unknown, resolver?: unknown): Promise<{ uid: number; gid: number } | undefined>;
      applyTrustedFileOwner(value: unknown, owner: unknown): Promise<void>;
    }>("files/manager/resolve-owner-apply");
    const linux = {
      platform: "linux",
      daemonUid: 0,
      resolveRunAs: async () => ({ isEnableRunAs: true, uid: 1001, gid: 1002 }),
    };
    expect(await mod.resolveInstanceFileOwner({ instanceUuid: "global0001", config: {} }, linux)).toBeUndefined();
    expect(await mod.resolveInstanceFileOwner({ instanceUuid: "x", config: { runAs: "alice" } }, linux)).toEqual({
      uid: 1001,
      gid: 1002,
    });
    const chowned: Array<[number, number]> = [];
    await mod.applyTrustedFileOwner(
      { chown: async (uid: number, gid: number) => chowned.push([uid, gid]) },
      { uid: 1, gid: 2 }
    );
    expect(chowned).toEqual([[1, 2]]);
  });

  it("上传分片区间容量与合并", () => {
    const mod = api<{
      MAX_TRACKED_UPLOAD_RANGES: number;
      assertUploadRangeCapacity(
        ranges: Array<{ start: number; end: number }>,
        start: number,
        end: number,
        max?: number
      ): unknown;
      mergeTrackedUploadRange(
        ranges: Array<{ start: number; end: number }>,
        start: number,
        end: number,
        max?: number
      ): void;
    }>("files/upload/max-tracked-upload");
    expect(mod.MAX_TRACKED_UPLOAD_RANGES).toBe(4096);
    expect(() => mod.assertUploadRangeCapacity([], -1, 10)).toThrow(/Invalid upload tracking range/);
    const ranges = [{ start: 0, end: 10 }];
    mod.mergeTrackedUploadRange(ranges, 5, 20);
    expect(ranges).toEqual([{ start: 0, end: 20 }]);
    expect(() => mod.assertUploadRangeCapacity([], 0, 10, 0)).toThrow(/exceeds/);
  });

  it("日志脱敏摘要", () => {
    const mod = api<{
      summarizeInstanceConfigForLog(v: unknown): { configuredFields: string[] };
      summarizeCommandForLog(v: unknown): { configured: boolean; argumentCount?: number };
      summarizeTextForLog(v: unknown): { configured: boolean; byteLength: number; lineCount: number };
      summarizeScheduleTaskForLog(v: unknown): Record<string, unknown>;
      summarizeExternalUrlForLog(v: unknown): string;
    }>("platform/summarize-for-log");
    expect(mod.summarizeInstanceConfigForLog({ b: 1, a: 2 })).toEqual({ configuredFields: ["a", "b"] });
    expect(mod.summarizeCommandForLog(["java", "-jar", "a.jar"])).toEqual({ configured: true, argumentCount: 2 });
    expect(mod.summarizeTextForLog("a\nb")).toEqual({ configured: true, byteLength: 3, lineCount: 2 });
    expect(mod.summarizeScheduleTaskForLog({ instanceUuid: "u", actions: [{ type: "exec" }] })).toMatchObject({
      instanceUuid: "u",
      actionCount: 1,
      actionTypes: ["exec"],
    });
    expect(mod.summarizeExternalUrlForLog("https://user:pass@example.com/a?b=1")).toBe("https://example.com/a");
    expect(mod.summarizeExternalUrlForLog("not a url")).toBe("<invalid-url>");
  });
});

describe("模块契约测试（config/http/security/scheduler/instance 模块）", () => {
  it("依赖缺失/无效提示", () => {
    const mod = api<{ buildMissingDependencyMessage(p: string): string }>("platform/build-missing-dependency");
    expect(mod.buildMissingDependencyMessage("/x/lib/7z")).toBe("Required runtime tool is missing: 7z");
  });

  it("平台路径常量", () => {
    const mod = api<{
      PTY_PATH: string;
      SEVEN_ZIP_NAME: string;
      SYSTEM_TYPE: string;
      ZIP_TIMEOUT_SECONDS: number;
      FILENAME_BLACKLIST: string[];
    }>("platform/pty-path-frpc");
    expect(mod.PTY_PATH).toContain(path.join("lib", "pty_"));
    expect(mod.SEVEN_ZIP_NAME).toContain("7z_");
    expect(mod.SYSTEM_TYPE).toBe(process.platform);
    expect(mod.ZIP_TIMEOUT_SECONDS).toBe(2400);
    expect(mod.FILENAME_BLACKLIST).toContain("/");
  });

  it("配置迁移检测入口", () => {
    const mod = api<{ default: { detectConfig(): void } }>("platform/i18n-module");
    expect(typeof mod.default.detectConfig).toBe("function");
  });

  it("玩家刷新间隔与 TimeCheck 状态", () => {
    const mod = api<{
      getPlayerRefreshIntervalMs(): number;
      default: new () => { name: string; status: number };
    }>("instances/lifecycle/get-player-refresh");
    expect(mod.getPlayerRefreshIntervalMs()).toBe(60000);
    const task = new mod.default();
    expect(task.name).toBe("TimeCheck");
    expect(task.status).toBe(0);
  });

  it("公共下载并发限制", () => {
    const mod = api<{
      MAX_CONCURRENT_PUBLIC_DOWNLOADS: number;
      resolvePublicDownloadConcurrencyLimit(v: unknown): number;
    }>("files/download/max-concurrent-public");
    expect(mod.resolvePublicDownloadConcurrencyLimit(0)).toBe(mod.MAX_CONCURRENT_PUBLIC_DOWNLOADS);
    expect(mod.resolvePublicDownloadConcurrencyLimit(5)).toBe(Math.min(5, mod.MAX_CONCURRENT_PUBLIC_DOWNLOADS));
  });

  it("Minecraft Ping 命令（无端口返回 null）", async () => {
    const mod = api<{ default: new () => MinecraftPingCommandLike }>("instances/query/minecraft-java-ping");
    const command = new mod.default();
    const result = await command.exec({ config: { pingConfig: {} } });
    expect(result).toBeNull();
  });

  it("Docker 实例创建进程方法存在", () => {
    const mod = api<{ default: { prototype: { createProcess: (...args: unknown[]) => unknown } } }>(
      "instances/lifecycle/instance-module-altb"
    );
    expect(typeof mod.default).toBe("function");
    expect(typeof mod.default.prototype.createProcess).toBe("function");
  });

  it("下载租约时间校验", () => {
    const mod = api<{ resolveDownloadAccessLeaseExpiresAt(v: unknown, now?: number): number }>(
      "files/download/resolve-download-access"
    );
    const future = Date.now() + 60000;
    expect(mod.resolveDownloadAccessLeaseExpiresAt({ accessLeaseExpiresAt: future })).toBe(future);
    expect(() => mod.resolveDownloadAccessLeaseExpiresAt({ accessLeaseExpiresAt: 1 })).toThrow(/future timestamp/);
  });

  it("^C 退出命令处理", () => {
    const mod = api<{
      CTRL_C: string;
      isExitCommand(value: unknown, text: unknown): boolean;
      default: new () => { info: string };
    }>("instances/commands/ctrl-is-exit");
    expect(mod.CTRL_C).toBe("\u0003");
    const writes: string[] = [];
    const value = {
      config: { terminalOption: { pty: true }, docker: {} },
      process: { write: (v: string) => writes.push(v), kill: () => {} },
      getCrlfValue: () => "\r\n",
    };
    expect(mod.isExitCommand(value, "^c")).toBe(true);
    expect(writes).toEqual(["\u0003", "\r\n"]);
    expect(mod.isExitCommand(value, "ls")).toBe(false);
    expect(new mod.default().info).toBe("SendCommand");
  });

  it("KillCommand 在停机状态直接返回", async () => {
    const mod = api<{ default: new () => { exec(ctx: unknown): Promise<unknown> } }>("instances/commands/kill-command");
    const command = new mod.default();
    const ctx = {
      config: { processType: "general", nickname: "n" },
      status: () => 0,
      startTimestamp: 0,
      ignoreEventTaskOnce: () => {},
      asynchronousTask: undefined,
      process: undefined,
      println: () => {},
    };
    await expect(command.exec(ctx)).resolves.toBeUndefined();
  });

  it("私有日志目录/文件安全准备", () => {
    const mod = api<{
      preparePrivateLogDirectory(p: string): void;
      preparePrivateLogFile(dir: string, file: string): void;
      assertExistingLogFileSafe(p: string): void;
    }>("platform/prepare-private-log");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "daemon-log-"));
    const file = path.join(dir, "current.log");
    mod.preparePrivateLogFile(dir, file);
    expect(fs.existsSync(file)).toBe(true);
    mod.assertExistingLogFileSafe(file);
    expect(() => mod.preparePrivateLogFile(dir, path.join(os.tmpdir(), "other.log"))).toThrow(/not allowed/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("Docker 健康状态快照", () => {
    const mod = api<{
      shouldTreatContainerAsRunning(v: { runtimeStatus: string }): boolean;
      readDockerHealthSnapshot(v: unknown): { runtimeStatus: string; healthStatus: string };
      describeDockerHealthFailure(v: unknown): string;
    }>("containers/should-treat-container");
    expect(mod.shouldTreatContainerAsRunning({ runtimeStatus: "healthy" })).toBe(true);
    expect(mod.shouldTreatContainerAsRunning({ runtimeStatus: "exited" })).toBe(false);
    expect(mod.describeDockerHealthFailure({ ExitCode: 1, Output: "connection refused" })).toBe("连接拒绝");
    const snapshot = mod.readDockerHealthSnapshot({ Status: "running", Running: true });
    expect(snapshot.runtimeStatus).toBe("running");
    expect(snapshot.healthStatus).toBe("none");
  });

  it("自动启动跳过标记消费", () => {
    const mod = api<{
      INSTANCE_AUTOSTART_SKIP_MARKER: string;
      consumeInstanceAutostartSkipMarker(installDir?: string): {
        skip: boolean;
        markerPath?: string;
        warning?: string;
      };
    }>("instances/lifecycle/autostart-skip-marker");
    expect(mod.INSTANCE_AUTOSTART_SKIP_MARKER).toBe(".skip-instance-autostart-once");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "daemon-skip-"));
    const markerDir = path.join(root, "daemon", "data");
    fs.mkdirSync(markerDir, { recursive: true });
    const marker = path.join(markerDir, mod.INSTANCE_AUTOSTART_SKIP_MARKER);
    fs.writeFileSync(marker, "");
    expect(mod.consumeInstanceAutostartSkipMarker(root)).toMatchObject({ skip: true });
    expect(fs.existsSync(marker)).toBe(false);
    expect(mod.consumeInstanceAutostartSkipMarker(root)).toMatchObject({ skip: false });
    expect(mod.consumeInstanceAutostartSkipMarker("relative/dir").warning).toMatch(/not absolute/);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("initKoa 导出", () => {
    const mod = api<{ initKoa(): unknown }>("server/koa-app");
    expect(typeof mod.initKoa).toBe("function");
  });

  it("实例控制目标解析（公网/非法输入）", async () => {
    const mod = api<{
      PRIVATE_INSTANCE_CONTROL_TARGETS_ENV: string;
      isPrivateInstanceControlTargetPolicyEnabled(env?: Record<string, string | undefined>): boolean;
      resolveInstanceControlTarget(
        host: unknown,
        port: unknown,
        options?: { allowPrivate?: boolean; resolver?: (host: string) => Promise<unknown[]> }
      ): Promise<{ host: string; address: string; family: number; port: number }>;
    }>("security/dns-private-control");
    expect(
      mod.isPrivateInstanceControlTargetPolicyEnabled({ FLYMANAGER_ALLOW_PRIVATE_INSTANCE_CONTROL_TARGETS: "1" })
    ).toBe(true);
    expect(mod.isPrivateInstanceControlTargetPolicyEnabled({})).toBe(false);
    const resolved = await mod.resolveInstanceControlTarget("8.8.8.8", 25565);
    expect(resolved).toMatchObject({ host: "8.8.8.8", address: "8.8.8.8", family: 4, port: 25565 });
    await expect(mod.resolveInstanceControlTarget("bad host", 1)).rejects.toThrow(/invalid/);
    await expect(mod.resolveInstanceControlTarget("8.8.8.8", 0)).rejects.toThrow(/port/);
  });

  it("通用更新命令状态复位", async () => {
    const mod = api<{ default: new () => GeneralUpdateCommandLike }>("instances/commands/general-update-command");
    const command = new mod.default();
    const ctx: UpdateCommandContext = {
      setLock: (v: boolean) => (ctx.locked = v),
      locked: true,
      asynchronousTask: {},
      status: (v: number) => (ctx.current = v),
    };
    command.stopped(ctx);
    expect(ctx.locked).toBe(false);
    expect(ctx.asynchronousTask).toBeUndefined();
  });

  it("调度路由注册到 routerApp", () => {
    api("server/scheduling-socket");
    const navigation = api<{ createNavigationRuntime(services?: unknown): { routerApp: RouterAppLike } }>(
      "server/router-navigation"
    ).createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(navigation.routerApp.listenerCount("schedule/register")).toBeGreaterThan(0);
    expect(navigation.routerApp.listenerCount("schedule/list")).toBeGreaterThan(0);
    expect(navigation.routerApp.listenerCount("schedule/delete")).toBeGreaterThan(0);
  });

  it("版本管理导出", () => {
    const mod = api<{ getVersion(): unknown; initVersionManager(): void }>("platform/daemon-package-json");
    expect(typeof mod.getVersion()).toBe("string");
    expect(typeof mod.initVersionManager).toBe("function");
  });

  it("功能分发器实例", () => {
    const mod = api<{ default: new () => DispatcherLike }>("instances/lifecycle/dispatcher");
    expect(new mod.default().info).toBe("FunctionDispatcher");
  });

  it("RCON 命令构造", () => {
    const mod = api<{ default: new (cmd: string) => { info: string; cmd: string } }>(
      "instances/commands/rcon-send-command"
    );
    const command = new mod.default("list");
    expect(command.info).toBe("RconSendCommand");
    expect(command.cmd).toBe("list");
  });
});

describe("instances/lifecycle/dispatcher 分发器执行", () => {
  it("minecraft/java 实例执行分发器不抛错", async () => {
    const mod = api<{ default: new () => DispatcherLike }>("instances/lifecycle/dispatcher");
    const presets = new Map<string, unknown>();
    const lifeCycle: unknown[] = [];
    const value = {
      config: {
        processType: "general",
        terminalOption: { pty: false },
        enableRcon: false,
        type: "minecraft/java",
      },
      lifeCycleTaskManager: {
        clearLifeCycleTask: () => lifeCycle.splice(0),
        registerLifeCycleTask: (t: unknown) => lifeCycle.push(t),
      },
      clearPreset: () => presets.clear(),
      setPreset: (name: string, cmd: unknown) => presets.set(name, cmd),
    };
    await expect(new mod.default().exec(value)).resolves.toBeUndefined();
    expect(presets.has("refreshPlayers")).toBe(true);
    expect(lifeCycle.length).toBeGreaterThan(0);
  });
});

describe("模块契约测试（security/files/config/core 模块）", () => {
  it("配置脱敏", () => {
    const mod = api<{
      redactInstanceConfigSecrets(v: unknown): RedactedInstanceConfig;
      settingRequiresAdminCapability(v: unknown): boolean;
      redactProxyServiceConfig(v: unknown, stats: unknown): RedactedProxyService;
    }>("proxies/redact-proxy-service");
    const redacted = mod.redactInstanceConfigSecrets({
      rconPassword: "secret",
      extraServiceConfig: { openFrpToken: "token", x: 1 },
      proxy: { customProxy: { password: "p", host: "h" } },
    });
    expect(redacted.rconPassword).toBeUndefined();
    expect(redacted.rconPasswordConfigured).toBe(true);
    expect(redacted.extraServiceConfig.openFrpToken).toBeUndefined();
    expect(redacted.extraServiceConfig.openFrpTokenConfigured).toBe(true);
    expect(redacted.proxy.customProxy.password).toBeUndefined();
    expect(redacted.proxy.customProxy.passwordConfigured).toBe(true);
    expect(mod.settingRequiresAdminCapability({ language: "zh" })).toBe(false);
    expect(mod.settingRequiresAdminCapability({ language: "zh", foo: 1 })).toBe(true);
    const proxy = mod.redactProxyServiceConfig(
      { mode: "pool", tunnel: { key: "k" }, pool: { provider: { key: "p" } } },
      { count: 1 }
    );
    expect(proxy.tunnel.keyConfigured).toBe(true);
    expect(proxy.pool.provider.keyConfigured).toBe(true);
  });

  it("有界文件读取", () => {
    const mod = api<{ readBoundedRegularFileSync(p: string, max: number, label: string): Buffer }>(
      "shared/handle-read-bounded"
    );
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bounded2-"));
    const file = path.join(dir, "a.txt");
    fs.writeFileSync(file, "hello");
    expect(mod.readBoundedRegularFileSync(file, 100, "f").toString()).toBe("hello");
    expect(() => mod.readBoundedRegularFileSync(file, 2, "f")).toThrow(/bounded regular file/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("下载进度与文件名解析", () => {
    const mod = api<{
      DownloadProgressMeter: new (now?: number) => DownloadProgressMeterLike;
      resolveDownloadArtifactName(url: string, ext: string, fallback: string): string;
    }>("files/download/download-progress-meter");
    const meter = new mod.DownloadProgressMeter(0);
    meter.setTotalBytes(1000);
    meter.addChunk(500, 1500);
    expect(meter.snapshot.percentage).toBe(50);
    expect(meter.snapshot.speed).toBeGreaterThan(0);
    meter.finish();
    expect(meter.snapshot.percentage).toBe(100);
    expect(mod.resolveDownloadArtifactName("https://a/b/file.jar", ".bin", "x.zip")).toBe("file.jar");
    expect(mod.resolveDownloadArtifactName("https://a/b/evil..name", ".jar", "x.zip")).toBe("evil..name");
    expect(mod.resolveDownloadArtifactName("https://a/b/CON", ".bin", "x.zip")).toBe("application.bin");
    expect(mod.resolveDownloadArtifactName("https://a/b/", ".bin", "x.zip")).toBe("application.bin");
    expect(mod.resolveDownloadArtifactName("https://a/b/file", ".zip", "x.zip")).toBe("x.zip");
  });

  it("启动隔离校验", async () => {
    const mod = api<{
      StartupError: new (m: unknown) => Error;
      assertInstanceStartupAllowed(v: unknown, now?: number): Promise<void>;
    }>("instances/lifecycle/startup-error-assert");
    await expect(mod.assertInstanceStartupAllowed({ config: { polarisReviewHold: true } })).rejects.toThrow(/Polaris/);
    await expect(mod.assertInstanceStartupAllowed({ config: { commercePaymentHold: true } })).rejects.toThrow(
      /commerce payment/
    );
    await expect(mod.assertInstanceStartupAllowed({ config: { isSuspended: true } })).rejects.toThrow(/suspended/);
    expect(new mod.StartupError("x")).toBeInstanceOf(Error);
  });

  it("进程配置解析/序列化", async () => {
    const mod = api<{ ProcessConfig: new (cfg: unknown, fm: unknown) => ProcessConfigLike }>("platform/json-yml-toml");
    const files: Record<string, string> = { "a.json": '{"k":1}' };
    const fm = {
      readEditableFile: async (p: string) => files[p],
      writeEditableFile: async (p: string, content: string) => {
        files[p] = content;
      },
      check: (p: string) => p in files,
    };
    const config = new mod.ProcessConfig({ path: "a.json", type: "json", fileName: "a.json" }, fm);
    expect(await config.read()).toEqual({ k: 1 });
    await config.write({ k: 2 });
    expect(JSON.parse(files["a.json"]!)).toEqual({ k: 2 });
    expect(config.exists()).toBe(true);
    const unknown = new mod.ProcessConfig({ path: "b.txt", type: "unknown", fileName: "b.txt" }, fm);
    expect(unknown.parse("x")).toBeUndefined();
  });

  it("文件管理器与 Windows 磁盘", () => {
    const mod = api<{
      getWindowsDisks(): string[];
      getFileManager(uuid: string): unknown;
    }>("files/manager/windows-get-manager");
    expect(mod.getWindowsDisks()).toEqual([]);
    expect(() => mod.getFileManager("missing-uuid")).toThrow();
  });

  it("系统统计单例", () => {
    const mod = api<{ createCpuStats(): CpuNewLike }>("platform/cpu-new");
    const stats = mod.createCpuStats();
    expect(stats.getSystemChartArray()).toHaveLength(200);
    stats.emitCountEvent("evt");
    expect(stats.eventCount("evt")).toBe(1);
    stats.addRequestCount();
    expect(stats.requestCount).toBeGreaterThan(0);
  });

  it("日志流监听表", () => {
    const mod = api<{
      MAX_STREAM_LISTENERS_PER_INSTANCE: number;
      default: new () => StreamListenerRegistryLike;
    }>("instances/output/max-stream-listener");
    const registry = new mod.default();
    const socket: StreamListenerSocket = {
      id: "s1",
      connected: true,
      emitted: [],
      emit(e: string, d: unknown) {
        this.emitted.push([e, d]);
      },
    };
    registry.requestForward(socket, "uuid");
    registry.forward("uuid", "log");
    expect(socket.emitted).toEqual([["instance/stdout", "log"]]);
    expect(registry.hasListenInstance("uuid")).toBe(true);
    expect(registry.cannelForward(socket, "uuid")).toBe(true);
    expect(mod.MAX_STREAM_LISTENERS_PER_INSTANCE).toBe(256);
  });

  it("压缩格式判断", () => {
    const mod = api<{
      isZipFormat(p: string): boolean;
      isMultiVolume(p: string): boolean;
      getFileExtension(p: string): string;
    }>("files/archive/is-zip-format");
    expect(mod.isZipFormat("a.ZIP")).toBe(true);
    expect(mod.isMultiVolume("a.zip")).toBe(false);
    expect(mod.getFileExtension("a.tar.gz")).toBe("gz");
    expect(mod.getFileExtension("noext")).toBe("unknown");
  });

  it("上传校验", () => {
    const mod = api<{
      MAX_UPLOAD_PIECE_BYTES: number;
      assertValidUploadSize(v: unknown): number;
      resolveUploadWriterLeaseExpiresAt(v: unknown, now?: number): number;
      assertValidUploadChunk(size: unknown, offset: unknown, length: unknown): { offset: number; length: number };
      assertUploadResumeAuthorized(v: unknown, uuid: string, token: unknown): void;
    }>("files/upload/max-upload-bytes");
    expect(() => mod.assertValidUploadSize(-1)).toThrow(/Invalid upload size/);
    expect(mod.assertValidUploadSize(10)).toBe(10);
    const now = Date.now();
    expect(
      mod.resolveUploadWriterLeaseExpiresAt({ missionExpiresAt: now + 5000, accessLeaseExpiresAt: now + 3000 }, now)
    ).toBe(now + 3000);
    expect(() =>
      mod.resolveUploadWriterLeaseExpiresAt({ missionExpiresAt: now - 1, accessLeaseExpiresAt: now + 1 }, now)
    ).toThrow(/mission lease/);
    expect(mod.assertValidUploadChunk(100, 0, 10)).toEqual({ offset: 0, length: 10 });
    expect(() => mod.assertValidUploadChunk(100, 95, 10)).toThrow(/chunk offset/);
    expect(() => mod.assertUploadResumeAuthorized({ instanceUuid: "a", resumeToken: "tok" }, "a", "tok")).not.toThrow();
    expect(() => mod.assertUploadResumeAuthorized({ instanceUuid: "a", resumeToken: "tok" }, "a", "bad")).toThrow(
      /resume token/
    );
  });

  it("下载票据监控", () => {
    const mod = api<{
      DownloadTicketMonitor: new (now: () => number, max?: number, retention?: number) => DownloadTicketMonitorLike;
    }>("files/download/download-ticket-monitor");
    let now = 1000;
    const monitor = new mod.DownloadTicketMonitor(() => now, 2, 45000);
    expect(monitor.register({ password: "p", instanceUuid: "u", expiresAt: now + 1000 })).toBe(true);
    expect(monitor.getStatus({ password: "p", instanceUuid: "u" })).toEqual({ state: "pending" });
    expect(monitor.markAccepted("p")).toBe(true);
    expect(monitor.getStatus({ password: "p", instanceUuid: "u" })).toEqual({ state: "started" });
    now += 10000;
    expect(monitor.getStatus({ password: "p", instanceUuid: "u" })).toEqual({ state: "unavailable" });
  });

  it("systemInfo 结构", () => {
    const mod = api<{ systemInfo(): { platform: string; cpuUsage: unknown; memUsage: unknown } }>(
      "platform/cpu-system-info"
    );
    const info = mod.systemInfo();
    expect(info.platform).toBe(process.platform);
    expect(typeof info.cpuUsage).toBe("number");
    expect(info).toHaveProperty("memUsage");
  });

  it("镜像名检查", async () => {
    const mod = api<{
      checkDockerName(v: string): boolean;
      checkImage(v: string): Promise<boolean>;
    }>("containers/check-name-image");
    expect(mod.checkDockerName("nginx:latest")).toBe(true);
    expect(mod.checkDockerName("镜像")).toBe(false);
    expect(await mod.checkImage("镜像")).toBe(false);
  });

  it("Docker 客户端封装", () => {
    const mod = api<{
      DefaultDocker: { defaultConfig: { socketPath: string } };
      DockerManager: DockerManagerConstructor;
      MAX_BUILDER_PROGRESS_ENTRIES: number;
    }>("containers/max-builder-progress");
    expect(mod.MAX_BUILDER_PROGRESS_ENTRIES).toBe(256);
    expect(typeof mod.DefaultDocker.defaultConfig.socketPath).toBe("string");
    const manager = new mod.DockerManager();
    expect(manager.getDocker()).toBeTruthy();
    mod.DockerManager.setBuilderProgress("t", 1);
    expect(mod.DockerManager.getBuilderProgress("t")).toBe(1);
  });

  it("下载会话管理", () => {
    const mod = api<{ DownloadSessionManager: new () => DownloadSessionManagerLike }>(
      "files/download/download-session-manager"
    );
    const manager = new mod.DownloadSessionManager();
    manager.begin({ instanceUuid: "i", accessGrantUuid: "g" });
    expect(manager.count()).toBe(1);
    expect(manager.count({ instanceUuid: "i" })).toBe(1);
    expect(manager.revoke({ instanceUuid: "i", accessGrantUuid: "g" })).toBe(1);
    expect(manager.count()).toBe(0);
  });

  it("socket 协议包", () => {
    const mod = api<{
      Packet: new (uuid?: string | null, status?: number, event?: string | null, data?: unknown) => PacketLike;
      response(session: SocketSessionLike, data: unknown): void;
      parse(v: unknown): PacketLike;
      stringify(v: unknown): string;
    }>("shared/socket-packet-response");
    const packet = new mod.Packet("u", 200, "evt", { a: 1 });
    expect(packet.data).toEqual({ a: 1 });
    expect(JSON.parse(mod.stringify(packet))).toMatchObject({ uuid: "u", event: "evt" });
    expect(mod.parse('{"status":200,"event":"e","data":1}').event).toBe("e");
    const emitted: Array<[string, { data: unknown }]> = [];
    const session: SocketSessionLike = {
      uuid: "u",
      event: "evt",
      socket: { emit: (e: string, d: { data: unknown }) => emitted.push([e, d]) },
    };
    mod.response(session, { ok: 1 });
    expect(emitted[0]![1].data).toEqual({ ok: 1 });
  });

  it("停止/重启命令常量与实例（instances/commands/stop-command、instances/commands/restart-poll-interval）", () => {
    const stop = api<StopCommandModule>("instances/commands/stop-command");
    expect(stop.STOP_FORCE_KILL_TIMEOUT_MS).toBe(600000);
    expect(new stop.default().info).toBe("StopCommand");
    const restart = api<RestartPollModule>("instances/commands/restart-poll-interval");
    expect(restart.RESTART_POLL_INTERVAL_MS).toBe(1000);
    expect(new restart.default().info).toBe("GeneralRestartCommand");
  });

  it("Legacy Ping 解析", () => {
    const mod = api<{ default: new (port: number, host: string) => LegacyPingCommandLike }>(
      "instances/query/minecraft-legacy-ping"
    );
    const status = new mod.default(25565, "127.0.0.1");
    expect(status.createOfflineStatus().online).toBe(false);
    const parsed = status.parseLegacyListPing(
      Buffer.from("x\u0000\u0000y\u0000\u0000v1\u0000\u0000motd\u0000\u00005\u0000\u000020")
    );
    expect(parsed.version).toBe("v1");
    expect(parsed.motd).toBe("motd");
    expect(parsed.online).toBe(true);
  });

  it("查询包装器与本地数据源", () => {
    const mod = api<{
      QueryMapWrapper: new <K, V>(map: Map<K, V>) => QueryMapWrapperLike;
      LocalFileSource: new (data: unknown[]) => LocalFileSourceLike;
    }>("platform/my-sql");
    const map = new Map([
      ["a", { id: 1 }],
      ["b", { id: 2 }],
    ]);
    const wrapper = new mod.QueryMapWrapper(map);
    expect(wrapper.select((item: { id: number }) => item.id > 1)).toEqual([{ id: 2 }]);
    expect(wrapper.page([1, 2, 3, 4, 5], 2, 2)).toEqual({ page: 2, pageSize: 2, maxPage: 3, data: [3, 4] });
    const source = new mod.LocalFileSource([
      { id: 1, name: "aa" },
      { id: 2, name: "bb" },
    ]);
    const page = source.selectPage({ name: "%a%" }, 1, 10);
    expect(page.total).toBe(1);
    expect(page.data).toEqual([{ id: 1, name: "aa" }]);
  });
});

describe("模块契约测试（框架/运行时模块）", () => {
  it("到期检查定时器实例", () => {
    const mod = api<{ default: new () => { name: string; active: boolean } }>(
      "instances/lifecycle/instance-module-alt"
    );
    const timer = new mod.default();
    expect(timer.name).toBe("TimeCheck");
    expect(timer.active).toBe(false);
  });
  it("上传会话管理", () => {
    const mod = api<{ UploadSessionManager: new () => UploadSessionManagerLike }>(
      "files/upload/upload-session-manager"
    );
    const manager = new mod.UploadSessionManager();
    const session = manager.begin({ instanceUuid: "i", accessGrantUuid: "g" }, Date.now() + 60000);
    expect(manager.count()).toBe(1);
    expect(manager.cancel(session)).toBe(true);
    expect(manager.count()).toBe(0);
  });
  it("docker 接管类导出", () => {
    const mod = api<{ default: new (info: unknown) => { containerInfo: { Id: string } } }>("containers/takeover");
    expect(new mod.default({ Id: "c" }).containerInfo.Id).toBe("c");
  });
  it("稳定删除函数导出", () => {
    const mod = api<{ removeStableEntryNoFollow: (...args: unknown[]) => unknown }>("files/manager/remove-stable-no");
    expect(typeof mod.removeStableEntryNoFollow).toBe("function");
  });
  it("docker 恢复计划", () => {
    const mod = api<{
      isExpiredDockerInstance(v: unknown, now?: number): boolean;
      buildDockerContainerRecoveryPlan(a: unknown[], b: unknown[], now?: number): unknown[];
    }>("containers/is-expired-container");
    expect(mod.isExpiredDockerInstance({ config: { processType: "general" } })).toBe(false);
    expect(mod.buildDockerContainerRecoveryPlan([], [])).toEqual([]);
  });
  it("路由 EventEmitter", () => {
    const mod = api<RouterNavigationModule>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(typeof mod.routerApp.on).toBe("function");
    expect(typeof mod.navigation).toBe("function");
  });
  it("流租约绑定与过期", () => {
    const mod = api<{
      MAX_STREAM_LEASE_TTL_MS: number;
      bindStreamLease(s: StreamLeaseSession, uuid: string, exp: unknown, now?: number, grant?: string): number;
      hasActiveStreamLease(s: StreamLeaseSession, uuid: string, now?: number): boolean;
      removeExpiredStreamLeases(s: StreamLeaseSession, now?: number): string[];
    }>("security/max-stream-lease");
    const session: StreamLeaseSession = {};
    const now = Date.now();
    mod.bindStreamLease(session, "i", now + 60000, now, "g");
    expect(mod.hasActiveStreamLease(session, "i", now)).toBe(true);
    expect(mod.removeExpiredStreamLeases(session, now + 120000)).toEqual(["i"]);
  });
  it("更新动作类", () => {
    const mod = api<{ InstanceUpdateAction: new (v: unknown) => { instance: { instanceUuid: string } } }>(
      "instances/commands/update-action"
    );
    const action = new mod.InstanceUpdateAction({ instanceUuid: "i" });
    expect(action.instance.instanceUuid).toBe("i");
  });
  it("上传请求判断", () => {
    const mod = api<{ isUploadRequest(ctx: unknown): boolean }>("server/files-api/is-upload-request");
    expect(mod.isUploadRequest({ request: { headers: { "content-type": "multipart/form-data" } } })).toBe(true);
    expect(mod.isUploadRequest({ request: { headers: { "content-type": "application/json" } } })).toBe(false);
  });
  it("默认实例配置", () => {
    const mod = api<{ default: new () => InstanceConfigLike }>("instances/lifecycle/instance-module");
    const config = new mod.default();
    expect(config.nickname).toBe("Undefined");
    expect(config.processType).toBe("general");
    expect(config.docker.networkMode).toBe("bridge");
  });
  it("代理路由已注册", () => {
    api("server/proxies-socket");
    const navigation = api<RouterNavigationModule>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(navigation.routerApp.listenerCount("proxy/status")).toBeGreaterThan(0);
  });
  it("Steam 下载路径", () => {
    const mod = api<{ prepareSteamArchivePath(): string; MAX_STEAM_CMD_ARCHIVE_BYTES: number }>("scheduling/steam-cmd");
    expect(mod.prepareSteamArchivePath()).toContain(path.join("lib", "tmp_steamcmd.zip"));
    expect(mod.MAX_STEAM_CMD_ARCHIVE_BYTES).toBe(134217728);
  });
  it("日志器与有界消息", () => {
    const mod = api<{
      default: { info: (...args: unknown[]) => unknown };
      MAX_LOG_MESSAGE_CHARS: number;
      formatBoundedLogMessage(v: unknown): string;
    }>("platform/log4js-max-log");
    expect(typeof mod.default.info).toBe("function");
    expect(mod.MAX_LOG_MESSAGE_CHARS).toBe(16384);
    expect(typeof mod.formatBoundedLogMessage({ data: "x" })).toBe("string");
  });
  it("鉴权路由已注册", () => {
    api("server/auth-middleware");
    const navigation = api<RouterNavigationModule>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(navigation.routerApp.listenerCount("auth")).toBeGreaterThan(0);
  });
  it("安装命令类", () => {
    const mod = api<{ default: new () => { info: string } }>("instances/commands/install-command");
    expect(new mod.default().info).toBe("GeneralInstallCommand");
  });
  it("路径锁协调器", async () => {
    const mod = api<{
      FileLockCoordinator: new () => {
        withPathLock(path: string, fn: () => Promise<unknown>): Promise<unknown>;
      };
    }>("files/manager/new");
    let ran = false;
    await new mod.FileLockCoordinator().withPathLock("/tmp/x", async () => (ran = true));
    expect(ran).toBe(true);
  });
  it("公共下载工具", () => {
    const mod = api<{
      isDownloadRedirect(s: number): boolean;
      headersAfterRedirect(h: Record<string, string>, a: URL, b: URL): Record<string, string>;
    }>("files/download/dns-max-public");
    expect(mod.isDownloadRedirect(301)).toBe(true);
    expect(mod.isDownloadRedirect(200)).toBe(false);
    expect(
      mod.headersAfterRedirect({ Authorization: "x", Accept: "y" }, new URL("https://a.com"), new URL("https://b.com"))
    ).toEqual({ Accept: "y" });
  });
  it("实例日志存储", () => {
    const mod = api<{ InstanceLogStore: new (p: string) => { fileName(value: string): string } }>(
      "instances/output/output-log-store"
    );
    const store = new mod.InstanceLogStore("data/InstanceLog/");
    expect(store.fileName("abc")).toBe("abc.log");
    expect(() => store.fileName("../evil")).toThrow(/illegal/);
  });
  it("AsyncTask/TaskCenter", async () => {
    const mod = api<{ AsyncTask: new () => AsyncTaskLike; TaskCenter: unknown; MAX_RUNNING_TASKS: number }>(
      "shared/completed-task-retention"
    );
    expect(mod.MAX_RUNNING_TASKS).toBe(32);
    const task = new mod.AsyncTask();
    task.taskId = "t1";
    await task.start();
    expect(task.isStopped()).toBe(false);
    await task.stop();
    expect(task.isStopped()).toBe(true);
  });
  it("输出日志缓冲", () => {
    const mod = api<{ InstanceOutputLogBuffer: new () => OutputLogBufferLike; MAX_BUFFER_CHARS: number }>(
      "server/output-log-buffer"
    );
    const buffer = new mod.InstanceOutputLogBuffer();
    buffer.append("i", "hello");
    expect(buffer.pending.get("i")).toBe("hello");
    buffer.discard("i");
    expect(buffer.pending.size).toBe(0);
    expect(mod.MAX_BUFFER_CHARS).toBe(1048576);
  });
});

describe("模块契约测试（安全/实例/文件核心模块）", () => {
  it("MissionPassport 注册/消费/撤销", () => {
    const mod = api<{
      MIN_MISSION_COUNT: number;
      MissionPassport: new (now: () => number, max?: number) => MissionPassportLike;
      missionPassport: MissionPassportLike;
    }>("security/max-active-missions");
    expect(mod.MIN_MISSION_COUNT).toBe(1);
    const now = 1000;
    const passport = new mod.MissionPassport(() => now, 10);
    passport.registerMission("p", {
      name: "download",
      parameter: { instanceUuid: "i" },
      count: 2,
      start: now,
      end: now + 1000,
    });
    expect(passport.peekMission("p", "download").count).toBe(2);
    expect(passport.consumeMission("p", "download").count).toBe(1);
    expect(passport.revokeDownloadMissions({ instanceUuid: "i", accessGrantUuid: "g" })).toBe(0);
    expect(passport.deleteMission("p")).toBe(true);
  });
  it("启动命令类", () => {
    const mod = api<{ default: new () => { createProcess: (...args: unknown[]) => unknown } }>(
      "instances/commands/start-command"
    );
    const command = new mod.default();
    expect(typeof command.createProcess).toBe("function");
  });
  it("passport 路由已注册", () => {
    api("server/passport");
    const navigation = api<RouterNavigationModule>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(navigation.routerApp.listenerCount("passport/register")).toBeGreaterThan(0);
  });
  it("环境路由已注册", () => {
    api("server/docker-module");
    const navigation = api<RouterNavigationModule>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(navigation.routerApp.listenerCount("environment/images")).toBeGreaterThan(0);
  });
  it("Windows dev 旁路判断", () => {
    const mod = api<{ isWindowsHostProcessDevBypassAllowed(env?: Record<string, string>): boolean }>(
      "instances/lifecycle/instance-isolation"
    );
    expect(mod.isWindowsHostProcessDevBypassAllowed({ npm_lifecycle_event: "dev" })).toBe(true);
    expect(mod.isWindowsHostProcessDevBypassAllowed({})).toBe(false);
  });
  it("下载 Range 解析", () => {
    const mod = api<{
      resolveDownloadRange(v: unknown, size: number): { start: number; end: number } | { invalid: true } | undefined;
    }>("files/download/throttle-transform-proxy");
    expect(mod.resolveDownloadRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(mod.resolveDownloadRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(mod.resolveDownloadRange("bytes=50-", 100)).toEqual({ start: 50, end: 99 });
    expect(mod.resolveDownloadRange("bytes=200-300", 100)).toEqual({ invalid: true });
    expect(mod.resolveDownloadRange(undefined, 100)).toBeUndefined();
  });
});

describe("模块契约测试（共享工具/日志/容器统计）", () => {
  it("有界日志格式化", () => {
    const mod = api<{ formatBoundedLogData(v: unknown, o: { maxChars: number; maxBytes: number }): string }>(
      "platform/format-bounded-log"
    );
    const out = mod.formatBoundedLogData([{ a: 1 }, "x".repeat(100)], { maxChars: 4096, maxBytes: 4096 });
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(4096);
    expect(mod.formatBoundedLogData(["\n"], { maxChars: 100, maxBytes: 100 })).toContain("\\n");
  });
  it("docker 统计计算", () => {
    const mod = api<DockerCpuMaxStatsModule>("containers/cpu-max-stats");
    const stats = {
      cpu_stats: { cpu_usage: { total_usage: 200, percpu_usage: [1, 2] }, system_cpu_usage: 1000 },
      precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 500 },
      memory_stats: { usage: 100, limit: 200, stats: { cache: 0 } },
    };
    expect(mod.calculateContainerUsage(stats)).toBe(40);
    expect(mod.selectDockerNetworkStats({ eth0: { rx_bytes: 1, tx_bytes: 2 } })).toEqual({
      shouldSample: true,
      counters: { rxBytes: 1, txBytes: 2 },
    });
    expect(mod.buildDockerStatsSnapshot(stats, { rxBytes: 1, txBytes: 2 }, 5).memoryUsagePercent).toBe(50);
  });
});

describe("模块契约测试（URL 安全/导入/容器规划）", () => {
  it("公网 IP 判定与 URL 校验", async () => {
    const mod = api<{
      isPublicIpAddress(ip: string): boolean;
      assertSafeRemoteUrlFormat(u: string): URL;
      checkSafeUrl(u: string): Promise<boolean>;
      isUnsafeUrlError(e: unknown): boolean;
    }>("security/url-dns");
    expect(mod.isPublicIpAddress("8.8.8.8")).toBe(true);
    expect(mod.isPublicIpAddress("127.0.0.1")).toBe(false);
    expect(mod.isPublicIpAddress("10.0.0.1")).toBe(false);
    expect(() => mod.assertSafeRemoteUrlFormat("ftp://x.com")).toThrow(/Protocol/);
    expect(() => mod.assertSafeRemoteUrlFormat("http://localhost")).toThrow(/not allowed/);
    await expect(mod.checkSafeUrl("https://8.8.8.8")).resolves.toBe(true);
    await expect(mod.checkSafeUrl("http://127.0.0.1")).resolves.toBe(false);
  });
  it("polaris 导入路由已注册", () => {
    api("server/files-api/polaris-prepare-publish");
    const navigation = api<RouterNavigationModule>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(navigation.routerApp.listenerCount("polaris/import")).toBeGreaterThan(0);
  });
  it("端口/卷/资源/环境规划", () => {
    const mod = api<DockerPlanModule>("containers/tenant-proxy-credentials");
    const plan = mod.compilePortPlan(
      ["25565:25565/tcp"],
      (x) => x,
      () => new Error("f"),
      () => new Error("p")
    );
    expect(plan.published).toEqual([{ host: 25565, container: 25565, protocol: "tcp" }]);
    expect(
      mod.compileVolumePlan(
        ["/a|/b"],
        () => new Error("e"),
        () => new Error("f")
      )
    ).toEqual([{ hostPath: "/a", containerPath: "/b" }]);
    expect(mod.calculateResourceLimits({ memory: 100, cpuUsage: 0.5 }, (v: string) => new Error(v)).memory).toBe(
      100 * 1024 * 1024
    );
    const env = mod.collectEnvironment(["A=1", "B", "=x"]);
    expect(env.values.get("A")).toBe("1");
    expect(env.passthrough).toEqual(["B", "=x"]);
  });
});

describe("模块契约测试（config）", () => {
  it("默认配置与增长边界归一化", () => {
    const mod = api<GlobalConfigModule>("platform/global-config");
    const config = new mod.Config();
    expect(config.ip).toBe("127.0.0.1");
    expect(config.port).toBe(11522);
    expect(config.version).toBe(3);
    const normalized = mod.normalizeDaemonConfigGrowthBounds({
      ...config,
      maxFileTask: 999,
      maxDownloadFromUrlFileCount: -1,
      portAssignInterval: 0,
      allocatablePortRange: [0, 99999],
      whiteListPanelIps: ["127.0.0.1", "127.0.0.1", "::1", 42, null],
      forbiddenDownloadFiles: { global: ["/a", "/a", 1], dockerImages: { img: ["/x", "/x"] } },
      proxyService: { ...config.proxyService, autoProxyImages: ["a", "a", null] },
      terminalKeywordTriggers: { enabled: true, rules: [{ keyword: "k", message: "m", matchMode: "bad" }] },
    });
    expect(normalized.maxFileTask).toBe(32);
    expect(normalized.maxDownloadFromUrlFileCount).toBe(0);
    expect(normalized.portAssignInterval).toBe(1);
    expect(normalized.whiteListPanelIps).toEqual(["127.0.0.1", "::1", "42"]);
    expect(normalized.forbiddenDownloadFiles.global).toEqual(["/a", "1"]);
    expect(normalized.forbiddenDownloadFiles.dockerImages.img).toEqual(["/x"]);
    expect(normalized.proxyService.autoProxyImages).toEqual(["a"]);
    expect(normalized.terminalKeywordTriggers.rules[0]!.matchMode).toBe("contains");
    expect(typeof mod.createGlobalConfiguration().load).toBe("function");
  });
});

describe("模块契约测试（instance）", () => {
  it("ProcessWrapper 启动/输出/退出与 killProcess", async () => {
    const mod = api<StartErrorProcessModule>("instances/lifecycle/start-error-process");
    const wrapper = new mod.ProcessWrapper(process.execPath, ["-e", "console.log('hi')"], process.cwd());
    const output: string[] = [];
    wrapper.on("data", (chunk: string) => output.push(chunk));
    await expect(wrapper.start()).resolves.toBe(true);
    expect(output.join("")).toContain("hi");
    expect(mod.killProcess("not-a-pid", { kill: () => true })).toBe(true);
  });
});

describe("模块契约测试（scheduler）", () => {
  it("快速安装任务常量与参数校验", () => {
    const mod = api<QuickInstallModule>("scheduling/max-quick-install");
    expect(mod.MAX_QUICK_INSTALL_DOWNLOAD_BYTES).toBe(4294967296);
    expect(mod.QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS).toBe(30000);
    expect(typeof mod.QuickInstallTask.TYPE).toBe("string");
    expect(() => mod.createQuickInstallTask("https://example.com/a.zip", "")).toThrow(/Instance name/);
  });
});

describe("模块契约测试（files）", () => {
  it("上传写入器租约与路径", async () => {
    const mod = api<UploadLeaseModule>("files/upload/upload-lease-expired");
    expect(mod.UPLOAD_LEASE_EXPIRED_MESSAGE).toContain("lease expired");
    expect(mod.UPLOAD_ACCESS_REVOKED_MESSAGE).toContain("revoked");
    const writer = new mod.default(
      "i",
      process.cwd(),
      "a.txt",
      5,
      false,
      "utf-8",
      "/tmp/a.txt",
      "cap",
      Date.now() + 60000,
      undefined,
      undefined
    );
    expect(writer.isLeaseActive()).toBe(true);
    expect(writer.ownsMission("i", "cap")).toBe(true);
    expect(writer.ownsMission("i", "bad")).toBe(false);
    expect(writer.matchesAccessGrant(undefined)).toBe(true);
    expect(writer.getAffectedPaths()).toEqual(["/tmp/a.txt"]);
  });
});

describe("模块契约测试（HTML 常量与 Docker 进程适配）", () => {
  it("DAEMON_INDEX_HTML 常量", () => {
    const mod = api<{ DAEMON_INDEX_HTML: string }>("server/files-api/daemon-index-html");
    expect(mod.DAEMON_INDEX_HTML).toContain("<!DOCTYPE html>");
    expect(mod.DAEMON_INDEX_HTML).toContain("FlyManager Daemon");
    expect(mod.DAEMON_INDEX_HTML.length).toBeGreaterThan(1000);
  });
  it("docker 进程/错误导出", () => {
    const mod = api<Record<string, unknown>>("containers/docker-process-adapters");
    expect(typeof mod.StartupDockerProcessError).toBe("function");
    expect(typeof mod.DockerProcessAdapter).toBe("function");
    expect(typeof mod.SetupDockerContainer).toBe("function");
  });
});

describe("模块契约测试（scheduler）", () => {
  it("调度常量/枚举与任务校验", () => {
    const mod = api<ScheduleManagerModule>("scheduling/schedule-manager");
    expect(mod.ScheduleActionTypeEnum.Delay).toBe("delay");
    expect(mod.ScheduleTypeEnum.Interval).toBe(1);
    expect(mod.MAX_SCHEDULED_TASKS).toBe(2048);
    expect(mod.MAX_SCHEDULE_DELAY_MS).toBe(86400000);
    const manager = mod.createScheduleManager(instanceTasksService);
    expect(manager.listScheduleJob("missing")).toEqual([]);
    expect(() => manager.normalizeTask(null)).toThrow(/Invalid scheduled task/);
    let invalidTaskError: unknown;
    try {
      manager.normalizeTask(null);
    } catch (err) {
      invalidTaskError = err;
    }
    expect(
      api<{ errorCodeOf(value: unknown): string | undefined }>("shared/app-error").errorCodeOf(invalidTaskError)
    ).toBe("SCHEDULE_INVALID_INPUT");
    expect(() =>
      manager.normalizeTask({
        instanceUuid: "i",
        name: "n",
        time: "10",
        type: 1,
        count: 1,
        actions: [{ type: "nope", payload: "" }],
      })
    ).toThrow(/Invalid scheduled task action/);
    expect(() =>
      manager.normalizeTask({
        instanceUuid: "i",
        name: "n",
        time: "10",
        type: 99,
        count: 1,
        actions: [{ type: "start", payload: "" }],
      })
    ).toThrow(/Invalid scheduled task type/);
  });
});

describe("模块契约测试（security）", () => {
  it("流路由注册", () => {
    api("server/stream-routes");
    const navigation = api<RouterNavigationModule>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    expect(navigation.routerApp.eventNames()).toContain("stream/resize");
    expect(navigation.routerApp.listenerCount("stream/resize")).toBeGreaterThan(0);
  });
  it("PQC 状态与工具导出", () => {
    const mod = api<PqcCryptoModule>("security/pqc-crypto");
    expect(typeof mod.getPqcStatus).toBe("function");
    expect(typeof mod.isSealed).toBe("function");
    expect(typeof mod.openField).toBe("function");
    expect(typeof mod.SEALED_PREFIX).toBe("string");
    expect(typeof mod.PQ_TLS_GROUPS).toBe("string");
    expect(mod.getPqcStatus().node).toBe(process.versions.node);
    expect(mod.isSealed("plain-value")).toBe(false);
  });
});

describe("模块契约测试（storage）", () => {
  it("Storage 子系统导出与路径常量", () => {
    const mod = api<StorageExportModule>("platform/text-storage");
    expect(typeof mod.default).toBe("function");
    expect(typeof mod.MAX_STORAGE_FILE_BYTES).toBe("number");
    expect(typeof mod.assertStorageTextSize).toBe("function");
    expect(String(mod.default.DATA_PATH || "")).toContain("data");
    expect(typeof mod.default.PRIVATE_FILE_MODE).toBe("number");
  });
});

describe("模块契约测试（files）", () => {
  it("上传写入器管理器", () => {
    const mod = api<UploadManagerModule>("files/upload/upload-manager");
    expect(typeof mod.UploadManager).toBe("function");
    const manager = new mod.UploadManager(false);
    expect(typeof manager.getByPathInside).toBe("function");
    expect(typeof mod.UploadManager.timeout).toBe("number");
  });
  it("压缩/解压工具导出", () => {
    const mod = api<Record<string, unknown>>("files/archive/archive-codec");
    expect(typeof mod.compress).toBe("function");
    expect(typeof mod.decompress).toBe("function");
  });
});

describe("模块契约测试（files）", () => {
  it("路由注册模块可加载", () => {
    const mod = api<Record<string, unknown>>("server/files-api/file-events");
    expect(typeof mod).toBe("object");
  });
});

describe("模块契约测试（instance）", () => {
  it("实例命令模块可加载（instances/pty/pty-process-adapter、server/proxy-service-config）", () => {
    const mod1 = api<Record<string, unknown>>("instances/pty/pty-process-adapter");
    const mod2 = api<Record<string, unknown>>("server/proxy-service-config");
    expect(typeof mod1).toBe("object");
    expect(typeof mod2).toBe("object");
  });
});

describe("模块契约测试（files/instance）", () => {
  it("路由与任务中心可加载（server/files-api/instance-file-router、instances/lifecycle/instance-tasks）", () => {
    const fileRouter = api<Record<string, unknown>>("server/files-api/instance-file-router");
    const tasks = api<InstanceTasksModule>("instances/lifecycle/instance-tasks").createInstanceTasks(
      globalConfiguration
    );
    expect(typeof fileRouter).toBe("object");
    expect(typeof tasks).toBe("object");
    expect(typeof tasks.getInstances).toBe("function");
    expect(typeof tasks.loadInstances).toBe("function");
    expect(typeof tasks.exit).toBe("function");
  });
});

describe("模块契约测试（files）", () => {
  it("归档安全工具导出", () => {
    const mod = api<Record<string, unknown>>("files/archive/archive-security");
    expect(typeof mod.assertExtractedTreeSafe).toBe("function");
    expect(typeof mod.freezeCompressionSources).toBe("function");
    expect(typeof mod.installIsolatedArchive).toBe("function");
    expect(mod.DEFAULT_ARCHIVE_SECURITY).toBeTruthy();
  });
});

describe("模块契约测试（instance）", () => {
  it("实例路由模块可加载", () => {
    const mod = api<Record<string, unknown>>("server/instances-control/instance-control-routes");
    expect(typeof mod).toBe("object");
  });
});

describe("模块契约测试（network）", () => {
  it("代理服务导出", () => {
    const mod = api<DockerProxyServiceModule>("proxies/docker-proxy-service");
    expect(typeof mod.DockerProxyService).toBe("function");
  });
});

describe("模块契约测试（files）", () => {
  it("FileManager 静态工具与实例", () => {
    const mod = api<FileManagerClassModule>("files/manager/file-manager");
    expect(typeof mod.default).toBe("function");
    expect(typeof mod.default.checkFileName).toBe("function");
    expect(typeof mod.default.prototype.checkPath).toBe("function");
    expect(typeof mod.default.DANGEROUS_REAL_PREFIXES).not.toBe("undefined");
  });
});

describe("模块契约测试（instance）", () => {
  it("实例基类状态常量与实例", () => {
    const mod = api<InstanceBaseClassModule>("instances/lifecycle/instance-base");
    expect(mod.default).toBeTruthy();
    expect(typeof mod.default.STATUS_STOP).toBe("number");
    expect(typeof mod.default.STATUS_RUNNING).toBe("number");
    expect(typeof mod.default.TYPE_MINECRAFT_JAVA).toBe("string");
    expect(typeof mod.default.prototype.execPreset).toBe("function");
  });
});

describe("模块契约测试（i18n）", () => {
  it("中文词典完整导出", () => {
    const dictModule = api<{ default: Record<string, string> }>("platform/i18n-dictionary");
    expect("__esModule" in dictModule).toBe(false);
    const dict = dictModule.default;
    expect(Object.keys(dict).length).toBe(2731);
    expect(typeof dict["TXT_CODE_app.welcome"]).toBe("string");
  });
  it("i18n $t 使用 typed 词典", () => {
    const i18n = api<{ $t(key: string): string }>("platform/i18next-translate");
    expect(i18n.$t("TXT_CODE_app.welcome").length).toBeGreaterThan(0);
  });
});
