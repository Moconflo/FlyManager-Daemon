/**
 * 覆盖率补充测试：scheduling/schedule-manager。
 *
 * 目标模块从真实 dist/ts 加载（符号链接），依赖替换为可控 mock；覆盖任务校验、
 * 注册/恢复、定时回调、动作执行器、计数与删除。使用内存存储与可控 scheduler，
 * 不等待真实定时器（间隔任务创建后立即删除）。
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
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
const targetSpec = "scheduling/schedule-manager";

const MOCKS: Record<string, string> = {
  // 这些依赖按原生 ESM 形状 mock：测试加载器直接读取模块的 default 导出；
  // 生产模块通过 `.default` 取用 API 的依赖，在 mock 导出对象上同样提供 `.default`。
  "platform/subsystem-new": String.raw`
const state = {
  listKeys: [],
  configs: new Map(),
  stores: [],
  deletes: [],
  failStore: false,
  storeErrors: new Map()
};
const api = {
  state,
  list() { return state.listKeys.slice(); },
  load(_collection, _ctor, key) { return state.configs.get(key); },
  store(collection, key, value) {
    state.stores.push({ collection, key, value });
    if (state.failStore) throw new Error("store failed");
    if (state.storeErrors.has(key)) throw state.storeErrors.get(key);
  },
  delete(collection, key) {
    state.deletes.push({ collection, key });
  }
};
api.default = api;
export default api;
`,
  "instances/lifecycle/instance-base": String.raw`
export default {
  STATUS_STOP: 0,
  STATUS_RUNNING: 3
};
`,
  "platform/i18next-translate": String.raw`
const calls = [];
export default {
  calls,
  $t(key, options) {
    calls.push({ key, options });
    return key;
  }
};
`,
  "shared/sleep": String.raw`
const state = { calls: [] };
export default {
  state,
  async sleep(ms) { state.calls.push(ms); }
};
`,
  "platform/log4js-max-log": String.raw`
const calls = { info: [], warn: [], error: [] };
const api = {
  calls,
  info() { calls.info.push(Array.prototype.slice.call(arguments)); },
  warn() { calls.warn.push(Array.prototype.slice.call(arguments)); },
  error() { calls.error.push(Array.prototype.slice.call(arguments)); }
};
api.default = api;
export default api;
`,
  "files/manager/file-manager": String.raw`
const api = {
  checkFileName(value) {
    return typeof value === "string" && value.indexOf("/") < 0 && value.indexOf("\\") < 0;
  }
};
api.default = api;
export default api;
`,
  "instances/lifecycle/instance-tasks": String.raw`
const state = { instances: new Map(), hooks: [] };
const api = {
  state,
  getInstance(uuid) { return state.instances.get(uuid); },
  registerInstanceCleanupHook(hook) { state.hooks.push(hook); }
};
api.default = api;
export default api;
`,
  "platform/summarize-for-log": String.raw`
const state = { calls: [] };
export default {
  state,
  summarizeScheduleTaskForLog(task) {
    state.calls.push(task);
    return { name: task && task.name, actionCount: task && task.actions ? task.actions.length : 0 };
  }
};
`,
};

const STORAGE_RESTORE_MOCK = String.raw`
const state = {
  listKeys: ["legacy", "plain", "payloadonly", "bad", "storefail", "storeundef"],
  configs: new Map(),
  stores: [],
  deletes: [],
  failStore: false,
  storeErrors: new Map([
    ["storefail", "store failed"],
    ["storeundef", null]
  ])
};
state.configs.set("legacy", {
  instanceUuid: "i1", name: "legacy", time: "* * * * *", type: 3, count: 1,
  actions: [], action: "start", payload: "x"
});
state.configs.set("plain", {
  instanceUuid: "i1", name: "plain", time: "* * * * *", type: 3, count: 1,
  actions: [{ type: "start", payload: "" }]
});
state.configs.set("payloadonly", {
  instanceUuid: "i1", name: "payloadonly", time: "* * * * *", type: 3, count: 1,
  actions: [{ type: "start", payload: "" }], action: "start", payload: ""
});
state.configs.set("bad", {
  instanceUuid: "", name: "bad", time: "* * * * *", type: 3, count: 1,
  actions: []
});
state.configs.set("storefail", {
  instanceUuid: "i1", name: "storefail", time: "* * * * *", type: 3, count: 1,
  actions: [], action: "start", payload: "x"
});
state.configs.set("storeundef", {
  instanceUuid: "i1", name: "storeundef", time: "* * * * *", type: 3, count: 1,
  actions: [], action: "start", payload: "x"
});
const api = {
  state,
  list() { return state.listKeys.slice(); },
  load(_collection, _ctor, key) { return state.configs.get(key); },
  store(collection, key, value) {
    state.stores.push({ collection, key, value });
    if (state.storeErrors.has(key)) throw state.storeErrors.get(key);
  },
  delete(collection, key) {
    state.deletes.push({ collection, key });
  }
};
api.default = api;
export default api;
`;

function createHarnessRoot(storageOverride?: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "c2-branch-5-sc-"));
  fs.cpSync(realDist, root, { recursive: true });
  for (const [spec, source] of Object.entries(MOCKS)) {
    const file = path.join(root, ...spec.split("/")) + ".js";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source, "utf8");
  }
  if (storageOverride !== undefined) {
    const file = path.join(root, ..."platform/subsystem-new".split("/")) + ".js";
    fs.writeFileSync(file, storageOverride, "utf8");
  }
  const link = path.join(root, ...targetSpec.split("/")) + ".js";
  fs.rmSync(link);
  fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", link);
  return root;
}

const mainRoot = createHarnessRoot();
const mainReq = runtime.createIsolatedTestLoader({ entry: targetSpec }, mainRoot);
function mainApi<T>(spec: string): T {
  return mainReq(spec) as T;
}

const restoreRoot = createHarnessRoot(STORAGE_RESTORE_MOCK);
const restoreReq = runtime.createIsolatedTestLoader({ entry: targetSpec }, restoreRoot);
function restoreApi<T>(spec: string): T {
  return restoreReq(spec) as T;
}

interface RunnerInstance {
  status(): number;
  execPreset(action: string, payload?: unknown): Promise<unknown>;
  config: Record<string, unknown> | undefined;
}
interface TestInstance extends RunnerInstance {
  execCalls: Array<{ action: string; payload: unknown }>;
}
interface ScheduleAction {
  type: string;
  payload: string;
}
interface ScheduleConfigLike {
  instanceUuid: string;
  name: string;
  count: number;
  time: string;
  action: string | undefined;
  payload: string | undefined;
  actions: ScheduleAction[];
  type: number;
}
interface ScheduleTaskEntryLike {
  config: ScheduleConfigLike;
  job: { cancel(): void };
  running: boolean;
}
interface ScheduleManagerLike {
  taskMap: Map<string, ScheduleTaskEntryLike[]>;
  normalizeTask(input: unknown): ScheduleConfigLike;
  scheduledTaskCount(): number;
  registerScheduleJob(input: unknown, persist?: boolean): void;
  runScheduledTask(instanceUuid: string, entry: ScheduleTaskEntryLike): Promise<void>;
  listScheduleJob(instanceUuid: string): ScheduleConfigLike[];
  action(config: ScheduleConfigLike): Promise<void>;
  deleteInstanceAllTask(instanceUuid: string): void;
  deleteScheduleTask(instanceUuid: string, name: string): void;
  deleteTask(instanceUuid: string, name: string): void;
  checkTask(instanceUuid: string, name: string): boolean;
  updateTaskConfig(instanceUuid: string, name: string, config: ScheduleConfigLike): void;
}
interface ScheduleManagerModule {
  createScheduleManager(instanceTasks?: unknown): ScheduleManagerLike;
  ScheduleActionTypeEnum: {
    Delay: string;
    Command: string;
    Stop: string;
    Start: string;
    Restart: string;
    Kill: string;
  };
  ScheduleTypeEnum: { Interval: number; Cycle: number; Specify: number };
  MAX_SCHEDULED_TASKS: number;
  MAX_SCHEDULE_INTERVAL_SECONDS: number;
  MAX_SCHEDULE_DELAY_MS: number;
  SCHEDULE_ACTION_RUNNERS: Record<string, (instance: RunnerInstance, payload: string) => Promise<void>>;
  runScheduleActionSequence(actions: ScheduleAction[], instance: RunnerInstance): Promise<void>;
}
interface NodeScheduleJob {
  rule: string;
  callback: () => void;
  cancelled: boolean;
  cancel(): void;
}
interface NodeScheduleState {
  jobs: NodeScheduleJob[];
  cancelCalls: string[];
  returnNull: boolean;
  lastCallback: (() => void) | undefined;
  invokeImmediately: boolean;
}
interface StorageState {
  listKeys: string[];
  configs: Map<string, Record<string, unknown>>;
  stores: Array<{ collection: string; key: string; value: unknown }>;
  deletes: Array<{ collection: string; key: string }>;
  failStore: boolean;
  storeErrors: Map<string, unknown>;
}
interface LoggerMock {
  calls: { info: unknown[][]; warn: unknown[][]; error: unknown[][] };
}
interface SleepMock {
  state: { calls: number[] };
}
interface InstanceTasksMock {
  state: { instances: Map<string, TestInstance> };
  getInstance(uuid: string): TestInstance | undefined;
}
interface SummarizeMock {
  state: { calls: unknown[] };
}
interface StorageMock {
  state: StorageState;
}

interface NodeScheduleModuleLike {
  scheduleJob(rule: string, callback: () => void): NodeScheduleJob | null;
}

function createNodeScheduleState(): NodeScheduleState {
  return {
    jobs: [],
    cancelCalls: [],
    returnNull: false,
    lastCallback: undefined,
    invokeImmediately: false,
  };
}

const nodeScheduleModule = requireCjs("node-schedule") as NodeScheduleModuleLike;
const originalScheduleJob = nodeScheduleModule.scheduleJob;
const nodeScheduleState = createNodeScheduleState();
const restoreNodeScheduleState = createNodeScheduleState();

function installFakeScheduleJob(state: NodeScheduleState): void {
  nodeScheduleModule.scheduleJob = (rule, callback) => {
    state.lastCallback = callback;
    if (state.invokeImmediately) callback();
    if (state.returnNull) return null;
    const job: NodeScheduleJob = {
      rule,
      callback,
      cancelled: false,
      cancel() {
        this.cancelled = true;
        state.cancelCalls.push(rule);
      },
    };
    state.jobs.push(job);
    return job;
  };
}

const instanceTasks = mainApi<InstanceTasksMock>("instances/lifecycle/instance-tasks");
const scheduleModule = mainApi<ScheduleManagerModule>(targetSpec);
const manager = scheduleModule.createScheduleManager(instanceTasks);
const storage = mainApi<StorageMock>("platform/subsystem-new");
const logger = mainApi<LoggerMock>("platform/log4js-max-log");
const sleep = mainApi<SleepMock>("shared/sleep");
const summarize = mainApi<SummarizeMock>("platform/summarize-for-log");
const nodeSchedule = { state: nodeScheduleState };

installFakeScheduleJob(restoreNodeScheduleState);
const restoreModule = restoreApi<ScheduleManagerModule>(targetSpec);
// 单例改为显式工厂后，需要实例化才会执行构造恢复（原实现在模块加载时构造）。
restoreModule.createScheduleManager(instanceTasks);
const restoreStorage = restoreApi<StorageMock>("platform/subsystem-new");
const restoreLogger = restoreApi<LoggerMock>("platform/log4js-max-log");
const restoreNodeSchedule = { state: restoreNodeScheduleState };

installFakeScheduleJob(nodeScheduleState);

type ActionRunner = (instance: RunnerInstance, payload: string) => Promise<void>;
function requireRunner(name: string): ActionRunner {
  const runner = scheduleModule.SCHEDULE_ACTION_RUNNERS[name];
  if (!runner) throw new Error("missing action runner: " + name);
  return runner;
}
const originalKillRunner = requireRunner("kill");
const originalStartRunner = requireRunner("start");

function makeInstance(
  status: number,
  execImpl?: (action: string, payload?: unknown) => Promise<unknown>,
  config: Record<string, unknown> | undefined = {}
): TestInstance {
  const execCalls: Array<{ action: string; payload: unknown }> = [];
  return {
    status: () => status,
    execPreset: (action, payload) => {
      execCalls.push({ action, payload });
      return execImpl ? execImpl(action, payload) : Promise.resolve();
    },
    config,
    execCalls,
  };
}

function validInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    instanceUuid: "i1",
    name: "job",
    time: "* * * * *",
    type: 3,
    count: "",
    actions: [{ type: "kill", payload: "" }],
    ...overrides,
  };
}

function cleanupManager(): void {
  for (const entries of manager.taskMap.values()) {
    for (const entry of entries) {
      try {
        entry.job.cancel();
      } catch {
        // 忽略清理阶段的取消错误。
      }
    }
  }
  manager.taskMap.clear();
}

function resetMainMocks(): void {
  nodeSchedule.state.jobs = [];
  nodeSchedule.state.cancelCalls = [];
  nodeSchedule.state.returnNull = false;
  nodeSchedule.state.lastCallback = undefined;
  nodeSchedule.state.invokeImmediately = false;
  storage.state.listKeys = [];
  storage.state.configs = new Map();
  storage.state.stores = [];
  storage.state.deletes = [];
  storage.state.failStore = false;
  storage.state.storeErrors = new Map();
  logger.calls.info.length = 0;
  logger.calls.warn.length = 0;
  logger.calls.error.length = 0;
  sleep.state.calls.length = 0;
  instanceTasks.state.instances = new Map();
  summarize.state.calls.length = 0;
  scheduleModule.SCHEDULE_ACTION_RUNNERS.kill = originalKillRunner;
  scheduleModule.SCHEDULE_ACTION_RUNNERS.start = originalStartRunner;
}

function entryOf(instanceUuid: string, name: string): ScheduleTaskEntryLike {
  const entry = (manager.taskMap.get(instanceUuid) ?? []).find((item) => item.config.name === name);
  if (!entry) throw new Error("scheduled entry not found: " + instanceUuid + "/" + name);
  return entry;
}

function flush(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

beforeEach(() => {
  resetMainMocks();
});

afterEach(() => {
  cleanupManager();
  scheduleModule.SCHEDULE_ACTION_RUNNERS.kill = originalKillRunner;
  scheduleModule.SCHEDULE_ACTION_RUNNERS.start = originalStartRunner;
});

afterAll(() => {
  cleanupManager();
  nodeScheduleModule.scheduleJob = originalScheduleJob;
  fs.rmSync(mainRoot, { recursive: true, force: true });
  fs.rmSync(restoreRoot, { recursive: true, force: true });
});

describe("覆盖率补充：ScheduleManager (mocked dependencies)", () => {
  it("normalizeTask：对象/字段/类型/数量/动作校验与合法归一化", () => {
    const invalid: unknown[] = [null, undefined, 0, "x", 5];
    for (const value of invalid) {
      expect(() => manager.normalizeTask(value)).toThrow("Invalid scheduled task");
    }
    const badInputs: Array<[Record<string, unknown>, string]> = [
      [{ instanceUuid: "" }, "Invalid scheduled task instance UUID"],
      [{ instanceUuid: "x".repeat(129) }, "Invalid scheduled task instance UUID"],
      [{ name: "" }, "TXT_CODE_system_instance_control.illegalName"],
      [{ name: "bad/name" }, "TXT_CODE_system_instance_control.illegalName"],
      [{ time: "" }, "Invalid scheduled task time"],
      [{ time: "x".repeat(257) }, "Invalid scheduled task time"],
      [{ type: 99 }, "Invalid scheduled task type"],
      [{ type: 1.5 }, "Invalid scheduled task type"],
      [{ count: 0 }, "Invalid scheduled task count"],
      [{ count: -2 }, "Invalid scheduled task count"],
      [{ count: "abc" }, "Invalid scheduled task count"],
      [{ count: 1.5 }, "Invalid scheduled task count"],
      [{ actions: undefined }, "TXT_CODE_3e107108"],
      [{ actions: [{ type: "nope", payload: "" }] }, "Invalid scheduled task action"],
      [{ actions: [null] }, "Invalid scheduled task action"],
      [{ actions: [{ type: "kill", payload: "x".repeat(4097) }] }, "Scheduled task action payload is too large"],
    ];
    for (const [override, message] of badInputs) {
      expect(() => manager.normalizeTask(validInput(override))).toThrow(message);
    }

    const longActions = Array.from({ length: 11 }, () => ({ type: "kill", payload: "" }));
    expect(() => manager.normalizeTask(validInput({ actions: longActions }))).toThrow("TXT_CODE_3e107108");

    const normalized = manager.normalizeTask(
      validInput({
        count: -1,
        actions: [
          { type: " start ", payload: "" },
          { type: "kill", payload: "payload" },
        ],
      })
    );
    expect(normalized).toMatchObject({
      instanceUuid: "i1",
      name: "job",
      time: "* * * * *",
      type: 3,
      count: -1,
      action: undefined,
      payload: undefined,
    });
    expect(normalized.actions).toEqual([
      { type: "start", payload: "" },
      { type: "kill", payload: "payload" },
    ]);
  });

  it("registerScheduleJob：持久化、重复任务、实例任务上限", () => {
    expect(manager.registerScheduleJob(validInput({ name: "p1" }))).toBeUndefined();
    expect(storage.state.stores).toHaveLength(1);
    expect(storage.state.stores[0]?.key).toBe("i1_p1");
    expect(logger.calls.info.length).toBeGreaterThan(0);
    expect(manager.listScheduleJob("i1").map((item) => item.name)).toContain("p1");

    // 重复 name。
    expect(() => manager.registerScheduleJob(validInput({ name: "p1" }), false)).toThrow(
      "TXT_CODE_system_instance_control.existRepeatTask"
    );

    // persist=false：不写存储、不打 info 日志。
    const storeCount = storage.state.stores.length;
    const infoCount = logger.calls.info.length;
    manager.registerScheduleJob(validInput({ name: "p2" }), false);
    expect(storage.state.stores).toHaveLength(storeCount);
    expect(logger.calls.info).toHaveLength(infoCount);

    // 同一实例最多 8 个任务。
    for (let index = 0; index < 8; index += 1) {
      manager.registerScheduleJob(validInput({ instanceUuid: "limit-instance", name: "t" + index, count: 1 }), false);
    }
    expect(() =>
      manager.registerScheduleJob(validInput({ instanceUuid: "limit-instance", name: "t8", count: 1 }), false)
    ).toThrow("TXT_CODE_system_instance_control.execLimit");
    expect(manager.scheduledTaskCount()).toBeGreaterThanOrEqual(8);
  });

  it("registerScheduleJob：interval 校验、cron 校验与 job 创建失败", () => {
    const badIntervals = ["abc", "2", "31536001"];
    for (const time of badIntervals) {
      expect(() =>
        manager.registerScheduleJob(validInput({ type: 1, time, name: "interval-bad-" + time }), false)
      ).toThrow("TXT_CODE_ec96e2bf");
    }
    manager.registerScheduleJob(validInput({ type: 1, time: "3", name: "interval-ok" }), false);
    expect(manager.listScheduleJob("i1").map((item) => item.name)).toContain("interval-ok");
    manager.deleteScheduleTask("i1", "interval-ok");

    expect(() => manager.registerScheduleJob(validInput({ time: "99 * * * * *", name: "cron-bad" }), false)).toThrow(
      "TXT_CODE_6b77cd52"
    );
    manager.registerScheduleJob(validInput({ time: "5 * * * * *", name: "cron-ok" }), false);
    manager.registerScheduleJob(validInput({ time: "* * * * *", name: "cron-five" }), false);

    nodeSchedule.state.returnNull = true;
    expect(() => manager.registerScheduleJob(validInput({ time: "* * * * *", name: "cron-null" }), false)).toThrow(
      "TXT_CODE_system_instance_control.crateTaskErr"
    );
  });

  it("registerScheduleJob：存储失败时取消已创建 job", () => {
    storage.state.failStore = true;
    expect(() => manager.registerScheduleJob(validInput({ name: "store-fail" }))).toThrow("store failed");
    expect(nodeSchedule.state.cancelCalls.length).toBe(1);
  });

  it("定时回调：entry 尚未赋值、重入保护与正常运行", async () => {
    const instance = makeInstance(0);
    instanceTasks.state.instances.set("i1", instance);

    // scheduleJob 在注册过程中同步回调：此时 entry 尚未赋值。
    nodeSchedule.state.invokeImmediately = true;
    manager.registerScheduleJob(validInput({ name: "immediate" }), false);
    expect(instance.execCalls).toHaveLength(0);
    nodeSchedule.state.invokeImmediately = false;
    manager.deleteScheduleTask("i1", "immediate");

    // 正常回调：entry && !running；连续两次触发同一回调，第二次被 running 拦截。
    manager.registerScheduleJob(validInput({ name: "handler", count: -1 }), false);
    const callback = nodeSchedule.state.lastCallback;
    if (!callback) throw new Error("scheduleJob callback not captured");
    const runningEntry = entryOf("i1", "handler");
    callback();
    expect(runningEntry.running).toBe(true);
    callback();
    await flush();
    expect(instance.execCalls).toHaveLength(1);
    expect(runningEntry.running).toBe(false);
  });

  it("runScheduledTask：running 早退与任务计数 -1/1/2", async () => {
    const instance = makeInstance(0);
    instanceTasks.state.instances.set("i1", instance);

    manager.registerScheduleJob(validInput({ name: "running", count: 2 }), false);
    const runningEntry = entryOf("i1", "running");
    runningEntry.running = true;
    await manager.runScheduledTask("i1", runningEntry);
    expect(instance.execCalls).toHaveLength(0);
    runningEntry.running = false;

    manager.registerScheduleJob(validInput({ name: "infinite", count: -1 }), false);
    await manager.runScheduledTask("i1", entryOf("i1", "infinite"));
    expect(manager.listScheduleJob("i1").map((item) => item.name)).toContain("infinite");

    manager.registerScheduleJob(validInput({ name: "once", count: 1 }), false);
    await manager.runScheduledTask("i1", entryOf("i1", "once"));
    expect(manager.listScheduleJob("i1").map((item) => item.name)).not.toContain("once");

    manager.registerScheduleJob(validInput({ name: "twice", count: 2 }), false);
    await manager.runScheduledTask("i1", entryOf("i1", "twice"));
    expect(manager.listScheduleJob("i1").find((item) => item.name === "twice")?.count).toBe(1);
    expect(storage.state.stores.some((item) => item.key === "i1_twice")).toBe(true);
  });

  it("runScheduledTask：entries 缺失或 entry 不在列表中时不更新计数", async () => {
    const instance = makeInstance(0);
    instanceTasks.state.instances.set("i1", instance);

    manager.registerScheduleJob(validInput({ name: "gone", count: 2 }), false);
    const goneEntry = entryOf("i1", "gone");
    manager.deleteScheduleTask("i1", "gone");
    await manager.runScheduledTask("i1", goneEntry);
    expect(manager.listScheduleJob("i1")).toEqual([]);

    manager.registerScheduleJob(validInput({ name: "removed", count: 2 }), false);
    manager.registerScheduleJob(validInput({ name: "remaining", count: 2 }), false);
    const removedEntry = entryOf("i1", "removed");
    manager.deleteScheduleTask("i1", "removed");
    await manager.runScheduledTask("i1", removedEntry);
    const remainingEntry = entryOf("i1", "remaining");
    expect(remainingEntry.config.count).toBe(2);
  });

  it("runScheduledTask：动作异常时记录 warn（Error / 字符串 / null）", async () => {
    const instance = makeInstance(0);
    instanceTasks.state.instances.set("i1", instance);

    scheduleModule.SCHEDULE_ACTION_RUNNERS.kill = async () => {
      throw new Error("boom");
    };
    manager.registerScheduleJob(validInput({ name: "err-message", count: 2 }), false);
    const beforeWarn = logger.calls.warn.length;
    await manager.runScheduledTask("i1", entryOf("i1", "err-message"));
    expect(logger.calls.warn.length).toBeGreaterThan(beforeWarn);

    scheduleModule.SCHEDULE_ACTION_RUNNERS.kill = async () => {
      throw "raw failure";
    };
    manager.registerScheduleJob(validInput({ name: "err-string", count: 2 }), false);
    await manager.runScheduledTask("i1", entryOf("i1", "err-string"));

    scheduleModule.SCHEDULE_ACTION_RUNNERS.kill = async () => {
      throw null;
    };
    manager.registerScheduleJob(validInput({ name: "err-null", count: 2 }), false);
    await manager.runScheduledTask("i1", entryOf("i1", "err-null"));
    expect(logger.calls.warn.length).toBeGreaterThanOrEqual(beforeWarn + 3);
  });

  it("action：实例缺失/无 config 时删除任务，存在时执行动作序列", async () => {
    // 实例缺失。
    const missingConfig = manager.normalizeTask(validInput({ instanceUuid: "missing", name: "missing" }));
    await manager.action(missingConfig);
    expect(storage.state.deletes.some((item) => item.key === "missing_missing")).toBe(true);

    // 实例存在但 config 为空。
    const noConfigInstance = makeInstance(0);
    noConfigInstance.config = undefined;
    instanceTasks.state.instances.set("noconfig", noConfigInstance);
    const noConfig = manager.normalizeTask(validInput({ instanceUuid: "noconfig", name: "noconfig" }));
    await manager.action(noConfig);
    expect(storage.state.deletes.some((item) => item.key === "noconfig_noconfig")).toBe(true);

    // 实例存在且 config 非空。
    const withConfig = makeInstance(0);
    instanceTasks.state.instances.set("i1", withConfig);
    const config = manager.normalizeTask(validInput({ name: "action-ok" }));
    await manager.action(config);
    expect(withConfig.execCalls).toEqual([{ action: "kill", payload: undefined }]);
  });

  it("runScheduleActionSequence 与 SCHEDULE_ACTION_RUNNERS 各分支", async () => {
    const runners = scheduleModule.SCHEDULE_ACTION_RUNNERS;

    // delay：合法/非法。
    const delayInstance = makeInstance(0);
    await runners.delay?.(delayInstance, "5");
    expect(sleep.state.calls).toContain(5);
    await expect(runners.delay?.(delayInstance, "abc")).rejects.toThrow("Invalid scheduled task delay");
    await expect(runners.delay?.(delayInstance, "-1")).rejects.toThrow("Invalid scheduled task delay");
    await expect(runners.delay?.(delayInstance, "86400001")).rejects.toThrow("Invalid scheduled task delay");

    // start：仅 STOP 执行。
    const stopInstance = makeInstance(0);
    await runners.start?.(stopInstance, "");
    expect(stopInstance.execCalls).toEqual([{ action: "start", payload: undefined }]);
    const runningInstance = makeInstance(3);
    await runners.start?.(runningInstance, "");
    expect(runningInstance.execCalls).toHaveLength(0);

    // stop：仅 RUNNING 执行。
    await runners.stop?.(stopInstance, "");
    expect(stopInstance.execCalls).toHaveLength(1);
    const runningStop = makeInstance(3);
    await runners.stop?.(runningStop, "");
    expect(runningStop.execCalls).toEqual([{ action: "stop", payload: undefined }]);

    // restart：RUNNING 与 STOP 执行，其它状态跳过。
    const restartRunning = makeInstance(3);
    await runners.restart?.(restartRunning, "");
    expect(restartRunning.execCalls).toHaveLength(1);
    const restartStopped = makeInstance(0);
    await runners.restart?.(restartStopped, "");
    expect(restartStopped.execCalls).toHaveLength(1);
    const restartOther = makeInstance(2);
    await runners.restart?.(restartOther, "");
    expect(restartOther.execCalls).toHaveLength(0);

    // command：仅 RUNNING 执行，payload 透传。
    const commandRunning = makeInstance(3);
    await runners.command?.(commandRunning, "say hi");
    expect(commandRunning.execCalls).toEqual([{ action: "command", payload: "say hi" }]);
    const commandStopped = makeInstance(0);
    await runners.command?.(commandStopped, "say hi");
    expect(commandStopped.execCalls).toHaveLength(0);

    // kill：总是执行。
    const killInstance = makeInstance(2);
    await runners.kill?.(killInstance, "");
    expect(killInstance.execCalls).toEqual([{ action: "kill", payload: undefined }]);

    // 序列：已知动作 + 未知动作（未知动作 sleep 100）。
    sleep.state.calls.length = 0;
    await scheduleModule.runScheduleActionSequence(
      [
        { type: "kill", payload: "" },
        { type: "unknown", payload: "" },
      ],
      killInstance
    );
    expect(sleep.state.calls).toContain(100);
  });

  it("查询/更新/删除：列表、check、update、deleteTask 与 deleteInstanceAllTask", () => {
    expect(manager.listScheduleJob("missing")).toEqual([]);
    expect(manager.checkTask("missing", "x")).toBe(true);

    manager.registerScheduleJob(validInput({ name: "one" }), false);
    manager.registerScheduleJob(validInput({ name: "two" }), false);
    expect(manager.listScheduleJob("i1").map((item) => item.name)).toEqual(["one", "two"]);
    expect(manager.checkTask("i1", "one")).toBe(false);
    expect(manager.checkTask("i1", "three")).toBe(true);

    const updated = manager.normalizeTask(validInput({ name: "one", count: 5 }));
    manager.updateTaskConfig("i1", "one", updated);
    expect(manager.listScheduleJob("i1").find((item) => item.name === "one")?.count).toBe(5);
    expect(storage.state.stores.some((item) => item.key === "i1_one")).toBe(true);

    // 不匹配的更新不改变任务。
    manager.updateTaskConfig("i1", "not-found", manager.normalizeTask(validInput({ name: "not-found" })));
    expect(manager.listScheduleJob("i1").find((item) => item.name === "one")?.count).toBe(5);

    // 删除一个：另一个保留。
    manager.deleteTask("i1", "one");
    expect(manager.listScheduleJob("i1").map((item) => item.name)).toEqual(["two"]);
    expect(storage.state.deletes.some((item) => item.key === "i1_one")).toBe(true);

    // 删除最后一个：taskMap 删除该实例。
    manager.deleteScheduleTask("i1", "two");
    expect(manager.taskMap.has("i1")).toBe(false);

    // deleteTask 在实例没有记录时仍会写 storage.delete。
    manager.deleteTask("no-such-instance", "x");
    expect(storage.state.deletes.some((item) => item.key === "no-such-instance_x")).toBe(true);

    // deleteInstanceAllTask 删除该实例所有任务。
    manager.registerScheduleJob(validInput({ instanceUuid: "all", name: "a" }), false);
    manager.registerScheduleJob(validInput({ instanceUuid: "all", name: "b" }), false);
    manager.deleteInstanceAllTask("all");
    expect(manager.listScheduleJob("all")).toEqual([]);
    expect(storage.state.deletes.filter((item) => item.key.startsWith("all_")).length).toBe(2);
  });

  it("构造恢复：迁移旧 action/payload、跳过 payload 为空、注册失败与字符串错误", () => {
    expect(restoreStorage.state.stores.map((item) => item.key)).toEqual(["legacy", "storefail", "storeundef"]);
    expect(restoreStorage.state.stores[0]?.key).toBe("legacy");
    expect(restoreNodeSchedule.state.jobs).toHaveLength(3);
    expect(restoreLogger.calls.warn).toHaveLength(3);
    expect(restoreModule.SCHEDULE_ACTION_RUNNERS.kill).toBeTypeOf("function");
  });
});
