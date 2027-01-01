/**
 * 覆盖率补充：命令热点（containers/check-name-image、instances/commands/install-command）。
 *
 * 两个模块都通过独立 modulesRoot 替换可控依赖；Docker 拉取、隔离检查、URL 安全检查、
 * 快速安装任务均为内存替身，不访问网络或 Docker。
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import i18nextPackage from "i18next";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

interface HarnessBase {
  moduleRoot: string;
  localRequire: (spec: string) => unknown;
}

function createMockModuleRoot(targetSpec: string, mocks: Record<string, string>): HarnessBase {
  const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-command-"));
  const realDist = path.join(process.cwd(), "dist", "ts");
  fs.cpSync(realDist, moduleRoot, { recursive: true });
  const targetLink = path.join(moduleRoot, ...targetSpec.split("/")) + ".js";
  fs.rmSync(targetLink);
  fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetLink);
  for (const [spec, source] of Object.entries(mocks)) {
    const file = path.join(moduleRoot, ...spec.split("/")) + ".js";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source, "utf8");
  }
  const localRequire = runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
  return { moduleRoot, localRequire };
}

const roots: string[] = [];

/* -------------------------------------------------------------------------- *
 * containers/check-name-image
 * -------------------------------------------------------------------------- */

interface DockerState {
  getImageCalls: string[];
  pullCalls: Array<{ name: string; options: Record<string, unknown> }>;
  inspectSizes: number[];
  inspectCount: number;
  defaultSize: number;
  inspectError: unknown;
  getImageError: unknown;
  pullError: unknown;
  onPull: (() => void) | undefined;
}

interface SleepState {
  calls: number[];
}

interface FakeDockerInstance {
  config: { docker: { image?: string | undefined } };
  startCount: number;
  asynchronousTask: unknown;
  printed: Array<{ level: string; message: string }>;
  println(level: string, message: string): void;
}

interface DockerPullCommandLike {
  imageOverride: string | undefined;
  stopFlag: boolean;
  info: unknown;
  stopped(value: FakeDockerInstance): void;
  awaitImageDone(value: FakeDockerInstance, image: string): Promise<boolean>;
  exec(value: FakeDockerInstance): Promise<void>;
  stop(value: FakeDockerInstance): Promise<void>;
}

interface CheckNameImageModule {
  checkDockerName(name: string): boolean;
  checkImage(name: string): Promise<boolean>;
  default: new (imageOverride?: string) => DockerPullCommandLike;
}

function makeDockerInstance(image?: string): FakeDockerInstance {
  const printed: Array<{ level: string; message: string }> = [];
  return {
    config: { docker: { image } },
    startCount: 0,
    asynchronousTask: undefined,
    printed,
    println(level, message) {
      printed.push({ level, message });
    },
  };
}

const checkImageMocks: Record<string, string> = {
  "shared/app-error": String.raw`
const api = {};
api.AppError = class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
};
api.errorCodeOf = function (value) {
  return value instanceof Error && typeof value.code === "string" ? value.code : undefined;
};
api.errorMessage = function (value) {
  if (value == null) return undefined;
  if (value instanceof Error) return value.message;
  if (typeof value === "object" && "message" in value) {
    var message = value.message;
    return typeof message === "string" ? message : message == null ? undefined : String(message);
  }
  return undefined;
};
export default api;
`,
  "containers/max-builder-progress": String.raw`
const api = {};
var state = {
  getImageCalls: [],
  pullCalls: [],
  inspectSizes: [],
  inspectCount: 0,
  defaultSize: 5,
  inspectError: undefined,
  getImageError: undefined,
  pullError: undefined,
  onPull: undefined
};
api.state = state;
function DefaultDocker() {}
DefaultDocker.prototype.getImage = function (name) {
  state.getImageCalls.push(name);
  if (state.getImageError) throw state.getImageError;
  return {
    inspect: async function () {
      state.inspectCount += 1;
      if (state.inspectError) throw state.inspectError;
      var size = state.inspectSizes.length ? state.inspectSizes.shift() : state.defaultSize;
      return { Size: size };
    }
  };
};
DefaultDocker.prototype.pull = async function (name, options) {
  state.pullCalls.push({ name: name, options: options });
  if (state.onPull) state.onPull();
  if (state.pullError) throw state.pullError;
};
api.DefaultDocker = DefaultDocker;
export default api;
`,
  "shared/sleep-format-time": String.raw`
const api = {};
var state = { calls: [] };
api.state = state;
api.sleep = async function (ms) {
  state.calls.push(ms);
};
export default api;
`,
};

describe("覆盖率补充：containers/check-name-image", () => {
  const harness = createMockModuleRoot("containers/check-name-image", checkImageMocks);
  roots.push(harness.moduleRoot);
  const mod = harness.localRequire("containers/check-name-image") as CheckNameImageModule;
  const dockerState = (harness.localRequire("containers/max-builder-progress") as { state: DockerState }).state;
  const sleepState = (harness.localRequire("shared/sleep-format-time") as { state: SleepState }).state;
  const i18next = i18nextPackage as unknown as { t: (key: string, options?: Record<string, unknown>) => string };
  const originalTranslate = i18next.t;

  beforeEach(() => {
    i18next.t = (key, options) => key + (options ? ":" + String(options) : "");
    dockerState.getImageCalls = [];
    dockerState.pullCalls = [];
    dockerState.inspectSizes = [];
    dockerState.inspectCount = 0;
    dockerState.defaultSize = 5;
    dockerState.inspectError = undefined;
    dockerState.getImageError = undefined;
    dockerState.pullError = undefined;
    dockerState.onPull = undefined;
    sleepState.calls = [];
  });

  afterAll(() => {
    i18next.t = originalTranslate;
  });

  it("checkDockerName/checkImage 覆盖镜像检查成功、零大小与各类失败", async () => {
    expect(mod.checkDockerName("nginx:latest")).toBe(true);
    expect(mod.checkDockerName("")).toBe(false);
    expect(mod.checkDockerName("镜像")).toBe(false);
    expect(await mod.checkImage("镜像")).toBe(false);
    expect(dockerState.getImageCalls).toEqual([]);

    expect(await mod.checkImage("nginx:latest")).toBe(true);
    expect(dockerState.getImageCalls).toEqual(["nginx:latest"]);

    dockerState.defaultSize = 0;
    expect(await mod.checkImage("zero")).toBe(false);

    dockerState.inspectError = new Error("inspect failed");
    expect(await mod.checkImage("broken")).toBe(false);
    dockerState.inspectError = undefined;

    dockerState.getImageError = new Error("getImage failed");
    expect(await mod.checkImage("missing")).toBe(false);
  });

  it("构造器、info、镜像覆盖与缺少镜像时分别走对应分支", async () => {
    const command = new mod.default("  custom  ");
    expect(command.info).toBe("DockerPullCommand");
    expect(command.imageOverride).toBe("  custom  ");

    const prefixed = makeDockerInstance("original");
    await command.exec(prefixed);
    expect(dockerState.getImageCalls).toEqual(["custom"]);
    expect(dockerState.pullCalls).toEqual([]);
    expect(prefixed.printed).toEqual([]);

    dockerState.getImageCalls = [];
    const fallback = makeDockerInstance("fallback");
    await new mod.default("   ").exec(fallback);
    expect(dockerState.getImageCalls).toEqual(["fallback"]);

    await expect(new mod.default().exec(makeDockerInstance(undefined))).rejects.toThrow("TXT_CODE_17be5f70");
    await expect(new mod.default("   ").exec(makeDockerInstance(""))).rejects.toThrow("TXT_CODE_17be5f70");
  });

  it("exec 在镜像存在时直接返回，不存在时拉取并等待", async () => {
    const existing = makeDockerInstance("exists");
    await new mod.default().exec(existing);
    expect(dockerState.pullCalls).toEqual([]);
    expect(existing.asynchronousTask).toBeUndefined();

    dockerState.inspectSizes = [0, 0, 5];
    const instance = makeDockerInstance("nginx:latest");
    const command = new mod.default();
    await command.exec(instance);
    expect(dockerState.pullCalls).toEqual([{ name: "nginx:latest", options: {} }]);
    expect(instance.printed).toEqual([
      { level: "CONTAINER", message: "TXT_CODE_2fa46b8cnginx:latest" },
      { level: "CONTAINER", message: "TXT_CODE_977cb449" },
      { level: "CONTAINER", message: "TXT_CODE_977cb449" },
      { level: "CONTAINER", message: "TXT_CODE_c68b0bef" },
    ]);
    expect(sleepState.calls).toEqual([3000]);
    expect(instance.asynchronousTask).toBeUndefined();
    expect(command.stopFlag).toBe(true);
  });

  it("exec 在拉取失败时抛出带错误详情的异常，并在启动计数变化时静默返回", async () => {
    dockerState.inspectSizes = [0];
    dockerState.pullError = new Error("pull failed");
    const failing = makeDockerInstance("nginx");
    await expect(new mod.default().exec(failing)).rejects.toThrow("TXT_CODE_db37b7f9\npull failed");
    expect(failing.asynchronousTask).toBeUndefined();

    dockerState.pullError = undefined;
    dockerState.inspectSizes = [0, 5];
    const changed = makeDockerInstance("nginx");
    dockerState.onPull = () => {
      changed.startCount = 1;
    };
    await new mod.default().exec(changed);
    expect(changed.printed.some((entry) => entry.message === "TXT_CODE_c68b0bef")).toBe(false);
    expect(changed.asynchronousTask).toBeUndefined();

    dockerState.inspectSizes = [0];
    dockerState.pullError = new Error("changed then failed");
    const changedError = makeDockerInstance("nginx");
    dockerState.onPull = () => {
      changedError.startCount = 1;
    };
    await expect(new mod.default().exec(changedError)).resolves.toBeUndefined();
    expect(changedError.asynchronousTask).toBeUndefined();
  });

  it("awaitImageDone 成功、重试、达到次数上限与停止标志", async () => {
    dockerState.inspectSizes = [5];
    const immediate = makeDockerInstance("nginx");
    await expect(new mod.default().awaitImageDone(immediate, "nginx")).resolves.toBe(true);
    expect(immediate.printed).toHaveLength(1);
    expect(sleepState.calls).toEqual([]);

    sleepState.calls = [];
    dockerState.inspectSizes = [0, 0, 5];
    const retried = makeDockerInstance("nginx");
    await expect(new mod.default().awaitImageDone(retried, "nginx")).resolves.toBe(true);
    expect(retried.printed).toHaveLength(3);
    expect(sleepState.calls).toEqual([3000, 3000]);

    sleepState.calls = [];
    dockerState.defaultSize = 0;
    const timedOut = makeDockerInstance("nginx");
    await expect(new mod.default().awaitImageDone(timedOut, "nginx")).rejects.toThrow("TXT_CODE_4cc91afe");
    expect(timedOut.printed).toHaveLength(600);
    expect(sleepState.calls).toHaveLength(599);

    sleepState.calls = [];
    const stopped = new mod.default();
    stopped.stopFlag = true;
    const stoppedInstance = makeDockerInstance("nginx");
    await expect(stopped.awaitImageDone(stoppedInstance, "nginx")).rejects.toThrow("TXT_CODE_361a79c6");
    expect(stoppedInstance.printed).toHaveLength(1);
    expect(sleepState.calls).toEqual([]);
  });

  it("stop/stopped 清除异步任务并设置停止标志", async () => {
    const command = new mod.default();
    const instance = makeDockerInstance("nginx");
    instance.asynchronousTask = command;
    command.stopped(instance);
    expect(command.stopFlag).toBe(true);
    expect(instance.asynchronousTask).toBeUndefined();

    const second = new mod.default();
    const secondInstance = makeDockerInstance("nginx");
    secondInstance.asynchronousTask = second;
    await second.stop(secondInstance);
    expect(second.stopFlag).toBe(true);
    expect(secondInstance.asynchronousTask).toBeUndefined();
  });

  it("exec 等待镜像超时后按拉取错误格式抛出", async () => {
    dockerState.defaultSize = 0;
    dockerState.pullError = undefined;
    const command = new mod.default();
    command.stopFlag = true;
    const instance = makeDockerInstance("nginx");
    await expect(command.exec(instance)).rejects.toThrow("TXT_CODE_db37b7f9\nTXT_CODE_361a79c6");
    expect(instance.asynchronousTask).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- *
 * instances/commands/install-command
 * -------------------------------------------------------------------------- */

interface InstallInstanceLike {
  instanceUuid: string;
  config: { nickname: string };
  startCount: number;
  asynchronousTask: unknown;
  instanceStatus: number;
  lock: boolean;
  cwdPath: string | null;
  printed: Array<{ level: string; message: string }>;
  failures: unknown[];
  failureMode: "throw" | "return" | "record";
  status(value?: number): number;
  setLock(value: boolean): void;
  println(level: string, message: string): void;
  failure(err: unknown): unknown;
  hasCwdPath(): boolean;
  absoluteCwdPath(): string;
}

interface InstallTaskHandle {
  start(): Promise<unknown>;
  wait(): Promise<unknown>;
  stop(): Promise<void>;
}
type InstallTaskCtor = new (
  nickname: string,
  targetLink: string | undefined,
  setupInfo: unknown,
  value: InstallInstanceLike
) => InstallTaskHandle;
interface InstallParams {
  targetLink?: string;
  setupInfo?: unknown;
  [key: string]: unknown;
}
interface InstallCommandLike {
  installTask: InstallTaskHandle | undefined;
  restoreStoppedState(value: InstallInstanceLike): void;
  failInstall(value: InstallInstanceLike, err: Error): never;
  ensureInstallSlot(value: InstallInstanceLike): void;
  assertInstallParams(value: InstallParams | undefined): InstallParams;
  validateInstallSource(value: InstallInstanceLike, params: InstallParams): Promise<void>;
  markInstallRunning(value: InstallInstanceLike): void;
  assertInstallIsolation(value: InstallInstanceLike): Promise<void>;
  sameWorkspacePath(first: string, second: string): boolean;
  prepareWorkspace(value: InstallInstanceLike): Promise<void>;
  openInstallTask(value: InstallInstanceLike, params: InstallParams): InstallTaskHandle;
  runInstallTask(value: InstallInstanceLike, params: InstallParams): Promise<void>;
  printInstallError(value: InstallInstanceLike, err: unknown): void;
  exec(value: InstallInstanceLike, params: InstallParams | undefined): Promise<unknown>;
  stop(value: InstallInstanceLike): Promise<void>;
}
interface InstallCommandModule {
  default: new () => InstallCommandLike;
  setQuickInstallTaskCtor(ctor: InstallTaskCtor): void;
}

interface I18nState {
  calls: Array<{ key: string; options: unknown }>;
}
interface IsolationState {
  calls: InstallInstanceLike[];
  error: unknown;
}
interface UrlState {
  urls: string[];
  safe: boolean;
  error: unknown;
}
interface SafeRemoveState {
  targets: string[];
  error: unknown;
}
interface TaskState {
  ctorArgs: Array<[string, string | undefined, unknown, InstallInstanceLike]>;
  startCalls: number;
  waitCalls: number;
  stopCalls: number;
  startError: unknown;
  waitError: unknown;
  stopError: unknown;
  onStart: (() => void) | undefined;
}

function makeInstallInstance(
  options: {
    uuid?: string;
    status?: number;
    asyncTask?: unknown;
    cwdPath?: string | null;
    nickname?: string;
    failureMode?: "throw" | "return" | "record";
  } = {}
): InstallInstanceLike {
  const instance: InstallInstanceLike = {
    instanceUuid: options.uuid ?? "instance-1",
    config: { nickname: options.nickname ?? "nick" },
    startCount: 0,
    asynchronousTask: options.asyncTask,
    instanceStatus: options.status ?? 0,
    lock: false,
    cwdPath: options.cwdPath === undefined ? null : options.cwdPath,
    printed: [],
    failures: [],
    failureMode: options.failureMode ?? "throw",
    status(value?: number): number {
      if (value !== undefined) this.instanceStatus = value;
      return this.instanceStatus;
    },
    setLock(value: boolean): void {
      this.lock = value;
    },
    println(level: string, message: string): void {
      this.printed.push({ level, message });
    },
    failure(err: unknown): unknown {
      this.failures.push(err);
      if (this.failureMode === "throw") throw err;
      if (this.failureMode === "return") return err;
      return undefined;
    },
    hasCwdPath(): boolean {
      return this.cwdPath !== null;
    },
    absoluteCwdPath(): string {
      return this.cwdPath ?? "";
    },
  };
  return instance;
}

function makeTaskCtor(state: TaskState): InstallTaskCtor {
  return class FakeInstallTask implements InstallTaskHandle {
    constructor(nickname: string, targetLink: string | undefined, setupInfo: unknown, value: InstallInstanceLike) {
      state.ctorArgs.push([nickname, targetLink, setupInfo, value]);
    }
    async start(): Promise<unknown> {
      state.startCalls += 1;
      if (state.onStart) state.onStart();
      if (state.startError) throw state.startError;
      return "started";
    }
    async wait(): Promise<unknown> {
      state.waitCalls += 1;
      if (state.waitError) throw state.waitError;
      return "waited";
    }
    async stop(): Promise<void> {
      state.stopCalls += 1;
      if (state.stopError) throw state.stopError;
    }
  };
}

const installMocks: Record<string, string> = {
  "platform/i18next-translate": String.raw`
const api = {};
var state = { calls: [] };
api.state = state;
api.$t = function (key, options) {
  state.calls.push({ key: key, options: options });
  if (options && "err" in options) return key + ":" + String(options.err);
  return key;
};
export default api;
`,
  "instances/lifecycle/instance-isolation": String.raw`
const api = {};
var state = { calls: [], error: undefined };
api.state = state;
api.assertInstanceStartIsolation = async function (value) {
  state.calls.push(value);
  if (state.error) throw state.error;
};
export default api;
`,
  "security/url-dns": String.raw`
const api = {};
var state = { urls: [], safe: true, error: undefined };
api.state = state;
api.checkSafeUrl = async function (url) {
  state.urls.push(url);
  if (state.error) throw state.error;
  return state.safe;
};
export default api;
`,
  "instances/lifecycle/instance-status": String.raw`
const api = {};
api.default = { STATUS_STOP: 0, STATUS_BUSY: 1, STATUS_RUNNING: 2 };
export default api;
`,
  "shared/safe-remove": String.raw`
const api = {};
var state = { targets: [], error: undefined };
api.state = state;
api.safeRemove = async function (target) {
  state.targets.push(target);
  if (state.error) throw state.error;
};
export default api;
`,
};

describe("覆盖率补充：instances/commands/install-command", () => {
  const harness = createMockModuleRoot("instances/commands/install-command", installMocks);
  roots.push(harness.moduleRoot);
  const mod = harness.localRequire("instances/commands/install-command") as InstallCommandModule;
  const i18nState = (harness.localRequire("platform/i18next-translate") as { state: I18nState }).state;
  const isolationState = (harness.localRequire("instances/lifecycle/instance-isolation") as { state: IsolationState })
    .state;
  const urlState = (harness.localRequire("security/url-dns") as { state: UrlState }).state;
  const safeRemoveState = (harness.localRequire("shared/safe-remove") as { state: SafeRemoveState }).state;
  const fsExtra = requireCjs("fs-extra") as {
    readdir: unknown;
    lstat: unknown;
    realpath: unknown;
  };
  const workRoots: string[] = [];

  beforeEach(() => {
    i18nState.calls = [];
    isolationState.calls = [];
    isolationState.error = undefined;
    urlState.urls = [];
    urlState.safe = true;
    urlState.error = undefined;
    safeRemoveState.targets = [];
    safeRemoveState.error = undefined;
    mod.setQuickInstallTaskCtor(makeTaskCtor(newTaskState()));
  });

  afterEach(() => {
    for (const root of workRoots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  function newTaskState(): TaskState {
    return {
      ctorArgs: [],
      startCalls: 0,
      waitCalls: 0,
      stopCalls: 0,
      startError: undefined,
      waitError: undefined,
      stopError: undefined,
      onStart: undefined,
    };
  }

  function workspace(entries: string[] = []): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "c2-install-"));
    workRoots.push(root);
    for (const entry of entries) {
      const target = path.join(root, entry);
      if (entry.endsWith("/")) fs.mkdirSync(target, { recursive: true });
      else fs.writeFileSync(target, "x");
    }
    return root;
  }

  it("ensureInstallSlot/assertInstallParams/failInstall 分支", () => {
    const command = new mod.default();
    const notStopped = makeInstallInstance({ status: 1, failureMode: "throw" });
    expect(() => command.ensureInstallSlot(notStopped)).toThrow("TXT_CODE_general_update.statusErr_notStop");
    expect(notStopped.failures).toHaveLength(1);

    const busy = makeInstallInstance({ asyncTask: {}, failureMode: "throw" });
    expect(() => command.ensureInstallSlot(busy)).toThrow("TXT_CODE_general_update.statusErr_otherProgress");

    // 即使替身 failure 不抛出，failInstall 也必须抛出，避免安装继续执行。
    const recording = makeInstallInstance({ status: 1, failureMode: "record" });
    expect(() => command.ensureInstallSlot(recording)).toThrow("TXT_CODE_general_update.statusErr_notStop");
    expect(recording.failures).toHaveLength(1);

    expect(command.ensureInstallSlot(makeInstallInstance())).toBeUndefined();

    const params = { targetLink: "https://example.invalid" };
    expect(command.assertInstallParams(params)).toBe(params);
    expect(() => command.assertInstallParams(undefined)).toThrow("GeneralInstallCommand: No params");

    const throwing = makeInstallInstance({ failureMode: "throw" });
    expect(() => command.failInstall(throwing, new Error("fail"))).toThrow("fail");
    const recordingFailure = makeInstallInstance({ failureMode: "record" });
    expect(() => command.failInstall(recordingFailure, new Error("recorded"))).toThrow("recorded");
    expect(recordingFailure.failures).toHaveLength(1);
  });

  it("markInstallRunning/restoreStoppedState/validateInstallSource", async () => {
    const command = new mod.default();
    const instance = makeInstallInstance();
    command.markInstallRunning(instance);
    expect(instance.lock).toBe(true);
    expect(instance.status()).toBe(1);

    instance.asynchronousTask = command;
    command.restoreStoppedState(instance);
    expect(instance.asynchronousTask).toBeUndefined();
    expect(instance.lock).toBe(false);
    expect(instance.status()).toBe(0);

    await expect(command.validateInstallSource(instance, {})).resolves.toBeUndefined();
    expect(urlState.urls).toEqual([]);
    await expect(command.validateInstallSource(instance, { targetLink: "https://safe" })).resolves.toBeUndefined();
    expect(urlState.urls).toEqual(["https://safe"]);

    urlState.safe = false;
    const throwing = makeInstallInstance({ failureMode: "throw" });
    await expect(command.validateInstallSource(throwing, { targetLink: "https://unsafe" })).rejects.toThrow(
      "TXT_CODE_3fe1b194"
    );
    expect(throwing.failures).toHaveLength(1);
    const recording = makeInstallInstance({ failureMode: "record" });
    await expect(command.validateInstallSource(recording, { targetLink: "https://unsafe" })).rejects.toThrow(
      "TXT_CODE_3fe1b194"
    );
    expect(recording.failures).toHaveLength(1);
  });

  it("assertInstallIsolation 拒绝 global0001 并转发隔离检查失败", async () => {
    const command = new mod.default();
    await expect(command.assertInstallIsolation(makeInstallInstance({ uuid: "global0001" }))).rejects.toThrow(
      "Global instance installation is disabled"
    );
    expect(isolationState.calls).toEqual([]);

    const instance = makeInstallInstance();
    await expect(command.assertInstallIsolation(instance)).resolves.toBeUndefined();
    expect(isolationState.calls).toEqual([instance]);

    isolationState.error = new Error("isolation denied");
    await expect(command.assertInstallIsolation(makeInstallInstance())).rejects.toThrow("isolation denied");
  });

  it("sameWorkspacePath 支持路径归一化与 win32 大小写不敏感", () => {
    const command = new mod.default();
    expect(command.sameWorkspacePath("/tmp/a", "/tmp/a")).toBe(true);
    expect(command.sameWorkspacePath("/tmp/a/../b", "/tmp/b")).toBe(true);
    expect(command.sameWorkspacePath("/tmp/a", "/tmp/b")).toBe(false);

    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "win32", configurable: true });
    try {
      expect(command.sameWorkspacePath("/tmp/A", "/tmp/a")).toBe(true);
      expect(command.sameWorkspacePath("/tmp/A", "/tmp/b")).toBe(false);
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
    }
  });

  it("prepareWorkspace 校验工作目录真实性与符号链接并清理条目", async () => {
    const command = new mod.default();
    await expect(command.prepareWorkspace(makeInstallInstance())).rejects.toThrow("Instance workspace does not exist");

    const filePath = workspace(["file.txt"]);
    await expect(
      command.prepareWorkspace(makeInstallInstance({ cwdPath: path.join(filePath, "file.txt") }))
    ).rejects.toThrow("Instance installation requires a real workspace directory");

    const linkRoot = workspace(["target/"]);
    const linkPath = path.join(linkRoot, "link");
    fs.symlinkSync(path.join(linkRoot, "target"), linkPath, "dir");
    await expect(command.prepareWorkspace(makeInstallInstance({ cwdPath: linkPath }))).rejects.toThrow(
      "Instance installation requires a real workspace directory"
    );

    const realRoot = workspace(["target/"]);
    const realLink = path.join(realRoot, "link");
    fs.symlinkSync(path.join(realRoot, "target"), realLink, "dir");
    const nested = path.join(realLink, "inside");
    fs.mkdirSync(nested);
    await expect(command.prepareWorkspace(makeInstallInstance({ cwdPath: nested }))).rejects.toThrow(
      "Instance installation refuses a symlinked workspace path"
    );

    const invalidRoot = workspace(["a.txt"]);
    const originalReaddir = fsExtra.readdir;
    fsExtra.readdir = async (): Promise<string[]> => ["a/b"];
    try {
      await expect(command.prepareWorkspace(makeInstallInstance({ cwdPath: invalidRoot }))).rejects.toThrow(
        "Instance installation encountered an invalid workspace entry"
      );
      expect(safeRemoveState.targets).toEqual([]);
    } finally {
      fsExtra.readdir = originalReaddir;
    }

    const validRoot = workspace(["a.txt", "sub/"]);
    const instance = makeInstallInstance({ cwdPath: validRoot });
    await expect(command.prepareWorkspace(instance)).resolves.toBeUndefined();
    expect(safeRemoveState.targets.sort()).toEqual(
      [path.join(fs.realpathSync(validRoot), "a.txt"), path.join(fs.realpathSync(validRoot), "sub")].sort()
    );
    expect(isolationState.calls).toEqual([instance]);
  });

  it("openInstallTask 要求任务构造器并透传参数", () => {
    const command = new mod.default();
    const instance = makeInstallInstance({ nickname: "nick" });
    mod.setQuickInstallTaskCtor(undefined as unknown as InstallTaskCtor);
    expect(() => command.openInstallTask(instance, { targetLink: "https://x" })).toThrow(
      "Quick install task is not configured"
    );

    const taskState = newTaskState();
    mod.setQuickInstallTaskCtor(makeTaskCtor(taskState));
    const task = command.openInstallTask(instance, { targetLink: "https://x", setupInfo: { a: 1 } });
    expect(typeof task.start).toBe("function");
    expect(taskState.ctorArgs).toEqual([["nick", "https://x", { a: 1 }, instance]]);
  });

  it("runInstallTask 设置异步任务、启动并等待，printInstallError 带上错误", async () => {
    const command = new mod.default();
    const instance = makeInstallInstance();
    const taskState = newTaskState();
    mod.setQuickInstallTaskCtor(makeTaskCtor(taskState));

    await command.runInstallTask(instance, { targetLink: "https://x" });
    expect(taskState.startCalls).toBe(1);
    expect(taskState.waitCalls).toBe(1);
    expect(instance.asynchronousTask).toBe(command);
    expect(command.installTask).toBeInstanceOf(Object);
    expect(instance.printed).toEqual([
      { level: "TXT_CODE_1704ea49", message: "TXT_CODE_906c5d6a" },
      { level: "TXT_CODE_1704ea49", message: "TXT_CODE_b9ca022b" },
    ]);

    command.printInstallError(instance, new Error("boom"));
    expect(instance.printed[2]).toEqual({
      level: "TXT_CODE_general_update.update",
      message: "TXT_CODE_general_update.error:Error: boom",
    });
  });

  it("exec 在前置槽位/参数/URL 校验失败时抛错", async () => {
    const notStopped = makeInstallInstance({ status: 1 });
    await expect(new mod.default().exec(notStopped, {})).rejects.toThrow("TXT_CODE_general_update.statusErr_notStop");
    expect(isolationState.calls).toEqual([]);

    const busy = makeInstallInstance({ asyncTask: {} });
    await expect(new mod.default().exec(busy, {})).rejects.toThrow("TXT_CODE_general_update.statusErr_otherProgress");

    await expect(new mod.default().exec(makeInstallInstance(), undefined)).rejects.toThrow(
      "GeneralInstallCommand: No params"
    );

    const unsafe = makeInstallInstance();
    urlState.safe = false;
    await expect(new mod.default().exec(unsafe, { targetLink: "https://unsafe" })).rejects.toThrow("TXT_CODE_3fe1b194");

    urlState.safe = true;
    const safeInstance = makeInstallInstance({ cwdPath: workspace() });
    await expect(new mod.default().exec(safeInstance, { targetLink: "https://safe" })).resolves.toBeUndefined();
    expect(isolationState.calls).toContain(safeInstance);
  });

  it("exec 成功安装时标记运行态并在 finally 恢复", async () => {
    const command = new mod.default();
    const taskState = newTaskState();
    mod.setQuickInstallTaskCtor(makeTaskCtor(taskState));
    const root = workspace(["old.txt"]);
    const instance = makeInstallInstance({ cwdPath: root });
    taskState.onStart = () => {
      expect(instance.status()).toBe(1);
      expect(instance.lock).toBe(true);
      expect(instance.asynchronousTask).toBe(command);
    };

    await expect(
      command.exec(instance, { targetLink: "https://safe", setupInfo: { mode: 1 } })
    ).resolves.toBeUndefined();
    expect(isolationState.calls).toEqual([instance, instance]);
    expect(urlState.urls).toEqual(["https://safe"]);
    expect(taskState.startCalls).toBe(1);
    expect(taskState.waitCalls).toBe(1);
    expect(taskState.ctorArgs).toEqual([["nick", "https://safe", { mode: 1 }, instance]]);
    expect(safeRemoveState.targets).toEqual([path.join(fs.realpathSync(root), "old.txt")]);
    expect(instance.status()).toBe(0);
    expect(instance.lock).toBe(false);
    expect(instance.asynchronousTask).toBeUndefined();
  });

  it("exec 捕获隔离/工作目录/任务异常并打印错误，恢复状态", async () => {
    const command = new mod.default();
    const isolationFailure = makeInstallInstance();
    isolationState.error = new Error("isolation denied");
    await expect(command.exec(isolationFailure, {})).resolves.toBeUndefined();
    expect(isolationFailure.printed.at(-1)?.message).toContain("isolation denied");
    expect(isolationFailure.status()).toBe(0);
    expect(isolationFailure.asynchronousTask).toBeUndefined();

    isolationState.error = undefined;
    const badWorkspace = makeInstallInstance({ cwdPath: path.join(workspace(["file.txt"]), "file.txt") });
    await expect(command.exec(badWorkspace, {})).resolves.toBeUndefined();
    expect(badWorkspace.printed.at(-1)?.message).toContain("real workspace directory");
    expect(badWorkspace.asynchronousTask).toBeUndefined();

    const taskState = newTaskState();
    mod.setQuickInstallTaskCtor(makeTaskCtor(taskState));
    taskState.waitError = new Error("task failed");
    const taskFailure = makeInstallInstance({ cwdPath: workspace() });
    await expect(command.exec(taskFailure, {})).resolves.toBeUndefined();
    expect(taskFailure.printed.at(-1)?.message).toContain("task failed");
    expect(taskFailure.status()).toBe(0);
    expect(taskFailure.lock).toBe(false);
    expect(taskFailure.asynchronousTask).toBeUndefined();
  });

  it("stop 在无任务与有任务时都恢复状态并幂等停止", async () => {
    const command = new mod.default();
    const noTask = makeInstallInstance({ status: 1 });
    noTask.asynchronousTask = command;
    noTask.lock = true;
    await expect(command.stop(noTask)).resolves.toBeUndefined();
    expect(noTask.printed).toEqual([
      { level: "TXT_CODE_general_update.update", message: "TXT_CODE_general_update.killProcess" },
    ]);
    expect(noTask.status()).toBe(0);
    expect(noTask.lock).toBe(false);
    expect(noTask.asynchronousTask).toBeUndefined();

    const taskState = newTaskState();
    mod.setQuickInstallTaskCtor(makeTaskCtor(taskState));
    const instance = makeInstallInstance({ cwdPath: workspace() });
    await command.runInstallTask(instance, {});
    const task = command.installTask;
    expect(task).toBeDefined();
    await command.stop(instance);
    expect(taskState.stopCalls).toBe(1);
    expect(command.installTask).toBeUndefined();
  });
});

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});
