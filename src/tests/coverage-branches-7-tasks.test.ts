/**
 * 覆盖率补充测试：快速安装任务的分支逻辑。
 *
 * 使用替身实例/文件管理器与临时目录；不访问网络、不启动真实 docker/子进程。
 */
import { afterAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { PassThrough, Readable } from "node:stream";
import type { Writable } from "node:stream";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-branches-7-tasks-"));

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

const GLOBAL_INSTANCE_UUID = "global0001";

interface QuickInstance {
  instanceUuid: string;
  config: { processType: string; updateCommand: string; nickname: string; [key: string]: unknown };
  asynchronousTask?: unknown;
  print(text: unknown): void;
  println(level: string, message: unknown): void;
  status(value?: number): number;
  resetConfigWithoutDocker(): void;
  parameters(config: Record<string, unknown>, apply: boolean): void;
}
interface QuickManager {
  toAbsolutePath(target: string): string;
  createWriteStream(target: string): Promise<Writable>;
  unzip(archive: string, target: string, code: string): Promise<boolean>;
  readFile(target: string): Promise<string>;
}
interface QuickTaskLike {
  instance: QuickInstance;
  isInitInstance: boolean;
  buildParams: Record<string, unknown>;
  allowedSensitiveFields: string[];
  targetLink: string;
  extName: string;
  filePath: string;
  downloadCompleted: boolean;
  abortController?: AbortController;
  writeStream?: Writable;
  downloadStream?: Writable;
  updateTask?: { stop(): Promise<unknown> };
  TMP_ZIP_NAME: string;
  ZIP_CONFIG_JSON: string;
  download(manager: QuickManager): Promise<void>;
  openDownloadResponse(): Promise<{ headers: Record<string, string | string[] | undefined>; data: Readable }>;
  acceptsRequestedProcessType(): boolean;
  claimNewInstanceTask(): void;
  prepareIncomingFiles(manager: QuickManager): Promise<void>;
  loadInstallConfig(manager: QuickManager): Promise<Record<string, unknown>>;
  applyInstallConfig(config: Record<string, unknown>): void;
  runUpdateCommand(): Promise<void>;
  releaseWorkspace(manager: QuickManager): Promise<void>;
  start(): Promise<void>;
  toObject(): unknown;
  onError(err: unknown): Promise<void>;
  onStop(): Promise<void>;
  reportCleanupFailure(label: string, err: unknown): void;
}
interface QuickInstallModule {
  MAX_QUICK_INSTALL_DOWNLOAD_BYTES: number;
  QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS: number;
  QuickInstallTask: new (
    instanceName: string,
    targetLink: string,
    buildParams: Record<string, unknown>,
    instanceRef?: QuickInstance,
    allowedSensitiveFields?: string[]
  ) => QuickTaskLike;
  createQuickInstallTask(
    targetLink: string,
    instanceName: string,
    buildParams: Record<string, unknown>,
    allowedSensitiveFields?: string[]
  ): QuickTaskLike;
}
const mod = api<QuickInstallModule>("scheduling/max-quick-install");

interface InstanceMock {
  instance: QuickInstance;
  prints: Array<{ level: string; message: unknown }>;
  parametersCalls: Array<{ config: Record<string, unknown>; apply: boolean }>;
  resetCount(): number;
  statusCalls: number[];
}
function createQuickInstance(options: { processType?: string; updateCommand?: string } = {}): InstanceMock {
  const prints: Array<{ level: string; message: unknown }> = [];
  const parametersCalls: Array<{ config: Record<string, unknown>; apply: boolean }> = [];
  const statusCalls: number[] = [];
  let resetCount = 0;
  let instanceStatus = 0;
  let asynchronousTask: unknown;
  const instance: QuickInstance = {
    instanceUuid: GLOBAL_INSTANCE_UUID,
    config: {
      processType: options.processType ?? "standard",
      updateCommand: options.updateCommand ?? "",
      nickname: "mock-instance",
    },
    get asynchronousTask() {
      return asynchronousTask;
    },
    set asynchronousTask(value: unknown) {
      asynchronousTask = value;
    },
    print(text) {
      prints.push({ level: "print", message: text });
    },
    println(level, message) {
      prints.push({ level, message });
    },
    status(value) {
      if (value !== undefined) {
        instanceStatus = value;
        statusCalls.push(value);
      }
      return instanceStatus;
    },
    resetConfigWithoutDocker() {
      resetCount += 1;
    },
    parameters(config, apply) {
      parametersCalls.push({ config, apply });
    },
  };
  return {
    instance,
    prints,
    parametersCalls,
    resetCount: () => resetCount,
    statusCalls,
  };
}
function createQuickManager(base: string): QuickManager {
  return {
    toAbsolutePath(target) {
      return path.join(base, target);
    },
    async createWriteStream(target) {
      return fs.createWriteStream(path.join(base, target));
    },
    async unzip() {
      return true;
    },
    async readFile(target) {
      return fs.readFileSync(path.join(base, target), "utf8");
    },
  };
}
function createTask(
  targetLink: string,
  buildParams: Record<string, unknown>,
  instanceMock: InstanceMock,
  allowedSensitiveFields?: string[]
): QuickTaskLike {
  if (allowedSensitiveFields === undefined) {
    return new mod.QuickInstallTask("mock-instance", targetLink, buildParams, instanceMock.instance);
  }
  return new mod.QuickInstallTask(
    "mock-instance",
    targetLink,
    buildParams,
    instanceMock.instance,
    allowedSensitiveFields
  );
}

describe("覆盖率补充：scheduling/max-quick-install", () => {
  it("构造参数-扩展名与允许字段默认值", () => {
    const mock = createQuickInstance();
    const defaultLink = createTask("", {}, mock);
    expect(defaultLink.extName).toBe(".zip");
    expect(defaultLink.allowedSensitiveFields).toEqual([]);
    expect(defaultLink.isInitInstance).toBe(false);
    const tarLink = createTask("https://example.com/a.tar.gz", {}, mock, ["startCommand"]);
    expect(tarLink.extName).toBe(".gz");
    expect(tarLink.allowedSensitiveFields).toEqual(["startCommand"]);
    const noLink = new mod.QuickInstallTask("mock-instance", undefined as unknown as string, {}, mock.instance);
    expect(noLink.extName).toBe(".zip");
    expect(mod.MAX_QUICK_INSTALL_DOWNLOAD_BYTES).toBe(4294967296);
    expect(mod.QUICK_INSTALL_DOWNLOAD_TIMEOUT_MS).toBe(30000);
  });

  it("processType 接受判定与任务占用", () => {
    const standard = createQuickInstance({ processType: "standard" });
    const standardTask = createTask("https://example.com/a.zip", {}, standard);
    expect(standardTask.acceptsRequestedProcessType()).toBe(true);

    const docker = createQuickInstance({ processType: "docker" });
    const dockerTaskNoParam = createTask("https://example.com/a.zip", {}, docker);
    expect(dockerTaskNoParam.acceptsRequestedProcessType()).toBe(false);
    const dockerTask = createTask("https://example.com/a.zip", { processType: "docker" }, docker);
    expect(dockerTask.acceptsRequestedProcessType()).toBe(true);

    const claim = createQuickInstance();
    const claimTask = createTask("", {}, claim);
    claimTask.claimNewInstanceTask();
    expect(claim.instance.asynchronousTask).toBeUndefined();
    claimTask.isInitInstance = true;
    claim.instance.asynchronousTask = undefined;
    claimTask.claimNewInstanceTask();
    expect(claim.instance.asynchronousTask).toBe(claimTask);
    expect(() => claimTask.claimNewInstanceTask()).toThrow();
  });

  it("download 成功/失败与 openDownloadResponse 未初始化", async () => {
    const mock = createQuickInstance();
    const task = createTask("https://example.com/pkg.zip", {}, mock);
    task.openDownloadResponse = async () => ({
      headers: { "content-length": "5" },
      data: Readable.from([Buffer.from("hello")]),
    });
    const base = path.join(tmpRoot, "download-ok");
    fs.mkdirSync(base, { recursive: true });
    await task.download(createQuickManager(base));
    expect(task.downloadCompleted).toBe(true);
    expect(mock.prints.length).toBeGreaterThan(0);

    const failing = createQuickInstance();
    const failingTask = createTask("https://example.com/pkg.zip", {}, failing);
    failingTask.openDownloadResponse = async () => {
      throw new Error("download failed");
    };
    const failBase = path.join(tmpRoot, "download-fail");
    fs.mkdirSync(failBase, { recursive: true });
    await expect(failingTask.download(createQuickManager(failBase))).rejects.toThrow("download failed");
    expect(failingTask.downloadCompleted).toBe(false);

    const noLink = createTask("", {}, createQuickInstance());
    await expect(noLink.download(createQuickManager(failBase))).rejects.toThrow("No targetLink!");
    await expect(noLink.openDownloadResponse()).rejects.toThrow("not initialized");
    const noAbort = createTask("https://example.com/a.zip", {}, createQuickInstance());
    await expect(noAbort.openDownloadResponse()).rejects.toThrow("not initialized");
    await expect(noLink.prepareIncomingFiles(createQuickManager(failBase))).resolves.toBeUndefined();
  });

  it("loadInstallConfig 使用构建参数与安装包配置", async () => {
    const mock = createQuickInstance();
    const baseA = path.join(tmpRoot, "config-a");
    fs.mkdirSync(baseA, { recursive: true });
    const fromBuild = createTask("https://example.com/a.zip", { startCommand: "java", nickname: "build-nick" }, mock, [
      "startCommand",
    ]);
    await expect(fromBuild.loadInstallConfig(createQuickManager(baseA))).resolves.toEqual({
      startCommand: "java",
      nickname: "build-nick",
    });

    const baseB = path.join(tmpRoot, "config-b");
    fs.mkdirSync(baseB, { recursive: true });
    fs.writeFileSync(
      path.join(baseB, "mcsystem-config.json"),
      JSON.stringify({ startCommand: "secret", nickname: "file-nick" })
    );
    const fromFile = createTask("https://example.com/a.zip", {}, createQuickInstance());
    await expect(fromFile.loadInstallConfig(createQuickManager(baseB))).resolves.toEqual({
      nickname: "file-nick",
    });

    const baseC = path.join(tmpRoot, "config-c");
    fs.mkdirSync(baseC, { recursive: true });
    const fromMissing = createTask("https://example.com/a.zip", { nickname: "fallback-nick" }, createQuickInstance());
    await expect(fromMissing.loadInstallConfig(createQuickManager(baseC))).resolves.toEqual({
      nickname: "fallback-nick",
    });
  });

  it("applyInstallConfig / runUpdateCommand / releaseWorkspace", async () => {
    const applyMock = createQuickInstance();
    const applyTask = createTask("https://example.com/a.zip", {}, applyMock);
    applyTask.applyInstallConfig({ nickname: "applied" });
    expect(applyMock.parametersCalls).toEqual([{ config: { nickname: "applied" }, apply: true }]);
    expect(applyMock.resetCount()).toBe(1);

    const noUpdate = createQuickInstance({ updateCommand: "" });
    const noUpdateTask = createTask("", {}, noUpdate);
    await noUpdateTask.runUpdateCommand();
    expect(noUpdateTask.updateTask).toBeUndefined();

    const updateMock = createQuickInstance({ updateCommand: "echo hi" });
    const updateTask = createTask("", {}, updateMock);
    await updateTask.runUpdateCommand();
    expect(updateMock.prints.some((item) => item.level === "ERROR")).toBe(true);

    const releaseMock = createQuickInstance();
    const releaseTask = createTask("", {}, releaseMock);
    const base = path.join(tmpRoot, "release");
    fs.mkdirSync(base, { recursive: true });
    await releaseTask.releaseWorkspace(createQuickManager(base));
    expect(releaseMock.statusCalls).toContain(0);

    releaseTask.isInitInstance = true;
    releaseMock.instance.asynchronousTask = releaseTask;
    await releaseTask.releaseWorkspace(createQuickManager(base));
    expect(releaseMock.instance.asynchronousTask).toBeUndefined();
  });

  it("onStop 清理/失败报告/序列化/onError/onStart 拒绝 docker", async () => {
    const mock = createQuickInstance();
    const task = createTask("", {}, mock);
    const abortController = new AbortController();
    const writeStream = new PassThrough();
    const downloadStream = new PassThrough();
    task.abortController = abortController;
    task.writeStream = writeStream;
    task.downloadStream = downloadStream;
    let stoppedUpdate = 0;
    task.updateTask = {
      async stop() {
        stoppedUpdate += 1;
        return undefined;
      },
    };
    await task.onStop();
    expect(abortController.signal.aborted).toBe(true);
    expect(writeStream.destroyed).toBe(true);
    expect(downloadStream.destroyed).toBe(true);
    expect(task.writeStream).toBeUndefined();
    expect(task.downloadStream).toBeUndefined();
    expect(stoppedUpdate).toBe(1);
    expect(task.updateTask).toBeUndefined();

    const printsBefore = mock.prints.length;
    task.reportCleanupFailure("download", new Error("cleanup failed"));
    task.reportCleanupFailure("download", "raw cleanup failure");
    expect(mock.prints.length).toBe(printsBefore + 2);
    expect(mock.prints.at(-1)?.message).toContain("raw cleanup failure");

    expect(task.toObject()).toMatchObject({ instanceUuid: GLOBAL_INSTANCE_UUID });

    const errorMock = createQuickInstance();
    const errorTask = createTask("", {}, errorMock);
    await errorTask.onError(null);
    await errorTask.onError(new Error("task error"));
    expect(errorMock.prints.at(-1)?.message).toBe("task error");

    const rejectedDocker = createQuickInstance({ processType: "docker" });
    const rejectedTask = createTask("", {}, rejectedDocker);
    fs.mkdirSync(path.join(tmpRoot, "on-start"), { recursive: true });
    await rejectedTask.start();
    expect(rejectedDocker.prints.some((item) => item.level === "ERROR")).toBe(true);

    expect(() => mod.createQuickInstallTask("https://example.com/a.zip", "", {})).toThrow("Instance name is empty!");
  });
});
