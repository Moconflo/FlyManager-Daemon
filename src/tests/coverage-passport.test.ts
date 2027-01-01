/**
 * 覆盖率补充：server/passport 的注册、状态查询与撤销路由。
 *
 * 路由响应通过最小 socket 替身观察；mission/download/upload 服务全部注入，
 * 另用空 services 覆盖构造器回退分支。不触碰网络、不写仓库文件。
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

type RouteHandler = (payload: unknown, ack: unknown) => unknown;

interface RouterLike {
  on(event: string, handler: RouteHandler): void;
}

interface FakeRouter extends RouterLike {
  handlers: Map<string, RouteHandler>;
  invoke(event: string, payload: unknown, ack: unknown): unknown;
}

interface EmittedPacket {
  event: string;
  data: unknown;
}

interface FakePayload {
  uuid: string | null;
  event: string;
  socket: {
    id: string;
    emit(event: string, packet: unknown): void;
  };
  emitted: EmittedPacket[];
}

interface MissionEntry {
  name: unknown;
  parameter: unknown;
  count: unknown;
  start: number;
  end: number;
}

interface MissionPassportLike {
  registered: Array<{ password: unknown; entry: MissionEntry }>;
  registerMission(password: unknown, entry: MissionEntry): void;
  revokeDownloadMissions(options: { instanceUuid: string; accessGrantUuid: string }): unknown;
  revokeUploadMissions(options: { instanceUuid: string; accessGrantUuid: string }): unknown;
  revokeAccessGrantMissions(accessGrantUuid: string): unknown;
}

interface ManagerLike {
  revoke(options: { instanceUuid: string; accessGrantUuid: string }): unknown;
  revokeByAccessGrantUuid(accessGrantUuid: string): unknown;
}

interface UploadWriterLike {
  instanceUuid: string;
  getAffectedPaths(): string[];
  stop(): Promise<void>;
}

interface WriterManagerLike {
  revokeGrantBoundUploads(
    options: { instanceUuid: string; accessGrantUuid: string },
    onWriter: (writer: UploadWriterLike) => Promise<void>
  ): Promise<unknown>;
  revokeUploadsByAccessGrantUuid(
    accessGrantUuid: string,
    onWriter: (writer: UploadWriterLike) => Promise<void>
  ): Promise<unknown>;
}

interface PathLocksLike {
  withFilePathLock(instanceUuid: string, paths: string[], action: () => Promise<void>): Promise<unknown>;
}

interface TicketMonitorLike {
  register(info: { password: unknown; instanceUuid: unknown; expiresAt: number; maxAttempts: unknown }): void;
  getStatus(info: { password: string; instanceUuid: string }): unknown;
}

interface PassportServices {
  ticketMonitor?: TicketMonitorLike;
  downloadSessions?: ManagerLike;
  uploadSessions?: ManagerLike;
  pathLocks?: PathLocksLike;
  missionPassport?: MissionPassportLike;
  uploadManager?: WriterManagerLike;
}

interface PassportModule {
  register(routerApp: unknown, services?: PassportServices): void;
}

const passport = api<PassportModule>("server/passport");
api<{
  registerStreamAccessGrantRevoker(revoker: (value: unknown) => unknown): void;
}>("security/register-stream-access").registerStreamAccessGrantRevoker((value) => ({
  activeSessions: 11,
  activeBindings: 12,
  grant: value,
}));

function makeRouter(): FakeRouter {
  const handlers = new Map<string, RouteHandler>();
  return {
    handlers,
    on(event: string, handler: RouteHandler): void {
      handlers.set(event, handler);
    },
    invoke(event: string, payload: unknown, ack: unknown): unknown {
      const handler = handlers.get(event);
      if (!handler) throw new Error("missing handler " + event);
      return handler(payload, ack);
    },
  };
}

function makePayload(event: string): FakePayload {
  const emitted: EmittedPacket[] = [];
  return {
    uuid: "payload-uuid",
    event,
    socket: {
      id: "socket-1",
      emit(packetEvent: string, packet: unknown): void {
        const data =
          packet && typeof packet === "object" && "data" in packet ? (packet as { data: unknown }).data : packet;
        emitted.push({ event: packetEvent, data });
      },
    },
    emitted,
  };
}

function makeMissionPassport(): MissionPassportLike {
  const registered: Array<{ password: unknown; entry: MissionEntry }> = [];
  return {
    registered,
    registerMission(password: unknown, entry: MissionEntry): void {
      registered.push({ password, entry });
    },
    revokeDownloadMissions(): unknown {
      return 2;
    },
    revokeUploadMissions(): unknown {
      return 4;
    },
    revokeAccessGrantMissions(): unknown {
      return 6;
    },
  };
}

interface ServiceState {
  services: PassportServices;
  writerManager: WriterManagerLike;
  mission: MissionPassportLike;
  ticketCalls: Array<{
    password: unknown;
    instanceUuid: unknown;
    expiresAt: number;
    maxAttempts: unknown;
  }>;
  ticketStatus: unknown;
  downloadRevokeCalls: Array<{ instanceUuid: string; accessGrantUuid: string }>;
  downloadGrantCalls: string[];
  uploadRevokeCalls: Array<{ instanceUuid: string; accessGrantUuid: string }>;
  uploadGrantCalls: string[];
  uploadWriterCalls: Array<{ instanceUuid: string; accessGrantUuid: string }>;
  uploadWriterGrantCalls: string[];
  writerStops: string[];
  writerLocks: Array<{ instanceUuid: string; paths: string[] }>;
  pathLockCalls: Array<{ instanceUuid: string; paths: string[] }>;
}

function makeServiceState(): ServiceState {
  const mission = makeMissionPassport();
  const ticketCalls: ServiceState["ticketCalls"] = [];
  const downloadRevokeCalls: ServiceState["downloadRevokeCalls"] = [];
  const downloadGrantCalls: string[] = [];
  const uploadRevokeCalls: ServiceState["uploadRevokeCalls"] = [];
  const uploadGrantCalls: string[] = [];
  const uploadWriterCalls: ServiceState["uploadWriterCalls"] = [];
  const uploadWriterGrantCalls: string[] = [];
  const writerStops: string[] = [];
  const writerLocks: ServiceState["writerLocks"] = [];
  const pathLockCalls: ServiceState["pathLockCalls"] = [];
  const ticketMonitor: TicketMonitorLike = {
    register(info) {
      ticketCalls.push(info);
    },
    getStatus() {
      return { state: "pending" };
    },
  };
  const downloadSessions: ManagerLike = {
    revoke(options) {
      downloadRevokeCalls.push(options);
      return 3;
    },
    revokeByAccessGrantUuid(accessGrantUuid) {
      downloadGrantCalls.push(accessGrantUuid);
      return 7;
    },
  };
  const uploadSessions: ManagerLike = {
    revoke(options) {
      uploadRevokeCalls.push(options);
      return 5;
    },
    revokeByAccessGrantUuid(accessGrantUuid) {
      uploadGrantCalls.push(accessGrantUuid);
      return 8;
    },
  };
  const writerManager: WriterManagerLike = {
    async revokeGrantBoundUploads(options, onWriter) {
      uploadWriterCalls.push(options);
      await onWriter({
        instanceUuid: options.instanceUuid,
        getAffectedPaths(): string[] {
          return ["/tmp/upload-a", "/tmp/upload-b"];
        },
        async stop(): Promise<void> {
          writerStops.push(options.instanceUuid);
        },
      });
      return 2;
    },
    async revokeUploadsByAccessGrantUuid(accessGrantUuid, onWriter) {
      uploadWriterGrantCalls.push(accessGrantUuid);
      await onWriter({
        instanceUuid: "writer-instance",
        getAffectedPaths(): string[] {
          return ["/tmp/upload-c"];
        },
        async stop(): Promise<void> {
          writerStops.push("writer-instance");
        },
      });
      return 9;
    },
  };
  const pathLocks: PathLocksLike = {
    async withFilePathLock(instanceUuid, paths, action) {
      pathLockCalls.push({ instanceUuid, paths });
      await action();
      return true;
    },
  };
  return {
    services: {
      missionPassport: mission,
      ticketMonitor,
      downloadSessions,
      uploadSessions,
      pathLocks,
      uploadManager: writerManager,
    },
    writerManager,
    mission,
    ticketCalls,
    ticketStatus: { state: "pending" },
    downloadRevokeCalls,
    downloadGrantCalls,
    uploadRevokeCalls,
    uploadGrantCalls,
    uploadWriterCalls,
    uploadWriterGrantCalls,
    writerStops,
    writerLocks,
    pathLockCalls,
  };
}

function registerWithState(): {
  router: FakeRouter;
  state: ServiceState;
} {
  const router = makeRouter();
  const state = makeServiceState();
  passport.register(router, state.services);
  return { router, state };
}

describe("覆盖率补充：passport/register", () => {
  it("拒绝缺失 name/password 与不完整的参数", () => {
    const router = makeRouter();
    const services = makeServiceState().services;
    passport.register(router, services);

    expect(() => router.invoke("passport/register", makePayload("passport/register"), { password: "p" })).toThrow();
    expect(() => router.invoke("passport/register", makePayload("passport/register"), { name: "misc" })).toThrow();

    for (const name of ["download", "upload"]) {
      expect(() =>
        router.invoke("passport/register", makePayload("passport/register"), { name, password: "p" })
      ).toThrow();
      expect(() =>
        router.invoke("passport/register", makePayload("passport/register"), {
          name,
          password: "p",
          parameter: { instanceUuid: "   " },
        })
      ).toThrow();
      expect(() =>
        router.invoke("passport/register", makePayload("passport/register"), {
          name,
          password: "p",
          parameter: { instanceUuid: "i", accessGrantUuid: " " },
        })
      ).toThrow();
    }

    expect(() =>
      router.invoke("passport/register", makePayload("passport/register"), {
        name: "stream_channel",
        password: "p",
        parameter: {},
      })
    ).toThrow();
    expect(() =>
      router.invoke("passport/register", makePayload("passport/register"), {
        name: "stream_channel",
        password: "p",
        parameter: { instanceUuid: "i", leaseExpiresAt: 1 },
      })
    ).toThrow();
  });

  it("download/upload 参数归一化并注册任务", () => {
    const { router, state } = registerWithState();

    const payload = makePayload("passport/register");
    router.invoke("passport/register", payload, {
      name: "download",
      password: "p1",
      count: 3,
      parameter: { instanceUuid: "  instance-a  " },
    });
    expect(payload.emitted.at(-1)?.data).toBe(true);
    expect(state.mission.registered).toHaveLength(1);
    const first = state.mission.registered[0]!;
    expect(first.password).toBe("p1");
    expect(first.entry.name).toBe("download");
    expect(first.entry.parameter).toEqual({ instanceUuid: "instance-a" });
    expect(first.entry.count).toBe(3);
    expect(first.entry.end).toBeGreaterThanOrEqual(first.entry.start);
    expect(state.ticketCalls).toHaveLength(1);
    expect(state.ticketCalls[0]).toEqual({
      password: "p1",
      instanceUuid: "instance-a",
      expiresAt: first.entry.end,
      maxAttempts: 3,
    });

    const uploadPayload = makePayload("passport/register");
    router.invoke("passport/register", uploadPayload, {
      name: "upload",
      password: "p2",
      parameter: { instanceUuid: " instance-b ", accessGrantUuid: " grant-b " },
    });
    expect(uploadPayload.emitted.at(-1)?.data).toBe(true);
    expect(state.mission.registered).toHaveLength(2);
    expect(state.mission.registered[1]!.entry.parameter).toEqual({
      instanceUuid: "instance-b",
      accessGrantUuid: "grant-b",
    });
    expect(state.ticketCalls).toHaveLength(1);

    const otherPayload = makePayload("passport/register");
    router.invoke("passport/register", otherPayload, {
      name: "misc",
      password: "p3",
      parameter: { instanceUuid: " untouched " },
    });
    expect(otherPayload.emitted.at(-1)?.data).toBe(true);
    expect(state.mission.registered[2]!.entry.parameter).toEqual({ instanceUuid: " untouched " });
    expect(state.mission.registered[2]!.entry.end).toBeGreaterThan(state.mission.registered[2]!.entry.start);
  });

  it("stream_channel 归一化租约与授权码", () => {
    const { router, state } = registerWithState();
    const now = Date.now();

    const noGrant = makePayload("passport/register");
    router.invoke("passport/register", noGrant, {
      name: "stream_channel",
      password: "s1",
      parameter: { instanceUuid: " s-instance ", leaseExpiresAt: now + 5000 },
    });
    expect(noGrant.emitted.at(-1)?.data).toBe(true);
    const firstParam = state.mission.registered[0]!.entry.parameter as Record<string, unknown>;
    expect(firstParam.instanceUuid).toBe("s-instance");
    expect(firstParam.accessGrantUuid).toBeUndefined();
    expect(firstParam.leaseExpiresAt).toBeGreaterThan(now);
    expect(firstParam.leaseExpiresAt).toBeLessThanOrEqual(now + 60000);

    const withGrant = makePayload("passport/register");
    router.invoke("passport/register", withGrant, {
      name: "stream_channel",
      password: "s2",
      parameter: { instanceUuid: "s2", accessGrantUuid: " g-2 ", leaseExpiresAt: now + 5000 },
    });
    expect(withGrant.emitted.at(-1)?.data).toBe(true);
    const secondParam = state.mission.registered[1]!.entry.parameter as Record<string, unknown>;
    expect(secondParam.accessGrantUuid).toBe("g-2");

    // 空白 accessGrantUuid 会走“未提供授权码”分支；当前实现经展开后保留原始值，
    // 这里只验证分支与响应，不把该历史行为固化为新契约（详见覆盖率报告中的生产问题）。
    const emptyGrant = makePayload("passport/register");
    router.invoke("passport/register", emptyGrant, {
      name: "stream_channel",
      password: "s3",
      parameter: { instanceUuid: "s3", accessGrantUuid: "  ", leaseExpiresAt: now + 5000 },
    });
    expect(emptyGrant.emitted.at(-1)?.data).toBe(true);
    const thirdParam = state.mission.registered[2]!.entry.parameter as Record<string, unknown>;
    expect(thirdParam.instanceUuid).toBe("s3");
    expect(thirdParam.accessGrantUuid).toBeUndefined();
    expect(state.mission.registered[2]!.entry.end).toBeLessThanOrEqual(now + 300000);
  });
});

describe("覆盖率补充：passport 状态与撤销", () => {
  it("download-status 校验与查询", () => {
    const { router, state } = registerWithState();
    const status = makePayload("passport/download-status");

    expect(() => router.invoke("passport/download-status", status, {})).toThrow();
    expect(() => router.invoke("passport/download-status", status, undefined)).toThrow();
    expect(() =>
      router.invoke("passport/download-status", status, { password: "p".repeat(257), instanceUuid: "i" })
    ).toThrow();
    expect(() => router.invoke("passport/download-status", status, { password: "p" })).toThrow();

    router.invoke("passport/download-status", status, { password: " p ", instanceUuid: " i " });
    expect(status.emitted.at(-1)?.data).toEqual({ state: "pending" });
    expect(state.ticketCalls).toHaveLength(0);
  });

  it("revoke-download 校验与响应", () => {
    const { router, state } = registerWithState();
    const payload = makePayload("passport/revoke-download");

    expect(() => router.invoke("passport/revoke-download", payload, { accessGrantUuid: "g" })).toThrow();
    expect(() => router.invoke("passport/revoke-download", payload, undefined)).toThrow();
    expect(() =>
      router.invoke("passport/revoke-download", payload, { instanceUuid: "i", accessGrantUuid: " " })
    ).toThrow();

    router.invoke("passport/revoke-download", payload, {
      instanceUuid: " i ",
      accessGrantUuid: " g ",
    });
    expect(payload.emitted.at(-1)?.data).toEqual({ pendingMissions: 2, activeSessions: 3 });
    expect(state.downloadRevokeCalls).toEqual([{ instanceUuid: "i", accessGrantUuid: "g" }]);
  });

  it("revoke-upload 通过路径锁停止 writer", async () => {
    const { router, state } = registerWithState();
    const payload = makePayload("passport/revoke-upload");

    await expect(
      router.invoke("passport/revoke-upload", payload, { accessGrantUuid: "g" }) as Promise<unknown>
    ).rejects.toThrow();
    await expect(router.invoke("passport/revoke-upload", payload, undefined) as Promise<unknown>).rejects.toThrow();
    await expect(
      router.invoke("passport/revoke-upload", payload, { instanceUuid: "i", accessGrantUuid: " " }) as Promise<unknown>
    ).rejects.toThrow();

    await (router.invoke("passport/revoke-upload", payload, {
      instanceUuid: " i ",
      accessGrantUuid: " g ",
    }) as Promise<unknown>);
    expect(payload.emitted.at(-1)?.data).toEqual({
      pendingMissions: 4,
      activeSessions: 5,
      activeWriters: 2,
    });
    expect(state.uploadRevokeCalls).toEqual([{ instanceUuid: "i", accessGrantUuid: "g" }]);
    expect(state.writerStops).toEqual(["i"]);
    expect(state.pathLockCalls).toEqual([{ instanceUuid: "i", paths: ["/tmp/upload-a", "/tmp/upload-b"] }]);
  });

  it("revoke-access-grant 汇总流/下载/上传撤销", async () => {
    const { router, state } = registerWithState();
    const payload = makePayload("passport/revoke-access-grant");

    await expect(
      router.invoke("passport/revoke-access-grant", payload, { accessGrantUuid: " " }) as Promise<unknown>
    ).rejects.toThrow();
    await expect(
      router.invoke("passport/revoke-access-grant", payload, undefined) as Promise<unknown>
    ).rejects.toThrow();

    await (router.invoke("passport/revoke-access-grant", payload, {
      accessGrantUuid: " g ",
    }) as Promise<unknown>);
    expect(payload.emitted.at(-1)?.data).toEqual({
      pendingMissions: 6,
      activeSessions: 11,
      activeBindings: 12,
      grant: "g",
      activeDownloads: 7,
      activeUploads: 8,
      activeWriters: 9,
    });
    expect(state.downloadGrantCalls).toEqual(["g"]);
    expect(state.uploadGrantCalls).toEqual(["g"]);
    expect(state.uploadWriterGrantCalls).toEqual(["g"]);
    expect(state.writerStops).toEqual(["writer-instance"]);
    expect(state.pathLockCalls).toEqual([{ instanceUuid: "writer-instance", paths: ["/tmp/upload-c"] }]);
  });

  it("空 services 走默认构造器与本地 mission/pathLocks", async () => {
    const emptyRouter = makeRouter();
    passport.register(emptyRouter, { uploadManager: makeServiceState().writerManager });
    const misc = makePayload("passport/register");
    emptyRouter.invoke("passport/register", misc, { name: "misc", password: "local-1" });
    expect(misc.emitted.at(-1)?.data).toBe(true);

    const fallbackRouter = makeRouter();
    const mission = makeMissionPassport();
    const state = makeServiceState();
    passport.register(fallbackRouter, {
      missionPassport: mission,
      ticketMonitor: state.services.ticketMonitor!,
      downloadSessions: state.services.downloadSessions!,
      uploadSessions: state.services.uploadSessions!,
      uploadManager: state.writerManager,
    });
    const payload = makePayload("passport/revoke-upload");
    await (fallbackRouter.invoke("passport/revoke-upload", payload, {
      instanceUuid: "i",
      accessGrantUuid: "g",
    }) as Promise<unknown>);
    expect(state.writerStops).toEqual(["i"]);
    expect(payload.emitted.at(-1)?.data).toEqual({
      pendingMissions: 4,
      activeSessions: 5,
      activeWriters: 2,
    });
  });
});
