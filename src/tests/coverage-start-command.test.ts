/**
 * 覆盖率补充：instances/commands/start-command 的配置校验、启动流程与进程包装器。
 *
 * 子进程使用 EventEmitter 替身（从不真实 spawn）；fs-extra 通过 require.cache 替换；
 * 其余依赖使用独立模块根目录替身。
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const realDist = path.join(process.cwd(), "dist", "ts");
const targetSpec = "instances/commands/start-command";
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-start-command-root-"));

function writeModule(spec: string, source: string): void {
  const file = path.join(fixtureRoot, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}

const targetFile = path.join(fixtureRoot, ...targetSpec.split("/")) + ".js";
fs.mkdirSync(path.dirname(targetFile), { recursive: true });
fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetFile);
const fileSystemAdapter = path.join(fixtureRoot, "platform", "file-system.js");
fs.mkdirSync(path.dirname(fileSystemAdapter), { recursive: true });
fs.symlinkSync(path.join(realDist, "platform", "file-system.js"), fileSystemAdapter);
const processAdapter = path.join(fixtureRoot, "platform", "process.js");
fs.symlinkSync(path.join(realDist, "platform", "process.js"), processAdapter);

writeModule(
  "instances/lifecycle/startup-error-assert",
  String.raw`
const api = {};
api.default = class Base {};
export default api;
`
);
writeModule(
  "instances/lifecycle/start-error-process",
  String.raw`
const api = {};
api.state = { calls: [], result: true };
api.killProcess = function (pid, processRef, signal) {
  api.state.calls.push({ pid: pid, processRef: processRef, signal: signal });
  return api.state.result;
};
export default api;
`
);
writeModule(
  "shared/get-linux-system",
  String.raw`
const api = {};
api.state = { runAs: { uid: undefined, gid: undefined, isEnableRunAs: false, runAsName: undefined } };
api.getRunAsUserParams = async function () { return api.state.runAs; };
export default api;
`
);
writeModule(
  "shared/command-string-to",
  String.raw`
const api = {};
api.state = { argv: ["node", "server.js"] };
api.commandStringToArray = function () { return api.state.argv.slice(); };
export default api;
`
);
writeModule(
  "platform/summarize-for-log",
  String.raw`
const api = {};
api.summarizeCommandForLog = function (value) {
  return Array.isArray(value) ? value.join(" ") : String(value);
};
export default api;
`
);
writeModule(
  "platform/i18next-translate",
  String.raw`
const api = {};
api.$t = function (key) { return "T:" + key; };
export default api;
`
);
writeModule(
  "platform/log4js-max-log",
  String.raw`
const api = {};
api.state = { infos: [], warns: [], errors: [] };
api.default = {
  info: function () { api.state.infos.push(Array.prototype.slice.call(arguments)); },
  warn: function () { api.state.warns.push(Array.prototype.slice.call(arguments)); },
  error: function () { api.state.errors.push(Array.prototype.slice.call(arguments)); }
};
export default api;
`
);

interface FsState {
  existsCwd: boolean;
  mkdirpCalls: string[];
  readError: boolean;
  procStatus: string;
}
const fsState: FsState = {
  existsCwd: true,
  mkdirpCalls: [],
  readError: false,
  procStatus: "Uid:\t1000\t1000\t1000\t1000\n",
};
const fakeFsExtra = {
  existsSync(target: string): boolean {
    return fsState.existsCwd && target.length > 0;
  },
  mkdirpSync(target: string): void {
    fsState.mkdirpCalls.push(target);
  },
  readFileSync(): string {
    if (fsState.readError) throw new Error("proc read failed");
    return fsState.procStatus;
  },
};
const requireCache = requireCjs.cache as unknown as Record<string, unknown>;
const fsExtraPath = requireCjs.resolve("fs-extra");
const originalFsExtraCache = requireCache[fsExtraPath];
requireCache[fsExtraPath] = {
  id: fsExtraPath,
  filename: fsExtraPath,
  loaded: true,
  exports: fakeFsExtra,
  children: [],
  paths: [],
};

const req = runtime.createIsolatedTestLoader({ entry: targetSpec }, fixtureRoot);

interface RunAsParams {
  uid: number | undefined;
  gid: number | undefined;
  isEnableRunAs: boolean;
  runAsName: string | undefined;
}
interface FakeStream extends EventEmitter {
  destroyed: boolean;
  destroy(): void;
}
interface FakeChild extends EventEmitter {
  pid?: number | undefined;
  exitCode?: number | null;
  stdout?: FakeStream;
  stderr?: FakeStream;
  stdin?: { write(value: string | Uint8Array): boolean };
  kill(signal?: string): boolean;
}
interface ProcessWrapperLike extends EventEmitter {
  process?: FakeChild | undefined;
  expectedUid?: number | undefined;
  pid?: number | undefined;
  write(value: string | Uint8Array): boolean | undefined;
  kill(signal?: string): boolean | undefined;
  reportedProcessBelongsToInstance(): boolean;
  destroy(): Promise<void>;
  clearEmitter(emitter?: EventEmitter | null): void;
}
interface InstanceState {
  printlns: Array<{ level: string; text: string }>;
  started?: ProcessWrapperLike;
}
interface FakeInstance {
  instanceUuid: string;
  config: {
    startCommand: string;
    processType: string;
    ie: boolean;
    oe: boolean;
    runAs?: string;
  };
  hasCwdPath(): boolean;
  absoluteCwdPath(): string;
  parseTextParams(text: string): string;
  generateEnv(): Record<string, string>;
  println(level: string, text: string): void;
  started(wrapper: ProcessWrapperLike): void;
}
interface StartCommandLike {
  createProcess(value: FakeInstance, source?: string): Promise<void>;
  assertStartable(value: FakeInstance): void;
  ensureWorkingDirectory(value: FakeInstance): void;
  parseStartCommand(value: FakeInstance): string[];
  writeStartLog(value: FakeInstance, source: string, argv: string[], runAs: RunAsParams): void;
  printRunAsHint(value: FakeInstance, runAs: RunAsParams): void;
  spawnProcess(value: FakeInstance, argv: string[], runAs: RunAsParams): FakeChild | null;
}
interface InstanceOptions {
  startCommand?: string;
  processType?: string;
  ie?: boolean;
  oe?: boolean;
  hasCwd?: boolean;
  cwd?: string;
  parseText?: (text: string) => string;
}

const startModule = req(targetSpec) as { default: new () => StartCommandLike };
const StartCommandClass = startModule.default;
const killState = (
  req("instances/lifecycle/start-error-process") as {
    state: { calls: Array<{ pid: number; processRef: unknown; signal?: string }>; result: boolean };
  }
).state;
const runAsState = (req("shared/get-linux-system") as { state: { runAs: RunAsParams } }).state;
const commandState = (req("shared/command-string-to") as { state: { argv: string[] } }).state;
const logState = (
  req("platform/log4js-max-log") as {
    state: { infos: unknown[][]; warns: unknown[][]; errors: unknown[][] };
  }
).state;

afterAll(() => {
  if (originalFsExtraCache === undefined) delete requireCache[fsExtraPath];
  else requireCache[fsExtraPath] = originalFsExtraCache;
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

beforeEach(() => {
  fsState.existsCwd = true;
  fsState.mkdirpCalls.length = 0;
  fsState.readError = false;
  fsState.procStatus = "Uid:\t1000\t1000\t1000\t1000\n";
  killState.calls.length = 0;
  killState.result = true;
  runAsState.runAs = { uid: undefined, gid: undefined, isEnableRunAs: false, runAsName: undefined };
  commandState.argv = ["node", "server.js"];
  logState.infos.length = 0;
  logState.warns.length = 0;
  logState.errors.length = 0;
});

function makeStream(): FakeStream {
  const stream = new EventEmitter() as FakeStream;
  stream.destroyed = false;
  stream.destroy = function (): void {
    stream.destroyed = true;
  };
  return stream;
}

function makeChild(pid: number | undefined): FakeChild & { writes: string[]; kills: string[] } {
  const writes: string[] = [];
  const kills: string[] = [];
  const child = new EventEmitter() as FakeChild & { writes: string[]; kills: string[] };
  child.pid = pid;
  child.exitCode = null;
  child.stdout = makeStream();
  child.stderr = makeStream();
  child.stdin = {
    write(value): boolean {
      writes.push(String(value));
      return true;
    },
  };
  child.kill = function (signal?: string): boolean {
    kills.push(signal ?? "");
    return true;
  };
  child.writes = writes;
  child.kills = kills;
  return child;
}

function makeInstance(options: InstanceOptions = {}): { value: FakeInstance; state: InstanceState } {
  const state: InstanceState = { printlns: [] };
  const value: FakeInstance = {
    instanceUuid: "instance-1",
    config: {
      startCommand: options.startCommand ?? "node server.js",
      processType: options.processType ?? "general",
      ie: options.ie ?? true,
      oe: options.oe ?? true,
    },
    hasCwdPath(): boolean {
      return options.hasCwd ?? true;
    },
    absoluteCwdPath(): string {
      return options.cwd ?? "/tmp/instance-cwd";
    },
    parseTextParams(text: string): string {
      return options.parseText ? options.parseText(text) : text;
    },
    generateEnv(): Record<string, string> {
      return { TEST_ENV: "1" };
    },
    println(level: string, text: string): void {
      state.printlns.push({ level, text });
    },
    started(wrapper: ProcessWrapperLike): void {
      state.started = wrapper;
    },
  };
  return { value, state };
}

function makeCommand(): StartCommandLike {
  return new StartCommandClass();
}

async function createWith(
  child: FakeChild | null,
  options: InstanceOptions = {}
): Promise<{
  command: StartCommandLike;
  value: FakeInstance;
  state: InstanceState;
  child: FakeChild | null;
}> {
  const command = makeCommand();
  const { value, state } = makeInstance(options);
  command.spawnProcess = () => child;
  await command.createProcess(value);
  return { command, value, state, child };
}

describe("覆盖率补充：start-command 校验与准备工作", () => {
  it("assertStartable 覆盖全部条件组合", () => {
    const command = makeCommand();
    expect(() => command.assertStartable(makeInstance({ startCommand: "", processType: "general" }).value)).toThrow();
    expect(() =>
      command.assertStartable(makeInstance({ startCommand: "", processType: "docker" }).value)
    ).not.toThrow();
    expect(() => command.assertStartable(makeInstance({ hasCwd: false }).value)).toThrow();
    expect(() => command.assertStartable(makeInstance({ ie: false }).value)).toThrow();
    expect(() => command.assertStartable(makeInstance({ oe: false }).value)).toThrow();
    expect(() => command.assertStartable(makeInstance().value)).not.toThrow();
  });

  it("ensureWorkingDirectory 仅在目录缺失时创建", () => {
    const command = makeCommand();
    const { value } = makeInstance({ cwd: "/tmp/ensure-cwd" });
    command.ensureWorkingDirectory(value);
    expect(fsState.mkdirpCalls).toEqual([]);

    fsState.existsCwd = false;
    command.ensureWorkingDirectory(value);
    expect(fsState.mkdirpCalls).toEqual(["/tmp/ensure-cwd"]);
  });

  it("parseStartCommand 返回参数或拒绝空命令", () => {
    const command = makeCommand();
    const { value } = makeInstance();
    expect(command.parseStartCommand(value)).toEqual(["node", "server.js"]);
    commandState.argv = [];
    expect(() => command.parseStartCommand(value)).toThrow();
  });
});

describe("覆盖率补充：start-command createProcess", () => {
  it("成功启动、打印 runAs 提示并记录包装器", async () => {
    runAsState.runAs = { uid: 1001, gid: 1001, isEnableRunAs: true, runAsName: "svc-user" };
    const child = makeChild(4321);
    const { command, state } = await createWith(child, { cwd: "/tmp/start-cwd" });
    expect(state.started).toBeDefined();
    expect(state.started?.pid).toBe(4321);
    expect(logState.infos.length).toBeGreaterThan(0);
    expect(state.printlns.some((item) => item.text.includes("TXT_CODE_ba09da46"))).toBe(true);
    expect(command).toBeDefined();
  });

  it("无子进程或无 pid 时输出错误并抛出", async () => {
    const command = makeCommand();
    const { value, state } = makeInstance();
    command.spawnProcess = () => null;
    await expect(command.createProcess(value)).rejects.toThrow(/TXT_CODE_general_start.startErr/);
    expect(state.printlns.at(-1)?.level).toBe("ERROR");

    const command2 = makeCommand();
    const { value: value2, state: state2 } = makeInstance();
    command2.spawnProcess = () => makeChild(undefined);
    await expect(command2.createProcess(value2)).rejects.toThrow(/TXT_CODE_general_start.startErr/);
    expect(state2.printlns.at(-1)?.level).toBe("ERROR");
  });

  it("runAs 未启用时不打印提示", async () => {
    const child = makeChild(99);
    const { state } = await createWith(child);
    expect(logState.infos.length).toBeGreaterThan(0);
    expect(state.printlns.some((item) => item.text.includes("TXT_CODE_ba09da46"))).toBe(false);
  });
});

describe("覆盖率补充：start-command ProcessWrapper", () => {
  async function wrapperFixture(pid = 7777): Promise<{
    wrapper: ProcessWrapperLike;
    child: FakeChild & { writes: string[]; kills: string[] };
  }> {
    const child = makeChild(pid);
    const { state } = await createWith(child);
    if (!state.started) throw new Error("wrapper not started");
    return { wrapper: state.started, child };
  }

  it("转发 stdout/stderr/exit 并写 stdin", async () => {
    const { wrapper, child } = await wrapperFixture();
    const data: Buffer[] = [];
    const exits: number[] = [];
    wrapper.on("data", (chunk: Buffer) => data.push(Buffer.from(chunk)));
    wrapper.on("exit", (code: number) => exits.push(code));
    child.stdout?.emit("data", Buffer.from("stdout"));
    child.stderr?.emit("data", Buffer.from("stderr"));
    child.emit("exit", 5);
    expect(Buffer.concat(data).toString("utf8")).toBe("stdoutstderr");
    expect(exits).toEqual([5]);
    expect(wrapper.write("input")).toBe(true);
    expect((child as FakeChild & { writes: string[] }).writes).toEqual(["input"]);
  });

  it("kill 覆盖无 pid、身份不匹配、/proc 匹配与平台分支", async () => {
    const { wrapper } = await wrapperFixture();
    wrapper.pid = 0;
    expect(wrapper.kill()).toBeUndefined();
    wrapper.pid = 7777;

    const osCjs = requireCjs("os") as { platform: () => string };
    const originalPlatform = osCjs.platform;
    osCjs.platform = () => "linux";
    try {
      fsState.readError = true;
      wrapper.expectedUid = 1000;
      expect(wrapper.reportedProcessBelongsToInstance()).toBe(false);
      expect(wrapper.kill("SIGTERM")).toBe(false);
      expect(killState.calls).toHaveLength(0);

      fsState.readError = false;
      fsState.procStatus = "Uid:\t1000\t1000\t1000\t1000\n";
      expect(wrapper.reportedProcessBelongsToInstance()).toBe(true);
      expect(wrapper.kill("SIGTERM")).toBe(true);
      expect(killState.calls).toEqual([{ pid: 7777, processRef: wrapper.process, signal: "SIGTERM" }]);

      wrapper.expectedUid = undefined;
      expect(wrapper.reportedProcessBelongsToInstance()).toBe(true);

      osCjs.platform = () => "win32";
      wrapper.expectedUid = 1000;
      expect(wrapper.reportedProcessBelongsToInstance()).toBe(true);
    } finally {
      osCjs.platform = originalPlatform;
    }
  });

  it("destroy 清理监听器/流并按 exitCode 决定是否终止", async () => {
    const { wrapper, child } = await wrapperFixture();
    await wrapper.destroy();
    expect(child.kills).toEqual(["SIGTERM", "SIGKILL"]);
    expect(child.stdout?.destroyed).toBe(true);
    expect(child.stderr?.destroyed).toBe(true);
    expect(child.listenerCount("exit")).toBe(0);

    const second = await wrapperFixture(8888);
    second.child.exitCode = 0;
    await second.wrapper.destroy();
    expect(second.child.kills).toEqual([]);

    const third = await wrapperFixture(9999);
    third.wrapper.process = undefined;
    await expect(third.wrapper.destroy()).resolves.toBeUndefined();
    expect(third.wrapper.write("no-process")).toBeUndefined();
  });
});
