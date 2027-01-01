/**
 * 覆盖率补充：server/docker-module（environment/* 路由）。
 * 独立 modulesRoot 替换 DockerManager/socket/日志/i18n；fs-extra/uuid/path 使用真实模块，
 * new_image 的文件写入在临时 cwd 下完成，避免污染工程目录。
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

interface State {
  images: unknown;
  containers: unknown;
  networks: unknown;
  imagesError: unknown;
  containersError: unknown;
  networksError: unknown;
  image: { remove(): Promise<unknown> } | undefined;
  removeError: unknown;
  progress: Map<string, number>;
  builds: Array<{ dir: string; tag: string }>;
  buildError: unknown;
  responses: Array<{ payload: unknown; data: unknown }>;
  errors: Array<{ payload: unknown; err: unknown }>;
  logs: Array<{ level: string; message: unknown }>;
}

function makeState(): State {
  return {
    images: [{ Id: "img-1" }],
    containers: [{ Id: "c-1" }],
    networks: [{ Name: "bridge" }],
    imagesError: undefined,
    containersError: undefined,
    networksError: undefined,
    image: { remove: async () => true },
    removeError: undefined,
    progress: new Map([["img:tag", 1]]),
    builds: [],
    buildError: undefined,
    responses: [],
    errors: [],
    logs: [],
  };
}

const state: State = makeState();
(globalThis as unknown as { __dockerModuleState: State }).__dockerModuleState = state;

const mocks: Record<string, string> = {
  "containers/max-builder-progress": String.raw`
class DockerManager {
  static get builderProgress() { return globalThis.__dockerModuleState.progress; }
  constructor() {
    this.docker = {
      listImages: async () => { const state = globalThis.__dockerModuleState; if (state.imagesError) throw state.imagesError; return state.images; },
      listContainers: async () => { const state = globalThis.__dockerModuleState; if (state.containersError) throw state.containersError; return state.containers; },
      listNetworks: async () => { const state = globalThis.__dockerModuleState; if (state.networksError) throw state.networksError; return state.networks; },
      getImage: () => globalThis.__dockerModuleState.image,
    };
  }
  getDocker() { return this.docker; }
  async startBuildImage(dir, tag) {
    const state = globalThis.__dockerModuleState;
    state.builds.push({ dir, tag });
    if (state.buildError) throw state.buildError;
    return true;
  }
}
export default { DockerManager };
`,
  "shared/socket-packet-response": String.raw`
export default {
  response(payload, data) { globalThis.__dockerModuleState.responses.push({ payload, data }); },
  responseError(payload, err) { globalThis.__dockerModuleState.errors.push({ payload, err }); },
};
`,
  "platform/i18next-translate": String.raw`
export default { $t(key) { return key; } };
`,
  "platform/log4js-max-log": String.raw`
export default {
  default: {
    info(...args) { globalThis.__dockerModuleState.logs.push({ level: "info", message: args[0] }); },
    warn(...args) { globalThis.__dockerModuleState.logs.push({ level: "warn", message: args[0] }); },
  },
};
`,
  "platform/summarize-for-log": String.raw`
export default { summarizeTextForLog(value) { return String(value).slice(0, 20); } };
`,
  "security/secret-configured-log": String.raw`
export default { safeErrorLogMetadata(err) { return err && err.message ? err.message : String(err); } };
`,
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), "docker-module-"));
const realDist = path.join(process.cwd(), "dist", "ts");
fs.cpSync(realDist, root, { recursive: true });
const targetLink = path.join(root, "server", "docker-module.js");
fs.rmSync(targetLink);
fs.symlinkSync(path.join(realDist, "server", "docker-module.js"), targetLink);
for (const [spec, source] of Object.entries(mocks)) {
  const file = path.join(root, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}
const localRequire = runtime.createIsolatedTestLoader({ entry: "server/docker-module" }, root);
const mod = localRequire("server/docker-module") as {
  register(routerApp: unknown, services?: { globalConfiguration?: unknown }): void;
};
const globalConfiguration = (
  localRequire("platform/global-config") as { createGlobalConfiguration(): unknown }
).createGlobalConfiguration();

type Handler = (payload: unknown, ack?: unknown) => Promise<unknown>;
const handlers = new Map<string, Handler>();
const routerApp = {
  on(event: string, handler: Handler) {
    handlers.set(event, handler);
  },
};
mod.register(routerApp, { globalConfiguration });

const fsExtra = requireCjs("fs-extra") as {
  writeFile(...args: unknown[]): Promise<void>;
  remove(...args: unknown[]): Promise<void>;
  mkdirSync(...args: unknown[]): unknown;
};
const ORIGINAL_CWD = process.cwd();
let workDir = "";
beforeEach(() => {
  Object.assign(state, makeState());
  (globalThis as unknown as { __dockerModuleState: State }).__dockerModuleState = state;
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), "docker-module-cwd-"));
  process.chdir(workDir);
});
afterEach(() => {
  process.chdir(ORIGINAL_CWD);
  if (workDir) fs.rmSync(workDir, { recursive: true, force: true });
});
afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
  delete (globalThis as unknown as { __dockerModuleState?: State }).__dockerModuleState;
});

async function invoke(event: string, payload: unknown, ack?: unknown): Promise<void> {
  const handler = handlers.get(event);
  if (!handler) throw new Error("未注册事件: " + event);
  await handler(payload, ack);
}
async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("waitFor timeout");
}

describe("覆盖率补充：server/docker-module", () => {
  it("注册全部 environment/* 路由", () => {
    expect([...handlers.keys()].sort()).toEqual([
      "environment/containers",
      "environment/del_image",
      "environment/images",
      "environment/networkModes",
      "environment/new_image",
      "environment/progress",
    ]);
  });

  it("images/containers/networkModes 成功与失败映射", async () => {
    await invoke("environment/images", "p1");
    expect(state.responses.at(-1)).toEqual({ payload: "p1", data: state.images });
    await invoke("environment/containers", "p2");
    expect(state.responses.at(-1)).toEqual({ payload: "p2", data: state.containers });
    await invoke("environment/networkModes", "p3");
    expect(state.responses.at(-1)).toEqual({ payload: "p3", data: state.networks });

    state.imagesError = new Error("images down");
    await invoke("environment/images", "p4");
    expect(state.errors.at(-1)).toEqual({ payload: "p4", err: "TXT_CODE_environment_router.dockerInfoErr" });
  });

  it("progress 输出 builderProgress 快照", async () => {
    await invoke("environment/progress", "p");
    expect(state.responses.at(-1)).toEqual({ payload: "p", data: { "img:tag": 1 } });
  });

  it("register 使用原生 fs-extra 默认导入", async () => {
    const secondHandlers = new Map<string, Handler>();
    mod.register(
      {
        on(event: string, handler: Handler) {
          secondHandlers.set(event, handler);
        },
      },
      { globalConfiguration }
    );
    expect(secondHandlers.size).toBe(6);
  });

  it("progress 快照异常时响应错误", async () => {
    const original = state.progress;
    state.progress = {
      forEach(): void {
        throw new Error("progress boom");
      },
    } as unknown as Map<string, number>;
    try {
      await invoke("environment/progress", "p");
      expect(state.errors.at(-1)).toEqual({ payload: "p", err: new Error("progress boom") });
    } finally {
      state.progress = original;
    }
  });

  it("new_image 写入 Dockerfile、响应成功、后台构建并清理 workspace", async () => {
    await invoke("environment/new_image", "p", { dockerFile: "FROM alpine\n", name: "app", tag: "v1", imageId: "" });
    expect(state.responses.at(-1)).toEqual({ payload: "p", data: true });
    await waitFor(() => state.builds.length === 1);
    expect(state.builds[0]!.tag).toBe("app:v1");
    expect(state.builds[0]!.dir.startsWith(path.join(process.cwd(), "tmp"))).toBe(true);
    await waitFor(() => !fs.existsSync(state.builds[0]!.dir));
    expect(state.logs.some((item) => item.level === "info")).toBe(true);
  });

  it("new_image 后台构建失败记录日志并清理 workspace", async () => {
    state.buildError = new Error("build boom");
    await invoke("environment/new_image", "p", { dockerFile: "FROM alpine\n", name: "bad", tag: "v1", imageId: "" });
    expect(state.responses.at(-1)).toEqual({ payload: "p", data: true });
    await waitFor(() => state.builds.length === 1);
    await waitFor(() => !fs.existsSync(state.builds[0]!.dir));
    expect(state.logs.some((item) => item.message === "TXT_CODE_environment_router.crateErr")).toBe(true);
  });

  it("containers/networkModes 失败时原样返回错误对象", async () => {
    state.containersError = new Error("containers down");
    await invoke("environment/containers", "c1");
    expect(state.errors.at(-1)).toEqual({ payload: "c1", err: state.containersError });
    state.networksError = new Error("networks down");
    await invoke("environment/networkModes", "n1");
    expect(state.errors.at(-1)).toEqual({ payload: "n1", err: state.networksError });
  });

  it("new_image 创建临时目录失败/写 Dockerfile 失败时响应错误", async () => {
    const mkdirSpy = vi.spyOn(fsExtra, "mkdirSync").mockImplementation(() => {
      throw new Error("mkdir boom");
    });
    try {
      await invoke("environment/new_image", "p1", { dockerFile: "FROM alpine\n", name: "a", tag: "b", imageId: "" });
      expect(state.errors.at(-1)).toEqual({ payload: "p1", err: new Error("mkdir boom") });
    } finally {
      mkdirSpy.mockRestore();
    }

    const writeSpy = vi.spyOn(fsExtra, "writeFile").mockRejectedValue(new Error("write boom"));
    try {
      await invoke("environment/new_image", "p2", { dockerFile: "FROM alpine\n", name: "a", tag: "b", imageId: "" });
      expect(state.errors.at(-1)).toEqual({ payload: "p2", err: new Error("write boom") });
      expect(state.builds).toHaveLength(0);
    } finally {
      writeSpy.mockRestore();
    }
  });

  it("new_image 构建后清理失败只告警，仍响应成功", async () => {
    const removeSpy = vi.spyOn(fsExtra, "remove").mockRejectedValue(new Error("remove boom"));
    try {
      await invoke("environment/new_image", "p3", { dockerFile: "FROM alpine\n", name: "c", tag: "d", imageId: "" });
      expect(state.responses.at(-1)).toEqual({ payload: "p3", data: true });
      await waitFor(() => state.builds.length === 1);
      await waitFor(() => state.logs.some((item) => item.level === "warn"));
      expect(
        state.logs.some((item) => String(item.message).includes("Unable to remove Docker image build workspace"))
      ).toBe(true);
    } finally {
      removeSpy.mockRestore();
    }
  });

  it("del_image：不存在/删除成功/删除失败", async () => {
    state.image = undefined;
    await invoke("environment/del_image", "p1", { imageId: "missing" });
    expect((state.errors.at(-1)!.err as { message: string }).message).toBe("Image does not exist");

    let removed = false;
    state.image = {
      remove: async () => {
        removed = true;
        return true;
      },
    };
    await invoke("environment/del_image", "p2", { imageId: "img-1" });
    expect(removed).toBe(true);
    expect(state.responses.at(-1)).toEqual({ payload: "p2", data: true });

    state.image = {
      remove: async () => {
        throw new Error("remove failed");
      },
    };
    await invoke("environment/del_image", "p3", { imageId: "img-2" });
    expect(state.errors.at(-1)).toEqual({ payload: "p3", err: new Error("remove failed") });
  });
});
