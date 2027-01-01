/**
 * 覆盖率补充测试：instances/lifecycle/instance-tasks 的实例注册、清理、
 * 转发、退出与自动启动分支。使用公开 API 与轻量替身实例，不访问私有字段。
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

interface TaskEventTask {
  autoStart: boolean;
  autoRestart: boolean;
  autoRestartMaxTimes: number;
  ignore: boolean;
  [key: string]: unknown;
}

interface TaskConfig {
  nickname: string;
  processType: string;
  eventTask: TaskEventTask;
  docker: Record<string, unknown>;
  [key: string]: unknown;
}

interface TaskInstanceLike {
  instanceUuid: string;
  config: TaskConfig;
  watchers: Map<string, unknown>;
  startTimestamp: number;
  status(value?: number): number;
  execPreset(action: string, value?: unknown): Promise<unknown>;
  detachProcess(reason?: string): Promise<void> | void;
  ignoreEventTaskOnce(): void;
  destroy(): Promise<void> | void;
  absoluteCwdPath(): string;
  on(event: string, listener: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): boolean;
}

interface TaskSocket {
  id: string;
  connected: boolean;
  events: Array<{ event: string; data: unknown }>;
  emit(event: string, data: unknown): void;
}

interface InstanceTasksApi {
  GLOBAL_INSTANCE: string;
  GLOBAL_INSTANCE_UUID: string;
  LOG_DIR: string;
  instances: Map<string, TaskInstanceLike>;
  instanceDataDir: string;
  on(event: string, listener: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): boolean;
  getInstanceDataDir(): string;
  autoStart(value?: Set<string>): Promise<void>;
  loadInstances(): void;
  createInstance(value: unknown, flag?: boolean, id?: string): TaskInstanceLike;
  addInstance(emitter: TaskInstanceLike): void;
  removeInstance(uuid: string, flag: boolean): Promise<{ committed: boolean; cleanupWarnings: string[] }>;
  forward(socket: unknown, uuid: unknown): void;
  stopForward(uuid: string, socket: { id: string }): void;
  stopAllForwards(socket: { id: string }): void;
  forEachForward(uuid: unknown, callback: (socket: unknown) => void): void;
  getInstance(uuid: string): TaskInstanceLike | undefined;
  getQueryMapWrapper(): unknown;
  exists(uuid: string): boolean;
  exitInstance(
    ctx: TaskInstanceLike,
    force?: boolean | { force?: boolean; preserveDocker?: boolean; reason?: string }
  ): Promise<void>;
  exit(force?: boolean | { force?: boolean; preserveDocker?: boolean }): Promise<void>;
  getInstances(): TaskInstanceLike[];
  isGlobalInstance(instance: TaskInstanceLike): boolean;
}

interface InstanceTasksModule {
  createInstanceTasks(globalConfiguration?: unknown): InstanceTasksApi;
}

interface GlobalConfigFactoryModule {
  createGlobalConfiguration(): { config: { defaultInstancePath?: string }; store(): void; load(): void };
}

interface FakeInstanceOptions {
  nickname?: string;
  processType?: string;
  autoStart?: boolean;
  status?: number;
  cwd?: string;
}

class FakeTaskInstance implements TaskInstanceLike {
  instanceUuid: string;
  config: TaskConfig;
  watchers = new Map<string, unknown>();
  startTimestamp = 0;
  execCalls: string[] = [];
  execImpl: (action: string, value?: unknown) => Promise<unknown> = () => Promise.resolve();
  detachReasons: string[] = [];
  destroyCalls = 0;
  destroyError: unknown;
  ignoreCalls = 0;
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  private currentStatus: number;
  private readonly cwd: string;

  constructor(uuid: string, options: FakeInstanceOptions = {}) {
    this.instanceUuid = uuid;
    this.currentStatus = options.status ?? 0;
    this.cwd = options.cwd ?? "/srv/inst";
    this.config = {
      nickname: options.nickname ?? uuid,
      processType: options.processType ?? "general",
      eventTask: {
        autoStart: options.autoStart ?? false,
        autoRestart: false,
        autoRestartMaxTimes: -1,
        ignore: false,
      },
      docker: { image: "", containerName: "" },
    };
  }

  on(event: string, listener: (...args: unknown[]) => void): void {
    const existing = this.listeners.get(event) ?? [];
    existing.push(listener);
    this.listeners.set(event, existing);
  }

  emit(event: string, ...args: unknown[]): boolean {
    const listeners = this.listeners.get(event) ?? [];
    for (const listener of listeners) {
      listener(...args);
    }
    return listeners.length > 0;
  }

  status(value?: number): number {
    if (value !== undefined) {
      this.currentStatus = value;
    }
    return this.currentStatus;
  }

  execPreset(action: string, value?: unknown): Promise<unknown> {
    this.execCalls.push(action);
    return this.execImpl(action, value);
  }

  detachProcess(reason?: string): Promise<void> {
    this.detachReasons.push(reason ?? "");
    return Promise.resolve();
  }

  ignoreEventTaskOnce(): void {
    this.ignoreCalls += 1;
    this.config.eventTask.ignore = true;
  }

  destroy(): void {
    this.destroyCalls += 1;
    if (this.destroyError !== undefined) {
      throw this.destroyError;
    }
  }

  absoluteCwdPath(): string {
    return this.cwd;
  }
}

let req: (spec: string) => unknown;
let tasks: InstanceTasksApi;
let tempRoot = "";
let originalCwd = "";
let originalMasterKeyEnv: string | undefined;

beforeAll(() => {
  originalCwd = process.cwd();
  originalMasterKeyEnv = process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "fly-daemon-cb3-tasks-"));
  process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = path.join(tempRoot, "pqc-master.key");
  process.chdir(tempRoot);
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
  req = runtime.createIsolatedTestLoader();
  const globalConfig = req("platform/global-config") as GlobalConfigFactoryModule;
  tasks = (req("instances/lifecycle/instance-tasks") as InstanceTasksModule).createInstanceTasks(
    globalConfig.createGlobalConfiguration()
  );
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

function addFake(uuid: string, options: FakeInstanceOptions = {}): FakeTaskInstance {
  const instance = new FakeTaskInstance(uuid, options);
  tasks.addInstance(instance);
  return instance;
}

function makeSocket(id: string): TaskSocket {
  return {
    id,
    connected: true,
    events: [],
    emit(event: string, data: unknown): void {
      this.events.push({ event, data });
    },
  };
}

describe("覆盖率补充：instance-tasks registration", () => {
  it("addInstance 注册、事件转发与重复/空 uuid 校验", () => {
    const dataEvents: unknown[][] = [];
    const exitEvents: unknown[][] = [];
    const openEvents: unknown[][] = [];
    const failureEvents: unknown[][] = [];
    tasks.on("data", (...args: unknown[]) => dataEvents.push(args));
    tasks.on("exit", (...args: unknown[]) => exitEvents.push(args));
    tasks.on("open", (...args: unknown[]) => openEvents.push(args));
    tasks.on("failure", (...args: unknown[]) => failureEvents.push(args));

    const instance = addFake("i1", { nickname: "one" });
    expect(tasks.exists("i1")).toBe(true);
    expect(tasks.getInstance("i1")).toBe(instance);
    expect(tasks.getInstance("missing")).toBeUndefined();
    expect(tasks.exists("missing")).toBe(false);
    expect(tasks.getQueryMapWrapper()).toBeTruthy();
    expect(tasks.isGlobalInstance(instance)).toBe(false);

    instance.emit("data", "chunk", 2);
    instance.emit("exit", 1);
    instance.emit("open", "ready");
    instance.emit("failure", "bad");
    expect(dataEvents[0]).toEqual(["i1", "chunk", 2]);
    expect(exitEvents[0]).toEqual([{ instanceUuid: "i1", instanceName: "one" }, 1]);
    expect(openEvents[0]).toEqual([{ instanceUuid: "i1", instanceName: "one" }, "ready"]);
    expect(failureEvents[0]).toEqual([{ instanceUuid: "i1", instanceName: "one" }, "bad"]);

    const global = new FakeTaskInstance(tasks.GLOBAL_INSTANCE_UUID, { nickname: "global" });
    tasks.addInstance(global);
    expect(tasks.isGlobalInstance(global)).toBe(true);
    expect(tasks.getInstances()).toEqual([instance]);

    expect(() => tasks.addInstance(new FakeTaskInstance("i1"))).toThrow("already exists");
    let duplicateError: unknown;
    try {
      tasks.addInstance(new FakeTaskInstance("i1"));
    } catch (err) {
      duplicateError = err;
    }
    const appErrorModule = req("shared/app-error") as { errorCodeOf(value: unknown): string | undefined };
    expect(appErrorModule.errorCodeOf(duplicateError)).toBe("INSTANCE_ALREADY_EXISTS");
    const missing = new FakeTaskInstance("missing-uuid");
    Reflect.set(missing, "instanceUuid", undefined);
    expect(() => tasks.addInstance(missing)).toThrow();
    let emptyUuidError: unknown;
    try {
      tasks.addInstance(missing);
    } catch (err) {
      emptyUuidError = err;
    }
    expect(appErrorModule.errorCodeOf(emptyUuidError)).toBe("INSTANCE_UUID_EMPTY");
  });

  it("getInstances 过滤全局实例并按 nickname 排序", () => {
    addFake("sort-c", { nickname: "c" });
    addFake("sort-b", { nickname: "b" });
    addFake("sort-a", { nickname: "a" });
    addFake("sort-a2", { nickname: "a" });
    addFake(tasks.GLOBAL_INSTANCE_UUID, { nickname: "global" });
    const names = tasks.getInstances().map((item) => item.config.nickname);
    expect(names).toEqual(["a", "a", "b", "c"]);
  });

  it("getInstances 在 nickname 相等时返回 0", () => {
    addFake("equal-1", { nickname: "same" });
    addFake("equal-2", { nickname: "same" });
    expect(tasks.getInstances()).toHaveLength(2);
  });

  it("getInstances 在 nickname 缺失时回退空串", () => {
    const missing = addFake("missing-nickname", { nickname: "placeholder" });
    Reflect.set(missing.config, "nickname", undefined);
    addFake("named", { nickname: "a" });
    expect(tasks.getInstances()).toHaveLength(2);
  });

  it("defaultInstancePath 配置时采用自定义数据目录", () => {
    const globalConfigModule = req("platform/global-config") as GlobalConfigFactoryModule;
    const target = path.join(tempRoot, "custom-instance-data");
    const customConfig = globalConfigModule.createGlobalConfiguration();
    customConfig.config.defaultInstancePath = target;
    customConfig.store();
    const req2 = runtime.createIsolatedTestLoader();
    const tasks2 = (req2("instances/lifecycle/instance-tasks") as InstanceTasksModule).createInstanceTasks(
      customConfig
    );
    expect(tasks2.getInstanceDataDir()).toBe(path.normalize(target));
    expect(fs.existsSync(target)).toBe(true);
    customConfig.config.defaultInstancePath = "";
    customConfig.store();
  });

  it("构造函数创建实例数据目录并可读取", () => {
    expect(tasks.GLOBAL_INSTANCE).toBe("__MCSM_GLOBAL_INSTANCE__");
    expect(tasks.GLOBAL_INSTANCE_UUID).toBe("global0001");
    expect(typeof tasks.LOG_DIR).toBe("string");
    expect(tasks.getInstanceDataDir()).toBe(tasks.instanceDataDir);
    expect(fs.existsSync(tasks.getInstanceDataDir())).toBe(true);
  });
});

describe("覆盖率补充：instance-tasks createInstance", () => {
  it("合并配置、补齐 cwd 并创建目录", () => {
    const cwd = path.join(tempRoot, "created-a");
    const instance = tasks.createInstance(
      {
        nickname: "created-a",
        cwd,
        stopCommand: undefined,
        category: null,
        tag: ["alpha"],
        startCommand: "run",
        basePort: "20000",
        docker: { image: "custom-image" },
      },
      true,
      "created-a"
    );
    expect(tasks.exists("created-a")).toBe(true);
    expect(instance.config.nickname).toBe("created-a");
    expect(instance.config.cwd).toBe(cwd);
    expect(instance.config.docker.image).toBe("custom-image");
    expect(instance.config.tag).toEqual(["alpha"]);
    expect(fs.existsSync(cwd)).toBe(true);
  });

  it("override 为 undefined 时使用默认配置并生成实例 id", () => {
    const instance = tasks.createInstance(undefined, false);
    expect(instance.instanceUuid.length).toBeGreaterThan(0);
    expect(instance.config.cwd).toContain("InstanceData");
    expect(tasks.exists(instance.instanceUuid)).toBe(true);
  });

  it("override 为数组/非对象时覆盖分支", () => {
    const arrayOverride = Object.assign([], {
      type: "universal",
      processType: "general",
      nickname: "created-array",
      cwd: path.join(tempRoot, "created-array"),
    });
    const arrayInstance = tasks.createInstance(arrayOverride, false, "created-array");
    expect(tasks.exists("created-array")).toBe(true);
    expect(arrayInstance.config.cwd).toContain("created-array");
    expect(() => tasks.createInstance("not-an-object", false)).toThrow();
    expect(() => tasks.createInstance(null, false)).toThrow();
  });

  it("当前值非对象或数组时的合并分支", () => {
    const cwd = path.join(tempRoot, "created-merge");
    const instance = tasks.createInstance(
      {
        nickname: { nested: true },
        tag: { nested: true },
        cwd,
      },
      false,
      "created-merge"
    );
    expect(tasks.exists("created-merge")).toBe(true);
    expect(typeof instance.config.nickname).toBe("string");
    expect(typeof instance.config.tag).toBe("object");
  });

  it("docker 实例创建目录与默认容器名", () => {
    const cwd = path.join(tempRoot, "created-docker");
    const instance = tasks.createInstance(
      {
        processType: "docker",
        cwd,
        docker: { containerName: "" },
      },
      true,
      "created-docker"
    );
    expect(fs.existsSync(cwd)).toBe(true);
    expect(instance.config.processType).toBe("docker");
    expect(String(instance.config.docker.containerName ?? "")).not.toBe("");
  });
});

describe("覆盖率补充：instance-tasks removeInstance", () => {
  it("未找到或实例运行中时拒绝删除", async () => {
    await expect(tasks.removeInstance("missing", false)).rejects.toThrow();
    const running = addFake("remove-running", { status: 3 });
    await expect(tasks.removeInstance("remove-running", false)).rejects.toThrow();
    expect(tasks.exists("remove-running")).toBe(true);
    expect(running.destroyCalls).toBe(0);
  });

  it("停止实例删除成功并发出 remove 事件", async () => {
    const instance = addFake("remove-ok", { status: 0 });
    const removed: unknown[] = [];
    tasks.on("remove", (...args: unknown[]) => removed.push(args[0]));
    const result = await tasks.removeInstance("remove-ok", false);
    expect(result).toEqual({ committed: true, cleanupWarnings: [] });
    expect(tasks.exists("remove-ok")).toBe(false);
    expect(removed).toEqual(["remove-ok"]);
    expect(instance.destroyCalls).toBe(1);
  });

  it("清理阶段抛错被收集为 warning 且继续删除", async () => {
    const instance = addFake("remove-fail", { status: 0 });
    instance.destroyError = new Error("destroy exploded");
    const result = await tasks.removeInstance("remove-fail", false);
    expect(result.committed).toBe(true);
    expect(result.cleanupWarnings.join("|")).toContain("runtime: destroy exploded");
    expect(tasks.exists("remove-fail")).toBe(false);
  });

  it("清理抛出的非 Error 值使用回退文本", async () => {
    const plain = addFake("remove-plain", { status: 0 });
    plain.destroyError = "plain failure";
    const plainResult = await tasks.removeInstance("remove-plain", false);
    expect(plainResult.cleanupWarnings.join("|")).toContain("runtime: plain failure");

    const empty = addFake("remove-empty", { status: 0 });
    empty.destroyError = null;
    const emptyResult = await tasks.removeInstance("remove-empty", false);
    expect(emptyResult.cleanupWarnings.join("|")).toContain("runtime: unknown cleanup error");
  });

  it("flag=true 时移除实例文件目录", async () => {
    const directory = path.join(tempRoot, "remove-directory");
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "file.txt"), "x");
    addFake("remove-files", { status: 0, cwd: directory });
    const result = await tasks.removeInstance("remove-files", true);
    expect(result.committed).toBe(true);
    expect(fs.existsSync(directory)).toBe(false);
  });
});

describe("覆盖率补充：instance-tasks forwarding", () => {
  it("forward / forEachForward / stopForward / stopAllForwards", () => {
    const first = addFake("forward-1");
    const second = addFake("forward-2");
    const socket = makeSocket("socket-1");
    tasks.forward("forward-1", socket);
    tasks.forward("forward-1", socket);
    tasks.forward("forward-2", socket);

    const seen: unknown[] = [];
    tasks.forEachForward("forward-1", (value) => seen.push(value));
    expect(seen).toEqual([socket]);

    first.watchers.set("socket-1", {});
    second.watchers.set("socket-1", {});
    tasks.stopForward("forward-1", socket);
    expect(first.watchers.has("socket-1")).toBe(false);
    expect(() => tasks.stopForward("missing-instance", socket)).not.toThrow();

    tasks.stopAllForwards(socket);
    expect(second.watchers.has("socket-1")).toBe(false);

    const empty: unknown[] = [];
    tasks.forEachForward("missing-instance", (value) => empty.push(value));
    expect(empty).toEqual([]);
  });
});

describe("覆盖率补充：instance-tasks exitInstance", () => {
  it("按 force/status 选择 kill、stop 或不做处理", async () => {
    const running = addFake("exit-running", { status: 3 });
    await tasks.exitInstance(running);
    expect(running.execCalls).toEqual(["kill"]);

    const stopping = addFake("exit-stopping", { status: 2 });
    await tasks.exitInstance(stopping, false);
    expect(stopping.execCalls).toEqual(["stop"]);

    const busy = addFake("exit-busy", { status: -1 });
    await tasks.exitInstance(busy, false);
    expect(busy.execCalls).toEqual(["kill"]);

    const idle = addFake("exit-idle", { status: 0 });
    await tasks.exitInstance(idle);
    expect(idle.execCalls).toEqual([]);

    const objectForce = addFake("exit-object-force", { status: 2 });
    await tasks.exitInstance(objectForce, { force: false });
    expect(objectForce.execCalls).toEqual(["stop"]);

    const global = new FakeTaskInstance(tasks.GLOBAL_INSTANCE_UUID, { status: 3 });
    await tasks.exitInstance(global, false);
    expect(global.execCalls).toEqual(["stop"]);
  });

  it("preserveDocker 分离容器、使用默认原因并跳过普通实例", async () => {
    const docker = addFake("exit-docker", { status: 3, processType: "docker" });
    docker.startTimestamp = 123;
    await tasks.exitInstance(docker, { preserveDocker: true, reason: "maintenance" });
    expect(docker.detachReasons).toEqual(["maintenance"]);
    expect(docker.ignoreCalls).toBe(1);
    expect(docker.status()).toBe(0);
    expect(docker.startTimestamp).toBe(0);
    expect(docker.config.eventTask.ignore).toBe(false);
    expect(docker.execCalls).toEqual([]);

    const dockerDefault = addFake("exit-docker-default", { status: 3, processType: "docker" });
    await tasks.exitInstance(dockerDefault, { preserveDocker: true });
    expect(dockerDefault.detachReasons).toEqual(["daemon shutdown"]);

    const general = addFake("exit-general", { status: 3, processType: "general" });
    await tasks.exitInstance(general, { preserveDocker: true });
    expect(general.detachReasons).toEqual([]);
    expect(general.execCalls).toEqual(["kill"]);
  });
});

describe("覆盖率补充：instance-tasks exit", () => {
  it("exit 等待非停止实例归零并跳过已停止实例", async () => {
    const running = addFake("exit-loop", { status: 2 });
    running.execImpl = (action: string) => {
      if (action === "stop" || action === "kill") {
        running.status(0);
      }
      return Promise.resolve();
    };
    addFake("exit-already-stopped", { status: 0 });
    const promise = tasks.exit();
    await vi.advanceTimersByTimeAsync(1000);
    await promise;
    expect(running.execCalls).toEqual(["stop"]);
  });

  it("exit 支持布尔 force 参数", async () => {
    const running = addFake("exit-force", { status: 2 });
    running.execImpl = (action: string) => {
      if (action === "stop" || action === "kill") {
        running.status(0);
      }
      return Promise.resolve();
    };
    const promise = tasks.exit(true);
    await vi.advanceTimersByTimeAsync(1000);
    await promise;
    expect(running.execCalls).toEqual(["kill"]);
  });

  it("exit 支持对象 force 参数", async () => {
    const running = addFake("exit-object-force", { status: 2 });
    running.execImpl = (action: string) => {
      if (action === "stop" || action === "kill") {
        running.status(0);
      }
      return Promise.resolve();
    };
    const promise = tasks.exit({ force: true });
    await vi.advanceTimersByTimeAsync(1000);
    await promise;
    expect(running.execCalls).toEqual(["kill"]);
  });

  it("exit 超过十次仍未停止时重复触发并最终结束", async () => {
    const running = addFake("exit-long", { status: 2 });
    running.execImpl = () => Promise.resolve();
    const promise = tasks.exit();
    await vi.advanceTimersByTimeAsync(11_000);
    expect(running.execCalls.length).toBeGreaterThan(1);
    expect(running.execCalls).toContain("kill");
    running.status(0);
    await vi.advanceTimersByTimeAsync(1000);
    await promise;
  });
});

describe("覆盖率补充：instance-tasks autoStart", () => {
  it("autoStart 默认参数等待后跳过未启用实例", async () => {
    const off = addFake("autostart-off", { autoStart: false, status: 0 });
    const promise = tasks.autoStart();
    await vi.advanceTimersByTimeAsync(6000);
    await promise;
    expect(off.execCalls).toEqual([]);
  });

  it("autoStart 跳过 docker/运行中实例并处理启动成功与失败", async () => {
    const docker = addFake("autostart-docker", { processType: "docker", autoStart: true, status: 0 });
    const started = addFake("autostart-start", { autoStart: true, status: 0 });
    const failed = addFake("autostart-fail", { autoStart: true, status: 0 });
    failed.execImpl = () => Promise.reject(new Error("start failed"));
    const running = addFake("autostart-running", { autoStart: true, status: 3 });
    const off = addFake("autostart-disabled", { autoStart: false, status: 0 });
    const promise = tasks.autoStart(new Set(["autostart-docker"]));
    await vi.advanceTimersByTimeAsync(30_000);
    await promise;
    expect(docker.execCalls).toEqual([]);
    expect(started.execCalls).toEqual(["start"]);
    expect(failed.execCalls).toEqual(["start"]);
    expect(running.execCalls).toEqual([]);
    expect(off.execCalls).toEqual([]);
  });
});
