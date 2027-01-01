/**
 * 覆盖率补充：server/stream-routes 的鉴权、任务事件、中间件与授权撤销。
 *
 * 使用独立模块根目录替换会话/租约/实力管理器等依赖，全部为内存替身；
 * 仅覆盖分支，不启动 socket.io 或真实进程。
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

interface RuntimeLike {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
}

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as RuntimeLike;
const realDist = path.join(process.cwd(), "dist", "ts");
const targetSpec = "server/stream-routes";
const roots: string[] = [];

function writeModule(root: string, spec: string, source: string): void {
  const file = path.join(root, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}

function makeFixture(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "c2-stream-routes-"));
  roots.push(root);
  const targetFile = path.join(root, ...targetSpec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetFile);
  fs.mkdirSync(path.join(root, "platform"), { recursive: true });
  fs.symlinkSync(path.join(realDist, "platform", "clock.js"), path.join(root, "platform", "clock.js"));

  writeModule(
    root,
    "shared/app-error",
    String.raw`
class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export default { AppError };
`
  );
  writeModule(
    root,
    "platform/pty-path-frpc",
    String.raw`
export default { IGNORE: "[ignore]" };
`
  );
  writeModule(
    root,
    "platform/i18next-translate",
    String.raw`
export default { $t(key) { return "T:" + key; } };
`
  );
  writeModule(
    root,
    "shared/socket-packet-response",
    String.raw`
const state = { responses: [], responseErrors: [], errors: [] };
export default {
  state,
  response(payload, data) {
    state.responses.push({ payload: payload, data: data });
  },
  responseError(payload, err, options) {
    state.responseErrors.push({ payload: payload, err: err, options: options });
  },
  error(payload, event, err, options) {
    state.errors.push({ payload: payload, event: event, err: err, options: options });
  }
};
`
  );
  writeModule(
    root,
    "platform/subsystem-new",
    String.raw`
export default { marker: "subsystem" };
`
  );
  writeModule(
    root,
    "platform/global-config",
    String.raw`
export default { marker: "global-config" };
`
  );
  writeModule(
    root,
    "security/max-active-missions",
    String.raw`
const state = {
  takeMissionResult: null,
  takeMissionCalls: [],
  bindCalls: [],
  streamLoginCalls: [],
  localPassport: null,
  passportConstructions: 0
};
function MissionPassport() {
  state.passportConstructions += 1;
  state.localPassport = this;
  this.takeMission = function (password, name) {
    state.takeMissionCalls.push({ password: password, name: name, local: true });
    return state.takeMissionResult;
  };
}
export default {
  state,
  LOGIN_BY_TOP_LEVEL: "TOP_LEVEL",
  LOGIN_FROM_STREAM: "STREAM",
  MissionPassport,
  bindStreamInstance(session, instanceUuid, expiresAt, accessGrantUuid) {
    state.bindCalls.push({
      session: session,
      instanceUuid: instanceUuid,
      expiresAt: expiresAt,
      accessGrantUuid: accessGrantUuid
    });
    return session;
  },
  streamLoginSuccessful(session, instanceUuid, expiresAt, accessGrantUuid) {
    state.streamLoginCalls.push({
      session: session,
      instanceUuid: instanceUuid,
      expiresAt: expiresAt,
      accessGrantUuid: accessGrantUuid
    });
    return session;
  }
};
`
  );
  writeModule(
    root,
    "instances/lifecycle/instance-tasks",
    String.raw`
const state = { instances: new Map(), forwards: [], stops: [] };
export default {
  state,
  default: {
    getInstance(uuid) { return state.instances.get(uuid); },
    forward(uuid, socket) { state.forwards.push({ uuid: uuid, socket: socket }); },
    stopForward(uuid, socket) { state.stops.push({ uuid: uuid, socket: socket }); }
  }
};
`
  );
  writeModule(
    root,
    "security/max-stream-lease",
    String.raw`
const state = {
  hasActive: false,
  activeCalls: [],
  removed: [],
  clearBoundOnRemove: false,
  bound: [],
  grantByInstance: {},
  nextExpiry: undefined,
  nextCalls: [],
  removeCalls: [],
  boundCalls: [],
  unbindCalls: [],
  removeOnUnbind: true
};
export default {
  state,
  hasActiveStreamLease(session, uuid) {
    state.activeCalls.push({ session: session, uuid: uuid });
    return state.hasActive;
  },
  removeExpiredStreamLeases(session, now) {
    state.removeCalls.push({ session: session, now: now });
    if (state.clearBoundOnRemove) state.bound = [];
    return state.removed.slice();
  },
  getBoundStreamInstances(session) {
    state.boundCalls.push(session);
    return state.bound.slice();
  },
  getStreamAccessGrantUuid(session, uuid) {
    return state.grantByInstance[uuid];
  },
  getNextStreamLeaseExpiresAt(session) {
    state.nextCalls.push(session);
    return state.nextExpiry;
  },
  unbindStreamLease(session, uuid) {
    state.unbindCalls.push(uuid);
    if (state.removeOnUnbind) {
      state.bound = state.bound.filter(function (item) { return item !== uuid; });
    }
    return true;
  }
};
`
  );
  writeModule(
    root,
    "proxies/redact-proxy-service",
    String.raw`
const state = { calls: [], result: { redacted: true } };
export default {
  state,
  redactInstanceConfigSecrets(config) {
    state.calls.push(config);
    return state.result;
  }
};
`
  );
  writeModule(
    root,
    "security/register-stream-access",
    String.raw`
const state = { revoker: null };
export default {
  state,
  registerStreamAccessGrantRevoker(revoker) {
    state.revoker = revoker;
  }
};
`
  );
  return root;
}

const root = makeFixture();
const req = runtime.createIsolatedTestLoader({ entry: targetSpec }, root);

interface MissionLike {
  parameter: { instanceUuid: string; leaseExpiresAt: unknown; accessGrantUuid?: unknown };
}
interface MissionPassportLike {
  takeMission(password: unknown, name: string): MissionLike | null;
}
interface FakeInstance {
  instanceUuid: string;
  startCount: number;
  autoRestartCount: number;
  status(): string;
  config: Record<string, unknown>;
  info: unknown;
  watchers: Map<string, { terminalSize: { w: number; h: number } }>;
  execPreset(name: string, arg?: unknown): Promise<void> | void;
  process?: { write(value: unknown): boolean } | undefined;
}
interface FakeSocket {
  id: string;
  listeners: Map<string, () => void>;
  onCount: number;
  disconnectCalls: Array<boolean | undefined>;
  on(event: string, listener: () => void): void;
  disconnect(close?: boolean): void;
}
interface StreamLease {
  instanceUuid?: string;
  check?: boolean;
  disconnectCleanupBound?: boolean;
  leaseExpiryTimer?: ReturnType<typeof setTimeout>;
}
interface FakePayload {
  socket: FakeSocket;
  session?: { type?: string; stream?: StreamLease; instanceUuid?: string };
  event?: string;
  uuid?: string;
}
type RouteHandler = (payload: FakePayload, ack: unknown) => unknown;
interface FakeRouterApp {
  middlewares: Array<(ctx: string, payload: FakePayload, ack: unknown, next: () => Promise<unknown>) => unknown>;
  handlers: Map<string, RouteHandler>;
  use(middleware: (ctx: string, payload: FakePayload, ack: unknown, next: () => Promise<unknown>) => unknown): void;
  on(event: string, handler: RouteHandler): void;
}
interface StreamRoutesModule {
  register(
    routerApp: unknown,
    services?: { missionPassport?: MissionPassportLike; instanceTasks?: unknown; globalConfiguration?: unknown }
  ): void;
}

const target = req(targetSpec) as StreamRoutesModule;
const socketModule = req("shared/socket-packet-response") as {
  state: {
    responses: Array<{ payload: unknown; data: unknown }>;
    responseErrors: Array<{ payload: unknown; err: unknown; options?: unknown }>;
    errors: Array<{ payload: unknown; event: string; err: unknown; options?: unknown }>;
  };
};
const missionModule = req("security/max-active-missions") as {
  state: {
    takeMissionResult: MissionLike | null;
    takeMissionCalls: Array<{ password: unknown; name: string; local: boolean }>;
    bindCalls: Array<{ session: unknown; instanceUuid: string; expiresAt: unknown; accessGrantUuid: unknown }>;
    streamLoginCalls: Array<{
      session: unknown;
      instanceUuid: string;
      expiresAt: unknown;
      accessGrantUuid: unknown;
    }>;
    localPassport: unknown;
    passportConstructions: number;
  };
};
const tasksModule = req("instances/lifecycle/instance-tasks") as {
  state: {
    instances: Map<string, FakeInstance>;
    forwards: Array<{ uuid: string; socket: FakeSocket }>;
    stops: Array<{ uuid: string; socket: FakeSocket }>;
  };
};
const leaseModule = req("security/max-stream-lease") as {
  state: {
    hasActive: boolean;
    activeCalls: Array<{ session: unknown; uuid: unknown }>;
    removed: string[];
    clearBoundOnRemove: boolean;
    bound: string[];
    grantByInstance: Record<string, string>;
    nextExpiry: number | undefined;
    nextCalls: unknown[];
    removeCalls: unknown[];
    boundCalls: unknown[];
    unbindCalls: string[];
    removeOnUnbind: boolean;
  };
};
const redactModule = req("proxies/redact-proxy-service") as {
  state: { calls: unknown[]; result: unknown };
};
const registryModule = req("security/register-stream-access") as {
  state: { revoker: ((value: unknown) => unknown) | null };
};

const socketState = socketModule.state;
const missionState = missionModule.state;
const taskState = tasksModule.state;
const instanceTasksService = (req("instances/lifecycle/instance-tasks") as { default: unknown }).default;
const leaseState = leaseModule.state;
const redactState = redactModule.state;

afterAll(() => {
  for (const item of roots) fs.rmSync(item, { recursive: true, force: true });
});

beforeEach(() => {
  socketState.responses.length = 0;
  socketState.responseErrors.length = 0;
  socketState.errors.length = 0;
  missionState.takeMissionResult = null;
  missionState.takeMissionCalls.length = 0;
  missionState.bindCalls.length = 0;
  missionState.streamLoginCalls.length = 0;
  missionState.localPassport = null;
  missionState.passportConstructions = 0;
  taskState.instances = new Map();
  taskState.forwards.length = 0;
  taskState.stops.length = 0;
  leaseState.hasActive = false;
  leaseState.activeCalls.length = 0;
  leaseState.removed = [];
  leaseState.clearBoundOnRemove = false;
  leaseState.bound = [];
  leaseState.grantByInstance = {};
  leaseState.nextExpiry = undefined;
  leaseState.nextCalls.length = 0;
  leaseState.removeCalls.length = 0;
  leaseState.boundCalls.length = 0;
  leaseState.unbindCalls.length = 0;
  leaseState.removeOnUnbind = true;
  redactState.calls.length = 0;
  redactState.result = { redacted: true };
  registryModule.state.revoker = null;
});

afterEach(() => {
  vi.useRealTimers();
});

function makeSocket(id = "socket-1"): FakeSocket {
  const listeners = new Map<string, () => void>();
  return {
    id,
    listeners,
    onCount: 0,
    disconnectCalls: [],
    on(event: string, listener: () => void): void {
      this.onCount += 1;
      listeners.set(event, listener);
    },
    disconnect(close?: boolean): void {
      this.disconnectCalls.push(close);
    },
  };
}

function makePayload(options: { type?: string; lease?: StreamLease | null; instanceUuid?: string } = {}): FakePayload {
  const payload: FakePayload = { socket: makeSocket(), event: "stream/auth", uuid: "uuid-1" };
  if (options.type !== undefined || options.lease !== undefined || options.instanceUuid !== undefined) {
    payload.session = {};
    if (options.type !== undefined) payload.session.type = options.type;
    if (options.lease) payload.session.stream = options.lease;
    if (options.instanceUuid !== undefined) payload.session.instanceUuid = options.instanceUuid;
  }
  return payload;
}

function makeLease(overrides: Partial<StreamLease> = {}): StreamLease {
  return { check: true, instanceUuid: "i", ...overrides };
}

function makeInstance(uuid = "i"): FakeInstance {
  return {
    instanceUuid: uuid,
    startCount: 1,
    autoRestartCount: 2,
    status(): string {
      return "running";
    },
    config: { nickname: "instance-" + uuid },
    info: { uuid },
    watchers: new Map(),
    execPreset(): void {},
  };
}

function makeRouterApp(): FakeRouterApp {
  const handlers = new Map<string, RouteHandler>();
  const middlewares: FakeRouterApp["middlewares"] = [];
  return {
    middlewares,
    handlers,
    use(middleware): void {
      middlewares.push(middleware);
    },
    on(event: string, handler: RouteHandler): void {
      handlers.set(event, handler);
    },
  };
}

function makeInjectedPassport(): MissionPassportLike {
  return {
    takeMission(password: unknown, name: string): MissionLike | null {
      missionState.takeMissionCalls.push({ password, name, local: false });
      return missionState.takeMissionResult;
    },
  };
}

function setup(useInjected = true): FakeRouterApp {
  const app = makeRouterApp();
  target.register(app, {
    instanceTasks: instanceTasksService,
    globalConfiguration: { config: {} },
    ...(useInjected ? { missionPassport: makeInjectedPassport() } : {}),
  });
  return app;
}

function call(app: FakeRouterApp, event: string, payload: FakePayload, ack: unknown): unknown {
  const handler = app.handlers.get(event);
  if (!handler) throw new Error("missing handler " + event);
  return handler(payload, ack);
}

function setMissionSuccess(instanceUuid = "i", accessGrantUuid: unknown = "grant-1"): void {
  missionState.takeMissionResult = {
    parameter: {
      instanceUuid,
      leaseExpiresAt: Date.now() + 5000,
      accessGrantUuid,
    },
  };
}

describe("覆盖率补充：stream/auth 与授权会话", () => {
  it("拒绝无任务/无实例并完成绑定/登录两路成功", () => {
    const app = setup();
    call(app, "stream/auth", makePayload(), { password: "missing" });
    expect(socketState.responseErrors).toHaveLength(1);

    setMissionSuccess("missing");
    call(app, "stream/auth", makePayload(), { password: "p" });
    expect(socketState.responseErrors).toHaveLength(2);

    taskState.instances.set("i", makeInstance("i"));
    setMissionSuccess("i", "grant-1");
    leaseState.hasActive = false;
    leaseState.bound = ["i"];
    leaseState.nextExpiry = undefined;
    const bindPayload = makePayload({ type: "STREAM", lease: makeLease() });
    call(app, "stream/auth", bindPayload, { password: "p" });
    expect(socketState.responses.at(-1)?.data).toBe(true);
    expect(missionState.bindCalls).toHaveLength(1);
    expect(missionState.streamLoginCalls).toHaveLength(0);
    expect(taskState.forwards).toHaveLength(1);

    leaseState.hasActive = true;
    const loginPayload = makePayload();
    call(app, "stream/auth", loginPayload, { password: "p" });
    expect(socketState.responses.at(-1)?.data).toBe(true);
    expect(missionState.streamLoginCalls).toHaveLength(1);
    expect(taskState.forwards).toHaveLength(1);

    const typedWithoutLease = makePayload({ type: "STREAM" });
    call(app, "stream/auth", typedWithoutLease, { password: "p" });
    expect(socketState.responses.at(-1)?.data).toBe(true);
    expect(missionState.bindCalls).toHaveLength(2);

    const otherType = makePayload({ type: "OTHER" });
    call(app, "stream/auth", otherType, { password: "p" });
    expect(socketState.responses.at(-1)?.data).toBe(true);
  });

  it("mapped 会话只在首次绑定时注册断连清理", () => {
    const app = setup();
    taskState.instances.set("i", makeInstance());
    setMissionSuccess();
    leaseState.hasActive = false;
    leaseState.bound = ["i"];
    const lease = makeLease();
    const payload = makePayload({ type: "STREAM", lease });

    call(app, "stream/auth", payload, { password: "p" });
    expect(payload.socket.onCount).toBe(1);
    expect(lease.disconnectCleanupBound).toBe(true);
    call(app, "stream/auth", payload, { password: "p" });
    expect(payload.socket.onCount).toBe(1);

    payload.socket.listeners.get("disconnect")?.();
    expect(taskState.stops).toEqual([{ uuid: "i", socket: payload.socket }]);
  });

  it("租约到期定时器触发清理并结束会话；到期后可重排", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const app = setup();
    taskState.instances.set("i", makeInstance());
    setMissionSuccess();

    leaseState.hasActive = true;
    leaseState.bound = ["i"];
    leaseState.removed = ["i"];
    leaseState.clearBoundOnRemove = true;
    leaseState.nextExpiry = Date.now() + 1000;
    const lease = makeLease();
    lease.leaseExpiryTimer = setTimeout(() => {}, 60000);
    const payload = makePayload({ type: "STREAM", lease });
    call(app, "stream/auth", payload, { password: "p" });
    expect(lease.leaseExpiryTimer).toBeDefined();
    taskState.stops.length = 0;

    vi.advanceTimersByTime(1000);
    expect(taskState.stops).toEqual([{ uuid: "i", socket: payload.socket }]);
    expect(payload.socket.disconnectCalls).toEqual([true]);
    expect(lease.leaseExpiryTimer).toBeUndefined();

    socketState.responses.length = 0;
    taskState.stops.length = 0;
    leaseState.removed = [];
    leaseState.clearBoundOnRemove = false;
    leaseState.bound = ["i"];
    leaseState.nextExpiry = Date.now() + 1000;
    const rescheduleLease = makeLease();
    const reschedulePayload = makePayload({ type: "STREAM", lease: rescheduleLease });
    call(app, "stream/auth", reschedulePayload, { password: "p" });
    leaseState.nextExpiry = undefined;
    vi.advanceTimersByTime(1000);
    expect(reschedulePayload.socket.disconnectCalls).toEqual([]);
    expect(rescheduleLease.leaseExpiryTimer).toBeUndefined();
  });

  it("授权撤销器按授权码解绑、断开并处理不完整参数", () => {
    const app = setup();
    taskState.instances.set("i", makeInstance());
    setMissionSuccess();
    leaseState.hasActive = true;
    leaseState.bound = ["granted", "other"];
    leaseState.grantByInstance = { granted: "grant-1", other: "grant-2" };
    leaseState.nextExpiry = undefined;
    const payload = makePayload({ type: "STREAM", lease: makeLease() });
    call(app, "stream/auth", payload, { password: "p" });

    const revoker = registryModule.state.revoker;
    expect(revoker).toBeTypeOf("function");
    if (!revoker) throw new Error("revoker not registered");
    expect(() => revoker("   ")).toThrow();
    expect(revoker("grant-1")).toEqual({ activeSessions: 1, activeBindings: 1 });
    expect(taskState.stops).toEqual([{ uuid: "granted", socket: payload.socket }]);
    expect(leaseState.unbindCalls).toContain("granted");
    expect(payload.socket.disconnectCalls).toEqual([]);

    expect(revoker("grant-2")).toEqual({ activeSessions: 1, activeBindings: 1 });
    expect(payload.socket.disconnectCalls).toEqual([true]);

    leaseState.bound = ["keep"];
    leaseState.grantByInstance = {};
    expect(revoker("missing")).toEqual({ activeSessions: 0, activeBindings: 0 });
  });

  it("未注入 missionPassport 时构造本地通行证并复用", () => {
    const app = setup(false);
    taskState.instances.set("i", makeInstance());
    setMissionSuccess();
    leaseState.hasActive = true;
    leaseState.bound = ["i"];
    call(app, "stream/auth", makePayload({ type: "STREAM", lease: makeLease() }), { password: "p" });
    expect(missionState.passportConstructions).toBe(1);
    expect(missionState.takeMissionCalls).toHaveLength(1);
    expect(missionState.takeMissionCalls[0]?.local).toBe(true);
    call(app, "stream/auth", makePayload(), { password: "p" });
    expect(missionState.passportConstructions).toBe(1);
    expect(missionState.takeMissionCalls).toHaveLength(2);
  });
});

describe("覆盖率补充：stream 中间件与其余事件", () => {
  it("中间件按 ctx/登录类型/租约校验放行或回包错误", async () => {
    const app = setup();
    const middleware = app.middlewares[0]!;
    let nextCalls = 0;
    const next = async (): Promise<void> => {
      nextCalls += 1;
    };

    await middleware("stream/auth", makePayload(), null, next);
    expect(nextCalls).toBe(1);
    await middleware("instance/overview", makePayload(), null, next);
    expect(nextCalls).toBe(2);

    await middleware("stream/other", makePayload({ type: "TOP_LEVEL" }), null, next);
    expect(nextCalls).toBe(3);

    leaseState.removed = ["expired"];
    leaseState.bound = [];
    leaseState.hasActive = false;
    await middleware("stream/other", makePayload(), null, next);
    expect(nextCalls).toBe(3);
    expect(taskState.stops).toHaveLength(1);
    expect(taskState.stops[0]?.uuid).toBe("expired");
    expect(socketState.errors).toHaveLength(1);
    const socketError = socketState.errors[0]!;
    expect(socketError.event).toBe("error");
    expect(socketError.err).toBe("[ignore]");
    expect(socketError.options).toEqual({ disablePrint: true });

    await middleware("stream/other", makePayload({ type: "STREAM", lease: { check: false } }), null, next);
    expect(nextCalls).toBe(3);
    await middleware("stream/other", makePayload({ type: "STREAM", lease: { check: true } }), null, next);
    expect(nextCalls).toBe(3);
    await middleware(
      "stream/other",
      makePayload({ type: "OTHER", lease: { check: true } }),
      { instanceUuid: "ack" },
      next
    );
    expect(nextCalls).toBe(3);

    leaseState.hasActive = true;
    leaseState.bound = ["i"];
    await middleware(
      "stream/other",
      makePayload({ type: "STREAM", lease: { check: true, instanceUuid: "stream-i" } }),
      null,
      next
    );
    expect(nextCalls).toBe(4);
    await middleware(
      "stream/other",
      makePayload({ type: "STREAM", lease: { check: true, instanceUuid: "stream-i" } }),
      { instanceUuid: "ack-i" },
      next
    );
    expect(nextCalls).toBe(5);
    expect(leaseState.activeCalls.at(-1)?.uuid).toBe("ack-i");
    await middleware(
      "stream/other",
      makePayload({ type: "STREAM", lease: { check: true } }),
      { instanceUuid: "" },
      next
    );
    expect(nextCalls).toBe(6);
  });

  it("stream/detail 通过 ack/会话查找实例并返回脱敏详情", async () => {
    const app = setup();
    const instance = makeInstance("i");
    instance.watchers.set("socket-1", { terminalSize: { w: 80, h: 24 } });
    taskState.instances.set("i", instance);
    redactState.result = { safe: true };
    leaseState.hasActive = true;

    await (call(app, "stream/detail", makePayload(), { instanceUuid: "i" }) as Promise<unknown>);
    expect(socketState.responses.at(-1)?.data).toEqual({
      instanceUuid: "i",
      started: 1,
      autoRestarted: 2,
      status: "running",
      config: { safe: true },
      info: { uuid: "i" },
      watcher: 1,
    });
    expect(redactState.calls).toEqual([{ nickname: "instance-i" }]);

    const sessionInstance = makeInstance("j");
    taskState.instances.set("j", sessionInstance);
    await (call(
      app,
      "stream/detail",
      makePayload({ type: "STREAM", lease: makeLease({ instanceUuid: "j" }) }),
      {}
    ) as Promise<unknown>);
    expect(socketState.responses.at(-1)?.data).toMatchObject({ instanceUuid: "j" });

    leaseState.hasActive = false;
    await (call(app, "stream/detail", makePayload(), { instanceUuid: "i" }) as Promise<unknown>);
    expect(socketState.responseErrors).toHaveLength(1);

    await (call(app, "stream/detail", makePayload(), null) as Promise<unknown>);
    expect(socketState.responseErrors).toHaveLength(2);

    leaseState.hasActive = true;
    await (call(app, "stream/detail", makePayload(), { instanceUuid: "missing" }) as Promise<unknown>);
    expect(socketState.responseErrors).toHaveLength(3);
  });

  it("stream/input 与 stream/write 只在有实例/进程时执行", async () => {
    const app = setup();
    leaseState.hasActive = true;
    const commands: Array<{ name: string; arg: unknown }> = [];
    const writes: unknown[] = [];
    const instance = makeInstance("i");
    instance.execPreset = (name, arg) => {
      commands.push({ name, arg });
    };
    instance.process = {
      write(value) {
        writes.push(value);
        return true;
      },
    };
    taskState.instances.set("i", instance);

    await (call(app, "stream/input", makePayload(), { instanceUuid: "i", command: "echo 1" }) as Promise<unknown>);
    expect(commands).toEqual([{ name: "command", arg: "echo 1" }]);

    await (call(app, "stream/input", makePayload(), { instanceUuid: "missing", command: "x" }) as Promise<unknown>);
    leaseState.hasActive = false;
    await (call(app, "stream/input", makePayload(), { instanceUuid: "i", command: "error" }) as Promise<unknown>);
    leaseState.hasActive = true;
    instance.execPreset = () => {
      throw new Error("exec failed");
    };
    await (call(app, "stream/input", makePayload(), { instanceUuid: "i", command: "throw" }) as Promise<unknown>);
    expect(commands).toHaveLength(1);

    await (call(app, "stream/write", makePayload(), { instanceUuid: "i", input: "stdin-1" }) as Promise<unknown>);
    expect(writes).toEqual(["stdin-1"]);
    leaseState.hasActive = false;
    await (call(app, "stream/write", makePayload(), { instanceUuid: "i", input: "skip" }) as Promise<unknown>);
    leaseState.hasActive = true;
    await (call(app, "stream/write", makePayload(), { instanceUuid: "missing", input: "skip" }) as Promise<unknown>);
    instance.process = undefined;
    await (call(app, "stream/write", makePayload(), { instanceUuid: "i", input: "skip" }) as Promise<unknown>);
    instance.process = {
      write() {
        throw new Error("write failed");
      },
    };
    await (call(app, "stream/write", makePayload(), { instanceUuid: "i", input: "throw" }) as Promise<unknown>);
    expect(writes).toEqual(["stdin-1"]);
  });

  it("stream/resize 更新终端尺寸、限制 watcher 数量并处理异常", async () => {
    const app = setup();
    leaseState.hasActive = true;
    let execCalls = 0;
    const instance = makeInstance("i");
    instance.execPreset = () => {
      execCalls += 1;
    };
    taskState.instances.set("i", instance);

    instance.watchers.set("socket-1", { terminalSize: { w: 1, h: 1 } });
    await (call(app, "stream/resize", makePayload(), {
      instanceUuid: "i",
      w: "120",
      h: "40",
    }) as Promise<unknown>);
    expect(instance.watchers.get("socket-1")?.terminalSize).toEqual({ w: 120, h: 40 });

    instance.watchers = new Map();
    await (call(app, "stream/resize", makePayload(), {
      instanceUuid: "i",
      w: "not-a-number",
    }) as Promise<unknown>);
    expect(instance.watchers.get("socket-1")?.terminalSize).toEqual({ w: 0, h: 0 });

    const fullWatchers = new Map<string, { terminalSize: { w: number; h: number } }>();
    for (let index = 0; index < 256; index += 1) {
      fullWatchers.set("other-" + index, { terminalSize: { w: 1, h: 1 } });
    }
    instance.watchers = fullWatchers;
    await (call(app, "stream/resize", makePayload(), {
      instanceUuid: "i",
      w: "10",
      h: "20",
    }) as Promise<unknown>);
    expect(instance.watchers.size).toBe(256);
    expect(instance.watchers.has("socket-1")).toBe(false);

    await (call(app, "stream/resize", makePayload(), {
      instanceUuid: "missing",
      w: "10",
      h: "20",
    }) as Promise<unknown>);

    leaseState.hasActive = false;
    await (call(app, "stream/resize", makePayload(), { instanceUuid: "i" }) as Promise<unknown>);
    leaseState.hasActive = true;
    instance.execPreset = () => {
      throw new Error("resize failed");
    };
    await (call(app, "stream/resize", makePayload(), { instanceUuid: "i" }) as Promise<unknown>);
    expect(execCalls).toBe(3);
  });
});
