/**
 * 覆盖率补充测试：server/router-navigation。
 *
 * 使用独立 modulesRoot 隔离依赖，目标模块仍指向真实 dist/ts 文件；
 * 覆盖 emitRouter 捕获、on 监听器同步/异步异常、中间件信封校验与错误回调、
 * 事件信封校验、connection 事件与 log/response 的原生 default 导出。
 */
import { afterAll, describe, expect, it } from "vitest";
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
const targetSpec = "server/router-navigation";

const roots: string[] = [];

interface LogCalls {
  info: unknown[][];
  error: unknown[][];
}
interface SocketErrorCall {
  session: unknown;
  err: unknown;
}
interface SocketMockState {
  calls: SocketErrorCall[];
  throwOnResponseError: boolean;
}

interface Fixture {
  moduleRoot: string;
  req(spec: string): unknown;
  logCalls: LogCalls;
  socketState: SocketMockState;
}

function mockSources(): Record<string, string> {
  return {
    "platform/i18next-translate": String.raw`
export default {
  $t(key) { return key; }
};
`,
    "platform/log4js-max-log": String.raw`
const calls = { info: [], error: [] };
function info() { calls.info.push(Array.prototype.slice.call(arguments)); }
function error() { calls.error.push(Array.prototype.slice.call(arguments)); }
export default { calls, default: { info, error } };
`,
    "shared/response": String.raw`
function Response(uuid, emitter, options, event) {
  this.uuid = uuid;
  this.socket = emitter;
  this.session = options;
  this.event = event;
}
export default { default: Response };
`,
    "shared/socket-packet-response": String.raw`
const state = { calls: [], throwOnResponseError: false };
export default {
  state,
  responseError(session, err) {
    state.calls.push({ session: session, err: err });
    if (state.throwOnResponseError) throw new Error("responseError failed");
  }
};
`,
    zod: String.raw`
const schema = {
  safeParse(input) {
    const valid = !!input && typeof input === "object" && !Array.isArray(input) &&
      (input.uuid === undefined || input.uuid === null || typeof input.uuid === "string");
    return { success: valid };
  },
  nullish() { return this; },
  optional() { return this; }
};
export default {
  z: {
    string() { return { nullish() { return this; }, optional() { return this; } }; },
    unknown() { return { nullish() { return this; }, optional() { return this; } }; },
    object() { return { passthrough() { return schema; } }; }
  }
};
`,
  };
}

const NOOP_REGISTER = String.raw`
export default {
  register() {},
  configureServices() {}
};
`;

const NOOP_MODULES = [
  "server/auth-middleware",
  "server/passport",
  "server/proxy-service-config",
  "server/instances-control/instance-control-routes",
  "server/output-log-buffer",
  "server/files-api/file-events",
  "server/files-api/polaris-prepare-publish",
  "server/stream-routes",
  "server/docker-module",
  "server/scheduling-socket",
  "server/proxies-socket",
];

function makeFixture(): Fixture {
  const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "nav-cov-"));
  roots.push(moduleRoot);
  fs.cpSync(realDist, moduleRoot, { recursive: true });
  const targetLink = path.join(moduleRoot, ...targetSpec.split("/")) + ".js";
  fs.rmSync(targetLink);
  fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetLink);

  const sources = mockSources();
  for (const spec of NOOP_MODULES) sources[spec] = NOOP_REGISTER;
  for (const [spec, source] of Object.entries(sources)) {
    const file = path.join(moduleRoot, ...spec.split("/")) + ".js";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source, "utf8");
  }

  const isolatedLoader = runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
  const logModule = isolatedLoader("platform/log4js-max-log") as { calls: LogCalls };
  const socketModule = isolatedLoader("shared/socket-packet-response") as { state: SocketMockState };
  return {
    moduleRoot,
    req: (spec: string) => isolatedLoader(spec),
    logCalls: logModule.calls,
    socketState: socketModule.state,
  };
}

const defaultFixture = makeFixture();

function resetFixture(fixture: Fixture): void {
  fixture.logCalls.info.length = 0;
  fixture.logCalls.error.length = 0;
  fixture.socketState.calls.length = 0;
  fixture.socketState.throwOnResponseError = false;
}

interface FakeSession {
  uuid: string | null;
  socket: unknown;
  session: Record<string, unknown>;
  event?: string;
}
type FakeListener = (session: FakeSession, data: unknown) => unknown;
type MiddlewareLike = (ctx0: unknown, session: FakeSession, data: unknown, next: (err?: unknown) => void) => unknown;
type UseHandler = (ctx: unknown, callback: (err?: unknown) => void) => void;

interface FakeEmitter {
  id: string;
  used: UseHandler[];
  handlers: Map<string | symbol, (payload: unknown) => void>;
  use(handler: UseHandler): void;
  on(event: string | symbol, handler: (payload: unknown) => void): void;
}
function makeEmitter(): FakeEmitter {
  const used: UseHandler[] = [];
  const handlers = new Map<string | symbol, (payload: unknown) => void>();
  return {
    id: "emitter-1",
    used,
    handlers,
    use(handler: UseHandler): void {
      used.push(handler);
    },
    on(event: string | symbol, handler: (payload: unknown) => void): void {
      handlers.set(event, handler);
    },
  };
}

interface RouterAppLike {
  middlewares: MiddlewareLike[];
  on(event: string, listener: FakeListener): RouterAppLike;
  use(middleware: MiddlewareLike): void;
  getMiddlewares(): MiddlewareLike[];
  emitRouter(eventName: string | symbol, session: unknown, data: unknown): RouterAppLike;
  eventNames(): Array<string | symbol>;
  addListener(event: string, listener: (...args: unknown[]) => void): unknown;
}
interface NavigationRuntime {
  routerApp: RouterAppLike;
  navigation(emitter: FakeEmitter): void;
}
interface NavigationModule {
  createNavigationRuntime(services?: unknown): NavigationRuntime;
}

function makeRuntime(fixture: Fixture): NavigationRuntime {
  const globalConfiguration = (
    fixture.req("platform/global-config") as { createGlobalConfiguration(): unknown }
  ).createGlobalConfiguration();
  return (fixture.req(targetSpec) as NavigationModule).createNavigationRuntime({ globalConfiguration });
}

async function flush(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe("router-navigation 覆盖率", () => {
  it("emitRouter 正常派发并在监听器异常时走 responseError", () => {
    const fixture = defaultFixture;
    const nav = makeRuntime(fixture);
    resetFixture(fixture);
    const session: FakeSession = { uuid: "s", socket: null, session: {} };
    expect(nav.routerApp.emitRouter("no/listener", session, {})).toBe(nav.routerApp);
    expect(fixture.socketState.calls).toHaveLength(0);

    nav.routerApp.addListener("raw/throw", () => {
      throw new Error("raw boom");
    });
    nav.routerApp.emitRouter("raw/throw", session, {});
    expect(fixture.socketState.calls).toHaveLength(1);
    expect((fixture.socketState.calls[0]!.err as Error).message).toBe("raw boom");
    expect(fixture.socketState.calls[0]!.session).toBe(session);
  });

  it("中间件包装校验信封、处理同步/异步结果与错误回调", async () => {
    const fixture = defaultFixture;
    const nav = makeRuntime(fixture);
    resetFixture(fixture);
    let mode: "sync" | "promise" | "throw" | "reject" = "sync";
    const middlewareError = new Error("middleware boom");
    const middlewareCalls: Array<{ ctx0: unknown; session: FakeSession; data: unknown }> = [];
    const middleware: MiddlewareLike = (ctx0, session, data) => {
      middlewareCalls.push({ ctx0, session, data });
      if (mode === "throw") throw middlewareError;
      if (mode === "reject") return Promise.reject(middlewareError);
      if (mode === "promise") return Promise.resolve("ok");
      return "ok";
    };
    nav.routerApp.use(middleware);
    expect(nav.routerApp.getMiddlewares()).toEqual([middleware]);

    const emitter = makeEmitter();
    nav.navigation(emitter);
    expect(emitter.used).toHaveLength(1);
    const wrapper = emitter.used[0]!;
    const ctx0 = { marker: "ctx0" };
    const callbackCalls: unknown[] = [];
    const callback = (err?: unknown): void => {
      callbackCalls.push(err);
    };

    // 信封缺失/非法：不进入中间件，只记录协议错误。
    wrapper([ctx0, null], callback);
    wrapper([ctx0, { uuid: 123, data: "bad" }], callback);
    expect(middlewareCalls).toHaveLength(0);
    expect(fixture.logCalls.info).toHaveLength(2);

    // 合法信封（含 uuid / 不含 uuid）。
    wrapper([ctx0, { uuid: "session-uuid", data: "payload" }], callback);
    expect(middlewareCalls.at(-1)).toMatchObject({ ctx0, data: "payload" });
    expect(middlewareCalls.at(-1)!.session.uuid).toBe("session-uuid");
    expect(middlewareCalls.at(-1)!.session.event).toBeUndefined();
    wrapper([ctx0, { data: "without-uuid" }], callback);
    expect(middlewareCalls.at(-1)!.session.uuid).toBeNull();

    // Promise 正常 resolve：无错误回调。
    mode = "promise";
    wrapper([ctx0, { uuid: "s", data: 1 }], callback);
    await flush();
    expect(callbackCalls).toHaveLength(0);
    expect(fixture.socketState.calls).toHaveLength(0);

    // 同步抛错：responseError + callback(err) + log.error。
    mode = "throw";
    wrapper([ctx0, { uuid: "s", data: 1 }], callback);
    expect(callbackCalls).toEqual([middlewareError]);
    expect(fixture.socketState.calls).toHaveLength(1);
    expect(fixture.socketState.calls[0]!.err).toBe(middlewareError);
    expect(fixture.logCalls.error).toHaveLength(1);

    // 异步 reject：同样走 responseError + callback(err)。
    mode = "reject";
    wrapper([ctx0, { uuid: "s", data: 1 }], callback);
    await flush();
    expect(callbackCalls).toHaveLength(2);
    expect(fixture.socketState.calls).toHaveLength(2);
    expect(fixture.logCalls.error).toHaveLength(2);

    // responseError 与 callback 同时抛错：两个 catch 分支都不向外扩散。
    fixture.socketState.throwOnResponseError = true;
    const throwingCallbackCalls: unknown[] = [];
    const throwingCallback = (err?: unknown): void => {
      throwingCallbackCalls.push(err);
      throw new Error("callback failed");
    };
    mode = "throw";
    expect(() => wrapper([ctx0, { uuid: "s", data: 1 }], throwingCallback)).not.toThrow();
    expect(throwingCallbackCalls).toEqual([middlewareError]);
    expect(fixture.logCalls.error).toHaveLength(3);
    mode = "reject";
    expect(() => wrapper([ctx0, { uuid: "s", data: 1 }], throwingCallback)).not.toThrow();
    await flush();
    expect(throwingCallbackCalls).toHaveLength(2);
    expect(fixture.logCalls.error).toHaveLength(4);
  });

  it("on 监听器包装处理正常/Promise/同步抛错/异步 reject 及 responseError 失败", async () => {
    const fixture = defaultFixture;
    const nav = makeRuntime(fixture);
    resetFixture(fixture);
    const session: FakeSession = { uuid: "s", socket: null, session: {} };
    const listenerError = new Error("listener boom");
    nav.routerApp.on("listener/sync", () => "ok");
    nav.routerApp.on("listener/promise", async () => "ok");
    nav.routerApp.on("listener/reject", async () => {
      throw listenerError;
    });
    nav.routerApp.on("listener/throw", () => {
      throw listenerError;
    });

    nav.routerApp.emitRouter("listener/sync", session, {});
    nav.routerApp.emitRouter("listener/promise", session, {});
    await flush();
    expect(fixture.socketState.calls).toHaveLength(0);
    expect(fixture.logCalls.error).toHaveLength(0);

    nav.routerApp.emitRouter("listener/reject", session, {});
    await flush();
    expect(fixture.socketState.calls).toHaveLength(1);
    expect(fixture.socketState.calls[0]!.err).toBe(listenerError);
    expect(fixture.socketState.calls[0]!.session).toBe(session);

    nav.routerApp.emitRouter("listener/throw", session, {});
    expect(fixture.socketState.calls).toHaveLength(2);
    expect(fixture.socketState.calls[1]!.err).toBe(listenerError);

    // responseError 抛错时回退到 log.error，不再向外抛。
    fixture.socketState.throwOnResponseError = true;
    nav.routerApp.on("listener/reject2", async () => {
      throw listenerError;
    });
    nav.routerApp.on("listener/throw2", () => {
      throw listenerError;
    });
    nav.routerApp.emitRouter("listener/reject2", session, {});
    await flush();
    expect(fixture.logCalls.error).toHaveLength(1);
    nav.routerApp.emitRouter("listener/throw2", session, {});
    expect(fixture.logCalls.error).toHaveLength(2);
  });

  it("事件信封校验拒绝空/错误 uuid，合法信封创建带 event 的 session 并派发", () => {
    const fixture = defaultFixture;
    const nav = makeRuntime(fixture);
    resetFixture(fixture);
    const received: Array<{ session: FakeSession; data: unknown }> = [];
    nav.routerApp.on("nav/test", (session, data) => {
      received.push({ session, data });
    });
    const emitter = makeEmitter();
    nav.navigation(emitter);
    const handler = emitter.handlers.get("nav/test");
    expect(handler).toBeTypeOf("function");

    handler!(null);
    handler!(undefined);
    handler!("not-an-object");
    handler!({ uuid: 123, data: "bad-uuid" });
    expect(received).toHaveLength(0);
    expect(fixture.logCalls.info).toHaveLength(4);

    handler!({ data: "no-uuid" });
    expect(received).toHaveLength(1);
    expect(received[0]!.session.uuid).toBeNull();
    expect(received[0]!.session.event).toBe("nav/test");
    expect(received[0]!.data).toBe("no-uuid");

    handler!({ uuid: "session-uuid", data: "payload" });
    expect(received).toHaveLength(2);
    expect(received[1]!.session.uuid).toBe("session-uuid");
    expect(received[1]!.session.event).toBe("nav/test");
    expect(received[1]!.data).toBe("payload");
    expect(fixture.socketState.calls).toHaveLength(0);
  });

  it("navigation 末尾派发 connection 事件并传入空 session", () => {
    const fixture = defaultFixture;
    const nav = makeRuntime(fixture);
    resetFixture(fixture);
    const connections: Array<{ session: FakeSession; data: unknown }> = [];
    nav.routerApp.on("connection", (session, data) => {
      connections.push({ session, data });
    });
    const emitter = makeEmitter();
    nav.navigation(emitter);
    expect(connections).toHaveLength(1);
    expect(connections[0]!.session.uuid).toBeNull();
    expect(connections[0]!.session.event).toBeUndefined();
    expect(connections[0]!.data).toBeNull();
  });

  it("log/response 模块使用原生 default 导出（default 形状）", () => {
    resetFixture(defaultFixture);
    const nav = makeRuntime(defaultFixture);
    expect(typeof nav.routerApp.on).toBe("function");
    expect(defaultFixture.logCalls.info.length).toBeGreaterThan(0);
    const emitter = makeEmitter();
    let called = false;
    nav.routerApp.on("native/event", () => {
      called = true;
    });
    nav.navigation(emitter);
    emitter.handlers.get("native/event")!({ uuid: null, data: "x" });
    expect(called).toBe(true);
    expect(defaultFixture.socketState.calls).toHaveLength(0);
  });
});
