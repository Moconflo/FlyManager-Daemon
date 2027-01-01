/**
 * 覆盖率补充测试：server/files-api/file-events 的 socket 事件处理器分支。
 *
 * 通过 server/router-navigation 的 routerApp 取得已注册的 file/* 监听器；实例、文件管理器、
 * 下载/上传表、文件锁与 socket 响应均替换为内存替身。不连接 socket 服务。
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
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

interface CapturedResponse {
  kind: "response" | "responseError" | "error";
  payload: unknown;
  data?: unknown;
  err?: unknown;
  options?: unknown;
}

interface SocketModule {
  response(payload: unknown, data: unknown): void;
  responseError(payload: unknown, err: unknown, options?: { disablePrint?: boolean }): void;
  error(payload: unknown, event: string, data: unknown): void;
}

interface FakeInstance {
  instanceUuid: string;
  status(): number;
  info: { fileLock: number | undefined };
}

interface InstanceTasksModule {
  default: {
    getInstance(uuid: string): FakeInstance | undefined;
    GLOBAL_INSTANCE_UUID: string;
  };
}

interface NavigationModule {
  createNavigationRuntime(services?: unknown): {
    routerApp: {
      listeners(event: string): Array<(payload: unknown, ack: unknown) => unknown>;
      getMiddlewares(): Array<(ctx: string, session: unknown, data: unknown, next: () => void) => unknown>;
    };
  };
}

interface ManagerModule {
  getFileManager(uuid: string): EventManager;
  getWritableFileManager(uuid: string): Promise<EventManager>;
  getWindowsDisks(): string[];
}

interface EventManager {
  forbiddenDownloadFiles: string[];
  cd(target: string | undefined): void;
  list(page: number | undefined, pageSize: number | undefined, fileName: string | undefined): Promise<unknown>;
  toAbsolutePath(target: string | string[] | undefined): string;
  chmod(target: string | undefined, mode: string | number | undefined, deep: boolean | undefined): Promise<boolean>;
  newFile(target: string | undefined): Promise<void>;
  mkdir(dirPath: string | undefined): Promise<void>;
  copyForPaste(source: string, target: string): Promise<unknown>;
  move(source: string, target: string): Promise<void>;
  delete(target: string): Promise<boolean>;
  edit(target: string | undefined, text: unknown): Promise<unknown>;
  zip(source: string | undefined, targets: string[] | string | undefined, code: string | undefined): Promise<unknown>;
  unzip(source: string | undefined, targets: string[] | string | undefined, code: string | undefined): Promise<unknown>;
  createWriteStream(fileName: string | undefined): Promise<unknown>;
}

interface LockModule {
  default: {
    withFilePathLock<T>(instanceUuid: string, files: string | string[], callback: () => Promise<T>): Promise<T>;
    withPathLock(key: string, callback: () => Promise<unknown>): Promise<unknown>;
  };
}

interface UploadManagerModule {
  default: {
    getByPathInside(filePath: string): Array<{ writer: { stop(): Promise<unknown> } }>;
  };
}

interface MaxConcurrentModule {
  resolvePublicDownloadConcurrencyLimit(value: unknown): number;
  default: {
    downloadingCount: number;
    downloadFromUrl(url: unknown, next: () => Promise<unknown>): Promise<void>;
  };
}

interface UrlDnsModule {
  checkSafeUrl(url: unknown): Promise<boolean>;
  isUnsafeUrlError(err: unknown): boolean;
}

interface FileManagerModule {
  default: unknown;
}

interface ConfigModule {
  createGlobalConfiguration(): {
    config: {
      maxFileTask: number;
      maxDownloadFromUrlFileCount: number;
    };
  };
}

interface InstanceBaseModule {
  default: {
    STATUS_BUSY: number;
    STATUS_STARTING: number;
    STATUS_STOP: number;
  };
}

const socketModule = api<SocketModule>("shared/socket-packet-response");
const instanceTasksModule = api<InstanceTasksModule>("instances/lifecycle/instance-tasks");
const managerModule = api<ManagerModule>("files/manager/windows-get-manager");
const lockModule = api<LockModule>("files/manager/new");
const uploadManagerModule = api<UploadManagerModule>("files/upload/upload-manager");
const maxConcurrentModule = api<MaxConcurrentModule>("files/download/max-concurrent-public");
const urlDnsModule = api<UrlDnsModule>("security/url-dns");
const fileManagerModule = api<FileManagerModule>("files/manager/file-manager");
const configModule = api<ConfigModule>("platform/global-config");
const globalConfiguration = configModule.createGlobalConfiguration();
const instanceBaseModule = api<InstanceBaseModule>("instances/lifecycle/instance-base");

const originalInstanceTasks = instanceTasksModule.default;
const originalManager = {
  getFileManager: managerModule.getFileManager,
  getWritableFileManager: managerModule.getWritableFileManager,
  getWindowsDisks: managerModule.getWindowsDisks,
};
const originalLock = lockModule.default;
const originalUploadManager = uploadManagerModule.default;
const uploadManager = {
  getByPathInside: (filePath: string) => uploadManagerModule.default.getByPathInside(filePath),
};
const originalResolveLimit = maxConcurrentModule.resolvePublicDownloadConcurrencyLimit;
const originalUrlDns = {
  checkSafeUrl: urlDnsModule.checkSafeUrl,
  isUnsafeUrlError: urlDnsModule.isUnsafeUrlError,
};
const originalFileManager = fileManagerModule.default;
const originalConfig = {
  maxFileTask: globalConfiguration.config.maxFileTask,
  maxDownloadFromUrlFileCount: globalConfiguration.config.maxDownloadFromUrlFileCount,
};
const originalSocket = {
  response: socketModule.response,
  responseError: socketModule.responseError,
  error: socketModule.error,
};

const state = {
  instances: new Map<string, FakeInstance>(),
  getFileManagerThrows: false,
  getWritableThrows: false,
  managerThrow: "",
  fileManagerCalls: [] as Array<{ kind: "read" | "write"; instanceUuid: string }>,
  manager: undefined as EventManager | undefined,
  cdCalls: [] as Array<string | undefined>,
  listCalls: [] as Array<{ page: number | undefined; pageSize: number | undefined; fileName: string | undefined }>,
  listResult: [] as unknown,
  toAbsolutePathCalls: [] as Array<string | string[] | undefined>,
  chmodCalls: [] as Array<{ target: string | undefined; mode: unknown; deep: boolean | undefined }>,
  newFileCalls: [] as Array<string | undefined>,
  mkdirCalls: [] as Array<string | undefined>,
  copyCalls: [] as Array<{ source: string; target: string }>,
  moveCalls: [] as Array<{ source: string; target: string }>,
  deleteCalls: [] as string[],
  editCalls: [] as Array<{ target: string | undefined; text: unknown }>,
  zipCalls: [] as Array<{ source: string | undefined; targets: unknown; code: string | undefined }>,
  unzipCalls: [] as Array<{ source: string | undefined; targets: unknown; code: string | undefined }>,
  createWriteStreamCalls: [] as Array<string | undefined>,
  createWriteStreamResult: {} as unknown,
  editResult: undefined as unknown,
  isFileForbidden: (_pattern: string, _absolutePath: string, _items: string[]): boolean => false,
  forbiddenCalls: [] as Array<{ pattern: string; absolutePath: string; items: string[] }>,
  lockCalls: [] as Array<{ instanceUuid: string; files: string | string[] }>,
  pathLockCalls: [] as string[],
  lockThrows: false,
  writers: [] as Array<{ stop(): Promise<unknown>; stopCount: number }>,
  getByPathInsideCalls: [] as string[],
  downloadingCount: 0,
  downloadLimit: 2,
  downloadFromUrlCalls: [] as unknown[][],
  downloadFromUrlMode: "stream" as "stream" | "none" | "throw",
  checkSafeUrlMode: "safe" as "safe" | "unsafe" | "throwUnsafe" | "throwOther",
  checkSafeUrlCalls: [] as unknown[],
  isUnsafeUrlError: (_err: unknown): boolean => false,
  getWindowsDisksCalls: 0,
  getWindowsDisksResult: [] as string[],
  fileTaskCount: 0 as number | undefined,
  maxFileTask: 5,
  maxDownloadFromUrlFileCount: 3,
  responses: [] as CapturedResponse[],
  pending: undefined as (() => void) | undefined,
};

// 路由注册期需要可用的 InstanceTasks；后续测试仍通过替换 default 注入假实例。
instanceTasksModule.default = (
  instanceTasksModule as unknown as {
    createInstanceTasks(globalConfiguration?: unknown): InstanceTasksModule["default"];
  }
).createInstanceTasks(globalConfiguration);
const instanceTasksForRoutes = new Proxy(
  {},
  {
    get: (_target, prop): unknown => Reflect.get(instanceTasksModule.default as object, prop) as unknown,
  }
);
const fileTaskCounter = {
  get: (): number => state.fileTaskCount ?? 0,
  increment: (): void => {
    state.fileTaskCount = (state.fileTaskCount ?? 0) + 1;
  },
  decrement: (): void => {
    state.fileTaskCount = (state.fileTaskCount ?? 0) - 1;
  },
};
const publicDownloadService = {
  get downloadingCount(): number {
    return state.downloadingCount;
  },
  set downloadingCount(value: number) {
    state.downloadingCount = value;
  },
  async downloadFromUrl(url: unknown, next: () => Promise<unknown>): Promise<void> {
    state.downloadFromUrlCalls.push([url]);
    if (state.downloadFromUrlMode === "throw") throw new Error("download failed");
    if (state.downloadFromUrlMode === "stream") await next();
  },
};
const navigation = api<NavigationModule>("server/router-navigation").createNavigationRuntime({
  get pathLocks() {
    return lockModule.default;
  },
  fileTaskCounter,
  globalConfiguration,
  uploadManager,
  publicDownloadService,
  instanceTasks: instanceTasksForRoutes,
});
const routerApp = navigation.routerApp;

class FakeManager implements EventManager {
  forbiddenDownloadFiles: string[] = ["*.forbidden"];
  cd(target: string | undefined): void {
    state.cdCalls.push(target);
    this.maybeThrow("cd");
  }
  async list(page: number | undefined, pageSize: number | undefined, fileName: string | undefined): Promise<unknown> {
    state.listCalls.push({ page, pageSize, fileName });
    this.maybeThrow("list");
    return state.listResult;
  }
  toAbsolutePath(target: string | string[] | undefined): string {
    state.toAbsolutePathCalls.push(target);
    this.maybeThrow("toAbsolutePath");
    if (Array.isArray(target)) return "/cwd/" + target.join("/");
    return "/cwd/" + (target ?? "");
  }
  async chmod(
    target: string | undefined,
    mode: string | number | undefined,
    deep: boolean | undefined
  ): Promise<boolean> {
    state.chmodCalls.push({ target, mode, deep });
    this.maybeThrow("chmod");
    return true;
  }
  async newFile(target: string | undefined): Promise<void> {
    state.newFileCalls.push(target);
    this.maybeThrow("newFile");
  }
  async mkdir(dirPath: string | undefined): Promise<void> {
    state.mkdirCalls.push(dirPath);
    this.maybeThrow("mkdir");
  }
  async copyForPaste(source: string, target: string): Promise<unknown> {
    state.copyCalls.push({ source, target });
    this.maybeThrow("copyForPaste");
    return true;
  }
  async move(source: string, target: string): Promise<void> {
    state.moveCalls.push({ source, target });
    this.maybeThrow("move");
  }
  async delete(target: string): Promise<boolean> {
    state.deleteCalls.push(target);
    this.maybeThrow("delete");
    return true;
  }
  async edit(target: string | undefined, text: unknown): Promise<unknown> {
    state.editCalls.push({ target, text });
    this.maybeThrow("edit");
    return state.editResult;
  }
  async zip(
    source: string | undefined,
    targets: string[] | string | undefined,
    code: string | undefined
  ): Promise<unknown> {
    state.zipCalls.push({ source, targets, code });
    this.maybeThrow("zip");
    return true;
  }
  async unzip(
    source: string | undefined,
    targets: string[] | string | undefined,
    code: string | undefined
  ): Promise<unknown> {
    state.unzipCalls.push({ source, targets, code });
    this.maybeThrow("unzip");
    return true;
  }
  async createWriteStream(fileName: string | undefined): Promise<unknown> {
    state.createWriteStreamCalls.push(fileName);
    this.maybeThrow("createWriteStream");
    return state.createWriteStreamResult;
  }
  private maybeThrow(name: string): void {
    if (state.managerThrow === name) throw new Error(name + " failed");
  }
}

class FakeFileManager {
  forbiddenDownloadFiles = ["*.file.forbidden"];
  static isFileForbidden(pattern: string, absolutePath: string, items: string[]): boolean {
    state.forbiddenCalls.push({ pattern, absolutePath, items });
    return state.isFileForbidden(pattern, absolutePath, items);
  }
}

function installStubs(): void {
  instanceTasksModule.default = {
    getInstance: (uuid: string): FakeInstance | undefined => state.instances.get(uuid),
    GLOBAL_INSTANCE_UUID: "global0001",
  };
  managerModule.getFileManager = (uuid: string): EventManager => {
    state.fileManagerCalls.push({ kind: "read", instanceUuid: uuid });
    if (state.getFileManagerThrows) throw new Error("read manager unavailable");
    const manager = new FakeManager();
    state.manager = manager;
    return manager;
  };
  managerModule.getWritableFileManager = async (uuid: string): Promise<EventManager> => {
    state.fileManagerCalls.push({ kind: "write", instanceUuid: uuid });
    if (state.getWritableThrows) throw new Error("write manager unavailable");
    const manager = new FakeManager();
    state.manager = manager;
    return manager;
  };
  managerModule.getWindowsDisks = (): string[] => {
    state.getWindowsDisksCalls += 1;
    return state.getWindowsDisksResult;
  };
  lockModule.default = {
    withFilePathLock: async <T>(
      instanceUuid: string,
      files: string | string[],
      callback: () => Promise<T>
    ): Promise<T> => {
      state.lockCalls.push({ instanceUuid, files });
      if (state.lockThrows) throw new Error("file lock failed");
      return await callback();
    },
    withPathLock: async (key: string, callback: () => Promise<unknown>): Promise<unknown> => {
      state.pathLockCalls.push(key);
      if (state.lockThrows) throw new Error("path lock failed");
      return await callback();
    },
  };
  uploadManagerModule.default = {
    getByPathInside: (filePath: string): Array<{ writer: { stop(): Promise<unknown> } }> => {
      state.getByPathInsideCalls.push(filePath);
      return state.writers.map((writer) => ({ writer }));
    },
  };
  maxConcurrentModule.resolvePublicDownloadConcurrencyLimit = (value: unknown): number => {
    state.maxDownloadFromUrlFileCount = Number(value);
    return state.downloadLimit;
  };
  urlDnsModule.checkSafeUrl = async (url: unknown): Promise<boolean> => {
    state.checkSafeUrlCalls.push(url);
    if (state.checkSafeUrlMode === "throwUnsafe") throw new Error("unsafe url");
    if (state.checkSafeUrlMode === "throwOther") throw new Error("dns failed");
    return state.checkSafeUrlMode !== "unsafe";
  };
  urlDnsModule.isUnsafeUrlError = (err: unknown): boolean => {
    if (state.checkSafeUrlMode === "throwUnsafe") return true;
    return state.isUnsafeUrlError(err);
  };
  fileManagerModule.default = FakeFileManager;
  socketModule.response = (payload: unknown, data: unknown): void => {
    state.responses.push({ kind: "response", payload, data });
    state.pending?.();
  };
  socketModule.responseError = (payload: unknown, err: unknown, options?: { disablePrint?: boolean }): void => {
    state.responses.push({ kind: "responseError", payload, err, options });
    state.pending?.();
  };
  socketModule.error = (payload: unknown, event: string, data: unknown): void => {
    state.responses.push({ kind: "error", payload, data, err: event });
  };
}

function installConfig(): void {
  globalConfiguration.config.maxFileTask = state.maxFileTask;
  globalConfiguration.config.maxDownloadFromUrlFileCount = state.maxDownloadFromUrlFileCount;
}

function resetState(): void {
  state.instances = new Map();
  state.getFileManagerThrows = false;
  state.getWritableThrows = false;
  state.managerThrow = "";
  state.fileManagerCalls = [];
  state.manager = undefined;
  state.cdCalls = [];
  state.listCalls = [];
  state.listResult = [];
  state.toAbsolutePathCalls = [];
  state.chmodCalls = [];
  state.newFileCalls = [];
  state.mkdirCalls = [];
  state.copyCalls = [];
  state.moveCalls = [];
  state.deleteCalls = [];
  state.editCalls = [];
  state.zipCalls = [];
  state.unzipCalls = [];
  state.createWriteStreamCalls = [];
  state.createWriteStreamResult = {};
  state.editResult = undefined;
  state.isFileForbidden = () => false;
  state.forbiddenCalls = [];
  state.lockCalls = [];
  state.pathLockCalls = [];
  state.lockThrows = false;
  state.writers = [];
  state.getByPathInsideCalls = [];
  state.downloadingCount = 0;
  state.downloadLimit = 2;
  state.downloadFromUrlCalls = [];
  state.downloadFromUrlMode = "stream";
  state.checkSafeUrlMode = "safe";
  state.checkSafeUrlCalls = [];
  state.isUnsafeUrlError = () => false;
  state.getWindowsDisksCalls = 0;
  state.getWindowsDisksResult = [];
  state.fileTaskCount = 0;
  state.maxFileTask = 5;
  state.maxDownloadFromUrlFileCount = 3;
  state.responses = [];
  state.pending = undefined;
}

function makeInstance(uuid: string, status = 0, fileLock: number | undefined = 0): FakeInstance {
  return { instanceUuid: uuid, status: (): number => status, info: { fileLock } };
}

function makeAck(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { instanceUuid: "instance-1", ...overrides };
}

function responseAt(index = 0): CapturedResponse | undefined {
  return state.responses[index];
}

async function invoke(eventName: string, payload: unknown, ack: Record<string, unknown>): Promise<void> {
  state.responses = [];
  const listener = routerApp.listeners(eventName)[0];
  if (!listener) throw new Error("listener not found: " + eventName);
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("no response for " + eventName)), 1000);
    state.pending = (): void => {
      clearTimeout(timeout);
      resolve();
    };
    try {
      listener(payload, ack);
    } catch (err) {
      clearTimeout(timeout);
      reject(err);
    }
  });
}

function fileMiddleware(): (ctx: string, session: unknown, data: unknown, next: () => void) => unknown {
  const middleware = routerApp.getMiddlewares().find((entry) => entry.toString().includes('ctx.startsWith("file/")'));
  if (!middleware) throw new Error("file middleware not found");
  return middleware;
}

installStubs();
installConfig();

beforeEach(() => {
  resetState();
  installConfig();
});

afterAll(() => {
  instanceTasksModule.default = originalInstanceTasks;
  managerModule.getFileManager = originalManager.getFileManager;
  managerModule.getWritableFileManager = originalManager.getWritableFileManager;
  managerModule.getWindowsDisks = originalManager.getWindowsDisks;
  lockModule.default = originalLock;
  uploadManagerModule.default = originalUploadManager;
  maxConcurrentModule.resolvePublicDownloadConcurrencyLimit = originalResolveLimit;
  urlDnsModule.checkSafeUrl = originalUrlDns.checkSafeUrl;
  urlDnsModule.isUnsafeUrlError = originalUrlDns.isUnsafeUrlError;
  fileManagerModule.default = originalFileManager;
  socketModule.response = originalSocket.response;
  socketModule.responseError = originalSocket.responseError;
  socketModule.error = originalSocket.error;
  globalConfiguration.config.maxFileTask = originalConfig.maxFileTask;
  globalConfiguration.config.maxDownloadFromUrlFileCount = originalConfig.maxDownloadFromUrlFileCount;
});

describe("覆盖率补充：file-events middleware", () => {
  it("缺失实例、忙碌实例与其他事件分支", () => {
    const middleware = fileMiddleware();
    const session = { marker: "session" };
    let nextCalls = 0;
    const next = (): void => {
      nextCalls += 1;
    };

    middleware("file/list", session, { instanceUuid: "missing" }, next);
    expect(responseAt()?.kind).toBe("error");
    expect(nextCalls).toBe(0);

    state.instances.set("instance-1", makeInstance("instance-1", instanceBaseModule.default.STATUS_BUSY));
    middleware("file/mkdir", session, { instanceUuid: "instance-1" }, next);
    expect(responseAt()?.kind).toBe("error");
    expect(nextCalls).toBe(0);

    middleware("file/list", session, { instanceUuid: "instance-1" }, next);
    expect(nextCalls).toBe(1);

    state.instances.set("instance-2", makeInstance("instance-2", instanceBaseModule.default.STATUS_STARTING));
    middleware("file/status", session, { instanceUuid: "instance-2" }, next);
    expect(nextCalls).toBe(2);

    state.instances.set("instance-3", makeInstance("instance-3", instanceBaseModule.default.STATUS_STOP));
    middleware("other/event", session, { instanceUuid: "instance-3" }, next);
    expect(nextCalls).toBe(3);
  });
});

describe("覆盖率补充：file-events file operations", () => {
  it("file/list 成功与失败分支", async () => {
    state.instances.set("instance-1", makeInstance("instance-1"));
    state.listResult = [{ name: "a.txt" }];
    const payload = { marker: "payload" };
    await invoke("file/list", payload, makeAck({ target: "/cwd", page: 1, pageSize: 10, fileName: "a" }));
    expect(responseAt()?.kind).toBe("response");
    expect(responseAt()?.data).toEqual([{ name: "a.txt" }]);
    expect(state.cdCalls).toEqual(["/cwd"]);
    expect(state.listCalls).toEqual([{ page: 1, pageSize: 10, fileName: "a" }]);

    state.managerThrow = "list";
    await invoke("file/list", payload, makeAck());
    expect(responseAt()?.kind).toBe("responseError");
  });

  it("file/chmod / file/status 成功与失败分支", async () => {
    state.instances.set("instance-1", makeInstance("instance-1", 0, 2));
    state.fileTaskCount = 3;
    installConfig();
    state.downloadingCount = 1;
    state.getWindowsDisksResult = ["C", "D"];
    await invoke("file/chmod", {}, makeAck({ target: "a.txt", chmod: 0o755, deep: true }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.chmodCalls[0]).toEqual({ target: "a.txt", mode: 0o755, deep: true });
    expect(state.lockCalls[0]?.files).toBe("/cwd/a.txt");

    state.managerThrow = "chmod";
    await invoke("file/chmod", {}, makeAck({ target: "a.txt", chmod: 0o755, deep: true }));
    expect(responseAt()?.kind).toBe("responseError");
    state.managerThrow = "";

    await invoke("file/status", {}, makeAck());
    const statusResponse = responseAt();
    expect(statusResponse?.kind).toBe("response");
    expect(statusResponse?.data).toEqual({
      instanceFileTask: 2,
      globalFileTask: 3,
      downloadFileFromURLTask: 1,
      platform: process.platform,
      isGlobalInstance: false,
      disks: ["C", "D"],
    });
    expect(state.getWindowsDisksCalls).toBe(1);

    state.instances.set("global0001", makeInstance("global0001", 0, undefined));
    state.fileTaskCount = undefined;
    installConfig();
    await invoke("file/status", {}, makeAck({ instanceUuid: "global0001" }));
    expect(responseAt()?.data).toMatchObject({
      instanceFileTask: 0,
      globalFileTask: 0,
      isGlobalInstance: true,
    });

    state.instances.delete("global0001");
    await invoke("file/status", {}, makeAck({ instanceUuid: "global0001" }));
    expect(responseAt()?.kind).toBe("responseError");
  });

  it("file/touch / file/mkdir / file/download_from_url 成功与失败分支", async () => {
    state.instances.set("instance-1", makeInstance("instance-1"));
    await invoke("file/touch", {}, makeAck({ target: "a.txt" }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.newFileCalls).toEqual(["a.txt"]);
    expect(state.fileManagerCalls[0]?.kind).toBe("write");

    state.managerThrow = "newFile";
    await invoke("file/touch", {}, makeAck({ target: "a.txt" }));
    expect(responseAt()?.kind).toBe("responseError");
    state.managerThrow = "";

    await invoke("file/mkdir", {}, makeAck({ target: "dir" }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.mkdirCalls).toEqual(["dir"]);

    state.getWritableThrows = true;
    await invoke("file/mkdir", {}, makeAck({ target: "dir" }));
    expect(responseAt()?.kind).toBe("responseError");
    state.getWritableThrows = false;

    state.checkSafeUrlMode = "unsafe";
    await invoke("file/download_from_url", {}, makeAck({ url: "http://x", fileName: "a.txt" }));
    expect(responseAt()?.kind).toBe("responseError");
    expect(responseAt()?.options).toEqual({ disablePrint: true });

    state.checkSafeUrlMode = "safe";
    state.checkSafeUrlMode = "safe";
    state.downloadingCount = 2;
    state.downloadLimit = 2;
    await invoke("file/download_from_url", {}, makeAck({ url: "http://x", fileName: "a.txt" }));
    expect(responseAt()?.kind).toBe("responseError");
    expect(responseAt()?.options).toEqual({ disablePrint: true });

    state.downloadingCount = 0;
    await invoke("file/download_from_url", {}, makeAck({ url: "http://x", fileName: "a.txt" }));
    expect(responseAt()?.kind).toBe("response");
    expect(responseAt()?.data).toEqual({});
    expect(state.downloadFromUrlCalls).toHaveLength(1);
    expect(state.createWriteStreamCalls).toEqual(["a.txt"]);

    state.checkSafeUrlMode = "throwUnsafe";
    await invoke("file/download_from_url", {}, makeAck({ url: "http://x", fileName: "a.txt" }));
    expect(responseAt()?.kind).toBe("responseError");
    expect(responseAt()?.options).toEqual({ disablePrint: true });

    state.checkSafeUrlMode = "throwOther";
    await invoke("file/download_from_url", {}, makeAck({ url: "http://x", fileName: "a.txt" }));
    expect(responseAt()?.kind).toBe("responseError");
    expect(responseAt()?.options).toBeUndefined();
  });

  it("file/copy / file/move / file/delete 成功与失败分支", async () => {
    state.instances.set("instance-1", makeInstance("instance-1"));
    state.writers = [{ stop: async (): Promise<void> => undefined, stopCount: 0 }];
    await invoke(
      "file/copy",
      {},
      makeAck({
        targets: [
          ["a", "b"],
          ["c", "d"],
        ],
      })
    );
    expect(responseAt()?.kind).toBe("response");
    expect(state.copyCalls).toEqual([
      { source: "a", target: "b" },
      { source: "c", target: "d" },
    ]);

    state.managerThrow = "copyForPaste";
    await invoke("file/copy", {}, makeAck({ targets: [["a", "b"]] }));
    expect(responseAt()?.kind).toBe("responseError");
    state.managerThrow = "";

    await invoke("file/move", {}, makeAck({ targets: [["a", "b"]] }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.moveCalls).toEqual([{ source: "a", target: "b" }]);

    state.getFileManagerThrows = true;
    await invoke("file/move", {}, makeAck({ targets: [["a", "b"]] }));
    expect(responseAt()?.kind).toBe("responseError");
    state.getFileManagerThrows = false;

    await invoke("file/delete", {}, makeAck({ targets: ["a.txt"] }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.writers[0]?.stopCount).toBe(0);
    expect(state.getByPathInsideCalls).toEqual(["/cwd/a.txt"]);
    expect(state.pathLockCalls).toEqual(["instance-1|/cwd/a.txt"]);
    expect(state.deleteCalls).toEqual(["a.txt"]);

    state.writers = [];
    state.managerThrow = "delete";
    await invoke("file/delete", {}, makeAck({ targets: ["a.txt"] }));
    expect(responseAt()?.kind).toBe("responseError");
  });

  it("file/edit 只读/可写、禁用、返回值与失败分支", async () => {
    state.instances.set("instance-1", makeInstance("instance-1"));
    await invoke("file/edit", {}, makeAck({ target: "a.txt", text: "new" }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.fileManagerCalls[0]?.kind).toBe("write");
    expect(state.editCalls[0]).toEqual({ target: "a.txt", text: "new" });
    expect(responseAt()?.data).toBe(true);

    state.editResult = "updated";
    await invoke("file/edit", {}, makeAck({ target: "a.txt", text: "" }));
    expect(responseAt()?.data).toBe("updated");
    expect(state.fileManagerCalls[1]?.kind).toBe("write");

    await invoke("file/edit", {}, makeAck({ target: "a.txt" }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.fileManagerCalls[2]?.kind).toBe("read");

    state.isFileForbidden = () => true;
    await invoke("file/edit", {}, makeAck({ target: ".secret", text: "new" }));
    expect(responseAt()?.kind).toBe("responseError");
    expect(state.forbiddenCalls.at(-1)?.pattern).toBe(".secret");
    expect(state.forbiddenCalls.at(-1)?.items).toEqual(["*.forbidden"]);
    state.isFileForbidden = () => false;

    state.getWritableThrows = true;
    await invoke("file/edit", {}, makeAck({ target: "a.txt", text: "new" }));
    expect(responseAt()?.kind).toBe("responseError");
    state.getWritableThrows = false;

    state.lockThrows = true;
    await invoke("file/edit", {}, makeAck({ target: "a.txt", text: "new" }));
    expect(responseAt()?.kind).toBe("responseError");
    state.lockThrows = false;
  });

  it("file/compress 缺少实例、任务上限、zip/unzip 与失败分支", async () => {
    await invoke("file/compress", {}, makeAck({ source: "src", targets: "dst", type: 1 }));
    expect(responseAt()?.kind).toBe("responseError");

    const instance = makeInstance("instance-1", 0, 5);
    state.instances.set("instance-1", instance);
    state.maxFileTask = 5;
    installConfig();
    await invoke("file/compress", {}, makeAck({ source: "src", targets: "dst", type: 1 }));
    expect(responseAt()?.kind).toBe("responseError");
    expect(instance.info.fileLock).toBe(5);

    instance.info.fileLock = 0;
    await invoke("file/compress", {}, makeAck({ source: "src", targets: ["t1", "t2"], type: 1, code: "c" }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.zipCalls).toHaveLength(1);
    expect(state.zipCalls[0]).toEqual({ source: "src", targets: ["t1", "t2"], code: "c" });
    expect(instance.info.fileLock).toBe(0);

    await invoke("file/compress", {}, makeAck({ source: "src", targets: ["t1"], type: 2 }));
    expect(responseAt()?.kind).toBe("response");
    expect(state.unzipCalls[0]).toEqual({ source: "src", targets: ["t1"], code: undefined });

    state.managerThrow = "zip";
    await invoke("file/compress", {}, makeAck({ source: "src", targets: "dst", type: 1 }));
    expect(responseAt()?.kind).toBe("responseError");
    expect(instance.info.fileLock).toBe(0);
    state.managerThrow = "";
  });
});
