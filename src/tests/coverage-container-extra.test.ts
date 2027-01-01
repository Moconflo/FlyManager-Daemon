/**
 * 覆盖率补充：containers/async（恢复计划执行）与 containers/max-builder-progress。
 */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

const roots: string[] = [];
function mockRoot(targetSpec: string, mocks: Record<string, string>): (spec: string) => unknown {
  const moduleRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-container-"));
  roots.push(moduleRoot);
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
  return runtime.createIsolatedTestLoader({ entry: targetSpec }, moduleRoot);
}
afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
  delete (globalThis as unknown as { __containerAsyncState?: unknown }).__containerAsyncState;
});

/* ----------------------------- containers/async ----------------------------- */

interface AsyncState {
  containers: unknown[];
  plan: Array<{
    instance: { instanceUuid: string; forceExec(command: unknown): Promise<unknown> };
    container: unknown;
    action: string;
  }>;
  killCalls: unknown[];
  takeoverCalls: unknown[];
  takeoverError: unknown;
  logErrors: Array<{ instanceUuid: string; message: string }>;
  forceExecCalls: string[];
}

function makeAsyncState(): AsyncState {
  return {
    containers: [{ Id: "c1" }],
    plan: [],
    killCalls: [],
    takeoverCalls: [],
    takeoverError: undefined,
    logErrors: [],
    forceExecCalls: [],
  };
}

const asyncMocks: Record<string, string> = {
  "containers/max-builder-progress": String.raw`
class DefaultDocker {
  async listContainers() { return globalThis.__containerAsyncState.containers; }
}
export default { DefaultDocker };
`,
  "containers/is-expired-container": String.raw`
export default {
  buildDockerContainerRecoveryPlan() { return globalThis.__containerAsyncState.plan; },
  async killDockerContainerInfo(_docker, container) {
    const state = globalThis.__containerAsyncState;
    state.killCalls.push(container);
    if (state.takeoverError && container && container.Id === state.takeoverError.containerId) throw state.takeoverError.error;
  },
};
`,
  "containers/takeover": String.raw`
class FakeTakeover {
  constructor(container) { this.container = container; }
}
export default { default: FakeTakeover };
`,
  "platform/log4js-max-log": String.raw`
export default {
  default: {
    error(...args) {
      const state = globalThis.__containerAsyncState;
      state.logErrors.push({ instanceUuid: String(args[0]), message: String(args[0]) });
    },
    info() {},
    warn() {},
  },
};
`,
  "shared/app-error": String.raw`
export default {
  errorMessage(value) { return value && value.message ? value.message : String(value); }
};
`,
};

interface AsyncModule {
  default(getInstances: () => unknown[]): Promise<Set<string>>;
}

describe("覆盖率补充：containers/async 恢复计划执行", () => {
  it("kill 与 takeover 分支、实例 forceExec 与错误日志、返回 uuid 集合", async () => {
    const state = makeAsyncState();
    (globalThis as unknown as { __containerAsyncState: AsyncState }).__containerAsyncState = state;
    const forceExecCalls: string[] = [];
    const makeInstance = (uuid: string) => ({
      instanceUuid: uuid,
      forceExec: async (command: unknown) => {
        forceExecCalls.push(uuid + ":" + String((command as { container?: unknown }).container));
      },
    });
    state.plan = [
      { instance: makeInstance("i-kill"), container: { Id: "kill-1" }, action: "kill" },
      { instance: makeInstance("i-take"), container: { Id: "take-1" }, action: "takeover" },
      { instance: makeInstance("i-fail"), container: { Id: "kill-2" }, action: "kill" },
    ];
    state.takeoverError = { containerId: "kill-2", error: new Error("kill failed") };
    const req = mockRoot("containers/async", asyncMocks);
    const mod = req("containers/async") as AsyncModule;
    const result = await mod.default(() => [
      { instanceUuid: "i-kill" },
      { instanceUuid: "i-take" },
      { instanceUuid: "i-fail" },
    ]);
    expect([...result].sort()).toEqual(["i-fail", "i-kill", "i-take"]);
    expect(state.killCalls.map((item) => (item as { Id: string }).Id)).toEqual(["kill-1", "kill-2"]);
    expect(forceExecCalls).toHaveLength(1);
    expect(forceExecCalls[0]).toContain("i-take");
    expect(state.logErrors).toHaveLength(1);
    expect(state.logErrors[0]!.message).toContain("kill failed");
  });

  it("空计划返回空集合且不调用 forceExec/kill", async () => {
    const state = makeAsyncState();
    (globalThis as unknown as { __containerAsyncState: AsyncState }).__containerAsyncState = state;
    const req = mockRoot("containers/async", asyncMocks);
    const mod = req("containers/async") as AsyncModule;
    const result = await mod.default(() => []);
    expect([...result]).toEqual([]);
    expect(state.killCalls).toEqual([]);
  });
});

/* -------------------- containers/max-builder-progress -------------------- */

interface DockerManagerModule {
  MAX_BUILDER_PROGRESS_ENTRIES: number;
  DefaultDocker: {
    defaultConfig: Record<string, unknown>;
    new (value?: object): object;
  };
  DockerManager: {
    new (value?: object): {
      docker: unknown;
      getDocker(): unknown;
      startBuildImage(context: unknown, tag: string): Promise<void>;
    };
    builderProgress: Map<string, number>;
    setBuilderProgress(tag: string, state: number): void;
    getBuilderProgress(tag: string): number | undefined;
  };
}

function loadDockerModule(env: Record<string, string | undefined>): DockerManagerModule {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(env)) {
    saved[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  try {
    return mockRoot("containers/max-builder-progress", {})("containers/max-builder-progress") as DockerManagerModule;
  } finally {
    for (const key of Object.keys(env)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

describe("覆盖率补充：containers/max-builder-progress", () => {
  it("DefaultDocker.defaultConfig 解析默认/ unix / npipe / tcp / http / https / 未知 DOCKER_HOST", () => {
    expect(loadDockerModule({ DOCKER_HOST: undefined }).DefaultDocker.defaultConfig).toEqual({
      socketPath: process.platform === "win32" ? "//./pipe/docker_engine" : "/var/run/docker.sock",
    });
    expect(loadDockerModule({ DOCKER_HOST: "unix:///tmp/docker.sock" }).DefaultDocker.defaultConfig).toEqual({
      socketPath: "/tmp/docker.sock",
    });
    expect(loadDockerModule({ DOCKER_HOST: "npipe:////./pipe/docker_engine" }).DefaultDocker.defaultConfig).toEqual({
      socketPath: "//./pipe/docker_engine",
    });
    expect(loadDockerModule({ DOCKER_HOST: "tcp://example.invalid:2375" }).DefaultDocker.defaultConfig).toEqual({
      host: "example.invalid",
      port: 2375,
      protocol: "http",
    });
    expect(loadDockerModule({ DOCKER_HOST: "tcp://example.invalid" }).DefaultDocker.defaultConfig).toEqual({
      host: "example.invalid",
      port: 2375,
      protocol: "http",
    });
    expect(loadDockerModule({ DOCKER_HOST: "https://example.invalid" }).DefaultDocker.defaultConfig).toEqual({
      host: "example.invalid",
      port: 2376,
      protocol: "https",
    });
    expect(loadDockerModule({ DOCKER_HOST: "http://example.invalid:8080" }).DefaultDocker.defaultConfig).toEqual({
      host: "example.invalid",
      port: 8080,
      protocol: "http",
    });
    expect(loadDockerModule({ DOCKER_HOST: "weird-host" }).DefaultDocker.defaultConfig).toEqual({
      socketPath: "weird-host",
    });
  });

  it("builderProgress 更新/淘汰（优先非 1，全部为 1 时淘汰最旧）与 get", () => {
    const mod = loadDockerModule({});
    for (let index = 0; index < mod.MAX_BUILDER_PROGRESS_ENTRIES; index += 1) {
      mod.DockerManager.setBuilderProgress("t" + index, 0);
    }
    mod.DockerManager.setBuilderProgress("t0", 1);
    mod.DockerManager.setBuilderProgress("new", 2);
    expect(mod.DockerManager.builderProgress.size).toBe(mod.MAX_BUILDER_PROGRESS_ENTRIES);
    expect(mod.DockerManager.getBuilderProgress("new")).toBe(2);
    expect(mod.DockerManager.getBuilderProgress("t0")).toBe(1);
    expect(mod.DockerManager.getBuilderProgress("t1")).toBeUndefined();

    for (const key of [...mod.DockerManager.builderProgress.keys()]) {
      mod.DockerManager.setBuilderProgress(key, 1);
    }
    mod.DockerManager.setBuilderProgress("oldest", 1);
    expect(mod.DockerManager.builderProgress.size).toBe(mod.MAX_BUILDER_PROGRESS_ENTRIES);
  });

  it("startBuildImage 成功/构建失败/followProgress 失败与进度状态", async () => {
    const mod = loadDockerModule({});
    const manager = new mod.DockerManager();
    manager.docker = {
      buildImage: async () => [{}],
      modem: {
        followProgress(_stream: unknown, callback: (err: Error | null) => void) {
          callback(null);
        },
      },
    };
    await manager.startBuildImage("ctx", "image:ok");
    expect(mod.DockerManager.getBuilderProgress("image:ok")).toBe(2);

    manager.docker = {
      buildImage: async () => {
        throw new Error("build failed");
      },
      modem: { followProgress: () => {} },
    };
    await expect(manager.startBuildImage("ctx", "image:fail")).rejects.toThrow("build failed");
    expect(mod.DockerManager.getBuilderProgress("image:fail")).toBe(-1);

    manager.docker = {
      buildImage: async () => [{}],
      modem: {
        followProgress(_stream: unknown, callback: (err: Error | null) => void) {
          callback(new Error("progress failed"));
        },
      },
    };
    await expect(manager.startBuildImage("ctx", "image:progress")).rejects.toThrow("progress failed");
    expect(mod.DockerManager.getBuilderProgress("image:progress")).toBe(-1);
  });
  it("DefaultDocker.defaultConfig 在 win32 无 DOCKER_HOST 时使用 npipe", () => {
    const os = requireCjs("os") as { platform(): string };
    const spy = vi.spyOn(os, "platform").mockReturnValue("win32");
    try {
      expect(loadDockerModule({ DOCKER_HOST: undefined }).DefaultDocker.defaultConfig).toEqual({
        socketPath: "//./pipe/docker_engine",
      });
    } finally {
      spy.mockRestore();
    }
  });
});

afterEach(() => {
  delete (globalThis as unknown as { __containerAsyncState?: AsyncState }).__containerAsyncState;
});
