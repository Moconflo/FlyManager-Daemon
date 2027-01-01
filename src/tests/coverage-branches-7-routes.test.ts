/**
 * 覆盖率补充测试：socket 鉴权中间件、停止命令、重启轮询。
 *
 * 全部使用本地替身对象与假定时器，不触碰真实 socket/子进程/网络。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

afterEach(() => {
  vi.useRealTimers();
});

interface EmittedPacket {
  event: string;
  packet: { data?: unknown; status?: number } | undefined;
}
interface FakeSocket {
  id: string;
  handshake?: { address?: string };
  emit(event: string, packet: unknown): void;
  disconnect?: () => void;
}
interface FakeSession {
  socket: FakeSocket;
  session?: Record<string, unknown>;
  event?: string;
  uuid?: string | null;
}
interface SessionFixture {
  session: FakeSession;
  emitted: EmittedPacket[];
  disconnectCount: number;
}
interface SessionOptions {
  session?: Record<string, unknown>;
  address?: string;
  noHandshake?: boolean;
  throwingHandshake?: boolean;
  event?: string;
}
function makeSessionFixture(options: SessionOptions = {}): SessionFixture {
  const emitted: EmittedPacket[] = [];
  const state = { disconnectCount: 0 };
  const socket: FakeSocket = {
    id: "socket-1",
    emit(event: string, packet: unknown) {
      emitted.push({ event, packet: packet as { data?: unknown; status?: number } });
    },
    disconnect() {
      state.disconnectCount += 1;
    },
  };
  if (options.throwingHandshake) {
    Object.defineProperty(socket, "handshake", {
      get() {
        throw new Error("handshake access failed");
      },
    });
  } else if (!options.noHandshake) {
    socket.handshake = options.address === undefined ? {} : { address: options.address };
  }
  const session: FakeSession = {
    socket,
    event: options.event ?? "test/event",
    uuid: "session-uuid",
  };
  if (options.session !== undefined) session.session = options.session;
  return {
    session,
    emitted,
    get disconnectCount() {
      return state.disconnectCount;
    },
  };
}

interface AuthRouterModule {
  createNavigationRuntime(services?: unknown): {
    routerApp: {
      middlewares: Array<
        (event: string, session: FakeSession, data: unknown, next: () => Promise<void>) => Promise<unknown> | unknown
      >;
      emitRouter(eventName: string, session: FakeSession, data: unknown): unknown;
    };
  };
}
interface GlobalConfigModule {
  createGlobalConfiguration(): {
    config: {
      key: string;
      adminKey: string;
      whiteListPanelIp: boolean;
      whiteListPanelIps: string[];
    };
  };
}
interface MissionModule {
  LOGIN_BY_TOP_LEVEL: string;
}
interface UuidModule {
  GLOBAL_INSTANCE_UUID: string;
}

describe("覆盖率补充：server/auth-middleware 中间件与 auth 事件", () => {
  api<Record<string, never>>("server/auth-middleware");
  const authConfig = api<GlobalConfigModule>("platform/global-config");
  const globalConfiguration = authConfig.createGlobalConfiguration();
  const instanceTasksService = api<{ createInstanceTasks(globalConfiguration: unknown): unknown }>(
    "instances/lifecycle/instance-tasks"
  ).createInstanceTasks(globalConfiguration);
  const uploadManager = new (api<{
    UploadManager: new (janitor?: boolean) => unknown;
  }>("files/upload/upload-manager").UploadManager)(false);
  const publicDownloadService = new (api<{
    PublicDownloadService: new () => unknown;
  }>("files/download/max-concurrent-public").PublicDownloadService)();
  const nav = api<AuthRouterModule>("server/router-navigation").createNavigationRuntime({
    instanceTasks: instanceTasksService,
    globalConfiguration,
    uploadManager,
    publicDownloadService,
  });
  globalConfiguration.config.whiteListPanelIp = true;
  globalConfiguration.config.whiteListPanelIps = ["127.0.0.1", "::1"];
  const missions = api<MissionModule>("security/max-active-missions");
  const uuid = api<UuidModule>("shared/uuid-global-is");
  const middleware = nav.routerApp.middlewares.find((fn) =>
    fn.toString().includes("Session does not exist in authentication middleware.")
  );
  if (!middleware) throw new Error("auth middleware was not registered");

  const key = (): string => globalConfiguration.config.key;
  const adminKey = (): string => globalConfiguration.config.adminKey;
  const authenticatedSession = (): Record<string, unknown> => ({
    key: key(),
    type: missions.LOGIN_BY_TOP_LEVEL,
    login: true,
    id: "primary-session",
  });
  const lastAuthData = (fixture: SessionFixture): unknown => {
    const last = fixture.emitted.at(-1);
    expect(last?.event).toBe("auth");
    return last?.packet?.data;
  };

  it("事件短路/无会话/认证不完整/全局实例拦截", async () => {
    let nextCalls = 0;
    const next = (): Promise<void> => {
      nextCalls += 1;
      return Promise.resolve();
    };

    let fixture = makeSessionFixture();
    await middleware("stream/auth", fixture.session, null, next);
    expect(nextCalls).toBe(1);
    expect(fixture.emitted).toHaveLength(0);

    fixture = makeSessionFixture();
    await middleware("auth", fixture.session, null, next);
    expect(nextCalls).toBe(2);
    expect(fixture.emitted).toHaveLength(0);

    fixture = makeSessionFixture();
    await expect(middleware("instance/overview", fixture.session, {}, next)).rejects.toThrow(
      "Session does not exist in authentication middleware."
    );

    const goodSession = authenticatedSession();
    for (const session of [
      { ...goodSession, key: "wrong-key" },
      { ...goodSession, type: "OTHER" },
      { ...goodSession, login: false },
      { ...goodSession, id: "" },
    ]) {
      const before = nextCalls;
      fixture = makeSessionFixture({ session });
      await middleware("instance/overview", fixture.session, {}, next);
      expect(nextCalls).toBe(before);
      expect(fixture.emitted.length).toBeGreaterThan(0);
    }

    fixture = makeSessionFixture({
      session: { ...authenticatedSession(), key: "wrong-key" },
      noHandshake: true,
    });
    const beforeNoHandshake = nextCalls;
    await middleware("instance/overview", fixture.session, {}, next);
    expect(nextCalls).toBe(beforeNoHandshake);
    expect(fixture.emitted.length).toBeGreaterThan(0);

    fixture = makeSessionFixture({ session: authenticatedSession() });
    await middleware("instance/overview", fixture.session, { safe: true }, next);
    expect(nextCalls).toBe(beforeNoHandshake + 1);

    fixture = makeSessionFixture({ session: authenticatedSession() });
    const beforeGlobal = nextCalls;
    await middleware("instance/overview", fixture.session, { instanceUuid: uuid.GLOBAL_INSTANCE_UUID }, next);
    expect(nextCalls).toBe(beforeGlobal);
    expect(fixture.emitted.length).toBeGreaterThan(0);
  });

  it("auth 事件：ack 形态/密钥/能力/白名单/成功/异常", () => {
    const emit = (fixture: SessionFixture, ack: unknown): unknown => {
      nav.routerApp.emitRouter("auth", fixture.session, ack);
      return lastAuthData(fixture);
    };

    const validAck = (): Record<string, unknown> => ({
      key: key(),
      adminCapability: adminKey(),
    });

    let fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
    expect(emit(fixture, null)).toBe(false);
    fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
    expect(emit(fixture, "not-an-object")).toBe(false);
    fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
    expect(emit(fixture, [])).toBe(false);
    fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
    expect(emit(fixture, {})).toBe(false);

    const originalKey = key();
    const differentSameLength = (originalKey[0] === "a" ? "b" : "a") + originalKey.slice(1);
    fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
    expect(emit(fixture, { key: differentSameLength, adminCapability: adminKey() })).toBe(false);
    fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
    expect(emit(fixture, { key: originalKey, adminCapability: "wrong-capability" })).toBe(false);

    fixture = makeSessionFixture({ session: {}, address: "10.0.0.1" });
    expect(emit(fixture, validAck())).toBe(false);
    fixture = makeSessionFixture({ session: {}, address: "::ffff:10.0.0.1" });
    expect(emit(fixture, validAck())).toBe(false);
    fixture = makeSessionFixture({ session: {}, noHandshake: true });
    expect(emit(fixture, validAck())).toBe(false);

    fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
    expect(emit(fixture, validAck())).toBe(true);
    expect(fixture.session.session?.login).toBe(true);
    expect(fixture.session.session?.type).toBe(missions.LOGIN_BY_TOP_LEVEL);

    const config = globalConfiguration.config;
    const previousKey = config.key;
    config.key = "";
    try {
      fixture = makeSessionFixture({ session: {}, address: "127.0.0.1" });
      expect(emit(fixture, { key: previousKey, adminCapability: adminKey() })).toBe(false);
    } finally {
      config.key = previousKey;
    }

    const previousWhitelist = config.whiteListPanelIp;
    config.whiteListPanelIp = false;
    try {
      fixture = makeSessionFixture({ session: {}, address: "10.0.0.1" });
      expect(emit(fixture, validAck())).toBe(true);
    } finally {
      config.whiteListPanelIp = previousWhitelist;
    }

    fixture = makeSessionFixture({ session: {}, throwingHandshake: true });
    expect(emit(fixture, validAck())).toBe(false);
  });

  it("connection 事件超时断开未登录会话", () => {
    vi.useFakeTimers();
    try {
      const anonymous = makeSessionFixture();
      nav.routerApp.emitRouter("connection", anonymous.session, null);
      expect(anonymous.disconnectCount).toBe(0);
      vi.advanceTimersByTime(6000);
      expect(anonymous.disconnectCount).toBe(1);

      const loggedIn = makeSessionFixture({ session: { login: true } });
      nav.routerApp.emitRouter("connection", loggedIn.session, null);
      vi.advanceTimersByTime(6000);
      expect(loggedIn.disconnectCount).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("覆盖率补充：instances/commands/stop-command", () => {
  interface Statuses {
    STATUS_STOP: number;
    STATUS_STOPPING: number;
    STATUS_RUNNING: number;
  }
  interface StopContext {
    startCount: number;
    config: { stopCommand: string; processType?: string };
    process?: unknown;
    status(value?: number): number;
    println(level: string, message: string): void;
    print(text: string): void;
    failure(err: Error): unknown;
    ignoreEventTaskOnce(): void;
    execPreset(action: string, value?: unknown): Promise<unknown>;
  }
  interface StopHarnessOptions {
    initialStatus: number;
    config: { stopCommand: string; processType?: string };
    killRejects?: boolean;
    killStatusChange?: number;
  }
  interface StopHarness {
    ctx: StopContext;
    logs: Array<{ level: string; message: string }>;
    presets: Array<{ action: string; value?: unknown }>;
    failures: Error[];
    statusValue(): number;
  }
  const mod = api<{ default: new () => { exec(ctx: StopContext): Promise<unknown> } }>(
    "instances/commands/stop-command"
  );
  const statuses = api<{ default: Statuses }>("instances/lifecycle/instance-base").default;

  function createStopHarness(options: StopHarnessOptions): StopHarness {
    let currentStatus = options.initialStatus;
    const logs: Array<{ level: string; message: string }> = [];
    const presets: Array<{ action: string; value?: unknown }> = [];
    const failures: Error[] = [];
    const ctx: StopContext = {
      startCount: 1,
      config: options.config,
      process: {},
      status(value?: number): number {
        if (value !== undefined) currentStatus = value;
        return currentStatus;
      },
      println(level, message) {
        logs.push({ level, message });
      },
      print() {},
      failure(err) {
        failures.push(err);
        return err;
      },
      ignoreEventTaskOnce() {},
      async execPreset(action, value) {
        if (value === undefined) presets.push({ action });
        else presets.push({ action, value });
        if (action === "kill") {
          if (options.killRejects) throw new Error("kill failed");
          if (options.killStatusChange !== undefined) currentStatus = options.killStatusChange;
        }
        return undefined;
      },
    };
    return { ctx, logs, presets, failures, statusValue: () => currentStatus };
  }

  it("未运行/无进程早退", async () => {
    const command = new mod.default();
    const stopped = createStopHarness({
      initialStatus: statuses.STATUS_STOP,
      config: { stopCommand: "^c" },
    });
    await command.exec(stopped.ctx);
    expect(stopped.failures).toHaveLength(1);
    expect(stopped.presets).toHaveLength(0);

    const noProcess = createStopHarness({
      initialStatus: statuses.STATUS_RUNNING,
      config: { stopCommand: "^c" },
    });
    noProcess.ctx.process = undefined;
    await command.exec(noProcess.ctx);
    expect(noProcess.failures).toHaveLength(1);
    expect(noProcess.presets).toHaveLength(0);
  });

  it("正常停止按行执行 stopCommand", async () => {
    const command = new mod.default();
    const harness = createStopHarness({
      initialStatus: statuses.STATUS_RUNNING,
      config: { stopCommand: "say hi\nsay bye" },
    });
    const result = await command.exec(harness.ctx);
    expect(result).toBe(harness.ctx);
    expect(harness.statusValue()).toBe(statuses.STATUS_STOPPING);
    expect(harness.presets).toEqual([
      { action: "command", value: "say hi" },
      { action: "command", value: "say bye" },
    ]);
    expect(harness.logs.length).toBeGreaterThan(0);
    expect(harness.failures).toHaveLength(0);
  });

  it("强杀超时确认/回退/异常分支", async () => {
    vi.useFakeTimers();
    try {
      const command = new mod.default();
      const confirmed = createStopHarness({
        initialStatus: statuses.STATUS_RUNNING,
        config: { stopCommand: "^c", processType: "docker" },
      });
      await command.exec(confirmed.ctx);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(confirmed.presets.some((item) => item.action === "kill")).toBe(true);
      const logsAfterKill = confirmed.logs.length;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(confirmed.logs.length).toBe(logsAfterKill + 1);
      expect(confirmed.statusValue()).toBe(statuses.STATUS_RUNNING);

      const changed = createStopHarness({
        initialStatus: statuses.STATUS_RUNNING,
        config: { stopCommand: "^c", processType: "docker" },
        killStatusChange: statuses.STATUS_RUNNING,
      });
      await command.exec(changed.ctx);
      await vi.advanceTimersByTimeAsync(20_000);
      const changedLogs = changed.logs.length;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(changed.logs.length).toBe(changedLogs);
      expect(changed.statusValue()).toBe(statuses.STATUS_RUNNING);

      const rejected = createStopHarness({
        initialStatus: statuses.STATUS_RUNNING,
        config: { stopCommand: "^c", processType: "docker" },
        killRejects: true,
      });
      await command.exec(rejected.ctx);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(rejected.statusValue()).toBe(statuses.STATUS_RUNNING);
      expect(rejected.logs.length).toBeGreaterThan(0);

      const alreadyChanged = createStopHarness({
        initialStatus: statuses.STATUS_RUNNING,
        config: { stopCommand: "^c", processType: "docker" },
      });
      await command.exec(alreadyChanged.ctx);
      alreadyChanged.ctx.status(statuses.STATUS_RUNNING);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(alreadyChanged.presets.some((item) => item.action === "kill")).toBe(false);

      const countChanged = createStopHarness({
        initialStatus: statuses.STATUS_RUNNING,
        config: { stopCommand: "^c", processType: "docker" },
      });
      let startCountReads = 0;
      Object.defineProperty(countChanged.ctx, "startCount", {
        configurable: true,
        get() {
          startCountReads += 1;
          return startCountReads === 1 ? 1 : 2;
        },
      });
      await command.exec(countChanged.ctx);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(countChanged.presets.some((item) => item.action === "kill")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("覆盖率补充：instances/commands/restart-poll-interval", () => {
  interface Statuses {
    STATUS_STOP: number;
    STATUS_STOPPING: number;
    STATUS_RUNNING: number;
  }
  interface RestartValue {
    instanceUuid: string;
    startCount: number;
    config: { processType: string; runAs: string };
    status(): number;
    ignoreEventTaskOnce(): void;
    println(level: string, message: unknown): void;
    setLock(value: boolean): void;
    failure(err: unknown): void;
    execPreset(action: string): Promise<unknown>;
  }
  interface RestartOptions {
    startReject?: unknown;
    ignoreThrows?: boolean;
    failureThrows?: boolean;
  }
  interface RestartHarness {
    value: RestartValue;
    locks: boolean[];
    failures: unknown[];
    prints: Array<{ level: string; message: unknown }>;
    presets: string[];
    setStatus(status: number): void;
  }
  interface RestartModule {
    RESTART_POLL_INTERVAL_MS: number;
    RESTART_WAIT_TIMEOUT_MS: number;
    RESTART_START_DELAY_MS: number;
    default: new () => {
      exec(value: RestartValue): Promise<void>;
    };
  }
  const mod = api<RestartModule>("instances/commands/restart-poll-interval");
  const statuses = api<{ default: Statuses }>("instances/lifecycle/instance-base").default;
  const uuid = api<UuidModule>("shared/uuid-global-is");

  function createRestartHarness(initialStatus: number, options: RestartOptions = {}): RestartHarness {
    let currentStatus = initialStatus;
    const locks: boolean[] = [];
    const failures: unknown[] = [];
    const prints: Array<{ level: string; message: unknown }> = [];
    const presets: string[] = [];
    const value: RestartValue = {
      instanceUuid: uuid.GLOBAL_INSTANCE_UUID,
      startCount: 1,
      config: { processType: "docker", runAs: "" },
      status() {
        return currentStatus;
      },
      ignoreEventTaskOnce() {
        if (options.ignoreThrows) throw new Error("ignore failed");
      },
      println(level, message) {
        prints.push({ level, message });
      },
      setLock(locked) {
        locks.push(locked);
      },
      failure(err) {
        failures.push(err);
        if (options.failureThrows) throw new Error("failure callback failed");
      },
      async execPreset(action) {
        presets.push(action);
        if (action === "start" && options.startReject !== undefined) throw options.startReject;
        return undefined;
      },
    };
    return {
      value,
      locks,
      failures,
      prints,
      presets,
      setStatus(status) {
        currentStatus = status;
      },
    };
  }

  it("停止态成功重启/停止命令失败忽略", async () => {
    vi.useFakeTimers();
    try {
      const command = new mod.default();
      const harness = createRestartHarness(statuses.STATUS_STOP);
      await command.exec(harness.value);
      await vi.advanceTimersByTimeAsync(mod.RESTART_POLL_INTERVAL_MS + mod.RESTART_START_DELAY_MS);
      expect(harness.presets).toEqual(["stop", "start"]);
      expect(harness.locks).toEqual([true, false]);
      expect(harness.failures).toHaveLength(0);

      const failingStop = createRestartHarness(statuses.STATUS_STOP);
      failingStop.value.execPreset = async (action: string): Promise<unknown> => {
        failingStop.presets.push(action);
        if (action === "stop") throw new Error("stop failed");
        return undefined;
      };
      await command.exec(failingStop.value);
      expect(failingStop.presets).toEqual(["stop"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("startCount 变化/状态非法/非 Error 失败", async () => {
    vi.useFakeTimers();
    try {
      const command = new mod.default();
      const countChanged = createRestartHarness(statuses.STATUS_STOP);
      await command.exec(countChanged.value);
      countChanged.value.startCount = 2;
      await vi.advanceTimersByTimeAsync(mod.RESTART_POLL_INTERVAL_MS);
      expect(countChanged.failures).toHaveLength(1);
      expect(countChanged.failures[0]).toBeInstanceOf(Error);

      const badStatus = createRestartHarness(statuses.STATUS_RUNNING);
      await command.exec(badStatus.value);
      await vi.advanceTimersByTimeAsync(mod.RESTART_POLL_INTERVAL_MS);
      expect(badStatus.failures).toHaveLength(1);
      expect(badStatus.locks.at(-1)).toBe(false);

      const nonError = createRestartHarness(statuses.STATUS_STOP, { startReject: "raw failure" });
      await command.exec(nonError.value);
      await vi.advanceTimersByTimeAsync(mod.RESTART_POLL_INTERVAL_MS + mod.RESTART_START_DELAY_MS);
      expect(nonError.failures[0]).toBeInstanceOf(Error);
      expect((nonError.failures[0] as Error).message).toBe("raw failure");

      const failureThrows = createRestartHarness(statuses.STATUS_STOP, { failureThrows: true });
      await command.exec(failureThrows.value);
      failureThrows.value.startCount = 2;
      await vi.advanceTimersByTimeAsync(mod.RESTART_POLL_INTERVAL_MS);
      expect(failureThrows.failures).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("外层异常直接失败", async () => {
    const command = new mod.default();
    const harness = createRestartHarness(statuses.STATUS_STOP, { ignoreThrows: true });
    await command.exec(harness.value);
    expect(harness.failures).toHaveLength(1);
    expect(harness.locks.at(-1)).toBe(false);
  });

  it("等待停止超时与二次检查", async () => {
    vi.useFakeTimers();
    try {
      const command = new mod.default();
      const harness = createRestartHarness(statuses.STATUS_STOP);
      await command.exec(harness.value);
      await vi.advanceTimersByTimeAsync(mod.RESTART_POLL_INTERVAL_MS);
      harness.setStatus(statuses.STATUS_STOPPING);
      await vi.advanceTimersByTimeAsync(mod.RESTART_START_DELAY_MS);
      expect(harness.failures).toHaveLength(0);
      for (let index = 0; index < 700 && harness.failures.length === 0; index += 1) {
        await vi.advanceTimersByTimeAsync(mod.RESTART_POLL_INTERVAL_MS);
      }
      expect(harness.failures).toHaveLength(1);
      expect((harness.failures[0] as Error).message).toContain("Restart timed out");
    } finally {
      vi.useRealTimers();
    }
  });
});
