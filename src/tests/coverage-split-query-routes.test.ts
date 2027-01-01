/**
 * 覆盖率补充测试：server/instances-control/instance-control-query-routes。
 *
 * 直接调用 register() 注入假 routerApp 与可控 deps，覆盖 6 个查询路由的
 * 过滤/分页/排序/标签匹配、信封与错误分支，不启动 socket/docker/进程。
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

interface QueryAck {
  instanceUuid?: string;
  instanceUuids?: unknown;
  page?: unknown;
  pageSize?: unknown;
  condition?: Record<string, unknown>;
  [key: string]: unknown;
}

interface FakeInstance {
  instanceUuid: string;
  startCount: number;
  autoRestartCount: number;
  instanceStatus: number | undefined;
  startTimestamp: number | undefined;
  config: Record<string, unknown>;
  info: { idleNetMs?: number } | undefined;
  process: unknown;
  __global: boolean | undefined;
  status(): number;
  forceExec(info: unknown): Promise<unknown>;
}

interface InstanceInput {
  instanceUuid: string;
  status?: number;
  instanceStatus?: number;
  startCount?: number;
  autoRestartCount?: number;
  startTimestamp?: number;
  config?: Record<string, unknown>;
  info?: { idleNetMs?: number };
  process?: unknown;
  global?: boolean;
  forceExec?: (info: unknown) => Promise<unknown>;
}

function makeInstance(input: InstanceInput): FakeInstance {
  const status = input.status ?? 0;
  return {
    instanceUuid: input.instanceUuid,
    startCount: input.startCount ?? 0,
    autoRestartCount: input.autoRestartCount ?? 0,
    instanceStatus: input.instanceStatus,
    startTimestamp: input.startTimestamp,
    config: input.config ?? {},
    info: input.info,
    process: input.process,
    __global: input.global,
    status: () => status,
    forceExec: input.forceExec ?? (async () => "exec-result"),
  };
}

interface InspectContext {
  config: Record<string, unknown>;
  status(): number;
  process?: unknown;
}

interface SocketState {
  msg: Array<{ payload: unknown; event: string; data: unknown }>;
  error: Array<{ payload: unknown; event: string; data: unknown }>;
  response: Array<{ payload: unknown; data: unknown }>;
}

interface HarnessState {
  instances: FakeInstance[];
  socket: SocketState;
  dockerOptions: unknown[];
  dockerImages: string[];
  inspectCalls: Array<{ config: Record<string, unknown>; status: number; process: unknown }>;
  forceExecArgs: unknown[];
  translateCalls: string[];
  selectCalls: number;
  pageCalls: Array<{ page: number; pageSize: number }>;
}

interface Harness {
  state: HarnessState;
  invoke(event: string, payload: unknown, ack: QueryAck | null): Promise<void>;
}

interface RouterAppLike {
  on(event: string, listener: (payload: unknown, ack: QueryAck) => unknown): void;
}

type Listener = (payload: unknown, ack: QueryAck) => unknown;

function setup(instances: FakeInstance[]): Harness {
  const state: HarnessState = {
    instances,
    socket: { msg: [], error: [], response: [] },
    dockerOptions: [],
    dockerImages: [],
    inspectCalls: [],
    forceExecArgs: [],
    translateCalls: [],
    selectCalls: 0,
    pageCalls: [],
  };
  const handlers = new Map<string, Listener[]>();
  class ProcessInfoMock {
    exec(value?: unknown): Promise<unknown> {
      return Promise.resolve({ pid: 1, value });
    }
  }
  class DefaultDockerMock {
    getImage(name: string): { inspect(): Promise<unknown> } {
      state.dockerImages.push(name);
      return { inspect: () => Promise.resolve({ image: name }) };
    }
    constructor(options?: object) {
      state.dockerOptions.push(options);
    }
  }
  const deps = {
    instanceTasks: {
      getInstance(instanceUuid: string): FakeInstance | undefined {
        return instances.find((item) => item.instanceUuid === instanceUuid);
      },
      isGlobalInstance(value: FakeInstance): boolean {
        return value.__global === true;
      },
      getInstances(): FakeInstance[] {
        return instances;
      },
      getQueryMapWrapper() {
        return {
          select(predicate: (item: FakeInstance) => boolean): FakeInstance[] {
            state.selectCalls += 1;
            return instances.filter(predicate);
          },
          page(items: FakeInstance[], page = 1, pageSize = 1) {
            state.pageCalls.push({ page, pageSize });
            const total = items.length;
            const maxPage = Math.max(1, Math.ceil(total / pageSize));
            const start = (page - 1) * pageSize;
            return { page, pageSize, maxPage, total, data: items.slice(start, start + pageSize) };
          },
        };
      },
    },
    socket: {
      msg(payload: unknown, event: string, data: unknown): void {
        state.socket.msg.push({ payload, event, data });
      },
      error(payload: unknown, event: string, data: unknown): void {
        state.socket.error.push({ payload, event, data });
      },
      response(payload: unknown, data: unknown): void {
        state.socket.response.push({ payload, data });
      },
    },
    errorMessage(value: unknown): string | undefined {
      return value instanceof Error ? value.message : undefined;
    },
    translate(key: string, options?: Record<string, unknown>): string {
      void options;
      state.translateCalls.push(key);
      return key;
    },
    toNumber(value: unknown): number | null {
      if (value === null || value === undefined || value === "") return null;
      const parsed = Number(value);
      return Number.isNaN(parsed) ? null : parsed;
    },
    arrayUnique<T>(value: readonly T[]): T[] {
      return [...new Set(value)];
    },
    ProcessInfo: ProcessInfoMock,
    DefaultDocker: DefaultDockerMock,
    inspectInstanceImageUpdate: async (
      ctx: InspectContext,
      callback: (image: string) => Promise<unknown>
    ): Promise<unknown> => {
      state.inspectCalls.push({ config: ctx.config, status: ctx.status(), process: ctx.process });
      const inspected = await callback("test/image:tag");
      return { inspected, statusFromContext: ctx.status() };
    },
    statusRunning: 3,
    maxSelectPageSize: 5,
  };
  const routerApp: RouterAppLike = {
    on(event: string, listener: Listener): void {
      const list = handlers.get(event);
      if (list) list.push(listener);
      else handlers.set(event, [listener]);
    },
  };
  api<{ register(app: RouterAppLike, deps: unknown): void }>(
    "server/instances-control/instance-control-query-routes"
  ).register(routerApp, deps);

  async function invoke(event: string, payload: unknown, ack: QueryAck | null): Promise<void> {
    const listener = handlers.get(event)?.[0];
    if (!listener) throw new Error("missing route handler: " + event);
    await Promise.resolve(listener(payload, ack as QueryAck));
  }
  return { state, invoke };
}

function allInstances(): FakeInstance[] {
  return [
    makeInstance({
      instanceUuid: "global",
      status: 9,
      global: true,
      config: { tag: ["shared"], nickname: "Global" },
    }),
    makeInstance({
      instanceUuid: "alpha",
      status: 1,
      instanceStatus: 1,
      startCount: 3,
      autoRestartCount: 2,
      config: {
        tag: ["red", "blue"],
        nickname: "AlphaServer",
        docker: { containerName: "AlphaContainer" },
      },
      info: { idleNetMs: 10 },
      process: { pid: 100 },
    }),
    makeInstance({
      instanceUuid: "beta",
      status: 2,
      instanceStatus: 2,
      config: { tag: ["red"], nickname: "beta", docker: { containerName: "BetaBox" } },
    }),
    makeInstance({
      instanceUuid: "gamma",
      status: 1,
      instanceStatus: 1,
      config: { tag: ["red"], nickname: "gamma" },
    }),
    makeInstance({
      instanceUuid: "delta",
      status: 1,
      instanceStatus: 1,
      config: { docker: {} },
    }),
  ];
}

describe("instance-control-query-routes", () => {
  it("image_update 拒绝不存在的实例并检查镜像更新", async () => {
    const alpha = makeInstance({
      instanceUuid: "alpha",
      status: 3,
      config: { tag: ["x"] },
      process: { pid: 7 },
    });
    const { invoke, state } = setup([alpha]);
    await expect(invoke("instance/image_update", { id: "p" }, { instanceUuid: "missing" })).rejects.toThrow(
      "Instance does not exist"
    );
    expect(state.inspectCalls).toHaveLength(0);

    await invoke("instance/image_update", { id: "p2" }, { instanceUuid: "alpha" });
    expect(state.inspectCalls).toEqual([{ config: alpha.config, status: 3, process: { pid: 7 } }]);
    expect(state.dockerOptions).toEqual([{ timeout: 5000 }]);
    expect(state.dockerImages).toEqual(["test/image:tag"]);
    expect(state.socket.msg).toEqual([
      {
        payload: { id: "p2" },
        event: "instance/image_update",
        data: { inspected: { image: "test/image:tag" }, statusFromContext: 3 },
      },
    ]);
  });

  it("select 覆盖标签、名称、状态过滤与分页回执", async () => {
    const instances = allInstances();
    const { invoke, state } = setup(instances);

    // 无条件：全局实例被跳过，标签聚合去重，分页返回所有普通实例。
    await invoke("instance/select", { id: "s1" }, { page: 1, pageSize: 10, condition: {} });
    expect(state.socket.response).toHaveLength(1);
    const first = state.socket.response[0]!;
    expect(first.payload).toEqual({ id: "s1" });
    const firstData = first.data as {
      page: number;
      pageSize: number;
      maxPage: number;
      total: number;
      allTags: string[];
      data: Array<Record<string, unknown>>;
    };
    expect(firstData.page).toBe(1);
    expect(firstData.pageSize).toBe(5);
    expect(firstData.total).toBe(4);
    expect(firstData.allTags).toEqual(["shared", "red", "blue"]);
    expect(firstData.data.map((item) => item.instanceUuid)).toEqual(
      expect.arrayContaining(["alpha", "beta", "gamma", "delta"])
    );
    const alphaItem = firstData.data.find((item) => item.instanceUuid === "alpha");
    expect(alphaItem).toMatchObject({ started: 3, autoRestarted: 2, status: 1, config: instances[1]!.config });

    // page/pageSize 缺省或非安全整数时回退到 1。
    await invoke("instance/select", { id: "s2" }, { condition: {} });
    expect(state.pageCalls.at(-1)).toEqual({ page: 1, pageSize: 1 });
    await invoke("instance/select", { id: "s3" }, { page: "1.5", pageSize: "2.5", condition: {} });
    expect(state.pageCalls.at(-1)).toEqual({ page: 1, pageSize: 1 });
    await invoke("instance/select", { id: "s4" }, { page: "-2", pageSize: "0", condition: {} });
    expect(state.pageCalls.at(-1)).toEqual({ page: 1, pageSize: 1 });
    // 分页大小被 maxSelectPageSize 截断。
    await invoke("instance/select", { id: "s5" }, { page: "2", pageSize: "999", condition: {} });
    expect(state.pageCalls.at(-1)).toEqual({ page: 2, pageSize: 5 });

    // 标签数组先 trim 再做全量匹配。
    await invoke("instance/select", { id: "tag" }, { page: 1, pageSize: 10, condition: { tag: [" red ", "blue"] } });
    expect((state.socket.response.at(-1)!.data as { total: number }).total).toBe(1);
    expect(
      (state.socket.response.at(-1)!.data as { data: Array<{ instanceUuid: string }> }).data.map(
        (item) => item.instanceUuid
      )
    ).toEqual(["alpha"]);
    // 空数组/非数组标签不参与过滤。
    await invoke("instance/select", { id: "tag-empty" }, { page: 1, pageSize: 10, condition: { tag: [] } });
    expect((state.socket.response.at(-1)!.data as { total: number }).total).toBe(4);
    await invoke("instance/select", { id: "tag-string" }, { page: 1, pageSize: 10, condition: { tag: "red" } });
    expect((state.socket.response.at(-1)!.data as { total: number }).total).toBe(4);

    // 名称/容器名过滤与缺省；匹配既可来自名称也可来自容器名。
    await invoke("instance/select", { id: "name" }, { page: 1, pageSize: 10, condition: { instanceName: " alpha " } });
    expect(
      (state.socket.response.at(-1)!.data as { data: Array<{ instanceUuid: string }> }).data.map(
        (item) => item.instanceUuid
      )
    ).toEqual(["alpha"]);
    await invoke(
      "instance/select",
      { id: "container" },
      { page: 1, pageSize: 10, condition: { containerName: "betabox" } }
    );
    expect(
      (state.socket.response.at(-1)!.data as { data: Array<{ instanceUuid: string }> }).data.map(
        (item) => item.instanceUuid
      )
    ).toEqual(["beta"]);
    await invoke(
      "instance/select",
      { id: "name-miss-container-hit" },
      {
        page: 1,
        pageSize: 10,
        condition: { instanceName: "zzz", containerName: "box" },
      }
    );
    expect(
      (state.socket.response.at(-1)!.data as { data: Array<{ instanceUuid: string }> }).data.map(
        (item) => item.instanceUuid
      )
    ).toEqual(["beta"]);
    await invoke(
      "instance/select",
      { id: "no-match" },
      {
        page: 1,
        pageSize: 10,
        condition: { instanceName: "zzz", containerName: "qqq" },
      }
    );
    expect((state.socket.response.at(-1)!.data as { total: number }).total).toBe(0);

    // 状态过滤；condition.status 为假值时不生效。
    await invoke("instance/select", { id: "status" }, { page: 1, pageSize: 10, condition: { status: 1 } });
    expect(
      (state.socket.response.at(-1)!.data as { data: Array<{ instanceUuid: string }> }).data.map(
        (item) => item.instanceUuid
      )
    ).toEqual(expect.arrayContaining(["alpha", "gamma", "delta"]));
    expect((state.socket.response.at(-1)!.data as { total: number }).total).toBe(3);
    await invoke("instance/select", { id: "status-zero" }, { page: 1, pageSize: 10, condition: { status: 0 } });
    expect((state.socket.response.at(-1)!.data as { total: number }).total).toBe(4);
  });

  it("select 排序比较器覆盖状态相同与不同、昵称升序与逆序", async () => {
    const low = makeInstance({ instanceUuid: "low", status: 1, config: { nickname: "b" } });
    const same = makeInstance({ instanceUuid: "same", status: 1, config: { nickname: "a" } });
    const high = makeInstance({ instanceUuid: "high", status: 2, config: { nickname: "high" } });

    const first = setup([low, same, high]);
    await first.invoke("instance/select", { id: "sort-1" }, { page: 1, pageSize: 10, condition: {} });
    const firstData = first.state.socket.response.at(-1)!.data as { data: Array<{ instanceUuid: string }> };
    expect([...firstData.data.map((item) => item.instanceUuid)].sort()).toEqual(["high", "low", "same"]);

    // 反转等状态元素的顺序，让昵称比较的另一个分支也执行。
    const second = setup([same, low, high]);
    await second.invoke("instance/select", { id: "sort-2" }, { page: 1, pageSize: 10, condition: {} });
    const secondData = second.state.socket.response.at(-1)!.data as { data: Array<{ instanceUuid: string }> };
    expect([...secondData.data.map((item) => item.instanceUuid)].sort()).toEqual(["high", "low", "same"]);
  });

  it("overview 返回全部实例摘要", async () => {
    const instances = allInstances();
    const { invoke, state } = setup(instances);
    await invoke("instance/overview", { id: "overview" }, null);
    expect(state.socket.msg).toHaveLength(1);
    expect(state.socket.msg[0]!.event).toBe("instance/overview");
    const data = state.socket.msg[0]!.data as Array<Record<string, unknown>>;
    expect(data.map((item) => item.instanceUuid)).toEqual(instances.map((item) => item.instanceUuid));
    const beta = data.find((item) => item.instanceUuid === "beta");
    expect(beta).toMatchObject({ status: 2, config: instances[2]!.config, info: undefined });
    expect(beta).toHaveProperty("started", 0);
    expect(beta).toHaveProperty("autoRestarted", 0);
  });

  it("section 按 instanceUuids 数组过滤，缺省/非数组为空", async () => {
    const instances = [
      makeInstance({ instanceUuid: "1" }),
      makeInstance({ instanceUuid: "b" }),
      makeInstance({ instanceUuid: "c" }),
    ];
    const { invoke, state } = setup(instances);

    await invoke("instance/section", { id: "null-ack" }, null);
    expect(state.socket.msg.at(-1)).toEqual({ payload: { id: "null-ack" }, event: "instance/section", data: [] });

    await invoke("instance/section", { id: "no-list" }, {});
    expect((state.socket.msg.at(-1)!.data as unknown[]).length).toBe(0);

    await invoke("instance/section", { id: "not-array" }, { instanceUuids: "b" });
    expect((state.socket.msg.at(-1)!.data as unknown[]).length).toBe(0);

    await invoke("instance/section", { id: "array" }, { instanceUuids: [1, "b", "missing"] });
    const data = state.socket.msg.at(-1)!.data as Array<{ instanceUuid: string }>;
    expect(data.map((item) => item.instanceUuid)).toEqual(["1", "b"]);
  });

  it("idle_scan 过滤 docker 实例并填充空闲网络/昵称/包名", async () => {
    const instances = [
      makeInstance({
        instanceUuid: "d1",
        status: 3,
        startTimestamp: 100,
        config: { processType: "docker", nickname: "Nick", _packageDNA: { name: "pkg" } },
        info: { idleNetMs: 123 },
      }),
      makeInstance({
        instanceUuid: "d2",
        status: 1,
        startTimestamp: 0,
        config: { processType: "docker", nickname: "", _packageDNA: {} },
        info: {},
      }),
      makeInstance({
        instanceUuid: "d3",
        status: 1,
        config: { processType: "docker", nickname: undefined, _packageDNA: undefined },
      }),
      makeInstance({ instanceUuid: "d4", status: 3, config: { processType: "docker", nickname: "D4" } }),
      makeInstance({ instanceUuid: "g1", status: 3, config: { processType: "general", nickname: "General" } }),
    ];
    const { invoke, state } = setup(instances);

    await invoke("instance/idle_scan", { id: "idle" }, { instanceUuids: ["d1", "d2", "d3", "g1"] });
    expect(state.socket.msg.at(-1)).toEqual({
      payload: { id: "idle" },
      event: "instance/idle_scan",
      data: [
        {
          instanceUuid: "d1",
          nickname: "Nick",
          running: true,
          startTimestamp: 100,
          idleNetMs: 123,
          packageName: "pkg",
        },
        {
          instanceUuid: "d2",
          nickname: "d2",
          running: false,
          startTimestamp: 0,
          idleNetMs: 0,
          packageName: "",
        },
        {
          instanceUuid: "d3",
          nickname: "d3",
          running: false,
          startTimestamp: 0,
          idleNetMs: 0,
          packageName: "",
        },
      ],
    });

    await invoke("instance/idle_scan", { id: "idle-empty" }, {});
    expect(state.socket.msg.at(-1)).toEqual({ payload: { id: "idle-empty" }, event: "instance/idle_scan", data: [] });
  });

  it("detail 查询进程信息，失败时通过 error 回包", async () => {
    const created: unknown[] = [];
    const alpha = makeInstance({
      instanceUuid: "alpha",
      status: 3,
      startCount: 4,
      autoRestartCount: 1,
      instanceStatus: 3,
      config: { nickname: "Alpha" },
      info: { idleNetMs: 55 },
      forceExec: async (info: unknown) => {
        created.push(info);
        return { running: true };
      },
    });
    const { invoke, state } = setup([alpha]);

    await invoke("instance/detail", { id: "ok" }, { instanceUuid: "alpha" });
    expect(created).toHaveLength(1);
    expect(state.socket.msg.at(-1)).toEqual({
      payload: { id: "ok" },
      event: "instance/detail",
      data: {
        instanceUuid: "alpha",
        started: 4,
        autoRestarted: 1,
        status: 3,
        config: alpha.config,
        info: { idleNetMs: 55 },
        space: 0,
        processInfo: { running: true },
      },
    });

    // 缺少实例：翻译错误消息后走 error 回包。
    await invoke("instance/detail", { id: "missing" }, { instanceUuid: "missing" });
    expect(state.translateCalls).toContain("TXT_CODE_3bfb9e04");
    expect(state.socket.error.at(-1)).toEqual({
      payload: { id: "missing" },
      event: "instance/detail",
      data: { err: "TXT_CODE_3bfb9e04" },
    });

    // forceExec 失败不阻断查询，processInfo 回退为 null。
    const failing = makeInstance({
      instanceUuid: "failing",
      status: 0,
      forceExec: async () => {
        throw new Error("exec failed");
      },
    });
    const failingHarness = setup([failing]);
    await failingHarness.invoke("instance/detail", { id: "fail-exec" }, { instanceUuid: "failing" });
    expect(failingHarness.state.socket.error).toHaveLength(0);
    const data = failingHarness.state.socket.msg.at(-1)!.data as { processInfo: unknown };
    expect(data.processInfo).toBeNull();
  });
});
