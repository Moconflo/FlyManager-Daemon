/**
 * socket 请求信封校验：router-navigation 在派发前要求请求对象为 { uuid?: string|null, data: unknown } 形状。
 */
import { describe, expect, it } from "vitest";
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

interface FakeEmitter {
  id: string;
  use(handler: unknown): void;
  on(event: string, handler: (...args: unknown[]) => void): void;
}

describe("socket 请求信封校验", () => {
  it("拒绝空/错误类型的信封，合法信封才进入 emitRouter", () => {
    const globalConfiguration = api<{ createGlobalConfiguration(): unknown }>(
      "platform/global-config"
    ).createGlobalConfiguration();
    const uploadManager = new (api<{
      UploadManager: new (janitor?: boolean) => unknown;
    }>("files/upload/upload-manager").UploadManager)(false);
    const publicDownloadService = new (api<{
      PublicDownloadService: new () => unknown;
    }>("files/download/max-concurrent-public").PublicDownloadService)();
    const instanceTasksService = api<{ createInstanceTasks(globalConfiguration?: unknown): unknown }>(
      "instances/lifecycle/instance-tasks"
    ).createInstanceTasks(globalConfiguration);
    const navigation = api<{
      createNavigationRuntime(services?: unknown): {
        routerApp: {
          eventNames(): Array<string | symbol>;
          emitRouter(...args: unknown[]): unknown;
        };
        navigation(emitter: FakeEmitter): void;
      };
    }>("server/router-navigation").createNavigationRuntime({
      instanceTasks: instanceTasksService,
      globalConfiguration,
      uploadManager,
      publicDownloadService,
    });
    const handlers = new Map<string, (...args: unknown[]) => void>();
    const emitter: FakeEmitter = {
      id: "envelope-test",
      use(): void {
        /* middlewares are outside this unit test */
      },
      on(event: string, handler: (...args: unknown[]) => void): void {
        handlers.set(event, handler);
      },
    };
    navigation.navigation(emitter);
    const events = navigation.routerApp
      .eventNames()
      .map(String)
      .filter((name) => handlers.has(name));
    expect(events.length).toBeGreaterThan(0);
    const event = events[0]!;
    let emitted = 0;
    navigation.routerApp.emitRouter = (..._args: unknown[]): unknown => {
      emitted += 1;
      return undefined;
    };

    const handler = handlers.get(event)!;
    handler(null);
    handler({ data: "missing-uuid-is-ok" });
    expect(emitted).toBe(1);
    emitted = 0;
    handler({ uuid: 123, data: "bad-uuid" });
    handler("not-an-object");
    expect(emitted).toBe(0);
  }, 15_000);
});
