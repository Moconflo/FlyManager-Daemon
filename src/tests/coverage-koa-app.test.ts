/**
 * 覆盖率补充：server/koa-app（中间件顺序、访问日志/指标、CORS、prefix 路由与 transfer services）。
 * 真实 Koa/koa-body，独立 modulesRoot 替换其依赖与路由；不访问网络。
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};

interface State {
  prefix: string;
  metrics: Array<{ status: number; durationMs: number }>;
  warns: unknown[];
  errors: unknown[];
  routerServices: unknown[];
  fileServices: unknown[];
  routeCalls: number;
  allowedCalls: number;
  servicesReceived: unknown[];
}

function makeState(): State {
  return {
    prefix: "",
    metrics: [],
    warns: [],
    errors: [],
    routerServices: [],
    fileServices: [],
    routeCalls: 0,
    allowedCalls: 0,
    servicesReceived: [],
  };
}

const state = makeState();
(globalThis as unknown as { __koaAppState: State }).__koaAppState = state;

const mocks: Record<string, string> = {
  "platform/global-config": String.raw`
export default { globalConfiguration: { config: { get prefix() { return globalThis.__koaAppState.prefix; } } } };
`,
  "shared/remove-trail": String.raw`
export default { removeTrail(text, suffix) { return text.endsWith(suffix) ? text.slice(0, -suffix.length) : text; } };
`,
  "platform/log4js-max-log": String.raw`
export default {
    default: {
      info(...args) { globalThis.__koaAppState.servicesReceived.push(args[0]); },
      warn(...args) { globalThis.__koaAppState.warns.push(args[0]); },
      error(...args) { globalThis.__koaAppState.errors.push(args[0]); },
    },
  };
`,
  "shared/runtime-metrics": String.raw`
export default { recordHttpRequest(status, durationMs) { globalThis.__koaAppState.metrics.push({ status, durationMs }); } };
`,
  "server/files-api/is-upload-request": String.raw`
export default {
    uploadSpeedLimitMiddleware: function uploadSpeed(ctx, next) { globalThis.__koaAppState.servicesReceived.push("speed"); return next(); },
    uploadFileCheckMiddleware: function uploadCheck(ctx, next) { globalThis.__koaAppState.servicesReceived.push("check"); return next(); },
    configureTransferServices(services) { globalThis.__koaAppState.fileServices.push(services); },
  };
`,
  "server/files-api/instance-file-router": String.raw`
export default {
    configureTransferServices(services) { globalThis.__koaAppState.routerServices.push(services); },
    createInstanceFileRouter() {
      return {
        routes() { return function routesMw(ctx, next) { globalThis.__koaAppState.routeCalls += 1; return next ? next() : undefined; }; },
        allowedMethods() { return function allowedMw(ctx, next) { globalThis.__koaAppState.allowedCalls += 1; return next ? next() : undefined; }; },
      };
    },
  };
`,
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), "koa-app-"));
const realDist = path.join(process.cwd(), "dist", "ts");
fs.cpSync(realDist, root, { recursive: true });
const targetLink = path.join(root, "server", "koa-app.js");
fs.rmSync(targetLink);
fs.symlinkSync(path.join(realDist, "server", "koa-app.js"), targetLink);
for (const [spec, source] of Object.entries(mocks)) {
  const file = path.join(root, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}
const localRequire = runtime.createIsolatedTestLoader({ entry: "server/koa-app" }, root);
const mod = localRequire("server/koa-app") as {
  initKoa(services?: unknown): { middleware: Array<(ctx: unknown, next: () => Promise<void>) => unknown> };
};
const testGlobalConfiguration = (localRequire("platform/global-config") as { globalConfiguration: unknown })
  .globalConfiguration;
function initKoa(services: Record<string, unknown> = {}): ReturnType<typeof mod.initKoa> {
  services.globalConfiguration = testGlobalConfiguration;
  return mod.initKoa(services);
}

type Ctx = {
  status: number;
  method: string;
  url?: string;
  headers?: Record<string, string>;
  info?: Record<string, unknown>;
  response: { set(name: string, value: string): void; headers?: Record<string, string> };
  redirect(url: string): void;
  redirected?: string;
};

function makeCtx(overrides: Partial<Ctx> = {}): Ctx {
  const headers: Record<string, string> = {};
  const ctx: Ctx = {
    status: 200,
    method: "GET",
    url: "/api",
    info: {},
    response: {
      headers,
      set(name: string, value: string) {
        headers[name] = value;
      },
    },
    redirect(url: string) {
      ctx.redirected = url;
    },
    ...overrides,
  };
  return ctx;
}

beforeEach(() => {
  Object.assign(state, makeState());
  (globalThis as unknown as { __koaAppState: State }).__koaAppState = state;
});
afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
  delete (globalThis as unknown as { __koaAppState?: State }).__koaAppState;
});

describe("覆盖率补充：server/koa-app", () => {
  it("initKoa 构造 Koa 应用、转发 services、安装中间件与路由", () => {
    const services = { upload: true };
    const app = initKoa(services);
    expect(state.routerServices).toEqual([services]);
    expect(state.fileServices).toEqual([services]);
    expect(app.middleware.length).toBeGreaterThanOrEqual(6);

    const app2 = initKoa();
    expect(state.routerServices).toHaveLength(2);
    expect(state.fileServices).toHaveLength(2);
    expect(app2.middleware.length).toBe(app.middleware.length);
  });

  it("访问日志中间件记录指标；500 触发 warn", async () => {
    const app = initKoa();
    const accessLog = app.middleware[0]!;
    const ctx = makeCtx({ status: 200 });
    await accessLog(ctx, async () => {});
    expect(state.metrics).toHaveLength(1);
    expect(state.metrics[0]!.status).toBe(200);
    expect(state.warns).toHaveLength(0);

    const errorCtx = makeCtx({ status: 500 });
    await accessLog(errorCtx, async () => {});
    expect(state.warns).toHaveLength(1);
    expect(state.warns[0]).toBe("[http] slow/error request");
  });

  it("访问日志慢请求（>=1000ms）也触发 warn", async () => {
    const app = initKoa();
    const accessLog = app.middleware[0]!;
    let calls = 0;
    const bigintSpy = vi.spyOn(process.hrtime, "bigint").mockImplementation(() => {
      calls += 1;
      return calls === 1 ? BigInt(0) : BigInt(2_000_000_000);
    });
    try {
      await accessLog(makeCtx(), async () => {});
      expect(state.warns).toHaveLength(1);
    } finally {
      bigintSpy.mockRestore();
    }
  });

  it("CORS 中间件设置响应头", async () => {
    const app = initKoa();
    const cors = app.middleware[4]!;
    const ctx = makeCtx();
    await cors(ctx, async () => {});
    expect(ctx.response.headers).toMatchObject({
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, PUT, DELETE, OPTIONS",
      "X-Power-by": "FlyManager",
    });
    expect(ctx.response.headers!["Access-Control-Allow-Headers"]).toContain("X-Request-Token");
  });

  it("prefix 匹配时剥离并恢复 URL；不匹配时重定向", async () => {
    state.prefix = "/panel";
    const app = initKoa();
    const prefixMw = app.middleware[5]!;
    const matched = makeCtx({ url: "/panel/api?x=1" });
    await prefixMw(matched, async () => {});
    expect(matched.url).toBe("/panel/api?x=1");

    const unmatched = makeCtx({ url: "/other" });
    await prefixMw(unmatched, async () => {});
    expect(unmatched.redirected).toBe("/panel/other");
  });

  it("prefix 无前导斜杠时补 '/'", async () => {
    state.prefix = "/panel";
    const app = initKoa();
    const prefixMw = app.middleware[5]!;
    let seen = "";
    const ctx = makeCtx({ url: "/panelapi" });
    await prefixMw(ctx, async () => {
      seen = ctx.url ?? "";
    });
    expect(seen).toBe("/api");
    expect(ctx.url).toBe("/panelapi");
  });
});
