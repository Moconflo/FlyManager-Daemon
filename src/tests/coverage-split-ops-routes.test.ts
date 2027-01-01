/**
 * 覆盖率补充测试：server/instances-control/instance-control-ops-routes。
 *
 * 注入假 routerApp 与可控 deps，覆盖 8 个运维/异步任务/输出日志/暂停/重启保护
 * 事件处理器的成功与异常分支，不启动 socket/docker/进程。
 */
import { describe, expect, it } from "vitest";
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

interface OpsInstance {
  config: Record<string, unknown>;
  status(): number;
  execPreset(action: string): Promise<unknown>;
  parameters(value: unknown): Promise<unknown>;
  absoluteCwdPath(): string;
  getRestartProtectionStatus(value?: unknown): unknown;
  resetRestartProtection(value?: unknown): unknown;
}
interface InstanceCalls {
  execPreset: string[];
  parameters: unknown[];
  restartStatus: unknown[];
  restartReset: unknown[];
}
interface FakeInstance extends OpsInstance {
  calls: InstanceCalls;
}
interface InstanceOptions {
  nickname?: string;
  status?: number;
  cwd?: string;
  execPresetError?: Error;
  parametersError?: Error;
  restartStatus?: unknown;
  restartStatusError?: Error;
  restartResetError?: Error;
}
function makeInstance(options: InstanceOptions = {}): FakeInstance {
  const calls: InstanceCalls = { execPreset: [], parameters: [], restartStatus: [], restartReset: [] };
  return {
    config: { nickname: options.nickname ?? "Nick" },
    calls,
    status: () => options.status ?? 0,
    async execPreset(action: string): Promise<unknown> {
      calls.execPreset.push(action);
      if (options.execPresetError) throw options.execPresetError;
      return "stopped";
    },
    async parameters(value: unknown): Promise<unknown> {
      calls.parameters.push(value);
      if (options.parametersError) throw options.parametersError;
      return true;
    },
    absoluteCwdPath: () => options.cwd ?? "/cwd",
    getRestartProtectionStatus(value?: unknown): unknown {
      calls.restartStatus.push(value);
      if (options.restartStatusError) throw options.restartStatusError;
      return options.restartStatus ?? { protected: false };
    },
    resetRestartProtection(value?: unknown): unknown {
      calls.restartReset.push(value);
      if (options.restartResetError) throw options.restartResetError;
      return undefined;
    },
  };
}

interface OpsTask {
  taskId: string;
  status(): unknown;
  toObject(): unknown;
}
function makeTask(taskId: string, status: unknown = "done", detail: unknown = { detail: taskId }): OpsTask {
  return { taskId, status: () => status, toObject: () => detail };
}

interface OpsHarnessState {
  instances: Map<string, FakeInstance>;
  tasksById: Map<string, OpsTask>;
  tasksByType: Map<string, OpsTask[]>;
  socket: {
    msg: Array<{ payload: unknown; event: string; data: unknown }>;
    error: Array<{ payload: unknown; event: string; data: unknown }>;
    response: Array<{ payload: unknown; data: unknown }>;
    responseError: Array<{ payload: unknown; err: unknown; options: unknown }>;
  };
  hasWritePayload: boolean;
  hasWritePayloadCalls: unknown[];
  checkFile: (file: string) => boolean;
  writableCheckFile: (file: string) => boolean;
  getFileManagerCalls: string[];
  getWritableFileManagerCalls: string[];
  writableManagerError: Error | undefined;
  processConfigs: Array<{ info: Record<string, unknown>; manager: unknown }>;
  writeCalls: unknown[];
  readCalls: number;
  writeError?: Error;
  readError?: Error;
  readResult: unknown;
  logReadResult: string | undefined;
  logReadError?: Error;
  logReadCalls: string[];
  logInfo: unknown[][];
  i18nCalls: string[];
}

interface OpsHarness {
  state: OpsHarnessState;
  invoke(event: string, payload: unknown, ack: Record<string, unknown>): Promise<void>;
}

interface RouterAppLike {
  on(event: string, listener: (payload: unknown, ack: Record<string, unknown>) => unknown): void;
}
type Listener = (payload: unknown, ack: Record<string, unknown>) => unknown;

function setup(): OpsHarness {
  const state: OpsHarnessState = {
    instances: new Map(),
    tasksById: new Map(),
    tasksByType: new Map(),
    socket: { msg: [], error: [], response: [], responseError: [] },
    hasWritePayload: false,
    hasWritePayloadCalls: [],
    checkFile: () => true,
    writableCheckFile: () => true,
    getFileManagerCalls: [],
    getWritableFileManagerCalls: [],
    writableManagerError: undefined,
    processConfigs: [],
    writeCalls: [],
    readCalls: 0,
    readResult: undefined,
    logReadResult: undefined,
    logReadCalls: [],
    logInfo: [],
    i18nCalls: [],
  };
  class ProcessConfigMock {
    info: Record<string, unknown>;
    manager: unknown;
    constructor(info: Record<string, unknown>, manager: unknown) {
      this.info = info;
      this.manager = manager;
      state.processConfigs.push({ info, manager });
    }
    async write(value: unknown): Promise<void> {
      state.writeCalls.push(value);
      if (state.writeError) throw state.writeError;
    }
    async read(): Promise<unknown> {
      state.readCalls += 1;
      if (state.readError) throw state.readError;
      return state.readResult;
    }
  }
  const deps = {
    socket: {
      response(payload: unknown, data: unknown): void {
        state.socket.response.push({ payload, data });
      },
      responseError(payload: unknown, err: unknown, options?: { disablePrint?: boolean }): void {
        state.socket.responseError.push({ payload, err, options });
      },
      msg(payload: unknown, event: string, data: unknown): void {
        state.socket.msg.push({ payload, event, data });
      },
      error(payload: unknown, event: string, data: unknown): void {
        state.socket.error.push({ payload, event, data });
      },
    },
    getInstance(instanceUuid: string): FakeInstance | undefined {
      return state.instances.get(instanceUuid);
    },
    quickInstallTaskType: "quick_install",
    taskCenter: {
      getTask(taskId: string): OpsTask | undefined {
        return state.tasksById.get(taskId);
      },
      getTasks(type: string): OpsTask[] {
        return state.tasksByType.get(type) ?? [];
      },
    },
    getFileManager(instanceUuid: string) {
      state.getFileManagerCalls.push(instanceUuid);
      return {
        check: (file: string) => state.checkFile(file),
      };
    },
    async getWritableFileManager(instanceUuid: string) {
      state.getWritableFileManagerCalls.push(instanceUuid);
      if (state.writableManagerError) throw state.writableManagerError;
      return {
        check: (file: string) => state.writableCheckFile(file),
      };
    },
    hasProcessConfigWritePayload(ack: unknown): boolean {
      state.hasWritePayloadCalls.push(ack);
      return state.hasWritePayload;
    },
    ProcessConfig: ProcessConfigMock,
    path: {
      normalize: (value: string) => path.posix.normalize(value),
      join: (...parts: string[]) => path.posix.join(...parts),
    },
    i18n: {
      $t(key: string): string {
        state.i18nCalls.push(key);
        return key;
      },
    },
    log: {
      info(...args: unknown[]): void {
        state.logInfo.push(args);
      },
    },
    getOutputLogStore() {
      return {
        async read(name: string): Promise<string | undefined> {
          state.logReadCalls.push(name);
          if (state.logReadError) throw state.logReadError;
          return state.logReadResult;
        },
      };
    },
    statusStop: 0,
  };
  const handlers = new Map<string, Listener[]>();
  const routerApp: RouterAppLike = {
    on(event: string, listener: Listener): void {
      const list = handlers.get(event);
      if (list) list.push(listener);
      else handlers.set(event, [listener]);
    },
  };
  api<{ register(app: RouterAppLike, deps: unknown): void }>(
    "server/instances-control/instance-control-ops-routes"
  ).register(routerApp, deps);

  async function invoke(event: string, payload: unknown, ack: Record<string, unknown>): Promise<void> {
    const listener = handlers.get(event)?.[0];
    if (!listener) throw new Error("missing route handler: " + event);
    await Promise.resolve(listener(payload, ack));
  }
  return { state, invoke };
}

describe("instance-control-ops-routes", () => {
  it("query_asynchronous 按 taskId 查询单个任务，否则列出任务类型", async () => {
    const { state, invoke } = setup();
    const one = makeTask("t1", "running", { progress: 1 });
    const two = makeTask("t2", "done", { progress: 2 });
    state.tasksById.set("t1", one);
    state.tasksByType.set("quick_install", [one, two]);

    await invoke("instance/query_asynchronous", { id: "p" }, { parameter: { taskId: "t1" } });
    expect(state.socket.response.at(-1)).toEqual({
      payload: { id: "p" },
      data: { taskId: "t1", status: "running", detail: { progress: 1 } },
    });

    // 找不到任务时不回包。
    const before = state.socket.response.length;
    await invoke("instance/query_asynchronous", { id: "p" }, { parameter: { taskId: "missing" } });
    expect(state.socket.response).toHaveLength(before);

    // 没有 taskId 时列出任务；taskName 命中 quick_install。
    await invoke("instance/query_asynchronous", { id: "list" }, { parameter: {}, taskName: "quick_install" });
    expect(state.socket.response.at(-1)).toEqual({
      payload: { id: "list" },
      data: [
        { taskId: "t1", status: "running", detail: { progress: 1 } },
        { taskId: "t2", status: "done", detail: { progress: 2 } },
      ],
    });

    // 未知 taskName 回退到 quick_install 任务类型。
    await invoke("instance/query_asynchronous", { id: "fallback" }, { parameter: {}, taskName: "unknown" });
    expect((state.socket.response.at(-1)!.data as unknown[]).length).toBe(2);
  });

  it("process_config/list 校验实例存在并按文件可读性过滤", async () => {
    const { state, invoke } = setup();
    state.instances.set("i1", makeInstance({ nickname: "I1" }));
    state.checkFile = (file) => file.endsWith(".properties");

    await invoke(
      "instance/process_config/list",
      { id: "p" },
      { instanceUuid: "i1", files: ["server.properties", "bad.txt"] }
    );
    expect(state.getFileManagerCalls).toEqual(["i1"]);
    expect(state.socket.response.at(-1)).toEqual({
      payload: { id: "p" },
      data: [{ file: "server.properties", check: true }],
    });

    await invoke("instance/process_config/list", { id: "missing" }, { instanceUuid: "missing", files: ["a"] });
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe("TXT_CODE_3bfb9e04");
    expect(state.getFileManagerCalls).toEqual(["i1"]);
  });

  it("process_config/file 读取/写入路径切换，并处理权限与错误", async () => {
    const { state, invoke } = setup();
    state.instances.set("i1", makeInstance({ nickname: "I1" }));
    const ack = {
      instanceUuid: "i1",
      fileName: "server.properties",
      type: "properties",
      config: { level: "info" },
    };

    // 读取路径：getFileManager + read。
    state.hasWritePayload = false;
    state.readResult = { level: "warn" };
    await invoke("instance/process_config/file", { id: "read" }, ack);
    expect(state.getFileManagerCalls).toEqual(["i1"]);
    expect(state.getWritableFileManagerCalls).toEqual([]);
    expect(state.processConfigs.at(-1)!.info).toEqual({
      fileName: "server.properties",
      redirect: "server.properties",
      path: "/cwd/server.properties",
      type: "properties",
      info: null,
      fromLink: null,
    });
    expect(state.readCalls).toBe(1);
    expect(state.socket.response.at(-1)).toEqual({ payload: { id: "read" }, data: { level: "warn" } });

    // 写入路径：getWritableFileManager + write。
    state.hasWritePayload = true;
    await invoke("instance/process_config/file", { id: "write" }, ack);
    expect(state.getWritableFileManagerCalls).toEqual(["i1"]);
    expect(state.writeCalls).toEqual([{ level: "info" }]);
    expect(state.socket.response.at(-1)).toEqual({ payload: { id: "write" }, data: true });

    // 文件不可访问：拒绝并返回错误。
    state.hasWritePayload = false;
    state.checkFile = () => false;
    await expect(invoke("instance/process_config/file", { id: "denied" }, ack)).resolves.toBeUndefined();
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe("TXT_CODE_Instance_router.accessFileErr");

    // 实例不存在。
    await invoke("instance/process_config/file", { id: "missing" }, { ...ack, instanceUuid: "missing" });
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe("TXT_CODE_3bfb9e04");

    // 可写管理器获取失败。
    state.hasWritePayload = true;
    state.writableManagerError = new Error("manager failed");
    await invoke("instance/process_config/file", { id: "manager-fail" }, ack);
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe("manager failed");

    // 写入失败。
    state.writableManagerError = undefined;
    state.writeError = new Error("write failed");
    await invoke("instance/process_config/file", { id: "write-fail" }, ack);
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe("write failed");

    // 读取失败。
    state.hasWritePayload = false;
    state.checkFile = () => true;
    state.readError = new Error("read failed");
    await invoke("instance/process_config/file", { id: "read-fail" }, ack);
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe("read failed");
  });

  it("outputlog 返回日志内容，缺失/读取失败走 error 回包", async () => {
    const { state, invoke } = setup();
    state.logReadResult = "line-1\nline-2";
    await invoke("instance/outputlog", { id: "ok" }, { instanceUuid: "i1" });
    expect(state.logReadCalls).toEqual(["i1"]);
    expect(state.socket.response.at(-1)).toEqual({ payload: { id: "ok" }, data: "line-1\nline-2" });

    state.logReadResult = undefined;
    await invoke("instance/outputlog", { id: "missing" }, { instanceUuid: "i1" });
    expect(state.socket.responseError.at(-1)).toMatchObject({
      payload: { id: "missing" },
      options: { disablePrint: true },
    });
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe(
      "TXT_CODE_Instance_router.terminalLogNotExist"
    );

    state.logReadError = new Error("log read failed");
    await invoke("instance/outputlog", { id: "fail" }, { instanceUuid: "i1" });
    expect(state.socket.responseError.at(-1)).toMatchObject({ payload: { id: "fail" }, options: undefined });
    expect((state.socket.responseError.at(-1)!.err as Error).message).toBe("log read failed");
  });

  it("suspend 停止非停止态实例、写入暂停字段并记录日志，异常走 error 回包", async () => {
    const { state, invoke } = setup();
    const running = makeInstance({ nickname: "Running", status: 3 });
    state.instances.set("running", running);
    await invoke(
      "instance/suspend",
      { id: "p" },
      {
        instanceUuid: "running",
        suspendReason: "maintenance",
        suspendedBy: "ops",
      }
    );
    expect(running.calls.execPreset).toEqual(["stop"]);
    expect(running.calls.parameters).toHaveLength(1);
    expect(running.config.isSuspended).toBe(true);
    expect(running.config.suspendedBy).toBe("ops");
    expect(running.config.suspendReason).toBe("maintenance");
    expect(typeof running.config.suspendedAt).toBe("number");
    expect(String(state.logInfo.at(-1)![0])).toContain("has been suspended by ops. Reason: maintenance");
    expect(state.socket.msg.at(-1)).toEqual({
      payload: { id: "p" },
      event: "instance/suspend",
      data: { instanceUuid: "running", message: "实例已成功暂停" },
    });

    // 已停止实例不执行 stop，原因/操作者使用默认值。
    const stopped = makeInstance({ nickname: "Stopped", status: 0 });
    state.instances.set("stopped", stopped);
    await invoke("instance/suspend", { id: "p2" }, { instanceUuid: "stopped" });
    expect(stopped.calls.execPreset).toEqual([]);
    expect(stopped.config.suspendReason).toBe("未提供原因");
    expect(stopped.config.suspendedBy).toBe("admin");

    await invoke("instance/suspend", { id: "missing" }, { instanceUuid: "missing" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "missing" },
      event: "instance/suspend",
      data: { instanceUuid: "missing", err: "TXT_CODE_3bfb9e04" },
    });

    const failing = makeInstance({ nickname: "Failing", status: 3, execPresetError: new Error("stop failed") });
    state.instances.set("failing", failing);
    await invoke("instance/suspend", { id: "fail" }, { instanceUuid: "failing" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "fail" },
      event: "instance/suspend",
      data: { instanceUuid: "failing", err: "stop failed" },
    });
    expect(failing.calls.parameters).toHaveLength(0);
  });

  it("unsuspend 恢复实例字段，异常走 error 回包", async () => {
    const { state, invoke } = setup();
    const instance = makeInstance({ nickname: "Paused" });
    instance.config.isSuspended = true;
    instance.config.suspendedAt = 123;
    instance.config.suspendedBy = "ops";
    instance.config.suspendReason = "maintenance";
    state.instances.set("i1", instance);
    await invoke("instance/unsuspend", { id: "p" }, { instanceUuid: "i1" });
    expect(instance.config.isSuspended).toBe(false);
    expect(instance.config.suspendedAt).toBe(0);
    expect(instance.config.suspendedBy).toBe("");
    expect(instance.config.suspendReason).toBe("");
    expect(instance.calls.parameters).toHaveLength(1);
    expect(state.socket.msg.at(-1)).toEqual({
      payload: { id: "p" },
      event: "instance/unsuspend",
      data: { instanceUuid: "i1", message: "实例已恢复，可以正常启动" },
    });

    await invoke("instance/unsuspend", { id: "missing" }, { instanceUuid: "missing" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "missing" },
      event: "instance/unsuspend",
      data: { instanceUuid: "missing", err: "TXT_CODE_3bfb9e04" },
    });

    const failing = makeInstance({ nickname: "Fail", parametersError: new Error("save failed") });
    state.instances.set("fail", failing);
    await invoke("instance/unsuspend", { id: "fail" }, { instanceUuid: "fail" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "fail" },
      event: "instance/unsuspend",
      data: { instanceUuid: "fail", err: "save failed" },
    });
  });

  it("restart_protection/status 转发 globalConfig 并处理缺失/异常", async () => {
    const { state, invoke } = setup();
    const instance = makeInstance({ restartStatus: { protected: true } });
    state.instances.set("i1", instance);
    await invoke("instance/restart_protection/status", { id: "p" }, { instanceUuid: "i1", globalConfig: { a: 1 } });
    expect(instance.calls.restartStatus).toEqual([{ a: 1 }]);
    expect(state.socket.msg.at(-1)).toEqual({
      payload: { id: "p" },
      event: "instance/restart_protection/status",
      data: { protected: true },
    });

    await invoke("instance/restart_protection/status", { id: "missing" }, { instanceUuid: "missing" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "missing" },
      event: "instance/restart_protection/status",
      data: { instanceUuid: "missing", err: "TXT_CODE_3bfb9e04" },
    });

    const failing = makeInstance({ restartStatusError: new Error("status failed") });
    state.instances.set("fail", failing);
    await invoke("instance/restart_protection/status", { id: "fail" }, { instanceUuid: "fail" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "fail" },
      event: "instance/restart_protection/status",
      data: { instanceUuid: "fail", err: "status failed" },
    });
  });

  it("restart_protection/reset 转发 globalConfig 并处理缺失/异常", async () => {
    const { state, invoke } = setup();
    const instance = makeInstance();
    state.instances.set("i1", instance);
    await invoke("instance/restart_protection/reset", { id: "p" }, { instanceUuid: "i1", globalConfig: { b: 2 } });
    expect(instance.calls.restartReset).toEqual([{ b: 2 }]);
    expect(String(state.logInfo.at(-1)![0])).toContain("restart protection has been reset by admin");
    expect(state.socket.msg.at(-1)).toEqual({
      payload: { id: "p" },
      event: "instance/restart_protection/reset",
      data: { instanceUuid: "i1", message: "重启保护已重置，自动重启功能已恢复" },
    });

    await invoke("instance/restart_protection/reset", { id: "missing" }, { instanceUuid: "missing" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "missing" },
      event: "instance/restart_protection/reset",
      data: { instanceUuid: "missing", err: "TXT_CODE_3bfb9e04" },
    });

    const failing = makeInstance({ restartResetError: new Error("reset failed") });
    state.instances.set("fail", failing);
    await invoke("instance/restart_protection/reset", { id: "fail" }, { instanceUuid: "fail" });
    expect(state.socket.error.at(-1)).toMatchObject({
      payload: { id: "fail" },
      event: "instance/restart_protection/reset",
      data: { instanceUuid: "fail", err: "reset failed" },
    });
  });
});
