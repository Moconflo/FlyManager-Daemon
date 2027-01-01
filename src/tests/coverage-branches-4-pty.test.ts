/**
 * 覆盖率补充测试：instances/pty/pty-process-adapter。
 * 使用假子进程/假流与 fresh isolated native ESM loader，不执行真实 PTY 程序。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcess } from "node:child_process";
import * as nodeFs from "node:fs";
import * as nodeOs from "node:os";
import * as nodePath from "node:path";
import { createRequire } from "node:module";

const requireCjs = createRequire(nodePath.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

const currentUid = typeof process.getuid === "function" ? process.getuid() : undefined;
const currentGid = typeof process.getgid === "function" ? process.getgid() : undefined;

interface PipeClientLike extends EventEmitter {
  write(value: Buffer): boolean;
  destroy(): void;
}

interface FakeChild extends EventEmitter {
  stdout: PassThrough | null;
  stderr: PassThrough | null;
  stdin: { write(value: string | Buffer): boolean } | null;
  exitCode: number | null;
  pid: number;
  kill(signal?: string): boolean;
}

interface ChildBundle {
  child: FakeChild;
  killed: string[];
  stdinWrites: Array<string | Buffer>;
}

interface FakeReadline extends EventEmitter {
  close(): void;
}

interface FakeChildOptions {
  stdout?: PassThrough | null;
  stderr?: PassThrough | null;
  stdin?: { write(value: string | Buffer): boolean } | null;
  exitCode?: number | null;
  pid?: number;
}

function makeFakeChild(options: FakeChildOptions = {}): ChildBundle {
  const killed: string[] = [];
  const stdinWrites: Array<string | Buffer> = [];
  const child = new EventEmitter() as FakeChild;
  const defaultStdin = {
    write(value: string | Buffer): boolean {
      stdinWrites.push(value);
      return true;
    },
  };
  child.stdout = options.stdout !== undefined ? options.stdout : new PassThrough();
  child.stderr = options.stderr !== undefined ? options.stderr : new PassThrough();
  child.stdin = options.stdin !== undefined ? options.stdin : defaultStdin;
  child.exitCode = options.exitCode ?? null;
  child.pid = options.pid ?? 12345;
  child.kill = (signal?: string) => {
    killed.push(signal ?? "");
    return true;
  };
  return { child, killed, stdinWrites };
}

interface FsStatLike {
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
  isFIFO(): boolean;
  mode: number;
  uid: number;
}

function makeStat(options: Partial<FsStatLike> = {}): FsStatLike {
  return {
    isDirectory: () => false,
    isSymbolicLink: () => false,
    isFIFO: () => false,
    mode: 0,
    uid: 0,
    ...options,
  };
}

interface FsExtraTestModule {
  existsSync(path: string): boolean;
  open(path: string, flags: string | number): Promise<number>;
  fstat(fd: number): Promise<FsStatLike>;
  close(fd: number): Promise<void>;
  createWriteStream(path: string, options: { fd: number }): PipeClientLike;
  readFileSync(path: string, encoding: string): string;
  lstatSync(path: string): FsStatLike;
  mkdirSync(path: string, options?: unknown): void;
  chownSync(path: string, uid: number, gid: number): void;
  chmodSync(path: string, mode: number): void;
  remove(path: string, callback: (err: unknown) => void): void;
}

interface OsTestModule {
  platform(): string;
}

interface ChildProcessTestModule {
  spawn(...args: unknown[]): ChildProcess;
}

interface RunAsResult {
  uid: number;
  gid: number;
  isEnableRunAs: boolean;
  runAsName?: string;
}

interface LinuxSystemModule {
  getRunAsUserParams(value: unknown): Promise<RunAsResult>;
}

interface PtyInstanceConfig {
  startCommand: string;
  runAs?: string;
  ie: string;
  oe: string;
  terminalOption: {
    pty: boolean;
    ptyWindowCol: number;
    ptyWindowRow: number;
  };
}

interface PtyInstanceLike {
  instanceUuid: string;
  config: PtyInstanceConfig;
  println(level: string, message: string): void;
  failure(error: unknown): never;
  started(value: unknown): void;
  absoluteCwdPath(): string;
  hasCwdPath(): boolean;
  parseTextParams(text: string): string;
  generateEnv(): NodeJS.ProcessEnv;
  forceExec(value: unknown): Promise<unknown>;
  forceExecDefault(): Promise<unknown>;
  execPreset(action: string): Promise<unknown>;
}

interface InstanceLog {
  level: string;
  message: string;
}

interface PtyInstanceBundle {
  instance: PtyInstanceLike;
  logs: InstanceLog[];
  failures: unknown[];
  forced: unknown[];
  presets: string[];
  started: unknown[];
}

function makePtyInstance(cwd: string, overrides: Partial<PtyInstanceConfig> = {}): PtyInstanceBundle {
  const logs: InstanceLog[] = [];
  const failures: unknown[] = [];
  const forced: unknown[] = [];
  const presets: string[] = [];
  const started: unknown[] = [];
  const config: PtyInstanceConfig = {
    startCommand: "cmd arg",
    runAs: "appuser",
    ie: "utf-8",
    oe: "utf-8",
    terminalOption: { pty: true, ptyWindowCol: 80, ptyWindowRow: 24 },
    ...overrides,
  };
  const instance: PtyInstanceLike = {
    instanceUuid: "pty-uuid",
    config,
    println: (level: string, message: string) => {
      logs.push({ level, message });
    },
    failure: (error: unknown): never => {
      failures.push(error);
      throw error;
    },
    started: (value: unknown) => {
      started.push(value);
    },
    absoluteCwdPath: () => cwd,
    hasCwdPath: () => true,
    parseTextParams: (text: string) => text,
    generateEnv: () => ({ TEST_ENV: "1" }),
    forceExec: async (value: unknown) => {
      forced.push(value);
      return undefined;
    },
    forceExecDefault: async () => {
      forced.push(undefined);
      return undefined;
    },
    execPreset: async (action: string) => {
      presets.push(action);
      return undefined;
    },
  };
  return { instance, logs, failures, forced, presets, started };
}

interface GoPtyProcessAdapterLike {
  process: FakeChild;
  pid: number;
  pipeName: string;
  expectedUid: unknown;
  pipeClient?: PipeClientLike | undefined;
  ready(): Promise<unknown>;
  openNamedPipe(value5: string | number): Promise<number>;
  resize(num: number, num2: number): void;
  writeToNamedPipe(value: Buffer): void;
  write(value: string | Buffer): boolean | undefined;
  kill(flag?: string): boolean;
  reportedProcessBelongsToInstance(): boolean;
  destroy(): Promise<void>;
  clearEmitter(flag: unknown): void;
  listenerCount(event: string): number;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  emit(event: string, ...args: unknown[]): boolean;
}

interface GoPtyCtor {
  new (process2: FakeChild, pid: number, pipeName: string, expectedUid: unknown): GoPtyProcessAdapterLike;
}

interface Utils2Like {
  readPtySubProcessConfig(child: FakeChild): Promise<{ pid: number }>;
  createProcess(value: PtyInstanceLike): Promise<void>;
  assertStartable(value: PtyInstanceLike): void;
  ensureWorkingDirectory(value: PtyInstanceLike): void;
  redirectWhenPtyUnavailable(value: PtyInstanceLike): Promise<boolean>;
  ptyCommandList(value: PtyInstanceLike): string[];
  createPipeName(stat: { uid: number; gid: number }): string;
  assertPipeDirectory(targetPath: string, uid: unknown, target: boolean): void;
  ptyParameters(value: PtyInstanceLike, commands: string[], pipeName: string): string[];
  writeStartLog(value: PtyInstanceLike, commands: string[], parameters: string[], stat: { runAsName?: unknown }): void;
  printRunAsHint(value: PtyInstanceLike, stat: { isEnableRunAs?: boolean; runAsName?: unknown }): void;
  spawnPty(value: PtyInstanceLike, parameters: string[], extra: Record<string, unknown>): FakeChild | null;
}

interface PtyModule {
  default: new () => Utils2Like;
  GoPtyProcessAdapter: GoPtyCtor;
}

interface PtyLoadOptions {
  runAs?: (value: unknown) => Promise<RunAsResult>;
}

interface PtyLoadResult {
  module: PtyModule;
  ptyPath: string;
}

function loadPty(options: PtyLoadOptions = {}): PtyLoadResult {
  const req = runtime.createIsolatedTestLoader();
  const utils = req("shared/get-linux-system") as LinuxSystemModule;
  const defaultResult: RunAsResult = {
    uid: currentUid ?? 1001,
    gid: currentGid ?? 1001,
    isEnableRunAs: true,
    runAsName: "appuser",
  };
  const provider =
    options.runAs ??
    (async () => {
      await Promise.resolve();
      return defaultResult;
    });
  utils.getRunAsUserParams = provider;
  const ptyPath = (req("platform/pty-path-frpc") as { PTY_PATH: string }).PTY_PATH;
  const module = req("instances/pty/pty-process-adapter") as PtyModule;
  return { module, ptyPath };
}

function fsExtraForTest(): FsExtraTestModule {
  return requireCjs("fs-extra") as FsExtraTestModule;
}

/** 非 Linux 平台路径使用普通文件写句柄；Linux 上显式用 android 覆盖，保持该覆盖率用例的测试语义。 */
function mockNonLinuxPlatform(): void {
  if (process.platform !== "linux") return;
  const osModule = requireCjs("os") as OsTestModule;
  vi.spyOn(osModule, "platform").mockReturnValue("android");
}

describe("覆盖率补充：instances/pty/pty-process-adapter GoPtyProcessAdapter", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), "fly-c2-pty-"));
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    // 子进程退出与临时目录清理存在时序竞争：等待一个事件循环并重试，避免偶发 ENOTEMPTY。
    await new Promise((resolve) => setTimeout(resolve, 25));
    try {
      nodeFs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // best-effort：残留目录位于系统临时区，由系统回收
    }
  });

  it("构造时转发 stdout/stderr/exit 事件并完成命名管道初始化", async () => {
    mockNonLinuxPlatform();
    const load = loadPty();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const { child } = makeFakeChild({ stdout, stderr });
    const pipeName = nodePath.join(tempDir, "pipe-ok");
    const adapter = new load.module.GoPtyProcessAdapter(child, 4321, pipeName, currentUid ?? 1001);
    await adapter.ready();
    expect(nodeFs.existsSync(pipeName)).toBe(true);
    const data: unknown[] = [];
    const exits: unknown[] = [];
    adapter.on("data", (value) => data.push(value));
    adapter.on("exit", (value) => exits.push(value));
    stdout.emit("data", Buffer.from("out"));
    stderr.emit("data", Buffer.from("err"));
    child.emit("exit", 7);
    expect(data).toEqual([Buffer.from("out"), Buffer.from("err")]);
    expect(exits).toEqual([7]);
    expect(adapter.pid).toBe(4321);
    await adapter.destroy();
  });

  it("linux 下校验 FIFO 与 UID，并接受非整数 expectedUid 回退到 getuid", async () => {
    const load = loadPty();
    const fsExtraModule = fsExtraForTest();
    const osModule = requireCjs("os") as OsTestModule;
    vi.spyOn(osModule, "platform").mockReturnValue("linux");
    const expected = currentUid ?? 1001;
    const fstat = vi.spyOn(fsExtraModule, "fstat");
    fstat.mockResolvedValue(makeStat({ isFIFO: () => true, uid: expected }));

    const first = makeFakeChild({ stdout: null, stderr: null });
    const firstPipe = nodePath.join(tempDir, "pipe-linux-1");
    nodeFs.writeFileSync(firstPipe, "");
    const firstAdapter = new load.module.GoPtyProcessAdapter(first.child, 1, firstPipe, expected);
    await expect(firstAdapter.ready()).resolves.toBeUndefined();
    await firstAdapter.destroy();

    fstat.mockResolvedValue(makeStat({ isFIFO: () => true, uid: currentUid ?? 1001 }));
    const fallback = makeFakeChild({ stdout: null, stderr: null });
    const fallbackPipe = nodePath.join(tempDir, "pipe-linux-2");
    nodeFs.writeFileSync(fallbackPipe, "");
    const originalGetuid = process.getuid;
    Object.defineProperty(process, "getuid", { value: undefined, configurable: true });
    try {
      const fallbackAdapter = new load.module.GoPtyProcessAdapter(fallback.child, 2, fallbackPipe, "not-an-integer");
      await expect(fallbackAdapter.ready()).resolves.toBeUndefined();
      await fallbackAdapter.destroy();
    } finally {
      Object.defineProperty(process, "getuid", {
        value: originalGetuid,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  });

  it("linux 下非 FIFO、UID 不匹配与 fstat 失败均拒绝 ready", async () => {
    const load = loadPty();
    const fsExtraModule = fsExtraForTest();
    const osModule = requireCjs("os") as OsTestModule;
    vi.spyOn(osModule, "platform").mockReturnValue("linux");
    const expected = currentUid ?? 1001;
    const fstat = vi.spyOn(fsExtraModule, "fstat");

    fstat.mockResolvedValue(makeStat({ isFIFO: () => false, uid: expected }));
    const notFifo = makeFakeChild({ stdout: null, stderr: null });
    const notFifoPipe = nodePath.join(tempDir, "pipe-not-fifo");
    nodeFs.writeFileSync(notFifoPipe, "");
    const notFifoAdapter = new load.module.GoPtyProcessAdapter(notFifo.child, 1, notFifoPipe, expected);
    await expect(notFifoAdapter.ready()).rejects.toThrow("instance-owned FIFO");

    fstat.mockResolvedValue(makeStat({ isFIFO: () => true, uid: expected + 1 }));
    const wrongUid = makeFakeChild({ stdout: null, stderr: null });
    const wrongUidPipe = nodePath.join(tempDir, "pipe-wrong-uid");
    nodeFs.writeFileSync(wrongUidPipe, "");
    const wrongUidAdapter = new load.module.GoPtyProcessAdapter(wrongUid.child, 2, wrongUidPipe, expected);
    await expect(wrongUidAdapter.ready()).rejects.toThrow("instance-owned FIFO");

    fstat.mockRejectedValue(new Error("stat failed"));
    const statFailed = makeFakeChild({ stdout: null, stderr: null });
    const statFailedPipe = nodePath.join(tempDir, "pipe-stat-failed");
    nodeFs.writeFileSync(statFailedPipe, "");
    const statFailedAdapter = new load.module.GoPtyProcessAdapter(statFailed.child, 3, statFailedPipe, expected);
    await expect(statFailedAdapter.ready()).rejects.toThrow();
  });

  it("openNamedPipe 对 ENOENT 重试并超时，对不可重试错误立即失败", async () => {
    const load = loadPty();
    const fsExtraModule = fsExtraForTest();
    const missing = Object.assign(new Error("missing"), { code: "ENOENT" });
    vi.spyOn(fsExtraModule, "open").mockRejectedValue(missing);
    vi.useFakeTimers();
    const timeoutChild = makeFakeChild({ stdout: null, stderr: null });
    const timeoutAdapter = new load.module.GoPtyProcessAdapter(
      timeoutChild.child,
      1,
      nodePath.join(tempDir, "missing-dir", "pipe"),
      currentUid ?? 1001
    );
    const pending = timeoutAdapter.ready().then(
      () => null,
      (error: unknown) => error
    );
    await vi.advanceTimersByTimeAsync(3200);
    expect(await pending).toBeInstanceOf(Error);
    vi.useRealTimers();
    vi.restoreAllMocks();

    const nonRetry = makeFakeChild({ stdout: null, stderr: null });
    const nonRetryAdapter = new load.module.GoPtyProcessAdapter(nonRetry.child, 2, tempDir, currentUid ?? 1001);
    await expect(nonRetryAdapter.ready()).rejects.toThrow();
  });

  it("resize/write/writeToNamedPipe 覆盖裁剪、无 pipeClient 与无 stdin 分支", async () => {
    mockNonLinuxPlatform();
    const load = loadPty();
    const { child, stdinWrites } = makeFakeChild();
    const pipeName = nodePath.join(tempDir, "pipe-io");
    const adapter = new load.module.GoPtyProcessAdapter(child, 10, pipeName, currentUid ?? 1001);
    await adapter.ready();
    adapter.pipeClient?.destroy();
    const writes: Buffer[] = [];
    let pipeDestroyed = false;
    const fakePipe = new EventEmitter() as PipeClientLike;
    fakePipe.write = (value: Buffer) => {
      writes.push(value);
      return true;
    };
    fakePipe.destroy = () => {
      pipeDestroyed = true;
    };
    adapter.pipeClient = fakePipe;

    adapter.resize(1000, 1200);
    adapter.resize(100, 200);
    expect(writes).toHaveLength(2);
    const first = writes[0]!;
    const firstLength = first.readInt16BE(1);
    const firstJson = first.subarray(3, 3 + firstLength).toString("utf8");
    expect(JSON.parse(firstJson)).toEqual({ width: 900, height: 900 });
    adapter.writeToNamedPipe(Buffer.from("direct"));
    expect(writes).toHaveLength(3);
    adapter.pipeClient = undefined;
    adapter.writeToNamedPipe(Buffer.from("ignored"));
    expect(writes).toHaveLength(3);
    adapter.pipeClient = fakePipe;

    expect(adapter.write("input")).toBe(true);
    expect(stdinWrites).toEqual(["input"]);
    adapter.process.stdin = null;
    expect(adapter.write("ignored")).toBeUndefined();
    await adapter.destroy();
    expect(pipeDestroyed).toBe(true);
  });

  it("kill/reportedProcessBelongsToInstance 覆盖平台判断、/proc 读取与信号分支", async () => {
    const load = loadPty();
    const osModule = requireCjs("os") as OsTestModule;
    const fsExtraModule = fsExtraForTest();
    const platform = vi.spyOn(osModule, "platform").mockReturnValue("android");
    const { child, killed } = makeFakeChild({ stdout: null, stderr: null });
    const expected = currentUid ?? 1001;
    const adapter = new load.module.GoPtyProcessAdapter(child, 1, nodePath.join(tempDir, "pipe-kill"), expected);
    await adapter.ready();
    expect(adapter.reportedProcessBelongsToInstance()).toBe(true);
    expect(adapter.kill("SIGUSR1")).toBe(true);
    expect(adapter.kill("")).toBe(true);
    expect(killed).toEqual(["SIGUSR1", "SIGKILL"]);

    platform.mockReturnValue("linux");
    adapter.expectedUid = "not-an-integer";
    expect(adapter.reportedProcessBelongsToInstance()).toBe(true);

    adapter.expectedUid = expected;
    const readFile = vi.spyOn(fsExtraModule, "readFileSync");
    readFile.mockReturnValue("Uid:\t" + expected + "\t" + expected + "\t" + expected + "\t" + expected + "\n");
    expect(adapter.reportedProcessBelongsToInstance()).toBe(true);
    readFile.mockReturnValue("Uid:\t" + (expected + 1) + "\t" + expected + "\t" + expected + "\t" + expected + "\n");
    expect(adapter.reportedProcessBelongsToInstance()).toBe(false);
    readFile.mockReturnValue("no uid line");
    expect(adapter.reportedProcessBelongsToInstance()).toBe(false);
    readFile.mockImplementation(() => {
      throw new Error("proc unavailable");
    });
    expect(adapter.reportedProcessBelongsToInstance()).toBe(false);

    readFile.mockReturnValue("Uid:\t" + (expected + 1) + "\n");
    platform.mockReturnValue("linux");
    expect(adapter.kill("SIGTERM")).toBe(true);
    expect(adapter.kill()).toBe(true);
    expect(killed).toEqual(["SIGUSR1", "SIGKILL", "SIGTERM", "SIGKILL"]);
    await adapter.destroy();
  });

  it("destroy 清理 emitter、销毁 pipeClient 并按 exitCode 决定是否终止进程", async () => {
    mockNonLinuxPlatform();
    const load = loadPty();
    const { child, killed } = makeFakeChild();
    const adapter = new load.module.GoPtyProcessAdapter(
      child,
      5,
      nodePath.join(tempDir, "pipe-destroy"),
      currentUid ?? 1001
    );
    await adapter.ready();
    const originalPipe = adapter.pipeClient;
    originalPipe?.destroy();
    const fakePipe = new EventEmitter() as PipeClientLike;
    let pipeDestroyed = false;
    fakePipe.write = () => true;
    fakePipe.destroy = () => {
      pipeDestroyed = true;
    };
    adapter.pipeClient = fakePipe;
    adapter.on("data", () => undefined);
    fakePipe.on("data", () => undefined);
    child.stdout?.on("data", () => undefined);
    child.stderr?.on("data", () => undefined);
    child.exitCode = null;
    await adapter.destroy();
    expect(pipeDestroyed).toBe(true);
    expect(adapter.listenerCount("data")).toBe(0);
    expect(fakePipe.listenerCount("data")).toBe(0);
    expect(child.stdout?.listenerCount("data")).toBe(0);
    expect(child.stderr?.listenerCount("data")).toBe(0);
    expect(killed).toEqual(["SIGTERM", "SIGKILL"]);

    const quiet = makeFakeChild({ stdout: null, stderr: null, exitCode: 0 });
    const quietAdapter = new load.module.GoPtyProcessAdapter(
      quiet.child,
      6,
      nodePath.join(tempDir, "pipe-quiet"),
      currentUid ?? 1001
    );
    await quietAdapter.ready();
    await quietAdapter.destroy();
    expect(quiet.killed).toEqual([]);

    const failing = makeFakeChild({ stdout: null, stderr: null });
    const failingAdapter = new load.module.GoPtyProcessAdapter(failing.child, 7, tempDir, currentUid ?? 1001);
    await expect(failingAdapter.ready()).rejects.toThrow();
    await failingAdapter.destroy();
  });
});

describe("覆盖率补充：instances/pty/pty-process-adapter Utils2", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), "fly-c2-pty-utils-"));
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    // 子进程退出与临时目录清理存在时序竞争：等待一个事件循环并重试，避免偶发 ENOTEMPTY。
    await new Promise((resolve) => setTimeout(resolve, 25));
    try {
      nodeFs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // best-effort：残留目录位于系统临时区，由系统回收
    }
  });

  it("readPtySubProcessConfig 解析合法/非法/空 pid 行并支持超时", async () => {
    const load = loadPty();
    const adapter = new load.module.default();

    const validBundle = makeFakeChild({ stdout: new PassThrough(), stderr: null });
    validBundle.child.stdout?.write(JSON.stringify({ pid: 55 }) + "\n");
    await expect(adapter.readPtySubProcessConfig(validBundle.child)).resolves.toEqual({ pid: 55 });

    const invalidJson = makeFakeChild({ stdout: new PassThrough(), stderr: null });
    invalidJson.child.stdout?.write("not-json\n");
    await expect(adapter.readPtySubProcessConfig(invalidJson.child)).resolves.toEqual({ pid: 0 });

    const nullJson = makeFakeChild({ stdout: new PassThrough(), stderr: null });
    nullJson.child.stdout?.write("null\n");
    await expect(adapter.readPtySubProcessConfig(nullJson.child)).resolves.toEqual({ pid: 0 });

    const stringPid = makeFakeChild({ stdout: new PassThrough(), stderr: null });
    stringPid.child.stdout?.write('{"pid":"55"}\n');
    await expect(adapter.readPtySubProcessConfig(stringPid.child)).resolves.toEqual({ pid: 0 });

    const zeroPid = makeFakeChild({ stdout: new PassThrough(), stderr: null });
    zeroPid.child.stdout?.write('{"pid":0}\n');
    await expect(adapter.readPtySubProcessConfig(zeroPid.child)).resolves.toEqual({ pid: 0 });

    vi.useFakeTimers();
    const timeout = makeFakeChild({ stdout: new PassThrough(), stderr: null });
    const pending = adapter.readPtySubProcessConfig(timeout.child);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(pending).resolves.toEqual({ pid: 0 });
  });

  it("readPtySubProcessConfig 在 line 事件无参数时使用默认空字符串并忽略重复行", async () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const readlineModule = requireCjs("readline") as { createInterface(options: unknown): FakeReadline };
    const fakeInterface = new EventEmitter() as FakeReadline;
    let closeCalls = 0;
    fakeInterface.close = () => {
      closeCalls += 1;
    };
    const originalCreateInterface = readlineModule.createInterface;
    readlineModule.createInterface = () => fakeInterface;
    try {
      const childBundle = makeFakeChild({ stdout: new PassThrough(), stderr: null });
      const pending = adapter.readPtySubProcessConfig(childBundle.child);
      fakeInterface.emit("line");
      fakeInterface.emit("line", "ignored-second-line");
      await expect(pending).resolves.toEqual({ pid: 0 });
      expect(closeCalls).toBe(1);
    } finally {
      readlineModule.createInterface = originalCreateInterface;
    }
  });

  it("assertStartable 校验启动命令/工作目录/输入输出编码", () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    const ok = makePtyInstance(cwd);
    expect(() => adapter.assertStartable(ok.instance)).not.toThrow();

    const noCommand = makePtyInstance(cwd, { startCommand: "" });
    expect(() => adapter.assertStartable(noCommand.instance)).toThrow();
    const noCwd = makePtyInstance(cwd);
    noCwd.instance.hasCwdPath = () => false;
    expect(() => adapter.assertStartable(noCwd.instance)).toThrow();
    const noIe = makePtyInstance(cwd, { ie: "" });
    expect(() => adapter.assertStartable(noIe.instance)).toThrow();
    const noOe = makePtyInstance(cwd, { oe: "" });
    expect(() => adapter.assertStartable(noOe.instance)).toThrow();
  });

  it("ensureWorkingDirectory 创建工作目录并拒绝相对路径", () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const newDir = nodePath.join(tempDir, "new-dir");
    const created = makePtyInstance(newDir);
    adapter.ensureWorkingDirectory(created.instance);
    expect(nodeFs.existsSync(newDir)).toBe(true);

    const existing = makePtyInstance(tempDir);
    expect(() => adapter.ensureWorkingDirectory(existing.instance)).not.toThrow();

    const relative = makePtyInstance(".");
    relative.instance.absoluteCwdPath = () => ".";
    expect(() => adapter.ensureWorkingDirectory(relative.instance)).toThrow();
  });

  it("redirectWhenPtyUnavailable 根据 PTY 文件是否存在降级", async () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    const available = makePtyInstance(cwd);
    await expect(adapter.redirectWhenPtyUnavailable(available.instance)).resolves.toBe(true);
    expect(available.instance.config.terminalOption.pty).toBe(true);

    const fsExtraModule = fsExtraForTest();
    const originalExists = fsExtraModule.existsSync.bind(fsExtraModule);
    vi.spyOn(fsExtraModule, "existsSync").mockImplementation((target: string) =>
      target === load.ptyPath ? false : originalExists(target)
    );
    const unavailable = makePtyInstance(cwd, {
      terminalOption: { pty: true, ptyWindowCol: 80, ptyWindowRow: 24 },
    });
    await expect(adapter.redirectWhenPtyUnavailable(unavailable.instance)).resolves.toBe(false);
    expect(unavailable.instance.config.terminalOption.pty).toBe(false);
    expect(unavailable.forced).toHaveLength(1);
    expect(unavailable.presets).toEqual(["start"]);
    expect(unavailable.logs.some((entry) => entry.level === "ERROR")).toBe(true);
  });

  it("ptyCommandList / ptyParameters / printRunAsHint / writeStartLog / spawnPty 分支", () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    const bundle = makePtyInstance(cwd, { terminalOption: { pty: true, ptyWindowCol: 120, ptyWindowRow: 40 } });
    expect(adapter.ptyCommandList(bundle.instance)).toEqual(["cmd", "arg"]);

    const osModule = requireCjs("os") as OsTestModule;
    vi.spyOn(osModule, "platform").mockReturnValue("win32");
    expect(adapter.ptyCommandList(bundle.instance)).toEqual(["cmd arg"]);
    expect(adapter.createPipeName({ uid: 1.5, gid: 10 })).toMatch(/^\\\\\.\\pipe\\flymanager-/);
    vi.restoreAllMocks();

    const parameters = adapter.ptyParameters(bundle.instance, ["cmd", "arg"], "/tmp/pipe");
    expect(parameters).toEqual([
      "-size",
      "120,40",
      "-coder",
      "utf-8",
      "-dir",
      cwd,
      "-fifo",
      "/tmp/pipe",
      "-cmd",
      JSON.stringify(["cmd", "arg"]),
    ]);

    adapter.printRunAsHint(bundle.instance, { isEnableRunAs: true, runAsName: "appuser" });
    adapter.printRunAsHint(bundle.instance, { isEnableRunAs: false });
    expect(bundle.logs.some((entry) => entry.message.includes("appuser"))).toBe(true);
    adapter.writeStartLog(bundle.instance, ["cmd"], parameters, { runAsName: "appuser" });

    const childProcessModule = requireCjs("child_process") as ChildProcessTestModule;
    const fakeChild = makeFakeChild({ stdout: null, stderr: null });
    const spawnSpy = vi.spyOn(childProcessModule, "spawn").mockReturnValue(fakeChild.child as unknown as ChildProcess);
    const spawned = adapter.spawnPty(bundle.instance, parameters, { custom: "value" });
    expect(spawned).toBe(fakeChild.child);
    expect(spawnSpy).toHaveBeenCalledWith(load.ptyPath, parameters, {
      custom: "value",
      cwd: nodePath.dirname(load.ptyPath),
      stdio: "pipe",
      windowsHide: true,
      env: { TEST_ENV: "1" },
      detached: false,
    });
  });

  it("createPipeName 校验 uid/gid 并覆盖 win32 与已存在目录分支", () => {
    const load = loadPty();
    const adapter = new load.module.default();
    expect(() => adapter.createPipeName({ uid: 1.5, gid: 10 })).toThrow("PTY isolation");
    expect(() => adapter.createPipeName({ uid: 10, gid: 1.5 })).toThrow("PTY isolation");
    expect(() => adapter.createPipeName({ uid: 0, gid: 10 })).toThrow("PTY isolation");
    expect(() => adapter.createPipeName({ uid: 10, gid: -1 })).toThrow("PTY isolation");

    const fsExtraModule = fsExtraForTest();
    const createdDirs: string[] = [];
    const chowns: Array<[string, number, number]> = [];
    vi.spyOn(fsExtraModule, "mkdirSync").mockImplementation((target: string) => {
      createdDirs.push(target);
    });
    vi.spyOn(fsExtraModule, "chownSync").mockImplementation((target: string, uid: number, gid: number) => {
      chowns.push([target, uid, gid]);
    });
    let uidDirExists = false;
    vi.spyOn(fsExtraModule, "existsSync").mockImplementation((target: string) => {
      if (target.endsWith("/uid-1001")) return uidDirExists;
      return false;
    });
    vi.spyOn(fsExtraModule, "lstatSync").mockImplementation((target: string) => {
      if (target.endsWith("/uid-1001")) {
        return makeStat({ isDirectory: () => true, mode: 0o700, uid: 1001 });
      }
      return makeStat({ isDirectory: () => true, mode: 0o711, uid: currentUid ?? 0 });
    });

    const first = adapter.createPipeName({ uid: 1001, gid: 1002 });
    expect(first.startsWith("/tmp/flymanager-instance-pipe/uid-1001/pipe-")).toBe(true);
    expect(createdDirs.filter((target) => target.endsWith("/uid-1001"))).toHaveLength(1);
    expect(chowns).toEqual([["/tmp/flymanager-instance-pipe/uid-1001", 1001, 1002]]);

    uidDirExists = true;
    const second = adapter.createPipeName({ uid: 1001, gid: 1002 });
    expect(second).not.toBe(first);
    expect(createdDirs.filter((target) => target.endsWith("/uid-1001"))).toHaveLength(1);
    expect(chowns).toHaveLength(1);
    expect(createdDirs.filter((target) => target === "/tmp/flymanager-instance-pipe").length).toBeGreaterThanOrEqual(2);

    const originalGetuid = process.getuid;
    Object.defineProperty(process, "getuid", { value: undefined, configurable: true });
    try {
      const noGetuid = adapter.createPipeName({ uid: 1001, gid: 1002 });
      expect(noGetuid.startsWith("/tmp/flymanager-instance-pipe/uid-1001/pipe-")).toBe(true);
    } finally {
      Object.defineProperty(process, "getuid", {
        value: originalGetuid,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }

    vi.restoreAllMocks();
    const osModule = requireCjs("os") as OsTestModule;
    vi.spyOn(osModule, "platform").mockReturnValue("win32");
    expect(adapter.createPipeName({ uid: 0, gid: -1 })).toMatch(/^\\\\\.\\pipe\\flymanager-/);
  });

  it("assertPipeDirectory 校验目录类型、符号链接、UID 与权限位", () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const uid = currentUid;
    const root = nodePath.join(tempDir, "root");
    nodeFs.mkdirSync(root);
    nodeFs.chmodSync(root, 0o711);
    expect(() => adapter.assertPipeDirectory(root, uid, false)).not.toThrow();

    const target = nodePath.join(tempDir, "target");
    nodeFs.mkdirSync(target);
    nodeFs.chmodSync(target, 0o700);
    expect(() => adapter.assertPipeDirectory(target, uid, true)).not.toThrow();
    expect(() => adapter.assertPipeDirectory(target, uid, false)).toThrow();

    nodeFs.chmodSync(target, 0o755);
    expect(() => adapter.assertPipeDirectory(target, uid, true)).toThrow();
    nodeFs.chmodSync(target, 0o722);
    expect(() => adapter.assertPipeDirectory(target, uid, false)).toThrow();
    nodeFs.chmodSync(target, 0o700);

    const file = nodePath.join(tempDir, "file");
    nodeFs.writeFileSync(file, "x");
    expect(() => adapter.assertPipeDirectory(file, uid, true)).toThrow();

    const link = nodePath.join(tempDir, "link");
    nodeFs.symlinkSync(target, link);
    expect(() => adapter.assertPipeDirectory(link, uid, true)).toThrow();
    expect(() => adapter.assertPipeDirectory(target, (uid ?? 0) + 1, true)).toThrow();
  });

  it("createProcess 成功启动 PTY 并解析子进程 PID", async () => {
    mockNonLinuxPlatform();
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    const pipeName = nodePath.join(tempDir, "proc-pipe");
    adapter.createPipeName = () => pipeName;
    const spawnStdout = new PassThrough();
    spawnStdout.write(JSON.stringify({ pid: 4321 }) + "\n");
    const spawned = makeFakeChild({ stdout: spawnStdout, stderr: new PassThrough(), pid: 9999 });
    const childProcessModule = requireCjs("child_process") as ChildProcessTestModule;
    const spawnSpy = vi.spyOn(childProcessModule, "spawn").mockReturnValue(spawned.child as unknown as ChildProcess);
    const bundle = makePtyInstance(cwd);
    await adapter.createProcess(bundle.instance);
    expect(spawnSpy).toHaveBeenCalledTimes(1);
    expect(bundle.started).toHaveLength(1);

    const started = bundle.started[0] as GoPtyProcessAdapterLike;
    expect(started.pid).toBe(4321);
    expect(started.pipeName).toBe(pipeName);
    await started.destroy();
    expect(spawned.killed).toEqual(["SIGTERM", "SIGKILL"]);
  });

  it("createProcess 在 PTY 缺失时降级、命令为空时调用 failure", async () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    const fsExtraModule = fsExtraForTest();
    const originalExists = fsExtraModule.existsSync.bind(fsExtraModule);
    vi.spyOn(fsExtraModule, "existsSync").mockImplementation((target: string) =>
      target === load.ptyPath ? false : originalExists(target)
    );
    const unavailable = makePtyInstance(cwd);
    await expect(adapter.createProcess(unavailable.instance)).resolves.toBeUndefined();
    expect(unavailable.instance.config.terminalOption.pty).toBe(false);
    expect(unavailable.forced).toHaveLength(1);
    expect(unavailable.presets).toEqual(["start"]);
    expect(unavailable.failures).toEqual([]);
    vi.restoreAllMocks();

    const emptyCommand = makePtyInstance(cwd, { startCommand: "   " });
    await expect(adapter.createProcess(emptyCommand.instance)).rejects.toThrow();
    expect(emptyCommand.failures).toHaveLength(1);
    expect(emptyCommand.failures[0]).toBeInstanceOf(Error);
  });

  it("createProcess 在 spawn 无结果/无 pid 时打印错误并抛出", async () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    adapter.createPipeName = () => nodePath.join(tempDir, "spawn-pipe");
    const childProcessModule = requireCjs("child_process") as ChildProcessTestModule;
    const pidZero = makeFakeChild({ stdout: null, stderr: null, pid: 0 });
    vi.spyOn(childProcessModule, "spawn")
      .mockReturnValueOnce(null as unknown as ChildProcess)
      .mockReturnValueOnce(pidZero.child as unknown as ChildProcess);
    const bundle = makePtyInstance(cwd);
    await expect(adapter.createProcess(bundle.instance)).rejects.toThrow();
    await expect(adapter.createProcess(bundle.instance)).rejects.toThrow();
    expect(bundle.logs.filter((entry) => entry.level === "ERROR").length).toBeGreaterThanOrEqual(2);
  });

  it("createProcess 在读取配置 pid 为 0 或子进程已退出时清理并抛出", async () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    adapter.createPipeName = () => nodePath.join(tempDir, "config-pipe");
    const childProcessModule = requireCjs("child_process") as ChildProcessTestModule;
    const zeroStdout = new PassThrough();
    zeroStdout.write(JSON.stringify({ pid: 0 }) + "\n");
    const zeroChild = makeFakeChild({ stdout: zeroStdout, stderr: null, pid: 5000 });
    const exitedStdout = new PassThrough();
    exitedStdout.write(JSON.stringify({ pid: 6000 }) + "\n");
    const exitedChild = makeFakeChild({ stdout: exitedStdout, stderr: null, exitCode: 1, pid: 5001 });
    vi.spyOn(childProcessModule, "spawn")
      .mockReturnValueOnce(zeroChild.child as unknown as ChildProcess)
      .mockReturnValueOnce(exitedChild.child as unknown as ChildProcess);
    const bundle = makePtyInstance(cwd);
    await expect(adapter.createProcess(bundle.instance)).rejects.toThrow();
    await expect(adapter.createProcess(bundle.instance)).rejects.toThrow();
    expect(bundle.started).toEqual([]);
  });

  it("createProcess 在 ready 失败时销毁 PTY 适配器并抛出", async () => {
    const load = loadPty();
    const adapter = new load.module.default();
    const cwd = nodePath.join(tempDir, "cwd");
    nodeFs.mkdirSync(cwd, { recursive: true });
    const badPipe = nodePath.join(tempDir, "bad-pipe");
    nodeFs.mkdirSync(badPipe);
    adapter.createPipeName = () => badPipe;
    const childProcessModule = requireCjs("child_process") as ChildProcessTestModule;
    const stdout = new PassThrough();
    stdout.write(JSON.stringify({ pid: 7000 }) + "\n");
    const spawned = makeFakeChild({ stdout, stderr: null, pid: 7001 });
    vi.spyOn(childProcessModule, "spawn").mockReturnValue(spawned.child as unknown as ChildProcess);
    const bundle = makePtyInstance(cwd);
    await expect(adapter.createProcess(bundle.instance)).rejects.toThrow();
    expect(bundle.started).toEqual([]);
    expect(spawned.killed).toEqual(["SIGTERM", "SIGKILL"]);
  });
});
