/**
 * 覆盖率补充测试：server/instances-control/instance-control-routes。
 *
 * 该模块通过导出的 register(routerApp) 向 server/router-navigation 注册大量路由处理器。
 * 测试用独立 modulesRoot：目标模块仍指向真实 dist/ts 文件（符号链接，保证覆盖率
 * 归属正确），依赖模块替换为可控 mock；直接调用注册的 handler/middleware 与
 * mock 依赖，不启动真实 socket/docker/进程。
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

interface RuntimeLike {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
}

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as RuntimeLike;

const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-branch-5-icr-"));
const realDist = path.join(process.cwd(), "dist", "ts");
fs.cpSync(realDist, moduleRoot, { recursive: true });
// 只把被测模块替换成指向真实 dist 的符号链接：Node 会解析到真实路径，
// 覆盖率统计才能落在 dist/ts/server/instances-control/instance-control-routes.js 上。
const targetSpec = "server/instances-control/instance-control-routes";
const targetLink = path.join(moduleRoot, ...targetSpec.split("/")) + ".js";
fs.rmSync(targetLink);
fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetLink);

const MOCKS: Record<string, string> = {
  "server/router-navigation": String.raw`
const api = {};
api.handlers = new Map();
api.middlewareList = [];
api.routerApp = {
  on: function (event, listener) {
    var list = api.handlers.get(event);
    if (!list) { list = []; api.handlers.set(event, list); }
    list.push(listener);
  },
  use: function (middleware) { api.middlewareList.push(middleware); }
};
export default api;
`,
  "shared/socket-packet-response": String.raw`
const api = {};
api.calls = { msg: [], error: [], response: [], responseError: [] };
api.msg = function (payload, event, data) {
  api.calls.msg.push({ payload: payload, event: event, data: data });
};
api.error = function (payload, event, data) {
  api.calls.error.push({ payload: payload, event: event, data: data });
};
api.response = function (payload, data) {
  api.calls.response.push({ payload: payload, data: data });
};
api.responseError = function (payload, err, options) {
  api.calls.responseError.push({ payload: payload, err: err, options: options });
};
export default api;
`,
  "platform/log4js-max-log": String.raw`
const api = {};
api.calls = { info: [], error: [], warn: [] };
api.default = {
  info: function () { api.calls.info.push(Array.prototype.slice.call(arguments)); },
  error: function () { api.calls.error.push(Array.prototype.slice.call(arguments)); },
  warn: function () { api.calls.warn.push(Array.prototype.slice.call(arguments)); }
};
export default api;
`,
  // 原生 ESM 默认导入：模块 API 对象通过 default 暴露实例基类静态成员。
  "instances/lifecycle/instance-base": String.raw`
const api = {};
api.default = {
  STATUS_STOP: 0,
  STATUS_RUNNING: 3
};
export default api;
`,
  "platform/global-config": String.raw`
const api = {};
api.globalConfiguration = { config: { adminKey: "global-admin-key" } };
export default api;
`,
  "platform/i18next-translate": String.raw`
const api = {};
api.calls = [];
api.$t = function (key, options) {
  api.calls.push({ key: key, options: options });
  return key;
};
export default api;
`,
  "shared/is-empty-to": String.raw`
const api = {};
api.toNumber = function (value) {
  if (value === null || value === undefined || value === "") return null;
  var n = Number(value);
  return Number.isNaN(n) ? null : n;
};
export default api;
`,
  "shared/array-unique": String.raw`
const api = {};
api.arrayUnique = function (value) {
  var out = [];
  for (var i = 0; i < value.length; i++) if (out.indexOf(value[i]) < 0) out.push(value[i]);
  return out;
};
export default api;
`,
  "instances/lifecycle/pidusage-process-info": String.raw`
const api = {};
api.default = function ProcessInfoMock() {};
export default api;
`,
  "instances/lifecycle/instance-tasks": String.raw`
const api = {};
api.state = {
  instances: new Map(),
  instancesList: [],
  removed: [],
  forwards: [],
  stops: [],
  created: undefined,
  createResult: undefined,
  createError: undefined,
  removeImpl: undefined,
  removeResult: undefined,
  removeError: undefined
};
api.default = {
  getInstance: function (uuid) { return api.state.instances.get(uuid); },
  exists: function (uuid) { return api.state.instances.has(uuid); },
  isGlobalInstance: function (value) { return Boolean(value && value.__global === true); },
  getInstances: function () { return api.state.instancesList; },
  getQueryMapWrapper: function () {
    return {
      select: function (predicate) {
        var out = [];
        var list = api.state.instancesList;
        for (var i = 0; i < list.length; i++) if (predicate(list[i])) out.push(list[i]);
        return out;
      },
      page: function (items, page, pageSize) {
        var total = items.length;
        var maxPage = Math.max(1, Math.ceil(total / pageSize));
        var start = (page - 1) * pageSize;
        return {
          page: page,
          pageSize: pageSize,
          maxPage: maxPage,
          total: total,
          data: items.slice(start, start + pageSize)
        };
      }
    };
  },
  createInstance: function (config) {
    if (api.state.createError) throw api.state.createError;
    api.state.created = config;
    if (api.state.createResult) return api.state.createResult;
    return { instanceUuid: "created-uuid", config: config || {}, nickname: undefined };
  },
  forward: function (uuid, socket) {
    if (api.state.forwardError) throw api.state.forwardError;
    api.state.forwards.push({ uuid: uuid, socket: socket });
  },
  stopForward: function (uuid, socket) {
    if (api.state.stopForwardError) throw api.state.stopForwardError;
    api.state.stops.push({ uuid: uuid, socket: socket });
  },
  removeInstance: function (uuid, flag) {
    api.state.removed.push({ uuid: uuid, flag: flag });
    if (api.state.removeImpl) {
      var result = api.state.removeImpl(uuid, flag);
      return Promise.resolve(result);
    }
    if (api.state.removeError !== undefined) return Promise.reject(api.state.removeError);
    return Promise.resolve(api.state.removeResult || { cleanupWarnings: [] });
  }
};
export default api;
`,
  "shared/completed-task-retention": String.raw`
const api = {};
api.state = { tasks: new Map(), tasksByType: new Map() };
api.TaskCenter = {
  getTask: function (taskId) { return api.state.tasks.get(taskId); },
  getTasks: function (type) { return api.state.tasksByType.get(type) || []; }
};
export default api;
`,
  "scheduling/max-quick-install": String.raw`
const api = {};
api.state = { calls: [], error: undefined };
api.QuickInstallTask = { TYPE: "quick_install" };
api.createQuickInstallTask = function (targetLink, instanceName, buildParams, allowed) {
  api.state.calls.push({
    targetLink: targetLink,
    instanceName: instanceName,
    buildParams: buildParams,
    allowed: allowed
  });
  if (api.state.error) throw api.state.error;
  return { toObject: function () { return { kind: "quick-install-task" }; } };
};
export default api;
`,
  "security/control-target-fields": String.raw`
const api = {};
api.state = { calls: [], impl: undefined, error: undefined };
api.filterSensitiveConfig = function (value, allowed) {
  api.state.calls.push({ value: value, allowed: allowed });
  if (api.state.error) throw api.state.error;
  if (api.state.impl) return api.state.impl(value, allowed);
  return value || {};
};
export default api;
`,
  "security/daemon-admin-capability": String.raw`
const api = {};
api.state = {
  requireCalls: [],
  stripCalls: [],
  requireError: undefined,
  allowedFields: []
};
api.requireSensitiveFieldCapability = function (request, expected) {
  api.state.requireCalls.push({ request: request, expected: expected });
  if (api.state.requireError) throw api.state.requireError;
  return api.state.allowedFields;
};
api.stripAdminCapabilityFields = function (value) {
  api.state.stripCalls.push(value);
  return value;
};
export default api;
`,
  "files/manager/windows-get-manager": String.raw`
const api = {};
api.state = {
  fileManagers: new Map(),
  writableManagers: new Map(),
  getCalls: [],
  writableCalls: [],
  writableError: undefined
};
api.getFileManager = function (uuid) {
  api.state.getCalls.push(uuid);
  return api.state.fileManagers.get(uuid);
};
api.getWritableFileManager = function (uuid) {
  api.state.writableCalls.push(uuid);
  if (api.state.writableError) return Promise.reject(api.state.writableError);
  return Promise.resolve(api.state.writableManagers.get(uuid));
};
export default api;
`,
  "instances/output/output-log-store": String.raw`
const api = {};
api.state = { logs: new Map(), readCalls: [], error: undefined };
api.instanceOutputLogStore = {
  read: function (name) {
    api.state.readCalls.push(name);
    if (api.state.error) return Promise.reject(api.state.error);
    return Promise.resolve(api.state.logs.get(name));
  }
};
export default api;
`,
  "platform/summarize-for-log": String.raw`
const api = {};
api.state = { calls: [] };
api.summarizeExternalUrlForLog = function (value) {
  api.state.calls.push(value);
  return "summary:" + String(value);
};
export default api;
`,
  "security/url-dns": String.raw`
const api = {};
api.state = { safe: true, calls: [], error: undefined };
api.checkSafeUrl = function (url) {
  api.state.calls.push(url);
  if (api.state.error) return Promise.reject(api.state.error);
  return Promise.resolve(api.state.safe);
};
export default api;
`,
  "containers/max-builder-progress": String.raw`
const api = {};
api.state = { options: [], images: [], inspectResult: undefined, error: undefined };
api.DefaultDocker = function (options) { api.state.options.push(options); };
api.DefaultDocker.prototype.getImage = function (name) {
  api.state.images.push(name);
  return {
    inspect: function () {
      if (api.state.error) return Promise.reject(api.state.error);
      return Promise.resolve(api.state.inspectResult);
    }
  };
};
export default api;
`,
  "containers/inspect-image-update": String.raw`
const api = {};
api.state = {
  calls: [],
  seen: undefined,
  callbackImage: undefined,
  result: undefined,
  error: undefined
};
api.inspectInstanceImageUpdate = function (ctx, callback) {
  api.state.calls.push(ctx);
  if (api.state.error) return Promise.reject(api.state.error);
  api.state.seen = { config: ctx.config, process: ctx.process, status: ctx.status() };
  var work = Promise.resolve();
  if (api.state.callbackImage !== undefined) {
    work = Promise.resolve(callback(api.state.callbackImage));
  }
  return work.then(function () { return api.state.result; });
};
export default api;
`,
  "platform/json-yml-toml": String.raw`
const api = {};
api.state = {
  hasWrite: false,
  descriptors: [],
  reads: 0,
  writes: [],
  readResult: undefined,
  readError: undefined,
  writeError: undefined
};
api.hasProcessConfigWritePayload = function () { return api.state.hasWrite; };
api.ProcessConfig = function (descriptor, fileManager) {
  api.state.descriptors.push({ descriptor: descriptor, fileManager: fileManager });
  this.descriptor = descriptor;
  this.fileManager = fileManager;
};
api.ProcessConfig.prototype.read = function () {
  api.state.reads += 1;
  if (api.state.readError) return Promise.reject(api.state.readError);
  return Promise.resolve(api.state.readResult);
};
api.ProcessConfig.prototype.write = function (value) {
  api.state.writes.push(value);
  if (api.state.writeError) return Promise.reject(api.state.writeError);
  return Promise.resolve();
};
export default api;
`,
};

for (const [spec, source] of Object.entries(MOCKS)) {
  const file = path.join(moduleRoot, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}

const req = runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
function api<T>(spec: string): T {
  return req(spec) as T;
}

// 触发目标模块加载：注册所有路由与中间件。
const controlRoutesModule = api<{ register(routerApp: unknown, services?: unknown): void }>(targetSpec);

interface SocketCall {
  payload: unknown;
  event?: unknown;
  data?: unknown;
  err?: unknown;
  options?: unknown;
}
interface SocketMock {
  calls: {
    msg: SocketCall[];
    error: SocketCall[];
    response: SocketCall[];
    responseError: SocketCall[];
  };
}
interface LoggerMock {
  calls: { info: unknown[][]; error: unknown[][]; warn: unknown[][] };
}
interface I18nMock {
  calls: Array<{ key: string; options: unknown }>;
}
interface RouterHandler {
  (payload: unknown, ack: unknown): unknown;
}
interface RouterMiddleware {
  (ctx: string, next2: unknown, value10: unknown, next: () => void): unknown;
}
interface NavigationMock {
  handlers: Map<string, RouterHandler[]>;
  middlewareList: RouterMiddleware[];
}
interface ConfigMock {
  nickname?: string;
  tag?: string[];
  docker?: { containerName?: string };
  _packageDNA?: { name?: string; referralRewardKey?: string };
  processType?: string;
  isSuspended?: boolean;
  suspendedAt?: number;
  suspendedBy?: string;
  suspendReason?: string;
  [key: string]: unknown;
}
interface InstanceMock {
  instanceUuid: string;
  instanceStatus?: number;
  startCount: number;
  autoRestartCount: number;
  startTimestamp?: number;
  info?: { idleNetMs?: number };
  config: ConfigMock;
  process?: unknown;
  __global?: boolean;
  asynchronousTask?: { stop?: (value?: unknown) => Promise<unknown> };
  status(): number;
  execPreset(action: string, payload?: unknown): Promise<unknown>;
  forceExec(value: unknown): Promise<unknown>;
  absoluteCwdPath(): string;
  parameters(value: unknown, flag?: boolean): unknown;
  getRestartProtectionStatus(value?: unknown): unknown;
  resetRestartProtection(value?: unknown): void;
}
interface CreateResultMock {
  instanceUuid: string;
  config: ConfigMock;
  nickname?: string;
}
interface RemoveResultMock {
  cleanupWarnings?: unknown;
}
interface InstanceTasksMock {
  state: {
    instances: Map<string, InstanceMock | null>;
    instancesList: InstanceMock[];
    removed: Array<{ uuid: string; flag: unknown }>;
    forwards: Array<{ uuid: string; socket: unknown }>;
    stops: Array<{ uuid: string; socket: unknown }>;
    created: unknown;
    createResult: CreateResultMock | undefined;
    createError: unknown;
    removeImpl: ((uuid: string, flag: unknown) => unknown) | undefined;
    removeResult: RemoveResultMock | undefined;
    removeError: unknown;
    forwardError?: unknown;
    stopForwardError?: unknown;
  };
  default: {
    getInstance(uuid: string): InstanceMock | null | undefined;
    exists(uuid: string): boolean;
    isGlobalInstance(value: InstanceMock): boolean;
    getInstances(): InstanceMock[];
    getQueryMapWrapper(): {
      select(predicate: (item: InstanceMock) => boolean): InstanceMock[];
      page(
        items: InstanceMock[],
        page: number,
        pageSize: number
      ): { page: number; pageSize: number; maxPage: number; total: number; data: InstanceMock[] };
    };
    createInstance(config: unknown): CreateResultMock;
    forward(uuid: string, socket: unknown): void;
    stopForward(uuid: string, socket: unknown): void;
    removeInstance(uuid: string, flag?: boolean): Promise<RemoveResultMock>;
  };
}
interface CompletedTaskMock {
  taskId: string;
  status(): number;
  toObject(): unknown;
  stop(): Promise<unknown>;
}
interface CompletedTaskRetentionMock {
  state: {
    tasks: Map<string, CompletedTaskMock>;
    tasksByType: Map<string, CompletedTaskMock[]>;
  };
}
interface QuickInstallState {
  calls: Array<{ targetLink: string; instanceName: string; buildParams: unknown; allowed: unknown }>;
  error: unknown;
}
interface QuickInstallMock {
  state: QuickInstallState;
  QuickInstallTask: { TYPE: string };
}
interface ControlTargetMock {
  state: {
    calls: Array<{ value: unknown; allowed: unknown }>;
    impl: ((value: unknown, allowed: unknown) => unknown) | undefined;
    error: unknown;
  };
}
interface AdminCapabilityMock {
  state: {
    requireCalls: Array<{ request: unknown; expected: unknown }>;
    stripCalls: unknown[];
    requireError: unknown;
    allowedFields: unknown;
  };
}
interface FileManagerLike {
  check(name: string): boolean;
  readEditableFile(target: string, encoding?: string): Promise<string>;
  writeEditableFile(target: string, content: string, encoding?: string): Promise<void>;
}
interface WindowsGetManagerMock {
  state: {
    fileManagers: Map<string, FileManagerLike>;
    writableManagers: Map<string, FileManagerLike>;
    getCalls: string[];
    writableCalls: string[];
    writableError: unknown;
  };
}
interface OutputLogMock {
  state: { logs: Map<string, string>; readCalls: string[]; error: unknown };
}
interface SummarizeMock {
  state: { calls: unknown[] };
}
interface UrlDnsMock {
  state: { safe: boolean; calls: string[]; error: unknown };
}
interface BuilderProgressMock {
  state: { options: unknown[]; images: string[]; inspectResult: unknown; error: unknown };
}
interface InspectImageUpdateMock {
  state: {
    calls: unknown[];
    seen: { config: unknown; process: unknown; status: unknown } | undefined;
    callbackImage: string | undefined;
    result: unknown;
    error: unknown;
  };
}
interface JsonYmlState {
  hasWrite: boolean;
  descriptors: Array<{ descriptor: unknown; fileManager: unknown }>;
  reads: number;
  writes: unknown[];
  readResult: unknown;
  readError: unknown;
  writeError: unknown;
}
interface JsonYmlMock {
  state: JsonYmlState;
}

const instanceTasks = api<InstanceTasksMock>("instances/lifecycle/instance-tasks");
const navigation = api<NavigationMock>("server/router-navigation");
const globalConfig = api<{ globalConfiguration: { config: { adminKey: string } } }>("platform/global-config");
controlRoutesModule.register((navigation as unknown as { routerApp: unknown }).routerApp, {
  outputLogStore: (
    api<{ instanceOutputLogStore: { read(name: string): Promise<string | undefined> } }>(
      "instances/output/output-log-store"
    ) as unknown as { instanceOutputLogStore: { read(name: string): Promise<string | undefined> } }
  ).instanceOutputLogStore,
  instanceTasks: instanceTasks.default,
  globalConfiguration: globalConfig.globalConfiguration,
});
const socketMock = api<SocketMock>("shared/socket-packet-response");
const loggerMock = api<LoggerMock>("platform/log4js-max-log");
const i18nMock = api<I18nMock>("platform/i18next-translate");
const completedTaskMock = api<CompletedTaskRetentionMock>("shared/completed-task-retention");
const quickInstall = api<QuickInstallMock>("scheduling/max-quick-install");
const controlTarget = api<ControlTargetMock>("security/control-target-fields");
const adminCapability = api<AdminCapabilityMock>("security/daemon-admin-capability");
const windowsGetManager = api<WindowsGetManagerMock>("files/manager/windows-get-manager");
const outputLog = api<OutputLogMock>("instances/output/output-log-store");
const summarizeMock = api<SummarizeMock>("platform/summarize-for-log");
const urlDns = api<UrlDnsMock>("security/url-dns");
const builderProgress = api<BuilderProgressMock>("containers/max-builder-progress");
const imageUpdate = api<InspectImageUpdateMock>("containers/inspect-image-update");
const jsonYml = api<JsonYmlMock>("platform/json-yml-toml");

const DEFAULT_PAYLOAD: unknown = { socket: { id: "test-socket" } };

function makeInstance(overrides: Partial<InstanceMock> & { instanceUuid: string }): InstanceMock {
  return {
    startCount: 0,
    autoRestartCount: 0,
    config: {},
    status: () => 0,
    execPreset: () => Promise.resolve(),
    forceExec: () => Promise.resolve(null),
    absoluteCwdPath: () => process.cwd(),
    parameters: () => undefined,
    getRestartProtectionStatus: () => ({ enabled: true }),
    resetRestartProtection: () => undefined,
    ...overrides,
  };
}

function setInstances(instances: InstanceMock[]): void {
  const map = new Map<string, InstanceMock | null>();
  const list: InstanceMock[] = [];
  for (const item of instances) {
    map.set(item.instanceUuid, item);
    list.push(item);
  }
  instanceTasks.state.instances = map;
  instanceTasks.state.instancesList = list;
}

function resetAll(): void {
  socketMock.calls.msg.length = 0;
  socketMock.calls.error.length = 0;
  socketMock.calls.response.length = 0;
  socketMock.calls.responseError.length = 0;
  loggerMock.calls.info.length = 0;
  loggerMock.calls.error.length = 0;
  loggerMock.calls.warn.length = 0;
  i18nMock.calls.length = 0;
  instanceTasks.state.instances = new Map();
  instanceTasks.state.instancesList = [];
  instanceTasks.state.removed = [];
  instanceTasks.state.forwards = [];
  instanceTasks.state.stops = [];
  instanceTasks.state.created = undefined;
  instanceTasks.state.createResult = undefined;
  instanceTasks.state.createError = undefined;
  instanceTasks.state.removeImpl = undefined;
  instanceTasks.state.removeResult = undefined;
  instanceTasks.state.removeError = undefined;
  instanceTasks.state.forwardError = undefined;
  instanceTasks.state.stopForwardError = undefined;
  completedTaskMock.state.tasks = new Map();
  completedTaskMock.state.tasksByType = new Map();
  quickInstall.state.calls.length = 0;
  quickInstall.state.error = undefined;
  controlTarget.state.calls.length = 0;
  controlTarget.state.impl = undefined;
  controlTarget.state.error = undefined;
  adminCapability.state.requireCalls.length = 0;
  adminCapability.state.stripCalls.length = 0;
  adminCapability.state.requireError = undefined;
  adminCapability.state.allowedFields = [];
  windowsGetManager.state.fileManagers = new Map();
  windowsGetManager.state.writableManagers = new Map();
  windowsGetManager.state.getCalls.length = 0;
  windowsGetManager.state.writableCalls.length = 0;
  windowsGetManager.state.writableError = undefined;
  outputLog.state.logs = new Map();
  outputLog.state.readCalls.length = 0;
  outputLog.state.error = undefined;
  summarizeMock.state.calls.length = 0;
  urlDns.state.safe = true;
  urlDns.state.calls.length = 0;
  urlDns.state.error = undefined;
  builderProgress.state.options.length = 0;
  builderProgress.state.images.length = 0;
  builderProgress.state.inspectResult = undefined;
  builderProgress.state.error = undefined;
  imageUpdate.state.calls.length = 0;
  imageUpdate.state.seen = undefined;
  imageUpdate.state.callbackImage = undefined;
  imageUpdate.state.result = undefined;
  imageUpdate.state.error = undefined;
  jsonYml.state.hasWrite = false;
  jsonYml.state.descriptors.length = 0;
  jsonYml.state.reads = 0;
  jsonYml.state.writes.length = 0;
  jsonYml.state.readResult = undefined;
  jsonYml.state.readError = undefined;
  jsonYml.state.writeError = undefined;
}

beforeEach(() => {
  resetAll();
});

afterAll(() => {
  fs.rmSync(moduleRoot, { recursive: true, force: true });
});

function handlerOf(event: string): RouterHandler {
  const list = navigation.handlers.get(event);
  if (!list) throw new Error("handler not registered: " + event);
  const handler = list[0];
  if (!handler) throw new Error("handler not registered: " + event);
  return handler;
}

async function invoke(event: string, ack: unknown, payload: unknown = DEFAULT_PAYLOAD): Promise<unknown> {
  return handlerOf(event)(payload, ack);
}

function last<T>(items: readonly T[]): T {
  const item = items[items.length - 1];
  if (item === undefined) throw new Error("expected at least one recorded item");
  return item;
}

function getMiddleware(): RouterMiddleware {
  const middleware = navigation.middlewareList[0];
  if (!middleware) throw new Error("middleware not registered");
  return middleware;
}

describe("覆盖率补充：instance control routes (mocked dependencies)", () => {
  it("中间件：白名单事件、实例存在性检查与不存在报错", () => {
    const middleware = getMiddleware();
    let nextCalls = 0;
    const run = (ctx: string, ack: unknown): number => {
      nextCalls = 0;
      middleware(ctx, null, ack, () => {
        nextCalls += 1;
      });
      return nextCalls;
    };

    expect(run("instance/new", {})).toBe(1);
    expect(run("instance/overview", {})).toBe(1);
    expect(run("instance/select", {})).toBe(1);
    expect(run("instance/asynchronous", {})).toBe(1);
    expect(run("instance/query_asynchronous", {})).toBe(1);
    expect(run("instance/stop_asynchronous", {})).toBe(1);
    expect(run("proxy/status", {})).toBe(1);

    // instanceUuids 存在时跳过单实例存在性检查。
    expect(run("instance/delete", { instanceUuids: ["anything"] })).toBe(1);

    // 单实例不存在：不 next，返回 socket.error。
    expect(run("instance/delete", { instanceUuid: "missing" })).toBe(0);
    expect(last(socketMock.calls.error).event).toBe("instance/delete");

    setInstances([makeInstance({ instanceUuid: "exists" })]);
    expect(run("instance/delete", { instanceUuid: "exists" })).toBe(1);
  });

  it("instance/image_update：实例缺失、成功与镜像 inspect 回调", async () => {
    await expect(invoke("instance/image_update", { instanceUuid: "missing" })).rejects.toThrow(
      "Instance does not exist"
    );

    const instance = makeInstance({
      instanceUuid: "img-1",
      status: () => 3,
      process: { container: "x" },
      config: { nickname: "Img" },
    });
    setInstances([instance]);
    imageUpdate.state.callbackImage = "repo/image:tag";
    builderProgress.state.inspectResult = { Running: true };
    imageUpdate.state.result = { updated: true };

    await invoke("instance/image_update", { instanceUuid: "img-1" });

    expect(builderProgress.state.options).toHaveLength(1);
    expect(builderProgress.state.images).toEqual(["repo/image:tag"]);
    expect(imageUpdate.state.seen).toEqual({
      config: instance.config,
      process: instance.process,
      status: 3,
    });
    expect(last(socketMock.calls.msg).event).toBe("instance/image_update");
    expect(last(socketMock.calls.msg).data).toEqual({ updated: true });
  });

  it("instance/select：标签过滤、分页回退与容器/名称过滤", async () => {
    const a = makeInstance({
      instanceUuid: "a",
      instanceStatus: 1,
      status: () => 1,
      config: { nickname: "Alpha", tag: ["t1", "t2"], docker: { containerName: "box-a" } },
    });
    const b = makeInstance({
      instanceUuid: "b",
      instanceStatus: 2,
      status: () => 2,
      config: { nickname: "Beta", tag: ["t1"], docker: { containerName: "box-b" } },
    });
    const g = makeInstance({
      instanceUuid: "g",
      instanceStatus: 2,
      status: () => 0,
      __global: true,
      config: { nickname: "Global", tag: ["tg"] },
    });
    const d = makeInstance({
      instanceUuid: "d",
      instanceStatus: 1,
      status: () => 1,
      config: { docker: {} },
    });
    setInstances([a, b, g, d]);

    await invoke("instance/select", { page: "1", pageSize: "1", condition: { tag: ["t1"] } });
    const first = last(socketMock.calls.response).data as {
      total: number;
      page: number;
      pageSize: number;
      allTags: string[];
      data: Array<{ instanceUuid: string }>;
    };
    expect(first.total).toBe(2);
    expect(first.page).toBe(1);
    expect(first.pageSize).toBe(1);
    expect(first.allTags).toEqual(expect.arrayContaining(["t1", "t2", "tg"]));
    expect(first.data).toHaveLength(1);

    // page 非法回退 1，pageSize 超限截断到 200；instanceName 过滤。
    await invoke("instance/select", { page: "bad", pageSize: "1000", condition: { instanceName: "ALP" } });
    const second = last(socketMock.calls.response).data as {
      total: number;
      page: number;
      pageSize: number;
    };
    expect(second.total).toBe(1);
    expect(second.page).toBe(1);
    expect(second.pageSize).toBe(200);

    // 仅 containerName（text3 为空）；tag 为非数组。
    await invoke("instance/select", {
      page: "1",
      pageSize: "10",
      condition: { containerName: "BOX-B", tag: "not-an-array" },
    });
    const third = last(socketMock.calls.response).data as { total: number };
    expect(third.total).toBe(1);

    // status 过滤；tag 为空数组。
    await invoke("instance/select", { page: "1", pageSize: "10", condition: { status: "1", tag: [] } });
    const fourth = last(socketMock.calls.response).data as { total: number };
    expect(fourth.total).toBe(2);

    // 标签数量不匹配（b 只有一个标签，请求要求两个）。
    await invoke("instance/select", { page: "1", pageSize: "10", condition: { tag: ["t1", "t2"] } });
    const fifth = last(socketMock.calls.response).data as { total: number };
    expect(fifth.total).toBe(1);
  });

  it("instance/select：同状态实例的 nickname 排序两个方向", async () => {
    const zeta = makeInstance({ instanceUuid: "z", status: () => 1, config: { nickname: "zeta" } });
    const alpha = makeInstance({ instanceUuid: "a", status: () => 1, config: { nickname: "alpha" } });

    setInstances([zeta, alpha]);
    await invoke("instance/select", { page: "1", pageSize: "10", condition: {} });
    const first = last(socketMock.calls.response).data as { data: Array<{ instanceUuid: string }> };
    expect(first.data.map((item) => item.instanceUuid)).toEqual(["a", "z"]);

    setInstances([alpha, zeta]);
    await invoke("instance/select", { page: "1", pageSize: "10", condition: {} });
    const second = last(socketMock.calls.response).data as { data: Array<{ instanceUuid: string }> };
    expect(second.data.map((item) => item.instanceUuid)).toEqual(["a", "z"]);
  });

  it("instance/overview、instance/section 与 instance/idle_scan", async () => {
    const a = makeInstance({ instanceUuid: "a", config: { nickname: "A" }, status: () => 1 });
    const b = makeInstance({ instanceUuid: "b", config: { nickname: "B" }, status: () => 2 });
    setInstances([a, b]);

    await invoke("instance/overview", {});
    expect(last(socketMock.calls.msg).event).toBe("instance/overview");
    expect(last(socketMock.calls.msg).data).toHaveLength(2);

    await invoke("instance/section", { instanceUuids: ["a", 1] });
    const section = last(socketMock.calls.msg).data as Array<{ instanceUuid: string }>;
    expect(section.map((item) => item.instanceUuid)).toEqual(["a"]);

    await invoke("instance/section", { instanceUuids: "a" });
    expect(last(socketMock.calls.msg).data).toEqual([]);

    await invoke("instance/section", null);
    expect(last(socketMock.calls.msg).data).toEqual([]);

    // idle_scan：docker/node、运行/停止、昵称与开始时间回退、info/idleNetMs 回退。
    const running = makeInstance({
      instanceUuid: "d1",
      status: () => 3,
      startTimestamp: 100,
      info: { idleNetMs: 5 },
      config: {
        nickname: "D1",
        processType: "docker",
        _packageDNA: { name: "pkg" },
      },
    });
    const idle = makeInstance({
      instanceUuid: "d2",
      status: () => 0,
      startTimestamp: 0,
      config: { processType: "docker" },
    });
    const notDocker = makeInstance({
      instanceUuid: "d3",
      status: () => 0,
      config: { processType: "node" },
    });
    const notListed = makeInstance({
      instanceUuid: "d4",
      status: () => 0,
      config: { processType: "docker" },
    });
    const infoNoIdle = makeInstance({
      instanceUuid: "d5",
      status: () => 0,
      info: {},
      config: { processType: "docker", _packageDNA: { name: "" } },
    });
    setInstances([running, idle, notDocker, notListed, infoNoIdle]);
    await invoke("instance/idle_scan", { instanceUuids: ["d1", "d2", "d3", "d5"] });
    const idleScan = last(socketMock.calls.msg).data as Array<{
      instanceUuid: string;
      nickname: string;
      running: boolean;
      startTimestamp: number;
      idleNetMs: number;
      packageName: string;
    }>;
    expect(idleScan.map((item) => item.instanceUuid)).toEqual(["d1", "d2", "d5"]);
    expect(idleScan[0]).toMatchObject({
      nickname: "D1",
      running: true,
      startTimestamp: 100,
      idleNetMs: 5,
      packageName: "pkg",
    });
    expect(idleScan[1]).toMatchObject({
      nickname: "d2",
      running: false,
      startTimestamp: 0,
      idleNetMs: 0,
      packageName: "",
    });

    // instanceUuids 缺省。
    await invoke("instance/idle_scan", {});
    expect(last(socketMock.calls.msg).data).toEqual([]);
  });

  it("instance/detail：成功、进程信息异常与实例缺失", async () => {
    await invoke("instance/detail", { instanceUuid: "missing" });
    expect(last(socketMock.calls.error).event).toBe("instance/detail");

    const ok = makeInstance({
      instanceUuid: "ok",
      config: { nickname: "OK" },
      status: () => 3,
      forceExec: () => Promise.resolve({ pid: 123 }),
    });
    const failing = makeInstance({
      instanceUuid: "fail",
      config: { nickname: "FAIL" },
      status: () => 0,
      forceExec: () => Promise.reject(new Error("pidusage failed")),
    });
    setInstances([ok, failing]);

    await invoke("instance/detail", { instanceUuid: "ok" });
    expect((last(socketMock.calls.msg).data as { processInfo: unknown }).processInfo).toEqual({ pid: 123 });

    await invoke("instance/detail", { instanceUuid: "fail" });
    expect((last(socketMock.calls.msg).data as { processInfo: unknown }).processInfo).toBeNull();
  });

  it("instance/new：幂等命中、未命中、无 referralKey 与异常", async () => {
    const existing = makeInstance({
      instanceUuid: "existing",
      config: { nickname: "Existing", _packageDNA: { referralRewardKey: " promo " } },
    });
    setInstances([existing]);
    controlTarget.state.impl = () => ({ _packageDNA: { referralRewardKey: "promo" } });
    await invoke("instance/new", { config: { nickname: "New" } });
    expect(last(socketMock.calls.msg).data).toMatchObject({ instanceUuid: "existing", idempotent: true });
    expect(instanceTasks.state.created).toBeUndefined();

    // referralKey 未命中已有实例。
    controlTarget.state.impl = () => ({ _packageDNA: { referralRewardKey: "another" } });
    await invoke("instance/new", {});
    expect(last(socketMock.calls.msg).data).toMatchObject({ instanceUuid: "created-uuid", idempotent: false });

    // filterSensitiveConfig 返回 null（可选链左值分支）。
    controlTarget.state.impl = () => null;
    await invoke("instance/new", {});
    expect(last(socketMock.calls.msg).data).toMatchObject({ idempotent: false });

    // ack 为空（ack6 || {}）且无 _packageDNA。
    controlTarget.state.impl = undefined;
    await invoke("instance/new", null);
    expect(last(socketMock.calls.msg).data).toMatchObject({ idempotent: false });

    // 权限能力解析失败。
    adminCapability.state.requireError = new Error("no capability");
    await invoke("instance/new", {});
    expect(last(socketMock.calls.error).data).toMatchObject({ err: "no capability" });

    // createInstance 失败。
    adminCapability.state.requireError = undefined;
    instanceTasks.state.createError = new Error("create failed");
    await invoke("instance/new", {});
    expect(last(socketMock.calls.error).data).toMatchObject({ err: "create failed" });
  });

  it("instance/update：存在/缺失/null 实例与权限异常", async () => {
    const received: unknown[] = [];
    const existing = makeInstance({
      instanceUuid: "u1",
      parameters: (value: unknown) => {
        received.push(value);
      },
    });
    setInstances([existing]);
    controlTarget.state.impl = (value) => ({ ...(value as Record<string, unknown>), filtered: true });

    await invoke("instance/update", { instanceUuid: "u1", config: { nickname: "N" } });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ nickname: "N", filtered: true });
    expect(last(socketMock.calls.msg).data).toEqual({ instanceUuid: "u1" });

    await invoke("instance/update", { instanceUuid: "missing", config: {} });
    expect(last(socketMock.calls.msg).data).toEqual({ instanceUuid: "missing" });

    // getInstance 返回 null：覆盖 !== null 的第一个分支。
    instanceTasks.state.instances.set("null-id", null);
    await invoke("instance/update", { instanceUuid: "null-id", config: {} });
    expect(last(socketMock.calls.msg).data).toEqual({ instanceUuid: "null-id" });

    adminCapability.state.requireError = new Error("denied");
    await invoke("instance/update", { instanceUuid: "u1", config: {} });
    expect(last(socketMock.calls.error).data).toMatchObject({ err: "denied" });
  });

  it("instance/forward：转发/取消、缺失实例 UUID 与异常", async () => {
    const payload = { socket: { id: "forward-socket" } };

    await invoke("instance/forward", { instanceUuid: "i1", forward: true }, payload);
    expect(instanceTasks.state.forwards).toHaveLength(1);
    expect(last(socketMock.calls.msg).data).toEqual({ instanceUuid: "i1" });

    await invoke("instance/forward", { instanceUuid: "i1", forward: false }, payload);
    expect(instanceTasks.state.stops).toHaveLength(1);

    // instanceUuid 缺省走 ?? ""。
    await invoke("instance/forward", { forward: false }, payload);
    expect(instanceTasks.state.stops).toHaveLength(2);
    expect(last(instanceTasks.state.stops).uuid).toBe("");

    instanceTasks.state.forwardError = new Error("forward failed");
    await invoke("instance/forward", { instanceUuid: "i1", forward: true }, payload);
    expect(last(socketMock.calls.error).data).toMatchObject({ err: "forward failed" });
  });

  it("instance/open：缺失/失败/成功、disableResponse 与空列表", async () => {
    const actions: Array<{ uuid: string; action: string; payload: unknown }> = [];
    const ok = makeInstance({
      instanceUuid: "ok",
      config: { nickname: "OK" },
      autoRestartCount: 7,
      execPreset: (action, payload) => {
        actions.push({ uuid: "ok", action, payload });
        return Promise.resolve();
      },
    });
    const fail = makeInstance({
      instanceUuid: "fail",
      config: { nickname: "FAIL" },
      execPreset: (action, payload) => {
        actions.push({ uuid: "fail", action, payload });
        return Promise.reject(new Error("start failed"));
      },
    });
    setInstances([ok, fail]);

    await invoke("instance/open", { instanceUuids: ["missing", "fail", "ok"] });
    expect(actions).toHaveLength(2);
    expect(ok.autoRestartCount).toBe(0);
    expect(socketMock.calls.msg).toHaveLength(1);
    expect(socketMock.calls.error).toHaveLength(2);
    expect(loggerMock.calls.error).toHaveLength(2);

    // disableResponse 为真时不回包。
    await invoke("instance/open", { instanceUuids: ["missing", "fail", "ok"], disableResponse: true });
    expect(socketMock.calls.msg).toHaveLength(1);
    expect(socketMock.calls.error).toHaveLength(2);

    // instanceUuids 缺省。
    await invoke("instance/open", {});
    expect(actions).toHaveLength(4);
  });

  it("instance/stop 与 instance/restart：成功/失败/缺失与空列表", async () => {
    for (const [event, expectedAction] of [
      ["instance/stop", "stop"],
      ["instance/restart", "restart"],
    ] as const) {
      resetAll();
      const actions: string[] = [];
      const ok = makeInstance({
        instanceUuid: "ok",
        config: { nickname: "OK" },
        execPreset: (action) => {
          actions.push(action);
          return Promise.resolve();
        },
      });
      const fail = makeInstance({
        instanceUuid: "fail",
        config: { nickname: "FAIL" },
        execPreset: (action) => {
          actions.push(action);
          return Promise.reject(new Error("exec failed"));
        },
      });
      setInstances([ok, fail]);

      await invoke(event, { instanceUuids: ["missing", "fail", "ok"] });
      expect(actions).toEqual([expectedAction, expectedAction]);
      expect(socketMock.calls.msg).toHaveLength(1);
      expect(socketMock.calls.error).toHaveLength(2);

      await invoke(event, { instanceUuids: ["missing", "fail", "ok"], disableResponse: true });
      expect(socketMock.calls.msg).toHaveLength(1);
      expect(socketMock.calls.error).toHaveLength(2);

      await invoke(event, {});
      expect(actions).toHaveLength(4);
    }
  });

  it("instance/kill：缺失跳过、成功/失败与 disableResponse", async () => {
    const actions: string[] = [];
    const ok = makeInstance({
      instanceUuid: "ok",
      config: { nickname: "OK" },
      execPreset: (action) => {
        actions.push(action);
        return Promise.resolve();
      },
    });
    const fail = makeInstance({
      instanceUuid: "fail",
      config: { nickname: "FAIL" },
      execPreset: (action) => {
        actions.push(action);
        return Promise.reject(new Error("kill failed"));
      },
    });
    setInstances([ok, fail]);

    await invoke("instance/kill", { instanceUuids: ["missing", "fail", "ok"] });
    expect(actions).toEqual(["kill", "kill"]);
    expect(socketMock.calls.msg).toHaveLength(1);
    expect(socketMock.calls.error).toHaveLength(1);

    await invoke("instance/kill", { instanceUuids: ["fail", "ok"], disableResponse: true });
    expect(socketMock.calls.msg).toHaveLength(1);
    expect(socketMock.calls.error).toHaveLength(1);

    await invoke("instance/kill", {});
    expect(actions).toHaveLength(4);
  });

  it("instance/command：缺失/成功/失败、命令缺省与 disableResponse", async () => {
    const calls: Array<{ action: string; payload: unknown }> = [];
    const ok = makeInstance({
      instanceUuid: "ok",
      config: { nickname: "OK" },
      execPreset: (action, payload) => {
        calls.push({ action, payload });
        return Promise.resolve();
      },
    });
    const fail = makeInstance({
      instanceUuid: "fail",
      config: { nickname: "FAIL" },
      execPreset: (action, payload) => {
        calls.push({ action, payload });
        return Promise.reject(new Error("command failed"));
      },
    });
    setInstances([ok, fail]);

    await invoke("instance/command", { instanceUuid: "missing", command: "say hi" });
    expect(socketMock.calls.error).toHaveLength(1);
    expect(calls).toHaveLength(0);

    await invoke("instance/command", { instanceUuid: "ok", command: "" });
    expect(calls).toEqual([{ action: "command", payload: "" }]);

    await invoke("instance/command", { instanceUuid: "ok", command: "say hi" });
    expect(calls[1]).toEqual({ action: "command", payload: "say hi" });

    await invoke("instance/command", { instanceUuid: "fail", command: "boom" });
    expect(socketMock.calls.error).toHaveLength(2);

    await invoke("instance/command", { instanceUuid: "fail", command: "boom", disableResponse: true });
    expect(socketMock.calls.error).toHaveLength(2);

    await invoke("instance/command", { instanceUuid: "ok", command: "x", disableResponse: true });
    expect(socketMock.calls.msg).toHaveLength(2);
    expect(socketMock.calls.error).toHaveLength(2);
  });

  it("instance/delete：成功/警告/失败/null throw/字符串 throw/去重与非法列表", async () => {
    const ok1 = makeInstance({ instanceUuid: "ok1", config: { nickname: "OK1" } });
    const ok2 = makeInstance({ instanceUuid: "ok2", config: { nickname: "OK2" } });
    const ok3 = makeInstance({ instanceUuid: "ok3", config: { nickname: "OK3" } });
    const fail1 = makeInstance({ instanceUuid: "fail1", config: { nickname: "F1" } });
    const fail2 = makeInstance({ instanceUuid: "fail2", config: { nickname: "F2" } });
    const fail3 = makeInstance({ instanceUuid: "fail3", config: { nickname: "F3" } });
    setInstances([ok1, ok2, ok3, fail1, fail2, fail3]);
    instanceTasks.state.removeImpl = (uuid) => {
      if (uuid === "ok1") return { cleanupWarnings: ["leftover"] };
      if (uuid === "ok2") return { cleanupWarnings: [] };
      if (uuid === "ok3") return {};
      if (uuid === "fail1") throw new Error("remove failed");
      if (uuid === "fail2") throw null;
      if (uuid === "fail3") throw "raw failure";
      return {};
    };

    await invoke("instance/delete", {
      instanceUuids: [" ok1 ", "ok1", "ok2", "ok3", "fail1", "fail2", "fail3", "missing", null, undefined, 0, ""],
      deleteFile: true,
    });

    const message = last(socketMock.calls.msg).data as {
      instanceUuids: string[];
      instances: Array<{ instanceUuid: string; nickname: string }>;
      results: Array<{
        instanceUuid: string;
        status: string;
        reason: string;
        cleanupWarnings?: unknown[];
      }>;
    };
    expect(message.instanceUuids).toEqual(["ok1", "ok2", "ok3"]);
    expect(message.instances.map((item) => item.instanceUuid)).toEqual(["ok1", "ok2", "ok3"]);
    expect(message.results).toHaveLength(7);
    expect(message.results.find((item) => item.instanceUuid === "ok1")).toMatchObject({
      status: "success",
      reason: "instance deletion committed with cleanup warnings",
      cleanupWarnings: ["leftover"],
    });
    expect(message.results.find((item) => item.instanceUuid === "ok2")).toMatchObject({
      status: "success",
      reason: "instance deleted",
    });
    expect(message.results.find((item) => item.instanceUuid === "ok3")).toMatchObject({
      status: "success",
      reason: "instance deleted",
    });
    expect(message.results.find((item) => item.instanceUuid === "fail1")).toMatchObject({
      status: "failed",
      reason: "remove failed",
    });
    expect(message.results.find((item) => item.instanceUuid === "fail2")).toMatchObject({
      status: "failed",
      reason: "instance deletion failed",
    });
    expect(message.results.find((item) => item.instanceUuid === "fail3")).toMatchObject({
      status: "failed",
      reason: "raw failure",
    });
    expect(message.results.find((item) => item.instanceUuid === "missing")).toMatchObject({
      status: "failed",
      reason: "TXT_CODE_3bfb9e04",
    });
    expect(instanceTasks.state.removed.every((item) => item.flag === true)).toBe(true);

    // instanceUuids 非数组。
    await invoke("instance/delete", { instanceUuids: "not-an-array" });
    const emptyMessage = last(socketMock.calls.msg).data as {
      instanceUuids: string[];
      results: unknown[];
    };
    expect(emptyMessage.instanceUuids).toEqual([]);
    expect(emptyMessage.results).toEqual([]);
  });

  it("instance/asynchronous：require 失败、filter 分支、install/update 成功与失败", async () => {
    const execCalls: Array<{ uuid: string; action: string; payload: unknown }> = [];
    const ok = makeInstance({
      instanceUuid: "i1",
      config: { nickname: "I1" },
      execPreset: (action, payload) => {
        execCalls.push({ uuid: "i1", action, payload });
        return Promise.resolve();
      },
    });
    setInstances([ok]);
    controlTarget.state.impl = (value) => ({ ...(value as Record<string, unknown>), filtered: true });

    await invoke("instance/asynchronous", {
      instanceUuid: "i1",
      taskName: "install_instance",
      parameter: { startCommand: "java -jar a.jar" },
    });
    expect(execCalls[0]?.uuid).toBe("i1");
    expect(execCalls[0]?.action).toBe("install");
    expect(execCalls[0]?.payload).toMatchObject({ filtered: true });

    await invoke("instance/asynchronous", {
      instanceUuid: "i1",
      taskName: "update",
      parameter: { image: "new" },
    });
    expect(execCalls[1]).toMatchObject({ uuid: "i1", action: "update" });

    // install/update 但实例不存在。
    setInstances([]);
    await invoke("instance/asynchronous", {
      instanceUuid: "missing",
      taskName: "install_instance",
      parameter: {},
    });
    await invoke("instance/asynchronous", { instanceUuid: "missing", taskName: "update", parameter: {} });
    expect(execCalls).toHaveLength(2);

    // 其它任务：parameter 为 undefined / 非对象。
    await invoke("instance/asynchronous", { instanceUuid: "missing", taskName: "other", parameter: undefined });
    await invoke("instance/asynchronous", { instanceUuid: "missing", taskName: "other", parameter: "string" });
    expect(last(socketMock.calls.response).data).toBe(true);

    // execPreset 拒绝时记录 log.error。
    const failing = makeInstance({
      instanceUuid: "f1",
      config: { nickname: "F1" },
      execPreset: () => Promise.reject(new Error("install failed")),
    });
    setInstances([failing]);
    await invoke("instance/asynchronous", {
      instanceUuid: "f1",
      taskName: "install_instance",
      parameter: {},
    });
    await invoke("instance/asynchronous", {
      instanceUuid: "f1",
      taskName: "update",
      parameter: {},
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(loggerMock.calls.error.length).toBeGreaterThanOrEqual(2);

    // 权限能力错误：直接返回 socket.error。
    adminCapability.state.requireError = new Error("caps failed");
    await invoke("instance/asynchronous", { instanceUuid: "i1", taskName: "other", parameter: {} });
    expect(last(socketMock.calls.error).data).toMatchObject({ err: "caps failed" });
  });

  it("instance/asynchronous：quick_install 安全 URL、危险 URL 与空 URL", async () => {
    adminCapability.state.allowedFields = ["startCommand"];
    controlTarget.state.impl = (value) => ({ ...(value as Record<string, unknown>), setupFiltered: true });

    urlDns.state.safe = true;
    await invoke("instance/asynchronous", {
      instanceUuid: "i1",
      taskName: "quick_install",
      parameter: {
        targetLink: "https://example.com/pkg",
        newInstanceName: "new-one",
        setupInfo: { startCommand: "run" },
      },
    });
    expect(urlDns.state.calls).toEqual(["https://example.com/pkg"]);
    expect(quickInstall.state.calls).toHaveLength(1);
    expect(quickInstall.state.calls[0]?.targetLink).toBe("https://example.com/pkg");
    expect(quickInstall.state.calls[0]?.instanceName).toBe("new-one");
    expect(quickInstall.state.calls[0]?.buildParams).toMatchObject({ setupFiltered: true });
    expect(quickInstall.state.calls[0]?.allowed).toEqual(["startCommand"]);
    expect(last(socketMock.calls.response).data).toEqual({ kind: "quick-install-task" });

    // 危险 URL：responseError + disablePrint，且不创建任务。
    urlDns.state.safe = false;
    await invoke("instance/asynchronous", {
      instanceUuid: "i1",
      taskName: "quick_install",
      parameter: { targetLink: "http://127.0.0.1/x", newInstanceName: "bad", setupInfo: {} },
    });
    expect(last(socketMock.calls.responseError)).toMatchObject({ options: { disablePrint: true } });
    expect(quickInstall.state.calls).toHaveLength(1);

    // targetLink 为空：跳过安全检查。
    urlDns.state.safe = true;
    urlDns.state.calls.length = 0;
    await invoke("instance/asynchronous", {
      instanceUuid: "i1",
      taskName: "quick_install",
      parameter: { targetLink: "", newInstanceName: "empty", setupInfo: {} },
    });
    expect(urlDns.state.calls).toEqual([]);
    expect(quickInstall.state.calls).toHaveLength(2);
    expect(quickInstall.state.calls[1]?.targetLink).toBe("");
  });

  it("instance/stop_asynchronous：taskId 查询与实例 asynchronousTask 路径", async () => {
    let stops = 0;
    const task: CompletedTaskMock = {
      taskId: "t1",
      status: () => 0,
      toObject: () => ({ id: "t1" }),
      stop: () => {
        stops += 1;
        return Promise.resolve();
      },
    };
    completedTaskMock.state.tasks.set("t1", task);

    await invoke("instance/stop_asynchronous", { instanceUuid: "i1", parameter: { taskId: "t1" } });
    expect(stops).toBe(1);
    expect(last(socketMock.calls.response).data).toBe(true);

    // taskId 存在但查不到。
    await expect(
      invoke("instance/stop_asynchronous", { instanceUuid: "i1", parameter: { taskId: "missing" } })
    ).rejects.toThrow("Async Task ID: missing does not exist");

    // 非字符串 taskId 走实例路径；实例缺失。
    await invoke("instance/stop_asynchronous", { instanceUuid: "i1", parameter: { taskId: 123 } });
    expect(last(socketMock.calls.error).event).toBe("instance/stop_asynchronous");

    // 实例存在但 asynchronousTask 无 stop。
    const noStop = makeInstance({
      instanceUuid: "no-stop",
      asynchronousTask: {},
    });
    setInstances([noStop]);
    await invoke("instance/stop_asynchronous", { instanceUuid: "no-stop", parameter: {} });
    expect(last(socketMock.calls.error).event).toBe("instance/stop_asynchronous");

    // 正常异步任务停止（成功）。
    const stopCalls: unknown[] = [];
    const withTask = makeInstance({
      instanceUuid: "with-task",
      asynchronousTask: {
        stop: (value) => {
          stopCalls.push(value);
          return Promise.resolve();
        },
      },
    });
    setInstances([withTask]);
    await invoke("instance/stop_asynchronous", { instanceUuid: "with-task", parameter: {} });
    expect(stopCalls[0]).toBe(withTask);
    expect(last(socketMock.calls.response).data).toBe(true);

    // 异步任务 stop 拒绝：catch 分支不应产生未处理拒绝。
    const rejecting = makeInstance({
      instanceUuid: "reject-task",
      asynchronousTask: {
        stop: () => Promise.reject(new Error("stop failed")),
      },
    });
    setInstances([rejecting]);
    await invoke("instance/stop_asynchronous", { instanceUuid: "reject-task", parameter: {} });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(last(socketMock.calls.response).data).toBe(true);
  });

  it("instance/query_asynchronous：taskId 命中/未命中、按类型列表与 taskName 回退", async () => {
    const task: CompletedTaskMock = {
      taskId: "t2",
      status: () => 2,
      toObject: () => ({ detail: "x" }),
      stop: () => Promise.resolve(),
    };
    completedTaskMock.state.tasks.set("t2", task);
    completedTaskMock.state.tasksByType.set("quick_install", [task]);

    await invoke("instance/query_asynchronous", { parameter: { taskId: "t2" }, taskName: "quick_install" });
    expect(last(socketMock.calls.response).data).toEqual({
      taskId: "t2",
      status: 2,
      detail: { detail: "x" },
    });

    // taskId 查不到：不发包。
    const responseCount = socketMock.calls.response.length;
    await invoke("instance/query_asynchronous", { parameter: { taskId: "missing" }, taskName: "quick_install" });
    expect(socketMock.calls.response).toHaveLength(responseCount);

    // 无 taskId：按 taskName 回退到 quick_install 列表。
    await invoke("instance/query_asynchronous", { parameter: {}, taskName: "unknown-task" });
    expect(Array.isArray(last(socketMock.calls.response).data)).toBe(true);
    expect(last(socketMock.calls.response).data).toHaveLength(1);

    // taskName 缺省时 String(undefined ?? "") 走空串回退。
    await invoke("instance/query_asynchronous", { parameter: {} });
    expect(last(socketMock.calls.response).data).toHaveLength(1);
  });

  it("instance/process_config/list：实例缺失、文件可读性与异常", async () => {
    await invoke("instance/process_config/list", { instanceUuid: "missing", files: ["a.properties"] });
    expect(last(socketMock.calls.responseError).payload).toBe(DEFAULT_PAYLOAD);

    const fileManager: FileManagerLike = {
      check: (name) => name === "ok.properties",
      readEditableFile: () => Promise.resolve(""),
      writeEditableFile: () => Promise.resolve(),
    };
    windowsGetManager.state.fileManagers.set("i1", fileManager);
    setInstances([makeInstance({ instanceUuid: "i1" })]);

    await invoke("instance/process_config/list", {
      instanceUuid: "i1",
      files: ["ok.properties", "bad.properties"],
    });
    expect(last(socketMock.calls.response).data).toEqual([{ file: "ok.properties", check: true }]);

    // files 非法导致循环/读取异常，走 catch。
    await invoke("instance/process_config/list", { instanceUuid: "i1", files: undefined });
    expect(last(socketMock.calls.responseError)).toBeDefined();
  });

  it("instance/process_config/file：read/write、check 失败、实例缺失与写入失败", async () => {
    const fileManager: FileManagerLike = {
      check: (name) => name === "server.properties",
      readEditableFile: () => Promise.resolve(""),
      writeEditableFile: () => Promise.resolve(),
    };
    const instance = makeInstance({
      instanceUuid: "i1",
      absoluteCwdPath: () => "/fake/instance/cwd",
    });
    setInstances([instance]);

    // 读取路径。
    jsonYml.state.hasWrite = false;
    windowsGetManager.state.fileManagers.set("i1", fileManager);
    jsonYml.state.readResult = { key: "value" };
    await invoke("instance/process_config/file", {
      instanceUuid: "i1",
      fileName: "server.properties",
      type: "properties",
    });
    expect(jsonYml.state.descriptors).toHaveLength(1);
    expect(jsonYml.state.descriptors[0]?.descriptor).toMatchObject({
      fileName: "server.properties",
      path: path.normalize(path.join("/fake/instance/cwd", "server.properties")),
      type: "properties",
    });
    expect(last(socketMock.calls.response).data).toEqual({ key: "value" });

    // 写入路径。
    jsonYml.state.hasWrite = true;
    windowsGetManager.state.writableManagers.set("i1", fileManager);
    await invoke("instance/process_config/file", {
      instanceUuid: "i1",
      fileName: "server.properties",
      config: { key: "new" },
      type: "properties",
    });
    expect(jsonYml.state.writes).toEqual([{ key: "new" }]);
    expect(last(socketMock.calls.response).data).toBe(true);

    // 文件名校验失败。
    await invoke("instance/process_config/file", {
      instanceUuid: "i1",
      fileName: "bad.txt",
      type: "properties",
    });
    expect(last(socketMock.calls.responseError)).toBeDefined();

    // 实例缺失。
    await invoke("instance/process_config/file", {
      instanceUuid: "missing",
      fileName: "server.properties",
      type: "properties",
    });
    expect(last(socketMock.calls.responseError)).toBeDefined();

    // 可写文件管理器获取失败。
    jsonYml.state.hasWrite = true;
    windowsGetManager.state.writableError = new Error("writable manager failed");
    await invoke("instance/process_config/file", {
      instanceUuid: "i1",
      fileName: "server.properties",
      config: {},
      type: "properties",
    });
    expect(last(socketMock.calls.responseError)).toBeDefined();
  });

  it("instance/outputlog：有日志、无日志与读取异常", async () => {
    outputLog.state.logs.set("i1", "line1\nline2");
    await invoke("instance/outputlog", { instanceUuid: "i1" });
    expect(last(socketMock.calls.response).data).toBe("line1\nline2");

    await invoke("instance/outputlog", { instanceUuid: "missing" });
    expect(last(socketMock.calls.responseError)).toMatchObject({ options: { disablePrint: true } });

    outputLog.state.error = new Error("log store failed");
    await invoke("instance/outputlog", { instanceUuid: "i1" });
    expect(last(socketMock.calls.responseError)).toBeDefined();
  });

  it("instance/suspend：默认原因、指定原因、停止实例跳过 stop 与缺失报错", async () => {
    const actions: string[] = [];
    const running = makeInstance({
      instanceUuid: "running",
      config: { nickname: "Running" },
      status: () => 3,
      execPreset: (action) => {
        actions.push(action);
        return Promise.resolve();
      },
    });
    const stopped = makeInstance({
      instanceUuid: "stopped",
      config: { nickname: "Stopped" },
      status: () => 0,
      execPreset: (action) => {
        actions.push(action);
        return Promise.resolve();
      },
    });
    setInstances([running, stopped]);

    // 默认 suspendReason / suspendedBy，且状态非 STOP -> exec stop。
    await invoke("instance/suspend", { instanceUuid: "running" });
    expect(actions).toEqual(["stop"]);
    expect(running.config).toMatchObject({
      isSuspended: true,
      suspendedBy: "admin",
      suspendReason: "未提供原因",
    });
    expect(typeof running.config.suspendedAt).toBe("number");

    // 指定原因/操作人，且状态为 STOP -> 不 exec。
    await invoke("instance/suspend", {
      instanceUuid: "stopped",
      suspendReason: "manual",
      suspendedBy: "operator",
    });
    expect(actions).toEqual(["stop"]);
    expect(stopped.config).toMatchObject({
      isSuspended: true,
      suspendedBy: "operator",
      suspendReason: "manual",
    });

    await invoke("instance/suspend", { instanceUuid: "missing" });
    expect(last(socketMock.calls.error).data).toMatchObject({ instanceUuid: "missing" });
  });

  it("instance/unsuspend：成功与缺失报错", async () => {
    const parameters: unknown[] = [];
    const instance = makeInstance({
      instanceUuid: "i1",
      config: { nickname: "I1", isSuspended: true, suspendedAt: 123, suspendedBy: "x", suspendReason: "y" },
      parameters: (value) => {
        parameters.push(value);
      },
    });
    setInstances([instance]);

    await invoke("instance/unsuspend", { instanceUuid: "i1" });
    expect(parameters).toHaveLength(1);
    expect(instance.config).toMatchObject({
      isSuspended: false,
      suspendedAt: 0,
      suspendedBy: "",
      suspendReason: "",
    });
    expect(last(socketMock.calls.msg).event).toBe("instance/unsuspend");

    await invoke("instance/unsuspend", { instanceUuid: "missing" });
    expect(last(socketMock.calls.error).data).toMatchObject({ instanceUuid: "missing" });
  });

  it("instance/restart_protection/status 与 reset：成功/缺失/异常", async () => {
    const instance = makeInstance({
      instanceUuid: "i1",
      config: { nickname: "I1" },
      getRestartProtectionStatus: () => ({ restartCount: 2 }),
    });
    let resetCalls = 0;
    instance.resetRestartProtection = () => {
      resetCalls += 1;
    };
    setInstances([instance]);

    await invoke("instance/restart_protection/status", {
      instanceUuid: "i1",
      globalConfig: { maxRestart: 3 },
    });
    expect(last(socketMock.calls.msg).data).toEqual({ restartCount: 2 });

    await invoke("instance/restart_protection/reset", {
      instanceUuid: "i1",
      globalConfig: { maxRestart: 3 },
    });
    expect(resetCalls).toBe(1);

    await invoke("instance/restart_protection/status", { instanceUuid: "missing" });
    await invoke("instance/restart_protection/reset", { instanceUuid: "missing" });
    expect(socketMock.calls.error).toHaveLength(2);

    // 保护状态读取失败。
    instance.getRestartProtectionStatus = () => {
      throw new Error("status failed");
    };
    await invoke("instance/restart_protection/status", { instanceUuid: "i1" });
    expect(last(socketMock.calls.error).data).toMatchObject({ err: "status failed" });
  });
});
