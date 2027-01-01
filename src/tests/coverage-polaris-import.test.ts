/**
 * 覆盖率补充：server/files-api/polaris-prepare-publish。
 *
 * 通过独立 modulesRoot 替换管理员能力、文件管理器、实例任务、路径锁与 socket 回包，
 * 文件系统使用临时目录，覆盖 prepare/publish/directory/write/verify 全部分支。
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

interface PolarisRequest {
  [key: string]: unknown;
}
interface SocketResponseState {
  responses: Array<{ payload: unknown; data: unknown }>;
  errors: Array<{ payload: unknown; err: unknown }>;
}
interface SecurityState {
  calls: Array<{ request: unknown; key: string }>;
  error: unknown;
}
interface InstanceTasksState {
  instance: PolarisInstanceLike | undefined;
  lookups: string[];
}
interface InstanceLike {
  instanceUuid: string;
  statusValue: number;
  cwd: string;
  config: { polarisReviewHold?: boolean };
  status(): number;
  absoluteCwdPath(): string;
}
type PolarisInstanceLike = InstanceLike;
interface LockState {
  instances: number;
  calls: Array<{ instanceUuid: string; targetPath: string }>;
  beforeAction: (() => void) | undefined;
}
interface PolarisFileHandle {
  stat(): Promise<{ size: number }>;
  truncate(length: number): Promise<unknown>;
  write(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesWritten: number }>;
  sync(): Promise<void>;
  close(): Promise<unknown>;
  read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
  createReadStream(options?: { autoClose?: boolean }): Readable;
}
interface PolarisFileManagerLike {
  mkdir(target: string): Promise<unknown>;
  move(source: string, destination: string): Promise<unknown>;
  toAbsolutePath(target: string): string;
  openFileForWrite(target: string, truncate?: boolean): Promise<{ handle: PolarisFileHandle }>;
  openFileForRead(target: string): Promise<{ handle: PolarisFileHandle }>;
}
interface ManagerState {
  root: string;
  manager: PolarisFileManagerLike | null;
  getManagerCalls: string[];
  error: unknown;
  mkdirCalls: string[];
  moveCalls: Array<[string, string]>;
  openWriteCalls: Array<{ target: string; truncate: boolean | undefined }>;
  openReadCalls: string[];
}
interface PolarisModule {
  register(
    routerApp: {
      on(event: string, handler: (payload: unknown, request: PolarisRequest) => unknown): void;
    },
    services?: {
      pathLocks?: {
        withFilePathLock(instanceUuid: string, targetPath: string, action: () => Promise<unknown>): Promise<unknown>;
      };
      instanceTasks?: unknown;
      globalConfiguration?: unknown;
    }
  ): void;
}
interface PolarisHarness {
  moduleRoot: string;
  localRequire: (spec: string) => unknown;
  mod: PolarisModule;
  socketState: SocketResponseState;
  securityState: SecurityState;
  managerState: ManagerState;
  instanceTasksState: InstanceTasksState;
  instanceTasks: unknown;
  lockState: LockState;
  createManager: () => PolarisFileManagerLike;
  handler: (payload: unknown, request: PolarisRequest) => Promise<void>;
}

const roots: string[] = [];

const managerMockSource = String.raw`
import * as fsp from "node:fs/promises";
import * as nodePath from "node:path";
const state = {
  root: "",
  manager: null,
  getManagerCalls: [],
  error: undefined,
  mkdirCalls: [],
  moveCalls: [],
  openWriteCalls: [],
  openReadCalls: []
};
function createManager() {
  return {
    mkdir: async function (target) {
      state.mkdirCalls.push(target);
      await fsp.mkdir(nodePath.join(state.root, target), { recursive: true });
    },
    move: async function (source, destination) {
      state.moveCalls.push([source, destination]);
      await fsp.rename(nodePath.join(state.root, source), nodePath.join(state.root, destination));
    },
    toAbsolutePath: function (target) {
      return nodePath.join(state.root, target);
    },
    openFileForWrite: async function (target, truncate) {
      state.openWriteCalls.push({ target: target, truncate: truncate });
      var absolutePath = nodePath.join(state.root, target);
      var handle;
      try {
        handle = await fsp.open(absolutePath, truncate ? "w+" : "r+");
      } catch (err) {
        if (err && err.code === "ENOENT") handle = await fsp.open(absolutePath, "w+");
        else throw err;
      }
      return { handle: handle };
    },
    openFileForRead: async function (target) {
      state.openReadCalls.push(target);
      return { handle: await fsp.open(nodePath.join(state.root, target), "r") };
    }
  };
}
async function getWritableFileManager(uuid) {
  state.getManagerCalls.push(uuid);
  if (state.error) throw state.error;
  state.manager ||= createManager();
  return state.manager;
}
export default {
  state: state,
  createManager: createManager,
  getWritableFileManager: getWritableFileManager
};
`;

const polarisMocks: Record<string, string> = {
  "platform/global-config": String.raw`
export default {
  globalConfiguration: { config: { adminKey: "admin-key" } }
};
`,
  "platform/subsystem-new": String.raw`
export default {};
`,
  "instances/lifecycle/instance-tasks": String.raw`
const state = { instance: undefined, lookups: [] };
export default {
  state: state,
  default: {
    getInstance: function (uuid) {
      state.lookups.push(uuid);
      return state.instance;
    }
  }
};
`,
  "security/daemon-admin-capability": String.raw`
const state = { calls: [], error: undefined };
export default {
  state: state,
  requireAdminCapability: function (request, key) {
    state.calls.push({ request: request, key: key });
    if (state.error) throw state.error;
  }
};
`,
  "files/manager/windows-get-manager": managerMockSource,
  "shared/socket-packet-response": String.raw`
const state = { responses: [], errors: [] };
export default {
  state: state,
  response: function (payload, data) {
    state.responses.push({ payload: payload, data: data });
  },
  responseError: function (payload, err) {
    state.errors.push({ payload: payload, err: err });
  }
};
`,
  "files/manager/new": String.raw`
const state = { instances: 0, calls: [], beforeAction: undefined };
function FileLockCoordinator() {
  state.instances += 1;
}
FileLockCoordinator.prototype.withFilePathLock = async function (instanceUuid, targetPath, action) {
  state.calls.push({ instanceUuid: instanceUuid, targetPath: targetPath });
  if (state.beforeAction) state.beforeAction();
  return await action();
};
export default {
  state: state,
  FileLockCoordinator: FileLockCoordinator
};
`,
};

function createPolarisHarness(): PolarisHarness {
  const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-polaris-"));
  roots.push(moduleRoot);
  const realDist = path.join(process.cwd(), "dist", "ts");
  fs.cpSync(realDist, moduleRoot, { recursive: true });
  const targetSpec = "server/files-api/polaris-prepare-publish";
  const targetLink = path.join(moduleRoot, ...targetSpec.split("/")) + ".js";
  fs.rmSync(targetLink);
  fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetLink);
  for (const [spec, source] of Object.entries(polarisMocks)) {
    const file = path.join(moduleRoot, ...spec.split("/")) + ".js";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source, "utf8");
  }
  const localRequire = runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
  const mod = localRequire(targetSpec) as PolarisModule;
  return {
    moduleRoot,
    localRequire,
    mod,
    socketState: (localRequire("shared/socket-packet-response") as { state: SocketResponseState }).state,
    securityState: (localRequire("security/daemon-admin-capability") as { state: SecurityState }).state,
    managerState: (localRequire("files/manager/windows-get-manager") as { state: ManagerState }).state,
    instanceTasksState: (localRequire("instances/lifecycle/instance-tasks") as { state: InstanceTasksState }).state,
    instanceTasks: (localRequire("instances/lifecycle/instance-tasks") as { default: unknown }).default,
    lockState: (localRequire("files/manager/new") as { state: LockState }).state,
    createManager: (
      localRequire("files/manager/windows-get-manager") as { createManager: () => PolarisFileManagerLike }
    ).createManager,
    handler: (_payload, _request) => Promise.resolve(),
  };
}

function makeInstance(cwd: string, overrides: Partial<InstanceLike> = {}): PolarisInstanceLike {
  return {
    instanceUuid: "inst-1",
    statusValue: 0,
    cwd,
    config: { polarisReviewHold: true },
    status(): number {
      return this.statusValue;
    },
    absoluteCwdPath(): string {
      return this.cwd;
    },
    ...overrides,
  };
}

describe("覆盖率补充：server/files-api/polaris-prepare-publish", () => {
  const harness = createPolarisHarness();
  const mod = harness.mod;
  const socketState = harness.socketState;
  const securityState = harness.securityState;
  const managerState = harness.managerState;
  const instanceTasksState = harness.instanceTasksState;
  const lockState = harness.lockState;
  const JOB = "11111111-1111-1111-1111-111111111111";
  const PAYLOAD = { marker: "polaris" };
  let root: string;
  let manager: PolarisFileManagerLike;
  let instance: PolarisInstanceLike;

  function registerHandler(services?: {
    pathLocks?: {
      withFilePathLock(instanceUuid: string, targetPath: string, action: () => Promise<unknown>): Promise<unknown>;
    };
  }): (payload: unknown, request: PolarisRequest) => Promise<void> {
    let handler: ((payload: unknown, request: PolarisRequest) => Promise<void>) | undefined;
    const globalConfiguration = (harness.localRequire("platform/global-config") as { globalConfiguration: unknown })
      .globalConfiguration;
    mod.register(
      {
        on(event, value) {
          if (event === "polaris/import") {
            handler = value as (payload: unknown, request: PolarisRequest) => Promise<void>;
          }
        },
      },
      { ...services, instanceTasks: harness.instanceTasks, globalConfiguration }
    );
    if (!handler) throw new Error("polaris/import handler was not registered");
    return handler;
  }

  function makeRequest(overrides: Record<string, unknown> = {}): PolarisRequest {
    return {
      instanceUuid: "inst-1",
      action: "prepare",
      job_id: JOB,
      ...overrides,
    };
  }

  async function call(handler: (payload: unknown, request: PolarisRequest) => Promise<void>, request: PolarisRequest) {
    socketState.responses.length = 0;
    socketState.errors.length = 0;
    await handler(PAYLOAD, request);
  }

  async function expectSuccess(
    handler: (payload: unknown, request: PolarisRequest) => Promise<void>,
    request: PolarisRequest
  ): Promise<unknown> {
    await call(handler, request);
    expect(socketState.errors).toEqual([]);
    expect(socketState.responses).toHaveLength(1);
    expect(socketState.responses[0]?.payload).toBe(PAYLOAD);
    return socketState.responses[0]?.data;
  }

  async function expectError(
    handler: (payload: unknown, request: PolarisRequest) => Promise<void>,
    request: PolarisRequest,
    message: string
  ): Promise<void> {
    await call(handler, request);
    expect(socketState.responses).toEqual([]);
    expect(socketState.errors).toHaveLength(1);
    expect(socketState.errors[0]?.payload).toBe(PAYLOAD);
    const error = socketState.errors[0]?.err;
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(message);
  }

  function put(relative: string, content: string): void {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }

  function read(relative: string): string {
    return fs.readFileSync(path.join(root, relative), "utf8");
  }

  function sourceRelative(name: string): string {
    return `.polaris-import/${JOB}/files/${name}`;
  }

  function bootstrapRelative(name: string): string {
    return `.polaris-import/${JOB}/bootstrap/${name}`;
  }

  function sha256(content: string): string {
    return createHash("sha256").update(content).digest("hex");
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "c2-polaris-work-"));
    roots.push(root);
    managerState.root = root;
    managerState.error = undefined;
    managerState.getManagerCalls.length = 0;
    managerState.mkdirCalls.length = 0;
    managerState.moveCalls.length = 0;
    managerState.openWriteCalls.length = 0;
    managerState.openReadCalls.length = 0;
    manager = harness.createManager();
    managerState.manager = manager;
    securityState.calls.length = 0;
    securityState.error = undefined;
    instanceTasksState.lookups.length = 0;
    lockState.instances = 0;
    lockState.calls.length = 0;
    lockState.beforeAction = undefined;
    instance = makeInstance(root);
    instanceTasksState.instance = instance;
    socketState.responses.length = 0;
    socketState.errors.length = 0;
  });

  afterEach(() => {
    for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("管理员能力失败（Error 与非 Error）与非管理员调用", async () => {
    const handler = registerHandler();
    const request = makeRequest();
    securityState.error = new Error("admin denied");
    await expectError(handler, request, "admin denied");
    expect(securityState.calls).toEqual([{ request, key: "admin-key" }]);

    securityState.calls.length = 0;
    securityState.error = "plain-denial";
    await expectError(handler, request, "Import failed");
    expect(securityState.calls).toEqual([{ request, key: "admin-key" }]);
  });

  it("实例状态、审核保持、任务 id 与 instanceUuid 归一化校验", async () => {
    const handler = registerHandler();
    instanceTasksState.instance = undefined;
    await expectError(handler, makeRequest(), "Import requires a stopped instance under review");

    instanceTasksState.instance = makeInstance(root, { statusValue: 1 });
    await expectError(handler, makeRequest(), "Import requires a stopped instance under review");

    instanceTasksState.instance = makeInstance(root, { config: { polarisReviewHold: false } });
    await expectError(handler, makeRequest(), "Import requires a stopped instance under review");

    instanceTasksState.instance = makeInstance(root);
    for (const jobId of [undefined, "", "short", "z".repeat(36)]) {
      await expectError(handler, makeRequest({ job_id: jobId }), "Invalid import job");
    }

    const data = await expectSuccess(handler, makeRequest({ instanceUuid: undefined, action: "prepare" }));
    expect(data).toEqual({ ready: true });
    expect(instanceTasksState.lookups).toContain("");
  });

  it("prepare 创建目录并返回 ready，目录动作与不支持动作分支", async () => {
    const handler = registerHandler();
    const prepareData = await expectSuccess(handler, makeRequest({ action: "prepare" }));
    expect(prepareData).toEqual({ ready: true });
    expect(managerState.getManagerCalls).toEqual(["inst-1"]);
    expect(managerState.mkdirCalls).toEqual([
      ".polaris-import",
      `.polaris-import/${JOB}`,
      `.polaris-import/${JOB}/files`,
      `.polaris-import/${JOB}/bootstrap`,
    ]);
    for (const dir of managerState.mkdirCalls) {
      expect(fs.statSync(path.join(root, dir)).isDirectory()).toBe(true);
    }

    managerState.mkdirCalls.length = 0;
    const directoryData = await expectSuccess(handler, makeRequest({ action: "directory", path: "nested/dir" }));
    expect(directoryData).toEqual({ ok: true });
    expect(fs.statSync(path.join(root, sourceRelative("nested/dir"))).isDirectory()).toBe(true);
    expect(managerState.mkdirCalls).toContain(sourceRelative("nested/dir"));

    await expectError(handler, makeRequest({ action: "bogus", path: "x" }), "Unsupported import action");
    await expectError(handler, makeRequest({ action: "directory", path: ".polaris-import/x" }), "Reserved import path");
    await expectError(handler, makeRequest({ action: "directory", path: "a//b" }), "Invalid import path");
  });

  it("路径锁默认惰性创建并复用，注入实现优先", async () => {
    const localHandler = registerHandler();
    await expectSuccess(localHandler, makeRequest({ action: "prepare" }));
    await expectSuccess(localHandler, makeRequest({ action: "prepare" }));
    expect(lockState.instances).toBe(1);
    expect(lockState.calls).toEqual([
      { instanceUuid: "inst-1", targetPath: root },
      { instanceUuid: "inst-1", targetPath: root },
    ]);

    const injectedCalls: Array<{ instanceUuid: string; targetPath: string }> = [];
    const injectedHandler = registerHandler({
      pathLocks: {
        async withFilePathLock(instanceUuid, targetPath, action) {
          injectedCalls.push({ instanceUuid, targetPath });
          return await action();
        },
      },
    });
    await expectSuccess(injectedHandler, makeRequest({ action: "prepare" }));
    expect(injectedCalls).toEqual([{ instanceUuid: "inst-1", targetPath: root }]);
    expect(lockState.instances).toBe(1);
  });

  it("锁内实例状态变化与文件管理器失败", async () => {
    const handler = registerHandler({
      pathLocks: {
        async withFilePathLock(_instanceUuid, _targetPath, action) {
          instance.statusValue = 1;
          return await action();
        },
      },
    });
    await expectError(handler, makeRequest({ action: "prepare" }), "Import state changed");

    instance.statusValue = 0;
    managerState.error = new Error("manager unavailable");
    await expectError(registerHandler(), makeRequest({ action: "prepare" }), "manager unavailable");
  });

  it("publish roots 非数组、超量、非法条目、越界条目与保留路径", async () => {
    const handler = registerHandler();
    await expectError(handler, makeRequest({ action: "publish", roots: undefined }), "Invalid import roots");
    await expectError(handler, makeRequest({ action: "publish", roots: "not-array" }), "Invalid import roots");
    await expectError(
      handler,
      makeRequest({ action: "publish", roots: new Array(10001).fill("a") }),
      "Invalid import roots"
    );

    const invalidPaths: unknown[] = [
      undefined,
      null,
      123,
      "",
      "x".repeat(2049),
      "/a",
      "a/",
      "a//b",
      "a\\b",
      "a:b",
      "a\u0000b",
      "a\nb",
      "a.",
      "a ",
      ".",
      "..",
      "．",
    ];
    for (const item of invalidPaths) {
      await expectError(handler, makeRequest({ action: "publish", roots: [item] }), "Invalid import path");
    }
    for (const item of [".polaris-import", ".POLARIS-IMPORT"]) {
      await expectError(handler, makeRequest({ action: "publish", roots: [item] }), "Reserved import path");
    }
    await expectError(handler, makeRequest({ action: "publish", roots: ["a/b"] }), "Invalid import root");
    expect(managerState.moveCalls).toEqual([]);
  });

  it("publish 源文件存在且目标缺失时移动；源缺失目标存在时保留", async () => {
    const handler = registerHandler();
    put(sourceRelative("a"), "new-a");
    const moved = await expectSuccess(handler, makeRequest({ action: "publish", roots: ["a"] }));
    expect(moved).toEqual({ published: true });
    expect(read("a")).toBe("new-a");
    expect(fs.existsSync(path.join(root, sourceRelative("a")))).toBe(false);
    expect(managerState.moveCalls).toEqual([[sourceRelative("a"), "a"]]);

    managerState.moveCalls.length = 0;
    put("b", "old-b");
    const kept = await expectSuccess(handler, makeRequest({ action: "publish", roots: ["b"] }));
    expect(kept).toEqual({ published: true });
    expect(read("b")).toBe("old-b");
    expect(managerState.moveCalls).toEqual([]);
  });

  it("publish 源缺失目标缺失时拒绝，源与目标同时存在时备份目标", async () => {
    const handler = registerHandler();
    await expectError(handler, makeRequest({ action: "publish", roots: ["c"] }), "Import data is missing");
    expect(managerState.moveCalls).toEqual([]);

    put(sourceRelative("d"), "new-d");
    put("d", "old-d");
    const data = await expectSuccess(handler, makeRequest({ action: "publish", roots: ["d"] }));
    expect(data).toEqual({ published: true });
    expect(read("d")).toBe("new-d");
    expect(read(bootstrapRelative("d"))).toBe("old-d");
    expect(managerState.moveCalls).toEqual([
      ["d", bootstrapRelative("d")],
      [sourceRelative("d"), "d"],
    ]);
  });

  it("publish 源与目标及备份均存在时要求管理员审核", async () => {
    const handler = registerHandler();
    put(sourceRelative("e"), "new-e");
    put("e", "old-e");
    put(bootstrapRelative("e"), "older-e");
    await expectError(
      handler,
      makeRequest({ action: "publish", roots: ["e"] }),
      "Import destination changed; administrator review required"
    );
    expect(managerState.moveCalls).toEqual([]);
  });

  it("write 拒绝非法 offset/content 并写入新文件与空内容", async () => {
    const handler = registerHandler();
    const valid = Buffer.from("hello").toString("base64");
    const invalidCases: Array<{ offset: unknown; content: unknown }> = [
      { offset: undefined, content: valid },
      { offset: 1.5, content: valid },
      { offset: -1, content: valid },
      { offset: 107374182401, content: valid },
      { offset: 0, content: undefined },
      { offset: 0, content: 123 },
      { offset: 0, content: "x".repeat(350001) },
      { offset: 0, content: "!!!!" },
    ];
    for (const testCase of invalidCases) {
      await expectError(
        handler,
        makeRequest({ action: "write", path: "file.bin", ...testCase }),
        "Invalid import chunk"
      );
    }
    expect(managerState.openWriteCalls).toEqual([]);

    const data = await expectSuccess(
      handler,
      makeRequest({ action: "write", path: "file.bin", offset: 0, content: valid })
    );
    expect(data).toEqual({ offset: 5 });
    expect(read(sourceRelative("file.bin"))).toBe("hello");
    expect(managerState.openWriteCalls).toEqual([{ target: sourceRelative("file.bin"), truncate: false }]);

    managerState.openWriteCalls.length = 0;
    const empty = await expectSuccess(
      handler,
      makeRequest({ action: "write", path: "empty.bin", offset: 0, content: "" })
    );
    expect(empty).toEqual({ offset: 0 });
    expect(fs.statSync(path.join(root, sourceRelative("empty.bin"))).size).toBe(0);
  });

  it("write 校验 offset 与已有内容，并覆盖短读与零字节读取分支", async () => {
    const handler = registerHandler();
    put(sourceRelative("existing.txt"), "");
    await expectError(
      handler,
      makeRequest({
        action: "write",
        path: "existing.txt",
        offset: 1,
        content: Buffer.from("a").toString("base64"),
      }),
      "Import offset mismatch"
    );

    put(sourceRelative("match.txt"), "hello");
    const matched = await expectSuccess(
      handler,
      makeRequest({
        action: "write",
        path: "match.txt",
        offset: 2,
        content: Buffer.from("llo").toString("base64"),
      })
    );
    expect(matched).toEqual({ offset: 5 });
    expect(read(sourceRelative("match.txt"))).toBe("hello");

    put(sourceRelative("changed.txt"), "hello");
    await expectError(
      handler,
      makeRequest({
        action: "write",
        path: "changed.txt",
        offset: 2,
        content: Buffer.from("llx").toString("base64"),
      }),
      "Import source changed"
    );

    put(sourceRelative("zero-read.txt"), "abc");
    const zeroRead = await expectSuccess(
      handler,
      makeRequest({ action: "write", path: "zero-read.txt", offset: 0, content: "" })
    );
    expect(zeroRead).toEqual({ offset: 0 });

    put(sourceRelative("short.txt"), "hello");
    const originalOpenForRead = manager.openFileForRead;
    manager.openFileForRead = async (target) => {
      const opened = await originalOpenForRead(target);
      return {
        handle: {
          read: async (buffer: Buffer, offset: number, length: number, position: number) => {
            const result = await opened.handle.read(buffer, offset, length, position);
            return { bytesRead: Math.max(0, result.bytesRead - 1) };
          },
          close: () => opened.handle.close(),
        } as unknown as PolarisFileHandle,
      };
    };
    await expectError(
      handler,
      makeRequest({
        action: "write",
        path: "short.txt",
        offset: 2,
        content: Buffer.from("llo").toString("base64"),
      }),
      "Import source changed"
    );
    manager.openFileForRead = originalOpenForRead;
  });

  it("write 在写入停滞时报错，在部分写入时循环累计并同步", async () => {
    const handler = registerHandler();
    const writes: number[] = [];
    let closed = 0;
    let synced = 0;
    manager.openFileForWrite = async () => ({
      handle: {
        stat: async () => ({ size: 0 }),
        write: async (_buffer: Buffer, _offset: number, length: number) => {
          writes.push(length);
          return { bytesWritten: 0 };
        },
        sync: async () => {
          synced += 1;
        },
        close: async () => {
          closed += 1;
        },
      } as unknown as PolarisFileHandle,
    });
    await expectError(
      handler,
      makeRequest({
        action: "write",
        path: "stall.bin",
        offset: 0,
        content: Buffer.from("hello").toString("base64"),
      }),
      "Import write stalled"
    );
    expect(writes).toEqual([5]);
    expect(closed).toBe(1);
    expect(synced).toBe(0);

    writes.length = 0;
    closed = 0;
    synced = 0;
    manager.openFileForWrite = async () => ({
      handle: {
        stat: async () => ({ size: 0 }),
        write: async (_buffer: Buffer, _offset: number, length: number) => {
          const bytesWritten = Math.min(2, length);
          writes.push(length);
          return { bytesWritten };
        },
        sync: async () => {
          synced += 1;
        },
        close: async () => {
          closed += 1;
        },
      } as unknown as PolarisFileHandle,
    });
    const data = await expectSuccess(
      handler,
      makeRequest({
        action: "write",
        path: "partial.bin",
        offset: 0,
        content: Buffer.from("hello").toString("base64"),
      })
    );
    expect(data).toEqual({ offset: 5 });
    expect(writes).toEqual([5, 3, 1]);
    expect(synced).toBe(1);
    expect(closed).toBe(1);
  });

  it("verify 校验大小与 sha256，失败时抛出验证错误", async () => {
    const handler = registerHandler();
    put(sourceRelative("verify.txt"), "abc");
    const digest = sha256("abc");
    const data = await expectSuccess(
      handler,
      makeRequest({ action: "verify", path: "verify.txt", size: 3, sha256: digest })
    );
    expect(data).toEqual({ verified: true, size: 3, sha256: digest });

    await expectError(
      handler,
      makeRequest({ action: "verify", path: "verify.txt", size: 4, sha256: digest }),
      "Import file verification failed"
    );
    await expectError(
      handler,
      makeRequest({ action: "verify", path: "verify.txt", size: 3, sha256: "0".repeat(64) }),
      "Import file verification failed"
    );
  });

  it("verify 支持非 Buffer 流并关闭读取句柄", async () => {
    const handler = registerHandler();
    let closed = 0;
    let streamOptions: { autoClose?: boolean } | undefined;
    manager.openFileForRead = async () => ({
      handle: {
        createReadStream: (options?: { autoClose?: boolean }) => {
          streamOptions = options;
          return Readable.from(["a", "b"]);
        },
        close: async () => {
          closed += 1;
        },
      } as unknown as PolarisFileHandle,
    });
    const digest = sha256("ab");
    const data = await expectSuccess(
      handler,
      makeRequest({ action: "verify", path: "stream.txt", size: 2, sha256: digest })
    );
    expect(data).toEqual({ verified: true, size: 2, sha256: digest });
    expect(closed).toBe(1);
    expect(streamOptions).toEqual({ autoClose: false });
  });
});

afterAll(() => {
  for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true });
});
