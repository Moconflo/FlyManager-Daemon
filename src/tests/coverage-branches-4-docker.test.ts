/**
 * 覆盖率补充测试：containers/docker-process-adapters。
 * 通过 fresh isolated native ESM loader 替换 Docker 客户端/代理/实例数据目录等依赖，
 * 使用内存中的假 container/stream/instance，不连接真实 Docker 守护进程。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import * as nodeFs from "node:fs";
import * as nodeOs from "node:os";
import * as nodePath from "node:path";
import { createRequire } from "node:module";

const requireCjs = createRequire(nodePath.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

class TestStream extends EventEmitter {
  written: Array<string | Buffer> = [];
  destroyed = false;
  write(value: string | Buffer): boolean {
    this.written.push(value);
    return true;
  }
  destroy(): void {
    this.destroyed = true;
  }
}

interface TestStreamLike extends EventEmitter {
  write(value: string | Buffer): boolean;
  written: Array<string | Buffer>;
  destroy?: () => void;
}

interface BoxModem {
  dial(options: Record<string, unknown>, callback: (err: Error | null, stream?: TestStreamLike) => void): void;
}

interface FakeDockerContainer {
  id: string;
  modem: BoxModem | undefined;
  attached: TestStreamLike;
  killError: unknown;
  removeError: unknown;
  attachError: unknown;
  killCalls: number;
  removeCalls: number;
  startCalls: number;
  dialCalls: number;
  inspectCalls: number;
  waitCallbacks: Array<(err: Error | null, code?: number | null) => void>;
  resizeCalls: Array<{ h: number; w: number }>;
  attach(options: Record<string, unknown>): TestStreamLike;
  start(): Promise<unknown>;
  wait(callback: (err: Error | null, code?: number | null) => void): void;
  kill(): Promise<unknown>;
  remove(): Promise<unknown>;
  resize(options: { h: number; w: number }): void;
  inspect(): Promise<{ State: unknown }>;
  triggerWait(err?: Error | null, code?: number | null): void;
}

interface FakeContainerOptions {
  id?: string;
  useModem?: boolean;
  dialError?: Error | null;
  dialStream?: TestStreamLike;
  attachError?: unknown;
  killError?: unknown;
  removeError?: unknown;
  startError?: unknown;
  inspectError?: unknown;
  inspectState?: unknown;
  inspectHandler?: () => Promise<{ State: unknown }>;
}

class FakeContainer implements FakeDockerContainer {
  id: string;
  modem: BoxModem | undefined = undefined;
  attached = new TestStream();
  dialError: Error | null = null;
  dialStream: TestStreamLike | undefined = undefined;
  attachError: unknown = undefined;
  killError: unknown = undefined;
  removeError: unknown = undefined;
  startError: unknown = undefined;
  inspectError: unknown = undefined;
  inspectState: unknown = { Status: "running" };
  inspectHandler: (() => Promise<{ State: unknown }>) | undefined = undefined;
  attachedOptions: Array<Record<string, unknown>> = [];
  waitCallbacks: Array<(err: Error | null, code?: number | null) => void> = [];
  resizeCalls: Array<{ h: number; w: number }> = [];
  killCalls = 0;
  removeCalls = 0;
  startCalls = 0;
  inspectCalls = 0;
  dialCalls = 0;

  constructor(options: FakeContainerOptions = {}) {
    this.id = options.id ?? "container-1";
    this.dialError = options.dialError ?? null;
    this.dialStream = options.dialStream;
    this.attachError = options.attachError;
    this.killError = options.killError;
    this.removeError = options.removeError;
    this.startError = options.startError;
    this.inspectError = options.inspectError;
    if (options.inspectState !== undefined) this.inspectState = options.inspectState;
    this.inspectHandler = options.inspectHandler;
    if (options.useModem) {
      this.modem = {
        dial: (_dialOptions, callback) => {
          this.dialCalls += 1;
          callback(this.dialError, this.dialStream);
        },
      };
    }
  }

  attach(options: Record<string, unknown>): TestStreamLike {
    this.attachedOptions.push(options);
    if (this.attachError !== undefined) throw this.attachError;
    return this.attached;
  }

  async start(): Promise<unknown> {
    this.startCalls += 1;
    if (this.startError !== undefined) throw this.startError;
    return undefined;
  }

  wait(callback: (err: Error | null, code?: number | null) => void): void {
    this.waitCallbacks.push(callback);
  }

  async kill(): Promise<unknown> {
    this.killCalls += 1;
    if (this.killError !== undefined) throw this.killError;
    return undefined;
  }

  async remove(): Promise<unknown> {
    this.removeCalls += 1;
    if (this.removeError !== undefined) throw this.removeError;
    return undefined;
  }

  resize(options: { h: number; w: number }): void {
    this.resizeCalls.push(options);
  }

  async inspect(): Promise<{ State: unknown }> {
    this.inspectCalls += 1;
    if (this.inspectError !== undefined) throw this.inspectError;
    if (this.inspectHandler) return this.inspectHandler();
    return { State: this.inspectState };
  }

  triggerWait(err: Error | null = null, code?: number | null): void {
    for (const callback of [...this.waitCallbacks]) {
      callback(err, code);
    }
  }
}

interface FakeDockerClient {
  version(): Promise<{ Version: string }>;
  createContainer(options: Record<string, unknown>): Promise<FakeDockerContainer>;
}

interface ProxyResult {
  url: string;
  protocol: string;
  noProxy: string;
  credentials?: { username: unknown; password: unknown };
}

interface FakeDockerConfig {
  image?: string;
  containerName?: string;
  ports?: string[];
  extraVolumes?: string[];
  memory?: number;
  memorySwap?: number;
  memorySwappiness?: number;
  cpuUsage?: number;
  cpusetCpus?: string;
  env?: unknown;
  networkMode?: string;
  networkAliases?: string[];
  capAdd?: unknown;
  capDrop?: unknown;
  devices?: unknown;
  deviceReadBps?: unknown;
  deviceWriteBps?: unknown;
  gpuEnabled?: boolean;
  gpuCount?: number;
  gpuDeviceIds?: unknown;
  gpuDriver?: string;
  privileged?: boolean;
  labels?: unknown;
  changeWorkdir?: boolean;
  workingDir?: string;
}

interface FakeInstanceConfig {
  startCommand?: string | undefined;
  docker?: FakeDockerConfig | undefined;
  terminalOption: { pty: boolean };
  nickname: string;
  ie: string;
  oe: string;
  runAs?: string | undefined;
}

interface FakeInstance {
  instanceUuid: string;
  config: FakeInstanceConfig;
  info: { allocatedPorts?: unknown };
  absoluteCwdPath(): string;
  forceExec(value: unknown): Promise<unknown>;
  parseTextParams(text: string): string;
  println(level: string, message: string): void;
  print(text: unknown): void;
  dockerProxyService?: {
    resolveForInstance(value: unknown): Promise<Record<string, unknown> | null>;
  };
}

interface InstanceLog {
  level: string;
  message: string;
}

interface FakeInstanceBundle {
  instance: FakeInstance;
  logs: InstanceLog[];
  prints: string[];
  forced: unknown[];
}

function makeInstance(cwd: string, overrides: Partial<FakeInstanceConfig> = {}): FakeInstanceBundle {
  const logs: InstanceLog[] = [];
  const prints: string[] = [];
  const forced: unknown[] = [];
  const config: FakeInstanceConfig = {
    startCommand: "java -jar server.jar",
    docker: { image: "openjdk:17" },
    terminalOption: { pty: false },
    nickname: "nick",
    ie: "utf-8",
    oe: "utf-8",
    ...overrides,
  };
  const instance: FakeInstance = {
    instanceUuid: "uuid-1",
    config,
    info: {},
    absoluteCwdPath: () => cwd,
    forceExec: async (value: unknown) => {
      forced.push(value);
      return undefined;
    },
    parseTextParams: (text: string) => text,
    println: (level: string, message: string) => {
      logs.push({ level, message });
    },
    print: (text: unknown) => {
      prints.push(String(text));
    },
    dockerProxyService: {
      resolveForInstance: (value: unknown) =>
        activeResolveProxy(value as FakeInstance) as Promise<Record<string, unknown> | null>,
    },
  };
  return { instance, logs, prints, forced };
}

interface SetupDockerContainerLike {
  instance: FakeInstance;
  startCommand: string | undefined;
  imageOverride: string | undefined;
  container?: FakeDockerContainer;
  start(): Promise<void>;
  onStart(): Promise<void>;
  onStop(): Promise<void>;
  getContainer(): FakeDockerContainer;
  attach(value: FakeInstance): Promise<void>;
  onError(value: unknown): Promise<void>;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  toObject(): void;
}

interface SetupCtor {
  new (instance: FakeInstance, startCommand?: string, imageOverride?: string): SetupDockerContainerLike;
}

interface ContainerWrapper {
  start(): Promise<unknown>;
  getContainer(): FakeDockerContainer;
}

interface DockerProcessAdapterLike {
  containerWrapper: ContainerWrapper;
  detached: boolean;
  healthPollInFlight: boolean;
  container?: FakeDockerContainer;
  stream?: TestStreamLike | undefined;
  pid?: string;
  healthPollTimer?: ReturnType<typeof setInterval> | undefined;
  dockerHealth?: unknown;
  start(value: { isTty: boolean; h: number; w: number }, container?: FakeDockerContainer): Promise<void>;
  write(value: string | Buffer): void;
  kill(value?: unknown): Promise<boolean>;
  destroy(): Promise<void>;
  detach(count?: string): Promise<void>;
  wait(): void;
  startHealthMonitoring(): void;
  stopHealthMonitoring(): void;
  refreshHealth(): Promise<void>;
  on(event: string, listener: (...args: unknown[]) => void): this;
  emit(event: string, ...args: unknown[]): boolean;
  removeAllListeners(event?: string | symbol): this;
}

interface AdapterCtor {
  new (containerWrapper: ContainerWrapper): DockerProcessAdapterLike;
}

interface AdaptersModule {
  DockerProcessAdapter: AdapterCtor;
  SetupDockerContainer: SetupCtor;
  StartupDockerProcessError: new (value: string) => Error;
  PROXY_REQUIRED_STARTUP_ERROR: string;
}

let activeResolveProxy: (value: FakeInstance) => Promise<ProxyResult | null> = async () => null;

interface AdapterLoadOptions {
  version?: string;
  containerFactory?: () => FakeDockerContainer;
  resolveProxy?: (value: FakeInstance) => Promise<ProxyResult | null>;
  getLinuxSystemId?: (name: string) => Promise<{ uid: number; gid: number }>;
  instanceDataDir?: string;
}

interface AdapterLoadResult {
  module: AdaptersModule;
  createdOptions: Array<Record<string, unknown>>;
  createdContainers: FakeDockerContainer[];
  builderConstructed: () => number;
  pullOverrides: Array<string | undefined>;
}

function loadAdapters(options: AdapterLoadOptions = {}): AdapterLoadResult {
  const req = runtime.createIsolatedTestLoader();
  const createdOptions: Array<Record<string, unknown>> = [];
  const createdContainers: FakeDockerContainer[] = [];
  const pullOverrides: Array<string | undefined> = [];
  let builderCount = 0;

  const builder = req("containers/max-builder-progress") as { DefaultDocker: new () => FakeDockerClient };
  class FakeBuilderDocker implements FakeDockerClient {
    constructor() {
      builderCount += 1;
    }
    async version(): Promise<{ Version: string }> {
      return { Version: options.version ?? "24.0.0" };
    }
    async createContainer(opts: Record<string, unknown>): Promise<FakeDockerContainer> {
      createdOptions.push(opts);
      const container = options.containerFactory ? options.containerFactory() : new FakeContainer();
      createdContainers.push(container);
      return container;
    }
  }
  builder.DefaultDocker = FakeBuilderDocker;

  const pull = req("containers/check-name-image") as {
    default: new (imageOverride?: string) => { exec(value: unknown): Promise<void> };
  };
  class FakePullCommand {
    constructor(imageOverride?: string) {
      pullOverrides.push(imageOverride);
    }
    async exec(_value: unknown): Promise<void> {
      await Promise.resolve();
    }
  }
  pull.default = FakePullCommand;

  const instanceIsolation = req("instances/lifecycle/instance-isolation") as {
    registerInstanceDataDirProvider(provider: () => string): void;
  };
  const defaultDataDir = nodePath.join(nodeOs.tmpdir(), "fly-c2-instance-data");
  instanceIsolation.registerInstanceDataDirProvider(() => options.instanceDataDir ?? defaultDataDir);

  const linuxSystem = req("shared/get-linux-system") as {
    getLinuxSystemId(name: string): Promise<{ uid: number; gid: number }>;
  };
  if (options.getLinuxSystemId) {
    linuxSystem.getLinuxSystemId = options.getLinuxSystemId;
  }

  const resolveProxy = options.resolveProxy ?? (async () => null);
  activeResolveProxy = resolveProxy;

  const module = req("containers/docker-process-adapters") as AdaptersModule;
  return {
    module,
    createdOptions,
    createdContainers,
    builderConstructed: () => builderCount,
    pullOverrides,
  };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

function statusError(statusCode: unknown, message: string): Error {
  const error = new Error(message) as Error & { statusCode?: unknown };
  error.statusCode = statusCode;
  return error;
}

class Deferred<T> {
  promise: Promise<T>;
  resolve!: (value: T) => void;
  constructor() {
    this.promise = new Promise<T>((resolve) => {
      this.resolve = resolve;
    });
  }
}

describe("覆盖率补充：containers/docker-process-adapters SetupDockerContainer", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), "fly-c2-docker-"));
  });

  afterEach(() => {
    nodeFs.rmSync(tempDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("onStart 组装端口/卷/设备/GPU/标签/Blkio/网络并触发等待清理", async () => {
    const existingVolume = nodePath.join(tempDir, "existing-volume");
    nodeFs.mkdirSync(existingVolume, { recursive: true });
    const newVolume = nodePath.join(tempDir, "new-volume");
    const cwd = nodePath.join(tempDir, "workspace");
    const docker: FakeDockerConfig = {
      image: "openjdk:17",
      containerName: "custom-container",
      ports: ["18080:80/tcp"],
      extraVolumes: [`${newVolume}|/data-new`, `${existingVolume}|/data-existing`],
      memory: 128,
      memorySwap: 64,
      memorySwappiness: 50,
      cpuUsage: 1,
      cpusetCpus: "0,1",
      env: ["A=1", "B"],
      networkMode: "bridge",
      networkAliases: ["alias-1"],
      capAdd: "not-an-array",
      capDrop: ["NET_ADMIN"],
      devices: ["/dev/a", "/dev/b|/dev/c", "/dev/d|/dev/e|r"],
      deviceReadBps: ["/dev/sda:1K", "/dev/sdb:2M", "/dev/sdc:3G", "bad", "", "/dev/sdd:4"],
      deviceWriteBps: "not-an-array",
      gpuEnabled: true,
      gpuCount: 1,
      gpuDriver: "nvidia",
      privileged: true,
      labels: ["a=1", "b=x=y", "=drop", "c"],
      workingDir: "/work",
      changeWorkdir: true,
    };
    const bundle = makeInstance(cwd, { docker });
    const load = loadAdapters({ version: "24.0.0" });
    const setup = new load.module.SetupDockerContainer(bundle.instance);

    await setup.start();

    expect(load.pullOverrides).toEqual([undefined]);
    expect(bundle.forced).toHaveLength(1);
    expect(load.builderConstructed()).toBe(1);
    expect(load.createdOptions).toHaveLength(1);
    const options = load.createdOptions[0] as Record<string, unknown>;
    expect(options).toMatchObject({
      name: "custom-container",
      Hostname: "custom-container",
      Image: "openjdk:17",
      Entrypoint: "java",
      Cmd: ["-jar", "server.jar"],
      Tty: false,
      WorkingDir: "/work",
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      OpenStdin: true,
      StdinOnce: false,
    });
    const env = options.Env as string[];
    expect(env).toContain("A=1");
    expect(env).toContain("B");
    const labels = options.Labels as Record<string, string>;
    expect(labels).toMatchObject({
      a: "1",
      b: "x=y",
      c: "",
      "flymanager.instance.uuid": "uuid-1",
      "mcsmanager.instance.uuid": "uuid-1",
    });
    expect(Object.prototype.hasOwnProperty.call(labels, "")).toBe(false);
    const hostConfig = options.HostConfig as Record<string, unknown>;
    expect(hostConfig).toMatchObject({
      AutoRemove: true,
      Memory: 128 * 1024 * 1024,
      MemorySwap: 128 * 1024 * 1024 + 64 * 1024 * 1024,
      MemorySwappiness: 50,
      CpusetCpus: "0,1",
      CpuPeriod: 1000000,
      CpuQuota: 10000,
      NetworkMode: "bridge",
      CapAdd: [],
      CapDrop: ["NET_ADMIN"],
      Privileged: true,
    });
    expect(hostConfig.BlkioDeviceReadBps).toEqual([
      { Path: "/dev/sda", Rate: 1024 },
      { Path: "/dev/sdb", Rate: 2 * 1048576 },
      { Path: "/dev/sdc", Rate: 3 * 1073741824 },
      { Path: "/dev/sdd", Rate: 4 },
    ]);
    expect(hostConfig.BlkioDeviceWriteBps).toBeUndefined();
    expect(hostConfig.Devices).toEqual([
      { PathOnHost: "/dev/a", PathInContainer: "/dev/a", CgroupPermissions: "rwm" },
      { PathOnHost: "/dev/b", PathInContainer: "/dev/c", CgroupPermissions: "rwm" },
      { PathOnHost: "/dev/d", PathInContainer: "/dev/e", CgroupPermissions: "r" },
    ]);
    expect(hostConfig.DeviceRequests).toEqual([{ Driver: "nvidia", Capabilities: [["gpu"]], Options: {}, Count: 1 }]);
    expect(hostConfig.PortBindings).toEqual({ "80/tcp": [{ HostPort: "18080" }] });
    expect(options.ExposedPorts).toEqual({ "80/tcp": {} });
    const mounts = hostConfig.Mounts as Array<Record<string, unknown>>;
    expect(mounts).toContainEqual({ Type: "bind", Source: newVolume, Target: "/data-new" });
    expect(mounts).toContainEqual({ Type: "bind", Source: existingVolume, Target: "/data-existing" });
    expect(mounts).toContainEqual({ Type: "bind", Source: cwd, Target: "/work" });
    expect(nodeFs.existsSync(cwd)).toBe(true);
    expect(nodeFs.existsSync(newVolume)).toBe(true);
    const networking = options.NetworkingConfig as {
      EndpointsConfig: Record<string, { Aliases: string[] }>;
    };
    expect(networking.EndpointsConfig.bridge?.Aliases).toEqual(["alias-1"]);
    expect(bundle.instance.info.allocatedPorts).toEqual([{ host: 18080, container: 80, protocol: "tcp" }]);
    expect(bundle.logs.some((entry) => entry.message.includes("18080"))).toBe(true);
    expect(bundle.logs.some((entry) => entry.message.includes("WorkingDir"))).toBe(false);

    const container = setup.getContainer();
    expect(container).toBe(load.createdContainers[0]);
    container.id = "";
    container.triggerWait(new Error("wait failed"), 2);
    await flushMicrotasks();
    expect(container.killCalls).toBe(1);
    expect(container.removeCalls).toBe(1);
    expect(container.waitCallbacks).toHaveLength(1);
  });

  it("startCommand 覆盖镜像、版本 29 的 Entrypoint 数组化与 GPU DeviceIDs 分支", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const docker: FakeDockerConfig = {
      image: "openjdk:21",
      networkMode: "none",
      deviceWriteBps: ["/dev/sda:1K"],
      gpuEnabled: true,
      gpuDeviceIds: ["gpu0", "gpu_1"],
      devices: "not-an-array",
      capAdd: ["SYS_PTRACE"],
      capDrop: "not-an-array",
      labels: "not-an-array",
      env: "not-an-array",
    };
    const bundle = makeInstance(cwd, { docker, startCommand: undefined });
    const load = loadAdapters({ version: "29.1.0" });
    const setup = new load.module.SetupDockerContainer(bundle.instance, "cmd --flag", "  custom/image  ");
    await setup.onStart();
    const options = load.createdOptions[0] as Record<string, unknown>;
    expect(options.Image).toBe("custom/image");
    expect(options.Entrypoint).toEqual(["cmd"]);
    expect(options.Cmd).toEqual(["--flag"]);
    expect(options.name).toBe("FM-uuid-1");
    expect(options.Env).toEqual([]);
    const hostConfig = options.HostConfig as Record<string, unknown>;
    expect(hostConfig.DeviceRequests).toEqual([
      { Driver: "", Capabilities: [["gpu"]], Options: {}, DeviceIDs: ["gpu0", "gpu_1"], Count: 0 },
    ]);
    expect(hostConfig.CapAdd).toEqual(["SYS_PTRACE"]);
    expect(hostConfig.CapDrop).toEqual([]);
    expect(hostConfig.NetworkMode).toBe("none");
    expect(hostConfig.BlkioDeviceReadBps).toBeUndefined();
    expect(hostConfig.BlkioDeviceWriteBps).toEqual([{ Path: "/dev/sda", Rate: 1024 }]);
    expect(options.NetworkingConfig).toBeUndefined();
    expect(options.WorkingDir).toBeUndefined();
    const labels = options.Labels as Record<string, string>;
    expect(labels).toEqual({
      "flymanager.instance.uuid": "uuid-1",
      "mcsmanager.instance.uuid": "uuid-1",
    });
    expect(setup.container?.startCalls).toBe(1);
  });

  it("命令为空/单 token/覆盖空命令时正确生成 Entrypoint 与 Cmd 分支", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const load = loadAdapters({ version: "29.0.0" });

    const single = makeInstance(cwd, { docker: { image: "img" }, startCommand: "single" });
    await new load.module.SetupDockerContainer(single.instance).onStart();
    const singleOptions = load.createdOptions[0] as Record<string, unknown>;
    expect(singleOptions.Entrypoint).toEqual(["single"]);
    expect(singleOptions.Cmd).toBeUndefined();

    const empty = makeInstance(cwd, { docker: { image: "img" }, startCommand: "   " });
    await new load.module.SetupDockerContainer(empty.instance).onStart();
    const emptyOptions = load.createdOptions[1] as Record<string, unknown>;
    expect(emptyOptions.Entrypoint).toBeUndefined();
    expect(emptyOptions.Cmd).toBeUndefined();
    expect(empty.instance.info.allocatedPorts).toEqual([]);

    const overrideEmpty = makeInstance(cwd, { docker: { image: "img" }, startCommand: "fallback" });
    await new load.module.SetupDockerContainer(overrideEmpty.instance, "   ").onStart();
    const overrideEmptyOptions = load.createdOptions[2] as Record<string, unknown>;
    expect(overrideEmptyOptions.Entrypoint).toBeUndefined();

    const bothEmpty = makeInstance(cwd, { docker: { image: "img" }, startCommand: undefined });
    await new load.module.SetupDockerContainer(bothEmpty.instance, "   ").onStart();
    const bothEmptyOptions = load.createdOptions[3] as Record<string, unknown>;
    expect(bothEmptyOptions.Entrypoint).toBeUndefined();
  });

  it("GPU 关闭或 count 为 0 时不生成 DeviceRequests", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const load = loadAdapters();
    const disabled = makeInstance(cwd, {
      docker: { image: "img", gpuEnabled: false },
    });
    await new load.module.SetupDockerContainer(disabled.instance).onStart();
    const disabledOptions = load.createdOptions[0] as Record<string, unknown>;
    expect((disabledOptions.HostConfig as Record<string, unknown>).DeviceRequests).toBeUndefined();

    const zero = makeInstance(cwd, {
      docker: { image: "img", gpuEnabled: true, gpuCount: 0 },
    });
    await new load.module.SetupDockerContainer(zero.instance).onStart();
    const zeroOptions = load.createdOptions[1] as Record<string, unknown>;
    expect((zeroOptions.HostConfig as Record<string, unknown>).DeviceRequests).toBeUndefined();
  });

  it("docker 配置缺失、容器名非法、设备非法与 GPU 非法输入均拒绝启动", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const load = loadAdapters();
    const noDocker = makeInstance(cwd, { docker: undefined });
    await expect(new load.module.SetupDockerContainer(noDocker.instance).onStart()).rejects.toThrow(
      "Docker configuration is not found"
    );

    const shortName = makeInstance(cwd, { docker: { image: "img", containerName: "x" } });
    await expect(new load.module.SetupDockerContainer(shortName.instance).onStart()).rejects.toThrow("非法的容器名");

    const longName = makeInstance(cwd, { docker: { image: "img", containerName: "x".repeat(65) } });
    await expect(new load.module.SetupDockerContainer(longName.instance).onStart()).rejects.toThrow("非法的容器名");

    const emptyDevice = makeInstance(cwd, { docker: { image: "img", devices: [""] } });
    await expect(new load.module.SetupDockerContainer(emptyDevice.instance).onStart()).rejects.toThrow();
    const pipeDevice = makeInstance(cwd, { docker: { image: "img", devices: ["|/dev/x"] } });
    await expect(new load.module.SetupDockerContainer(pipeDevice.instance).onStart()).rejects.toThrow();

    const invalidCounts = [Number.NaN, -2, 129];
    for (const gpuCount of invalidCounts) {
      const bundle = makeInstance(cwd, { docker: { image: "img", gpuEnabled: true, gpuCount } });
      await expect(new load.module.SetupDockerContainer(bundle.instance).onStart()).rejects.toThrow(
        "gpu_invalid_count"
      );
    }

    const tooManyIds = makeInstance(cwd, {
      docker: { image: "img", gpuEnabled: true, gpuDeviceIds: Array.from({ length: 129 }, () => "gpu") },
    });
    await expect(new load.module.SetupDockerContainer(tooManyIds.instance).onStart()).rejects.toThrow(
      "gpu_invalid_device_id"
    );
    const badId = makeInstance(cwd, {
      docker: { image: "img", gpuEnabled: true, gpuDeviceIds: ["bad id"] },
    });
    await expect(new load.module.SetupDockerContainer(badId.instance).onStart()).rejects.toThrow(
      "gpu_invalid_device_id"
    );
    const conflicting = makeInstance(cwd, {
      docker: { image: "img", gpuEnabled: true, gpuCount: 1, gpuDeviceIds: ["gpu0"] },
    });
    await expect(new load.module.SetupDockerContainer(conflicting.instance).onStart()).rejects.toThrow(
      "gpu_conflict_count_and_ids"
    );
  });

  it("runAs 在 linux 下解析用户名，并覆盖失败/数字/带冒号/空白分支", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    let lookups = 0;
    const load = loadAdapters({
      getLinuxSystemId: async (_name: string) => {
        lookups += 1;
        if (lookups === 1) return { uid: 1000, gid: 1000 };
        throw "boom";
      },
    });
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "linux", configurable: true });
    try {
      const resolved = makeInstance(cwd, { docker: { image: "img" }, runAs: "appuser" });
      await new load.module.SetupDockerContainer(resolved.instance).onStart();
      expect((load.createdOptions[0] as Record<string, unknown>).User).toBe("1000:1000");

      const failed = makeInstance(cwd, { docker: { image: "img" }, runAs: "appuser" });
      await new load.module.SetupDockerContainer(failed.instance).onStart();
      expect((load.createdOptions[1] as Record<string, unknown>).User).toBe("appuser");

      const numeric = makeInstance(cwd, { docker: { image: "img" }, runAs: "1000" });
      await new load.module.SetupDockerContainer(numeric.instance).onStart();
      expect((load.createdOptions[2] as Record<string, unknown>).User).toBe("1000");

      const withGroup = makeInstance(cwd, { docker: { image: "img" }, runAs: "app:group" });
      await new load.module.SetupDockerContainer(withGroup.instance).onStart();
      expect((load.createdOptions[3] as Record<string, unknown>).User).toBe("app:group");

      const blank = makeInstance(cwd, { docker: { image: "img" }, runAs: "   " });
      await new load.module.SetupDockerContainer(blank.instance).onStart();
      expect((load.createdOptions[4] as Record<string, unknown>).User).toBeUndefined();
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
    }
  });

  it("runAs 在非 linux 平台不解析用户", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "darwin", configurable: true });
    try {
      const load = loadAdapters({
        getLinuxSystemId: async () => {
          throw new Error("should not be called");
        },
      });
      const bundle = makeInstance(cwd, { docker: { image: "img" }, runAs: "appuser" });
      await new load.module.SetupDockerContainer(bundle.instance).onStart();
      expect((load.createdOptions[0] as Record<string, unknown>).User).toBe("appuser");
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
    }
  });

  it("chmod 失败时记录告警但不阻断启动", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const fsExtraModule = requireCjs("fs-extra") as { chmod(path: string, mode: number): Promise<void> };
    const chmodSpy = vi.spyOn(fsExtraModule, "chmod").mockRejectedValue("denied");
    const load = loadAdapters();
    const bundle = makeInstance(cwd, { docker: { image: "img" } });
    const setup = new load.module.SetupDockerContainer(bundle.instance);
    await setup.onStart();
    expect(chmodSpy).toHaveBeenCalled();
    expect(chmodSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("代理解析成功时注入环境变量，失败时抛出启动错误", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const successLoad = loadAdapters({
      resolveProxy: async () => ({
        url: "http://proxy.local:8080",
        protocol: "http",
        noProxy: "localhost",
        credentials: { username: "u", password: "p" },
      }),
    });
    const success = makeInstance(cwd, { docker: { image: "img" } });
    await new successLoad.module.SetupDockerContainer(success.instance).onStart();
    const env = (successLoad.createdOptions[0] as Record<string, unknown>).Env as string[];
    expect(env.some((line) => line.startsWith("HTTP_PROXY="))).toBe(true);
    expect(env).toContain("NO_PROXY=localhost");
    expect(env).toContain("no_proxy=localhost");
    expect(success.logs.some((entry) => entry.message.includes("route traffic via proxy service"))).toBe(true);

    const genericLoad = loadAdapters({
      resolveProxy: async () => {
        throw new Error("some internal failure");
      },
    });
    const generic = makeInstance(cwd, { docker: { image: "img" } });
    await expect(new genericLoad.module.SetupDockerContainer(generic.instance).onStart()).rejects.toThrow(
      genericLoad.module.PROXY_REQUIRED_STARTUP_ERROR
    );
    expect(generic.logs.some((entry) => entry.level === "ERROR")).toBe(true);

    const detailedLoad = loadAdapters({
      resolveProxy: async () => {
        throw new Error("外部代理连接失败: refused");
      },
    });
    const detailed = makeInstance(cwd, { docker: { image: "img" } });
    const error = new detailedLoad.module.SetupDockerContainer(detailed.instance);
    await expect(error.onStart()).rejects.toBeInstanceOf(detailedLoad.module.StartupDockerProcessError);
    await expect(new detailedLoad.module.SetupDockerContainer(detailed.instance).onStart()).rejects.toThrow(
      "外部代理连接失败: refused"
    );

    const proxyNullLoad = loadAdapters();
    const nullProxy = makeInstance(cwd, { docker: { image: "img" } });
    await new proxyNullLoad.module.SetupDockerContainer(nullProxy.instance).onStart();
    expect((proxyNullLoad.createdOptions[0] as Record<string, unknown>).Env).toEqual([]);
  });

  it("DOCKER_WORKSPACE_PATH 覆盖源目录并支持旧变量回退与不匹配分支", async () => {
    const dataDir = nodePath.join(tempDir, "data");
    const workspaceDir = nodePath.join(tempDir, "docker-workspace");
    const legacyDir = nodePath.join(tempDir, "legacy-workspace");
    const insideCwd = nodePath.join(dataDir, "instances", "abc");
    const outsideCwd = nodePath.join(tempDir, "outside");
    const load = loadAdapters({ instanceDataDir: dataDir });
    const previousFly = process.env.FLYMANAGER_DOCKER_WORKSPACE_PATH;
    const previousMcsm = process.env.MCSM_DOCKER_WORKSPACE_PATH;
    try {
      process.env.FLYMANAGER_DOCKER_WORKSPACE_PATH = workspaceDir;
      delete process.env.MCSM_DOCKER_WORKSPACE_PATH;
      const inside = makeInstance(insideCwd, { docker: { image: "img", workingDir: "/work" } });
      await new load.module.SetupDockerContainer(inside.instance).onStart();
      const mounts = ((load.createdOptions[0] as Record<string, unknown>).HostConfig as Record<string, unknown>)
        .Mounts as Array<Record<string, unknown>>;
      expect(mounts).toContainEqual({
        Type: "bind",
        Source: nodePath.normalize(nodePath.join(workspaceDir, inside.instance.instanceUuid)),
        Target: "/work",
      });

      const outside = makeInstance(outsideCwd, { docker: { image: "img", workingDir: "/work" } });
      await new load.module.SetupDockerContainer(outside.instance).onStart();
      const outsideMounts = ((load.createdOptions[1] as Record<string, unknown>).HostConfig as Record<string, unknown>)
        .Mounts as Array<Record<string, unknown>>;
      expect(outsideMounts).toContainEqual({ Type: "bind", Source: outsideCwd, Target: "/work" });

      delete process.env.FLYMANAGER_DOCKER_WORKSPACE_PATH;
      process.env.MCSM_DOCKER_WORKSPACE_PATH = legacyDir;
      const legacy = makeInstance(insideCwd, { docker: { image: "img", workingDir: "/work" } });
      await new load.module.SetupDockerContainer(legacy.instance).onStart();
      const legacyMounts = ((load.createdOptions[2] as Record<string, unknown>).HostConfig as Record<string, unknown>)
        .Mounts as Array<Record<string, unknown>>;
      expect(legacyMounts).toContainEqual({
        Type: "bind",
        Source: nodePath.normalize(nodePath.join(legacyDir, legacy.instance.instanceUuid)),
        Target: "/work",
      });
    } finally {
      if (previousFly === undefined) delete process.env.FLYMANAGER_DOCKER_WORKSPACE_PATH;
      else process.env.FLYMANAGER_DOCKER_WORKSPACE_PATH = previousFly;
      if (previousMcsm === undefined) delete process.env.MCSM_DOCKER_WORKSPACE_PATH;
      else process.env.MCSM_DOCKER_WORKSPACE_PATH = previousMcsm;
    }
  });

  it("attach/getContainer/onStop 覆盖容器为空、PTY 编码、流错误与清理异常", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const load = loadAdapters();
    const bundle = makeInstance(cwd, { docker: { image: "img" } });
    const emptySetup = new load.module.SetupDockerContainer(bundle.instance);
    await expect(emptySetup.attach(makeInstance(cwd).instance)).rejects.toThrow("Attach Failed, Container is Null!");
    expect(() => emptySetup.getContainer()).toThrow("Function getContainer(): Failed, Container is Null!");
    await emptySetup.onStop();

    const setup = new load.module.SetupDockerContainer(bundle.instance);
    await setup.onStart();
    const container = setup.getContainer();
    const first = makeInstance(cwd, { docker: { image: "img" }, terminalOption: { pty: true }, oe: "gbk" });
    await setup.attach(first.instance);
    container.attached.emit("data", Buffer.from("hello"));
    container.attached.emit("error", new Error("stream boom"));
    expect(first.prints[0]).toBe("hello");
    expect(first.prints[1]).toContain("[Process stream error]");

    const second = makeInstance(cwd, { docker: { image: "img" }, terminalOption: { pty: false }, oe: "utf-8" });
    await setup.attach(second.instance);
    container.attached.emit("data", Buffer.from("world"));
    expect(second.prints).toContain("world");

    container.killError = new Error("kill failed");
    container.removeError = new Error("remove failed");
    await expect(setup.onStop()).resolves.toBeUndefined();
    await setup.onError("ignored");
    setup.toObject();
  });

  it("attach 在 dial 失败时通过 onError 传播错误", async () => {
    const cwd = nodePath.join(tempDir, "workspace");
    const load = loadAdapters({
      containerFactory: () => new FakeContainer({ useModem: true, dialError: new Error("dial failed") }),
    });
    const bundle = makeInstance(cwd, { docker: { image: "img" } });
    const setup = new load.module.SetupDockerContainer(bundle.instance);
    setup.on("error", () => undefined);
    await setup.onStart();
    await expect(setup.attach(makeInstance(cwd).instance)).rejects.toThrow("dial failed");
    expect(setup.container?.dialCalls).toBe(1);

    const noStreamLoad = loadAdapters({
      containerFactory: () => new FakeContainer({ useModem: true }),
    });
    const noStreamBundle = makeInstance(cwd, { docker: { image: "img" } });
    const noStreamSetup = new noStreamLoad.module.SetupDockerContainer(noStreamBundle.instance);
    noStreamSetup.on("error", () => undefined);
    await noStreamSetup.onStart();
    await expect(noStreamSetup.attach(makeInstance(cwd).instance)).rejects.toThrow("Docker attach returned no stream");
  });

  it("StartupDockerProcessError 可实例化", () => {
    const load = loadAdapters();
    const error = new load.module.StartupDockerProcessError("startup failed");
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("startup failed");
  });
});

describe("覆盖率补充：containers/docker-process-adapters DockerProcessAdapter", () => {
  function makeAdapter(load: AdapterLoadResult, container: FakeDockerContainer): DockerProcessAdapterLike {
    let wrapperStarts = 0;
    const wrapper: ContainerWrapper = {
      start: async () => {
        wrapperStarts += 1;
        return undefined;
      },
      getContainer: () => container,
    };
    const adapter = new load.module.DockerProcessAdapter(wrapper);
    Object.defineProperty(adapter, "wrapperStarts", {
      get: () => wrapperStarts,
    });
    return adapter;
  }

  it("start 通过 wrapper 启动容器、resize、转发流事件并在出错时 kill", async () => {
    const load = loadAdapters();
    const stream = new TestStream();
    const container = new FakeContainer({ id: "container-a", dialStream: stream, useModem: true });
    const adapter = new load.module.DockerProcessAdapter({
      start: async () => undefined,
      getContainer: () => container,
    });
    const data: unknown[] = [];
    adapter.on("data", (value) => data.push(value));
    await adapter.start({ isTty: true, h: 120, w: 80 });
    expect(container.resizeCalls).toEqual([{ h: 120, w: 80 }]);
    expect(container.dialCalls).toBe(1);
    expect(adapter.pid).toBe("container-a");
    expect(adapter.stream).toBe(stream);
    stream.emit("data", Buffer.from("abc"));
    stream.emit("error", new Error("stream error"));
    expect(data[0]).toEqual(Buffer.from("abc"));
    expect(String(data[1])).toContain("[Process stream error]");
    await adapter.detach("done");
    expect(stream.destroyed).toBe(true);
    adapter.write("ignored");

    const failing = new FakeContainer({ id: "container-b", attachError: new Error("attach failed") });
    const failAdapter = makeAdapter(load, failing);
    await expect(failAdapter.start({ isTty: false, h: 1, w: 1 })).rejects.toThrow("attach failed");
    expect(failing.killCalls).toBe(1);
  });

  it("start 直接传入 container 时跳过 wrapper 并在失败时 detach", async () => {
    const load = loadAdapters();
    const stream = new TestStream();
    const container = new FakeContainer({ id: "direct", attachError: new Error("direct attach failed") });
    let wrapperStarts = 0;
    const adapter = new load.module.DockerProcessAdapter({
      start: async () => {
        wrapperStarts += 1;
        return undefined;
      },
      getContainer: () => container,
    });
    await expect(adapter.start({ isTty: true, h: 1, w: 2 }, container)).rejects.toThrow("direct attach failed");
    expect(wrapperStarts).toBe(0);
    expect(container.resizeCalls).toEqual([{ h: 1, w: 2 }]);
    expect(adapter.detached).toBe(true);

    const okContainer = new FakeContainer({ id: "direct-ok" });
    const okAdapter = new load.module.DockerProcessAdapter({
      start: async () => {
        wrapperStarts += 1;
        return undefined;
      },
      getContainer: () => okContainer,
    });
    await okAdapter.start({ isTty: false, h: 0, w: 0 }, okContainer);
    expect(okContainer.resizeCalls).toEqual([]);
    expect(okAdapter.pid).toBe("direct-ok");
    await okAdapter.detach();
    expect(stream.destroyed).toBe(false);
  });

  it("write/kill 覆盖无流、空值、404/409/普通错误分支", async () => {
    const load = loadAdapters();
    const container = new FakeContainer();
    const adapter = makeAdapter(load, container);
    adapter.write("before-stream");
    await expect(adapter.kill()).resolves.toBe(true);
    expect(container.killCalls).toBe(0);

    adapter.container = container;
    await expect(adapter.kill()).resolves.toBe(true);
    expect(container.killCalls).toBe(1);

    container.killError = statusError(404, "no such container");
    await expect(adapter.kill()).resolves.toBe(true);
    container.killError = { statusCode: 404 };
    await expect(adapter.kill()).resolves.toBe(true);
    container.killError = statusError(409, "Container is not running");
    await expect(adapter.kill()).resolves.toBe(true);
    container.killError = statusError(409, "conflict");
    await expect(adapter.kill()).rejects.toThrow("conflict");
    container.killError = statusError(500, "server error");
    await expect(adapter.kill()).rejects.toThrow("server error");
    container.killError = undefined;

    adapter.stream = new TestStream();
    adapter.write("data");
    adapter.write(Buffer.from([1, 2]));
    adapter.write("");
    expect(adapter.stream?.written).toHaveLength(2);
  });

  it("destroy/detach 覆盖 detached 跳过、流销毁缺失与清理", async () => {
    const load = loadAdapters();
    const container = new FakeContainer({ id: "c-drop" });
    const adapter = makeAdapter(load, container);
    await adapter.destroy();
    adapter.container = container;
    await adapter.destroy();
    expect(container.removeCalls).toBe(1);

    container.removeError = new Error("remove failed");
    await adapter.destroy();
    expect(container.removeCalls).toBe(2);

    adapter.detached = true;
    await adapter.destroy();
    expect(container.removeCalls).toBe(2);
    adapter.detached = false;

    const data: unknown[] = [];
    adapter.on("data", (value) => data.push(value));
    const bare = new EventEmitter() as TestStreamLike;
    bare.write = () => true;
    adapter.stream = bare;
    await adapter.detach("custom");
    expect(adapter.detached).toBe(true);
    expect(adapter.stream).toBeUndefined();
    bare.emit("data", "ignored");
    expect(data).toEqual([]);

    adapter.on("data", (value) => data.push(value));
    await adapter.detach();
    adapter.removeAllListeners();
  });

  it("wait 覆盖无容器、wait 错误与 not detached/detached 分支", async () => {
    const load = loadAdapters();
    const noContainerAdapter = makeAdapter(load, new FakeContainer());
    noContainerAdapter.wait();
    expect(noContainerAdapter.container).toBeUndefined();

    const container = new FakeContainer({ id: "wait-container" });
    const adapter = makeAdapter(load, container);
    adapter.container = container;
    const exits: unknown[] = [];
    adapter.on("exit", (value) => exits.push(value));
    adapter.wait();
    expect(container.waitCallbacks).toHaveLength(1);
    container.triggerWait(new Error("wait error"), 9);
    await flushMicrotasks();
    expect(exits).toEqual([9]);
    expect(container.removeCalls).toBe(1);

    const detachedContainer = new FakeContainer({ id: "detached-wait" });
    const detachedAdapter = makeAdapter(load, detachedContainer);
    detachedAdapter.container = detachedContainer;
    detachedAdapter.detached = true;
    const detachedExits: unknown[] = [];
    detachedAdapter.on("exit", (value) => detachedExits.push(value));
    detachedAdapter.wait();
    detachedContainer.triggerWait(new Error("ignored"), 3);
    await flushMicrotasks();
    expect(detachedExits).toEqual([]);
    expect(detachedContainer.removeCalls).toBe(0);
  });

  it("refreshHealth 覆盖 detached、无容器、进行中、成功与异常", async () => {
    const load = loadAdapters();
    const container = new FakeContainer({ inspectState: { Status: "running" } });
    const adapter = makeAdapter(load, container);
    await adapter.refreshHealth();
    expect(container.inspectCalls).toBe(0);

    adapter.container = container;
    adapter.detached = true;
    await adapter.refreshHealth();
    expect(container.inspectCalls).toBe(0);
    adapter.detached = false;

    const health: unknown[] = [];
    const errors: unknown[] = [];
    adapter.on("health", (value) => health.push(value));
    adapter.on("healthError", (value) => errors.push(value));
    await adapter.refreshHealth();
    expect(container.inspectCalls).toBe(1);
    expect(health).toHaveLength(1);
    expect(adapter.dockerHealth).toEqual(health[0]);

    container.inspectError = new Error("inspect failed");
    await adapter.refreshHealth();
    expect(errors).toHaveLength(1);

    const deferred = new Deferred<{ State: unknown }>();
    const slowContainer = new FakeContainer();
    slowContainer.inspectHandler = () => deferred.promise;
    const slowAdapter = makeAdapter(load, slowContainer);
    slowAdapter.container = slowContainer;
    const first = slowAdapter.refreshHealth();
    expect(slowAdapter.healthPollInFlight).toBe(true);
    await slowAdapter.refreshHealth();
    expect(slowContainer.inspectCalls).toBe(1);
    deferred.resolve({ State: { Status: "running" } });
    await first;
    expect(slowAdapter.healthPollInFlight).toBe(false);
  });

  it("startHealthMonitoring 定时轮询与 stopHealthMonitoring 清理", async () => {
    vi.useFakeTimers();
    try {
      const load = loadAdapters();
      const container = new FakeContainer();
      const adapter = makeAdapter(load, container);
      adapter.container = container;
      adapter.startHealthMonitoring();
      expect(adapter.healthPollTimer).toBeDefined();
      await flushMicrotasks();
      expect(container.inspectCalls).toBe(1);
      await vi.advanceTimersByTimeAsync(30000);
      expect(container.inspectCalls).toBe(2);
      adapter.stopHealthMonitoring();
      expect(adapter.healthPollTimer).toBeUndefined();
      await vi.advanceTimersByTimeAsync(30000);
      expect(container.inspectCalls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("并发健康轮询在第 9 个任务时排队，完成后继续执行", async () => {
    const load = loadAdapters();
    const deferreds: Array<Deferred<{ State: unknown }>> = [];
    const adapters: DockerProcessAdapterLike[] = [];
    const containers: FakeContainer[] = [];
    for (let i = 0; i < 9; i += 1) {
      const deferred = new Deferred<{ State: unknown }>();
      deferreds.push(deferred);
      const container = new FakeContainer({ id: `poll-${i}` });
      container.inspectHandler = () => deferred.promise;
      const adapter = makeAdapter(load, container);
      adapter.container = container;
      adapters.push(adapter);
      containers.push(container);
    }
    let totalHealth = 0;
    for (const adapter of adapters) {
      adapter.on("health", () => {
        totalHealth += 1;
      });
      adapter.startHealthMonitoring();
    }
    await flushMicrotasks();
    const startedBefore = containers.reduce((sum, container) => sum + container.inspectCalls, 0);
    expect(startedBefore).toBe(8);

    deferreds[0]?.resolve({ State: { Status: "running" } });
    await flushMicrotasks();
    const startedAfter = containers.reduce((sum, container) => sum + container.inspectCalls, 0);
    expect(startedAfter).toBe(9);

    for (const deferred of deferreds) {
      deferred.resolve({ State: { Status: "running" } });
    }
    await flushMicrotasks();
    for (const adapter of adapters) {
      adapter.stopHealthMonitoring();
    }
    expect(totalHealth).toBe(9);
  });

  it("detach/wait 日志在容器 id 与 pid 均缺失时回退到占位符", async () => {
    const load = loadAdapters();
    for (const pid of ["manual-pid", undefined]) {
      const container = new FakeContainer({ id: "" });
      const adapter = makeAdapter(load, container);
      adapter.container = container;
      if (pid !== undefined) adapter.pid = pid;
      adapter.on("exit", () => undefined);
      adapter.wait();
      container.triggerWait(new Error("wait failed"), 1);
      await flushMicrotasks();
      await adapter.detach("cleanup");
    }
    const noPidContainer = new FakeContainer({ id: "" });
    const noPidAdapter = makeAdapter(load, noPidContainer);
    noPidAdapter.container = noPidContainer;
    await noPidAdapter.detach("down");
  });
});
