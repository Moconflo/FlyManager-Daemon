/**
 * 覆盖率补充：server/proxies-socket 的四个代理事件处理器。
 *
 * 通过干净 modulesRoot 替换代理服务、实例任务、socket 回包与协议常量，
 * 所有服务调用均为内存记录，不连接 Docker/代理。
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

interface ProxyServiceState {
  status: unknown;
  ensurePoolCalls: boolean[];
  fetchCalls: Array<{ sourceType: string; requestCount: number | undefined }>;
  releaseAllCalls: number;
  releaseByIpsCalls: string[][];
  ensurePoolError: unknown;
  fetchError: unknown;
  releaseAllError: unknown;
  releaseByIpsError: unknown;
}
interface AssignInstance {
  config: { processType: string };
  parameterCalls: Array<{ value: unknown; flag: boolean | undefined }>;
  parameters(value: unknown, flag?: boolean): unknown;
}
interface InstanceTasksState {
  instances: Record<string, AssignInstance | undefined>;
  lookups: string[];
  error: unknown;
}
interface SocketState {
  messages: Array<{ payload: unknown; event: string; data: unknown }>;
  errors: Array<{ payload: unknown; event: string; data: unknown }>;
}
interface ProxySocketModule {
  register(
    routerApp: {
      on(event: string, handler: (payload: unknown, ack?: Record<string, unknown>) => unknown): void;
    },
    services?: { instanceTasks?: unknown; proxyService?: unknown; globalConfiguration?: unknown }
  ): void;
}
type Handler = (payload: unknown, ack?: Record<string, unknown>) => unknown;

const mocks: Record<string, string> = {
  "shared/app-error": String.raw`
class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
export default {
  AppError,
  errorCodeOf(value) {
    return value instanceof Error && typeof value.code === "string" ? value.code : undefined;
  },
  errorMessage(value) {
    if (value == null) return undefined;
    if (value instanceof Error) return value.message;
    if (typeof value === "object" && "message" in value) {
      var message = value.message;
      return typeof message === "string" ? message : message == null ? undefined : String(message);
    }
    return undefined;
  }
};
`,
  "shared/daemon-protocol-event": String.raw`
export default {
  DaemonProtocolEvent: {
    ProxyStatus: "proxy/status",
    ProxyRefresh: "proxy/refresh",
    ProxyRelease: "proxy/release",
    ProxyAssign: "proxy/assign"
  },
  InstanceStreamEvent: {}
};
`,
  "shared/socket-packet-response": String.raw`
const state = { messages: [], errors: [] };
export default {
  state,
  msg(payload, event, data) {
    state.messages.push({ payload, event, data });
  },
  error(payload, event, data) {
    state.errors.push({ payload, event, data });
  }
};
`,
  "proxies/docker-proxy-service": String.raw`
const state = {
  status: { running: false },
  ensurePoolCalls: [],
  fetchCalls: [],
  releaseAllCalls: 0,
  releaseByIpsCalls: [],
  ensurePoolError: undefined,
  fetchError: undefined,
  releaseAllError: undefined,
  releaseByIpsError: undefined
};
const api = {
  state,
  getStatus() {
    return state.status;
  },
  async ensurePool(forceRefresh) {
    state.ensurePoolCalls.push(forceRefresh);
    if (state.ensurePoolError) throw state.ensurePoolError;
  },
  async fetchProxies(sourceType, requestCount) {
    state.fetchCalls.push({ sourceType, requestCount });
    if (state.fetchError) throw state.fetchError;
  },
  async releaseAll() {
    state.releaseAllCalls += 1;
    if (state.releaseAllError) throw state.releaseAllError;
  },
  async releaseByIps(ips) {
    state.releaseByIpsCalls.push(ips);
    if (state.releaseByIpsError) throw state.releaseByIpsError;
  }
};
api.default = api;
export default api;
`,
  "instances/lifecycle/instance-tasks": String.raw`
const state = { instances: {}, lookups: [], error: undefined };
const api = {
  state,
  getInstance(uuid) {
    state.lookups.push(uuid);
    if (state.error) throw state.error;
    return state.instances[uuid];
  }
};
api.default = api;
export default api;
`,
};

function createHarness(): {
  moduleRoot: string;
  mod: ProxySocketModule;
  proxyState: ProxyServiceState;
  instanceState: InstanceTasksState;
  socketState: SocketState;
  handlers: Map<string, Handler>;
} {
  const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-proxy-socket-"));
  const realDist = path.join(process.cwd(), "dist", "ts");
  fs.cpSync(realDist, moduleRoot, { recursive: true });
  const targetSpec = "server/proxies-socket";
  const targetLink = path.join(moduleRoot, ...targetSpec.split("/")) + ".js";
  fs.rmSync(targetLink);
  fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetLink);
  for (const [spec, source] of Object.entries(mocks)) {
    const file = path.join(moduleRoot, ...spec.split("/")) + ".js";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source, "utf8");
  }
  const localRequire = runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
  const mod = localRequire(targetSpec) as ProxySocketModule;
  const handlers = new Map<string, Handler>();
  const instanceTasks = (localRequire("instances/lifecycle/instance-tasks") as { default?: unknown }).default;
  const proxyService = (localRequire("proxies/docker-proxy-service") as { default?: unknown }).default;
  const globalConfiguration = (
    localRequire("platform/global-config") as { createGlobalConfiguration(): unknown }
  ).createGlobalConfiguration();
  mod.register(
    {
      on(event, handler) {
        handlers.set(event, handler);
      },
    },
    { instanceTasks, proxyService, globalConfiguration }
  );
  return {
    moduleRoot,
    mod,
    proxyState: (localRequire("proxies/docker-proxy-service") as { state: ProxyServiceState }).state,
    instanceState: (localRequire("instances/lifecycle/instance-tasks") as { state: InstanceTasksState }).state,
    socketState: (localRequire("shared/socket-packet-response") as { state: SocketState }).state,
    handlers,
  };
}

const harness = createHarness();
const proxyState = harness.proxyState;
const instanceState = harness.instanceState;
const socketState = harness.socketState;
const handlers = harness.handlers;
const PAYLOAD = { uuid: "payload-1" };

function handlerFor(event: string): Handler {
  const handler = handlers.get(event);
  if (!handler) throw new Error("handler missing: " + event);
  return handler;
}

describe("覆盖率补充：server/proxies-socket", () => {
  beforeEach(() => {
    proxyState.status = { running: false };
    proxyState.ensurePoolCalls = [];
    proxyState.fetchCalls = [];
    proxyState.releaseAllCalls = 0;
    proxyState.releaseByIpsCalls = [];
    proxyState.ensurePoolError = undefined;
    proxyState.fetchError = undefined;
    proxyState.releaseAllError = undefined;
    proxyState.releaseByIpsError = undefined;
    instanceState.instances = {};
    instanceState.lookups = [];
    instanceState.error = undefined;
    socketState.messages.length = 0;
    socketState.errors.length = 0;
  });

  it("ProxyStatus 原样返回服务状态", () => {
    proxyState.status = { running: true, pool: 2 };
    handlerFor("proxy/status")(PAYLOAD);
    expect(socketState.messages).toEqual([
      { payload: PAYLOAD, event: "proxy/status", data: { running: true, pool: 2 } },
    ]);
    expect(socketState.errors).toEqual([]);
  });

  it("ProxyRefresh 支持 pool/tunnel/默认模式与错误回包", async () => {
    await handlerFor("proxy/refresh")(PAYLOAD, { mode: "pool" });
    expect(proxyState.ensurePoolCalls).toEqual([true]);
    expect(proxyState.fetchCalls).toEqual([]);
    expect(socketState.messages.at(-1)).toEqual({
      payload: PAYLOAD,
      event: "proxy/refresh",
      data: { status: { running: false } },
    });

    proxyState.ensurePoolCalls = [];
    await handlerFor("proxy/refresh")(PAYLOAD, { mode: "tunnel" });
    expect(proxyState.fetchCalls).toEqual([{ sourceType: "tunnel", requestCount: 1 }]);
    expect(proxyState.ensurePoolCalls).toEqual([]);

    proxyState.fetchCalls = [];
    await handlerFor("proxy/refresh")(PAYLOAD, {});
    expect(proxyState.ensurePoolCalls).toEqual([true]);
    await handlerFor("proxy/refresh")(PAYLOAD);
    expect(proxyState.ensurePoolCalls).toEqual([true, true]);

    socketState.messages.length = 0;
    proxyState.ensurePoolError = new Error("pool failed");
    await handlerFor("proxy/refresh")(PAYLOAD, { mode: "pool" });
    expect(socketState.messages).toEqual([]);
    expect(socketState.errors).toEqual([
      { payload: PAYLOAD, event: "proxy/refresh", data: { message: "pool failed" } },
    ]);

    socketState.errors.length = 0;
    proxyState.fetchError = "raw-tunnel-error";
    await handlerFor("proxy/refresh")(PAYLOAD, { mode: "tunnel" });
    expect(socketState.errors).toEqual([
      { payload: PAYLOAD, event: "proxy/refresh", data: { message: "raw-tunnel-error" } },
    ]);
  });

  it("ProxyRelease 支持 all/ips/空 ack 与错误回包", async () => {
    await handlerFor("proxy/release")(PAYLOAD, { all: true });
    expect(proxyState.releaseAllCalls).toBe(1);
    expect(socketState.messages.at(-1)?.event).toBe("proxy/release");

    await handlerFor("proxy/release")(PAYLOAD, { ips: [1, "2"] });
    expect(proxyState.releaseByIpsCalls).toEqual([["1", "2"]]);

    await handlerFor("proxy/release")(PAYLOAD, {});
    await handlerFor("proxy/release")(PAYLOAD);
    expect(proxyState.releaseAllCalls).toBe(1);
    expect(proxyState.releaseByIpsCalls).toEqual([["1", "2"]]);

    socketState.messages.length = 0;
    proxyState.releaseAllError = new Error("release failed");
    await handlerFor("proxy/release")(PAYLOAD, { all: true });
    expect(socketState.messages).toEqual([]);
    expect(socketState.errors).toEqual([
      { payload: PAYLOAD, event: "proxy/release", data: { message: "release failed" } },
    ]);

    socketState.errors.length = 0;
    proxyState.releaseByIpsError = "raw-release-error";
    await handlerFor("proxy/release")(PAYLOAD, { ips: ["x"] });
    expect(socketState.errors).toEqual([
      { payload: PAYLOAD, event: "proxy/release", data: { message: "raw-release-error" } },
    ]);
  });

  it("ProxyAssign 按 docker 实例更新代理参数并忽略其他实例", async () => {
    const dockerInstance: AssignInstance = {
      config: { processType: "docker" },
      parameterCalls: [],
      parameters(value, flag) {
        this.parameterCalls.push({ value, flag });
        return value;
      },
    };
    const nativeInstance: AssignInstance = {
      config: { processType: "universal" },
      parameterCalls: [],
      parameters(value, flag) {
        this.parameterCalls.push({ value, flag });
        return value;
      },
    };
    instanceState.instances = {
      docker1: dockerInstance,
      native1: nativeInstance,
      missing: undefined,
    };

    await handlerFor("proxy/assign")(PAYLOAD, {
      instances: ["docker1", 7, "native1", "missing"],
      policy: "enabled",
      customProxy: "http://proxy:8080",
      noProxy: "localhost",
    });
    expect(instanceState.lookups).toEqual(["docker1", "7", "native1", "missing"]);
    expect(dockerInstance.parameterCalls).toEqual([
      {
        value: {
          proxy: {
            policy: "enabled",
            customProxy: "http://proxy:8080",
            noProxy: "localhost",
          },
        },
        flag: true,
      },
    ]);
    expect(nativeInstance.parameterCalls).toEqual([]);
    expect(socketState.messages.at(-1)).toEqual({
      payload: PAYLOAD,
      event: "proxy/assign",
      data: { updated: ["docker1"] },
    });
  });

  it("ProxyAssign 支持默认 policy/空实例列表/空 ack", async () => {
    await handlerFor("proxy/assign")(PAYLOAD, {});
    expect(socketState.messages.at(-1)).toEqual({
      payload: PAYLOAD,
      event: "proxy/assign",
      data: { updated: [] },
    });

    const dockerInstance: AssignInstance = {
      config: { processType: "docker" },
      parameterCalls: [],
      parameters(value, flag) {
        this.parameterCalls.push({ value, flag });
        return value;
      },
    };
    instanceState.instances = { docker1: dockerInstance };
    await handlerFor("proxy/assign")(PAYLOAD, {
      instances: "not-array",
      policy: "",
    });
    expect(socketState.messages.at(-1)).toEqual({
      payload: PAYLOAD,
      event: "proxy/assign",
      data: { updated: [] },
    });
    expect(socketState.errors).toEqual([]);
  });

  it("ProxyAssign 拒绝非法 policy 并转发实例查找错误", async () => {
    await handlerFor("proxy/assign")(PAYLOAD, { instances: ["a"], policy: "invalid" });
    expect(socketState.messages).toEqual([]);
    expect(socketState.errors).toEqual([
      { payload: PAYLOAD, event: "proxy/assign", data: { message: "Invalid policy" } },
    ]);

    socketState.errors.length = 0;
    instanceState.error = "lookup failed";
    await handlerFor("proxy/assign")(PAYLOAD, { instances: ["a"] });
    expect(socketState.errors).toEqual([
      { payload: PAYLOAD, event: "proxy/assign", data: { message: "lookup failed" } },
    ]);
  });
});

afterAll(() => {
  fs.rmSync(harness.moduleRoot, { recursive: true, force: true });
});
