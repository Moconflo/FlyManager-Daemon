/**
 * 覆盖率补充测试：instances/pty/pty-process-adapter 的文件/目录隔离判定、
 * 参数拼装与 PTY 适配器的生命周期分支。不 spawn 真实 PTY 进程，只触及临时目录与
 * 轻量替身对象。
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { PassThrough } from "node:stream";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

interface PtyInstanceConfig {
  startCommand: string;
  ie: string;
  oe: string;
  terminalOption: { pty: boolean; ptyWindowCol: number; ptyWindowRow: number; [key: string]: unknown };
  [key: string]: unknown;
}

interface PtyInstanceLike {
  instanceUuid: string;
  config: PtyInstanceConfig;
  println(level: string, message: string): void;
  printlnCalls: Array<[string, string]>;
  failure(error: unknown): never;
  forceExec(value: unknown): Promise<unknown>;
  forceExecDefault(): Promise<unknown>;
  execPreset(action: string, value?: unknown): Promise<unknown>;
  hasCwdPath(): boolean;
  absoluteCwdPath(): string;
  parseTextParams(text: string): string;
  parseImpl: (text: string) => string;
  forceExecCalls: number;
  execPresetCalls: string[];
  started(process: unknown): void;
  generateEnv(): Record<string, string>;
}

class FakePtyInstance implements PtyInstanceLike {
  instanceUuid = "pty-instance";
  config: PtyInstanceConfig = {
    startCommand: "echo hello",
    ie: "utf-8",
    oe: "utf-8",
    terminalOption: { pty: true, ptyWindowCol: 120, ptyWindowRow: 40 },
  };
  printlnCalls: Array<[string, string]> = [];
  forceExecCalls = 0;
  execPresetCalls: string[] = [];
  cwd = "";
  parseImpl: (text: string) => string = (text) => text;

  println(level: string, message: string): void {
    this.printlnCalls.push([level, message]);
  }

  failure(error: unknown): never {
    throw error;
  }

  forceExec(): Promise<unknown> {
    this.forceExecCalls += 1;
    return Promise.resolve();
  }

  forceExecDefault(): Promise<unknown> {
    this.forceExecCalls += 1;
    return Promise.resolve();
  }

  execPreset(action: string): Promise<unknown> {
    this.execPresetCalls.push(action);
    return Promise.resolve();
  }

  hasCwdPath(): boolean {
    return this.cwd !== "";
  }

  absoluteCwdPath(): string {
    return this.cwd;
  }

  parseTextParams(text: string): string {
    return this.parseImpl(text);
  }

  started(_process: unknown): void {}

  generateEnv(): Record<string, string> {
    return {};
  }
}

interface PtyUtilsApi {
  readPtySubProcessConfig(child: { stdout: PassThrough }): Promise<{ pid: number }>;
  createProcess(instance: PtyInstanceLike): Promise<void>;
  assertStartable(instance: PtyInstanceLike): void;
  ensureWorkingDirectory(instance: PtyInstanceLike): void;
  redirectWhenPtyUnavailable(instance: PtyInstanceLike): Promise<boolean>;
  ptyCommandList(instance: PtyInstanceLike): string[];
  createPipeName(stat: { uid: number; gid: number }): string;
  assertPipeDirectory(target: string, expectedUid: unknown, perUserDirectory: boolean): void;
  ptyParameters(instance: PtyInstanceLike, commandList: string[], pipeName: string): string[];
  writeStartLog(
    instance: PtyInstanceLike,
    commandList: string[],
    parameters: string[],
    stat: { runAsName?: unknown }
  ): void;
  printRunAsHint(instance: PtyInstanceLike, stat: { isEnableRunAs?: boolean; runAsName?: unknown }): void;
}

interface GoPtyAdapterApi {
  pid: number;
  expectedUid: unknown;
  pipeName: string;
  pipeClient: { write(value: Buffer): unknown; destroy(): void } | undefined;
  on(event: string, listener: (...args: unknown[]) => void): void;
  ready(): Promise<unknown>;
  resize(width: number, height: number): void;
  writeToNamedPipe(value: Buffer): void;
  write(value: string | Buffer): unknown;
  kill(signal: string): unknown;
  reportedProcessBelongsToInstance(): boolean;
  destroy(): Promise<void>;
  clearEmitter(value: unknown): void;
}

interface GoPtyAdapterConstructor {
  new (process: FakeChild, pid: number, pipeName: string, expectedUid: unknown): GoPtyAdapterApi;
}

interface PtyModule {
  default: new () => PtyUtilsApi;
  GoPtyProcessAdapter: GoPtyAdapterConstructor;
}

class FakeStream {
  destroyed = false;
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();

  on(event: string, listener: (...args: unknown[]) => void): void {
    const existing = this.listeners.get(event) ?? [];
    existing.push(listener);
    this.listeners.set(event, existing);
  }

  emit(event: string, ...args: unknown[]): boolean {
    const listeners = this.listeners.get(String(event)) ?? [];
    for (const listener of listeners) {
      listener(...args);
    }
    return listeners.length > 0;
  }

  eventNames(): string[] {
    return [...this.listeners.keys()];
  }

  removeAllListeners(event?: string | symbol): void {
    if (event === undefined) {
      this.listeners.clear();
      return;
    }
    this.listeners.delete(String(event));
  }

  destroy(): void {
    this.destroyed = true;
  }
}

class FakeWritable {
  writes: unknown[] = [];
  destroyed = false;

  write(value: unknown): boolean {
    this.writes.push(value);
    return true;
  }

  destroy(): void {
    this.destroyed = true;
  }

  eventNames(): string[] {
    return [];
  }

  removeAllListeners(_event?: string | symbol): void {}
}

interface FakeChildOptions {
  stdout?: boolean;
  stderr?: boolean;
  stdin?: boolean;
}

class FakeChild {
  stdout: FakeStream | null;
  stderr: FakeStream | null;
  stdin: FakeWritable | null;
  exitCode: number | null = null;
  killed: string[] = [];
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();

  constructor(options: FakeChildOptions = {}) {
    this.stdout = options.stdout === false ? null : new FakeStream();
    this.stderr = options.stderr === false ? null : new FakeStream();
    this.stdin = options.stdin === false ? null : new FakeWritable();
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

  eventNames(): string[] {
    return [...this.listeners.keys()];
  }

  removeAllListeners(event?: string | symbol): void {
    if (event === undefined) {
      this.listeners.clear();
      return;
    }
    this.listeners.delete(String(event));
  }

  kill(signal?: string): boolean {
    this.killed.push(signal ?? "");
    return true;
  }
}

let req: (spec: string) => unknown;
let ptyModule: PtyModule;
let utils: PtyUtilsApi;
let ptyPath = "";
let tempRoot = "";
let originalCwd = "";

beforeAll(() => {
  originalCwd = process.cwd();
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "fly-daemon-cb3-pty-"));
  process.chdir(tempRoot);
  req = runtime.createIsolatedTestLoader();
  ptyModule = req("instances/pty/pty-process-adapter") as PtyModule;
  utils = new ptyModule.default();
  ptyPath = (req("platform/pty-path-frpc") as { PTY_PATH: string }).PTY_PATH;
});

afterAll(() => {
  process.chdir(originalCwd);
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

function setPtyAvailable(available: boolean): void {
  if (available) {
    fs.mkdirSync(path.dirname(ptyPath), { recursive: true });
    fs.writeFileSync(ptyPath, "");
  } else {
    fs.rmSync(ptyPath, { force: true });
  }
}

function makeInstance(overrides: Partial<PtyInstanceConfig> = {}): FakePtyInstance {
  const instance = new FakePtyInstance();
  instance.cwd = tempRoot;
  Object.assign(instance.config, overrides);
  return instance;
}

function currentUid(): number {
  return typeof process.getuid === "function" ? process.getuid() : 0;
}

describe("覆盖率补充：pty process parameter helpers", () => {
  it("assertStartable 对 startCommand/cwd/ie/oe 逐项校验", () => {
    const valid = makeInstance();
    expect(() => utils.assertStartable(valid)).not.toThrow();
    expect(() => utils.assertStartable(makeInstance({ startCommand: "" }))).toThrow();
    const noCwd = makeInstance();
    noCwd.cwd = "";
    expect(() => utils.assertStartable(noCwd)).toThrow();
    expect(() => utils.assertStartable(makeInstance({ ie: "" }))).toThrow();
    expect(() => utils.assertStartable(makeInstance({ oe: "" }))).toThrow();
  });

  it("ensureWorkingDirectory 创建缺失目录、接受已存在目录并拒绝相对路径", () => {
    const existing = makeInstance();
    expect(() => utils.ensureWorkingDirectory(existing)).not.toThrow();

    const missing = makeInstance();
    const missingPath = path.join(tempRoot, "created-by-pty");
    missing.cwd = missingPath;
    utils.ensureWorkingDirectory(missing);
    expect(fs.existsSync(missingPath)).toBe(true);

    const relative = makeInstance();
    relative.cwd = "relative-pty-dir";
    expect(() => utils.ensureWorkingDirectory(relative)).toThrow();
  });

  it("redirectWhenPtyUnavailable 在可用时直接返回 true", async () => {
    setPtyAvailable(true);
    const instance = makeInstance();
    await expect(utils.redirectWhenPtyUnavailable(instance)).resolves.toBe(true);
    expect(instance.printlnCalls).toHaveLength(0);
    expect(instance.forceExecCalls).toBe(0);
    expect(instance.execPresetCalls).toEqual([]);
  });

  it("redirectWhenPtyUnavailable 在缺失时禁用 pty 并委派启动", async () => {
    setPtyAvailable(false);
    const instance = makeInstance();
    await expect(utils.redirectWhenPtyUnavailable(instance)).resolves.toBe(false);
    expect(instance.config.terminalOption.pty).toBe(false);
    expect(instance.printlnCalls.length).toBeGreaterThan(0);
    expect(instance.forceExecCalls).toBe(1);
    expect(instance.execPresetCalls).toEqual(["start"]);
  });

  it("ptyCommandList / ptyParameters / printRunAsHint", () => {
    const instance = makeInstance({ startCommand: "echo hello world" });
    expect(utils.ptyCommandList(instance)).toEqual(["echo", "hello", "world"]);
    const parameters = utils.ptyParameters(instance, ["echo", "hello"], "/tmp/pipe-x");
    expect(parameters).toContain("-size");
    expect(parameters).toContain("120,40");
    expect(parameters).toContain("/tmp/pipe-x");
    expect(parameters).toContain(JSON.stringify(["echo", "hello"]));

    utils.printRunAsHint(instance, { isEnableRunAs: true, runAsName: "tenant" });
    utils.printRunAsHint(instance, { isEnableRunAs: false, runAsName: "tenant" });
    expect(instance.printlnCalls).toHaveLength(1);
  });

  it("createPipeName 拒绝非整数/root/负值 UID/GID", () => {
    const invalid: Array<{ uid: number; gid: number }> = [
      { uid: 1.5, gid: 1.5 },
      { uid: 1000, gid: 1.5 },
      { uid: 0, gid: 0 },
      { uid: 1000, gid: -1 },
    ];
    for (const stat of invalid) {
      expect(() => utils.createPipeName(stat)).toThrow("PTY isolation requires");
    }
  });

  it("assertPipeDirectory 校验目录、符号链接、属主与权限", () => {
    const base = path.join(tempRoot, "pipe-dirs");
    fs.mkdirSync(base, { recursive: true });
    const good = path.join(base, "good");
    fs.mkdirSync(good);
    fs.chmodSync(good, 0o700);
    expect(() => utils.assertPipeDirectory(good, currentUid(), true)).not.toThrow();
    expect(() => utils.assertPipeDirectory(good, null, true)).not.toThrow();

    const parent = path.join(base, "parent");
    fs.mkdirSync(parent);
    fs.chmodSync(parent, 0o755);
    expect(() => utils.assertPipeDirectory(parent, currentUid(), false)).not.toThrow();

    const file = path.join(base, "file");
    fs.writeFileSync(file, "x");
    expect(() => utils.assertPipeDirectory(file, currentUid(), true)).toThrow();

    const link = path.join(base, "link");
    fs.symlinkSync(good, link);
    expect(() => utils.assertPipeDirectory(link, currentUid(), true)).toThrow();

    expect(() => utils.assertPipeDirectory(good, currentUid() + 1000, true)).toThrow();

    const groupWritable = path.join(base, "group-writable");
    fs.mkdirSync(groupWritable);
    fs.chmodSync(groupWritable, 0o777);
    expect(() => utils.assertPipeDirectory(groupWritable, currentUid(), true)).toThrow();
    expect(() => utils.assertPipeDirectory(groupWritable, currentUid(), false)).toThrow();

    const noOtherExec = path.join(base, "no-other-exec");
    fs.mkdirSync(noOtherExec);
    fs.chmodSync(noOtherExec, 0o750);
    expect(() => utils.assertPipeDirectory(noOtherExec, currentUid(), false)).toThrow();
  });
});

describe("覆盖率补充：pty readPtySubProcessConfig", () => {
  it("解析有效 pid、非法 JSON、空对象与非法 pid", async () => {
    const validStream = new PassThrough();
    const valid = utils.readPtySubProcessConfig({ stdout: validStream });
    validStream.write('{"pid":123}\n');
    await expect(valid).resolves.toEqual({ pid: 123 });

    const jsonStream = new PassThrough();
    const invalidJson = utils.readPtySubProcessConfig({ stdout: jsonStream });
    jsonStream.write("not-json\n");
    await expect(invalidJson).resolves.toEqual({ pid: 0 });

    const nullStream = new PassThrough();
    const nullParsed = utils.readPtySubProcessConfig({ stdout: nullStream });
    nullStream.write("null\n");
    await expect(nullParsed).resolves.toEqual({ pid: 0 });

    const nonIntegerStream = new PassThrough();
    const nonInteger = utils.readPtySubProcessConfig({ stdout: nonIntegerStream });
    nonIntegerStream.write('{"pid":"x"}\n');
    await expect(nonInteger).resolves.toEqual({ pid: 0 });

    const zeroStream = new PassThrough();
    const zero = utils.readPtySubProcessConfig({ stdout: zeroStream });
    zeroStream.write('{"pid":0}\n');
    await expect(zero).resolves.toEqual({ pid: 0 });
  });

  it("超时后返回 pid 0", async () => {
    vi.useFakeTimers();
    const stream = new PassThrough();
    const promise = utils.readPtySubProcessConfig({ stdout: stream });
    await vi.advanceTimersByTimeAsync(3000);
    await expect(promise).resolves.toEqual({ pid: 0 });
  });
});

describe("覆盖率补充：pty createProcess 安全提前返回", () => {
  it("pty 缺失时由 redirect 分支直接返回", async () => {
    setPtyAvailable(false);
    const instance = makeInstance({ startCommand: "echo hello" });
    await expect(utils.createProcess(instance)).resolves.toBeUndefined();
    expect(instance.config.terminalOption.pty).toBe(false);
    expect(instance.execPresetCalls).toEqual(["start"]);
  });

  it("命令解析为空时调用 failure 且不 spawn", async () => {
    setPtyAvailable(true);
    const instance = makeInstance({ startCommand: " " });
    instance.parseImpl = () => "";
    await expect(utils.createProcess(instance)).rejects.toThrow();
  });
});

describe("覆盖率补充：GoPtyProcessAdapter constructor and pipe failure", () => {
  it("转发 stdout/stderr/exit 数据并在打开目录失败时 ready 失败", async () => {
    const pipeDirectory = path.join(tempRoot, "regular-pipe-dir");
    fs.mkdirSync(pipeDirectory);
    const child = new FakeChild();
    const adapter = new ptyModule.GoPtyProcessAdapter(child, 123, pipeDirectory, currentUid());
    const data: unknown[] = [];
    const exits: unknown[] = [];
    adapter.on("data", (...args: unknown[]) => data.push(args[0]));
    adapter.on("exit", (...args: unknown[]) => exits.push(args[0]));
    child.stdout?.emit("data", Buffer.from("stdout"));
    child.stderr?.emit("data", Buffer.from("stderr"));
    child.emit("exit", 1);
    expect(data).toHaveLength(2);
    expect(exits).toEqual([1]);
    await expect(adapter.ready()).rejects.toThrow();
    await adapter.destroy();
    expect(child.stdout?.destroyed).toBe(true);
    expect(child.stderr?.destroyed).toBe(true);
    expect(child.killed).toEqual(["SIGTERM", "SIGKILL"]);
  });

  it("stdout/stderr 缺失与打开目录失败时也能清理", async () => {
    const pipeDirectory = path.join(tempRoot, "pipe-directory");
    fs.mkdirSync(pipeDirectory);
    const child = new FakeChild({ stdout: false, stderr: false, stdin: false });
    const adapter = new ptyModule.GoPtyProcessAdapter(child, 124, pipeDirectory, "not-an-integer");
    await expect(adapter.ready()).rejects.toThrow();
    adapter.pipeClient = new FakeWritable();
    expect(adapter.write("data")).toBeUndefined();
    expect(adapter.reportedProcessBelongsToInstance()).toBe(true);
    await adapter.destroy();
    expect(child.killed).toEqual(["SIGTERM", "SIGKILL"]);
  });

  it("openNamedPipe 在 ENOENT 时重试直到超时", async () => {
    vi.useFakeTimers();
    const child = new FakeChild({ stdout: false, stderr: false });
    const missing = path.join(tempRoot, "missing-parent-dir", "missing-pipe");
    const adapter = new ptyModule.GoPtyProcessAdapter(child, 125, missing, 12345);
    const ready = adapter.ready();
    await vi.advanceTimersByTimeAsync(3100);
    await expect(ready).rejects.toThrow();
  });
});

describe("覆盖率补充：GoPtyProcessAdapter resize/write/kill/destroy", () => {
  it("resize 夹紧尺寸并写入 pipeClient", async () => {
    const child = new FakeChild({ stdout: false, stderr: false });
    const adapter = new ptyModule.GoPtyProcessAdapter(child, 126, tempRoot, 1.5);
    const writable = new FakeWritable();
    adapter.pipeClient = writable;
    adapter.resize(2000, 900);
    adapter.resize(10, 20);
    expect(writable.writes).toHaveLength(2);
    await expect(adapter.ready()).rejects.toThrow();
  });

  it("write 根据 stdin 是否存在返回", async () => {
    const withStdinChild = new FakeChild({ stdout: false, stderr: false });
    const withStdin = new ptyModule.GoPtyProcessAdapter(withStdinChild, 127, tempRoot, 1.5);
    expect(withStdin.write("input")).toBe(true);
    const noStdinChild = new FakeChild({ stdout: false, stderr: false, stdin: false });
    const noStdin = new ptyModule.GoPtyProcessAdapter(noStdinChild, 128, tempRoot, 1.5);
    expect(noStdin.write("input")).toBeUndefined();
    await expect(withStdin.ready()).rejects.toThrow();
    await expect(noStdin.ready()).rejects.toThrow();
  });

  it("kill 在进程归属无法确认时走 signal 分支且不执行真实 kill", async () => {
    const safeChild = new FakeChild({ stdout: false, stderr: false });
    const safe = new ptyModule.GoPtyProcessAdapter(safeChild, 0, tempRoot, "not-integer");
    safe.kill("SIGTERM");
    safe.kill("");
    expect(safeChild.killed).toEqual(["SIGTERM", "SIGKILL"]);

    const otherChild = new FakeChild({ stdout: false, stderr: false });
    const other = new ptyModule.GoPtyProcessAdapter(otherChild, 999999, tempRoot, currentUid());
    other.kill("SIGUSR1");
    other.kill("");
    expect(otherChild.killed).toEqual(["SIGUSR1", "SIGKILL"]);
    await expect(safe.ready()).rejects.toThrow();
    await expect(other.ready()).rejects.toThrow();
  });

  it("reportedProcessBelongsToInstance 覆盖整数/非整数/匹配/不匹配/读取失败", async () => {
    const nonInteger = new ptyModule.GoPtyProcessAdapter(
      new FakeChild({ stdout: false, stderr: false }),
      1,
      tempRoot,
      1.5
    );
    expect(nonInteger.reportedProcessBelongsToInstance()).toBe(true);

    const matching = new ptyModule.GoPtyProcessAdapter(
      new FakeChild({ stdout: false, stderr: false }),
      process.pid,
      tempRoot,
      currentUid()
    );
    expect(matching.reportedProcessBelongsToInstance()).toBe(true);

    const mismatched = new ptyModule.GoPtyProcessAdapter(
      new FakeChild({ stdout: false, stderr: false }),
      process.pid,
      tempRoot,
      currentUid() + 1000
    );
    expect(mismatched.reportedProcessBelongsToInstance()).toBe(os.platform() === "linux" ? false : true);

    const missing = new ptyModule.GoPtyProcessAdapter(
      new FakeChild({ stdout: false, stderr: false }),
      999999,
      tempRoot,
      currentUid()
    );
    expect(missing.reportedProcessBelongsToInstance()).toBe(os.platform() === "linux" ? false : true);
    await expect(nonInteger.ready()).rejects.toThrow();
    await expect(matching.ready()).rejects.toThrow();
    await expect(mismatched.ready()).rejects.toThrow();
    await expect(missing.ready()).rejects.toThrow();
  });

  it("destroy 清理 emitter、pipeClient 与退出状态", async () => {
    const child = new FakeChild();
    child.exitCode = 0;
    const destroyDirectory = path.join(tempRoot, "pipe-destroy");
    fs.mkdirSync(destroyDirectory);
    const adapter = new ptyModule.GoPtyProcessAdapter(child, 129, destroyDirectory, 1.5);
    const writable = new FakeWritable();
    adapter.pipeClient = writable;
    adapter.clearEmitter(undefined);
    const noop = adapter.ready();
    await expect(noop).rejects.toThrow();
    await adapter.destroy();
    expect(writable.destroyed).toBe(true);
    expect(child.stdout?.destroyed).toBe(true);
    expect(child.stderr?.destroyed).toBe(true);
    expect(child.killed).toEqual([]);
  });
});
