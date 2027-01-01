/**
 * 覆盖率补充测试：配置编译、统计采样、租约、日志格式化、socket 包。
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

interface TenantProxyModule {
  TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE: string;
  assertTenantProxyCredentialsAbsent(username: unknown, password: unknown): void;
  assertCredentialFreeTenantProxy(value: { url: string; username?: unknown; password?: unknown }): string;
  compilePortPlan(
    entries: string[],
    mapPort: (item: string) => string,
    onFormatError: () => Error,
    onPortError: () => Error
  ): {
    bindings: Record<string, Array<{ HostIp?: string; HostPort: string }>>;
    exposed: Record<string, Record<string, never>>;
    published: Array<{ host: string | number; container: number; protocol: string }>;
  };
  compileVolumePlan(
    entries: string[],
    onEmpty: () => Error,
    onFormat: () => Error
  ): Array<{ hostPath: string; containerPath: string }>;
  calculateResourceLimits(
    config: {
      memory?: number;
      cpuUsage?: number;
      cpusetCpus?: string;
      memorySwap?: number;
      memorySwappiness?: number;
    },
    onCpusetError: (value: string) => Error
  ): Record<string, unknown>;
  collectEnvironment(values: unknown[]): { values: Map<string, string>; passthrough: string[] };
  addProxyEnvironment(
    target: Map<string, string>,
    url: string,
    noProxy?: string,
    credentials?: { username?: unknown; password?: unknown }
  ): void;
  serializeEnvironment(values: Map<string, string>, extra: string[]): string[];
}

describe("覆盖率补充：tenant proxy credentials", () => {
  const m = api<TenantProxyModule>("containers/tenant-proxy-credentials");

  it("assert* 凭证检查", () => {
    expect(() => m.assertTenantProxyCredentialsAbsent("", "")).not.toThrow();
    expect(() => m.assertTenantProxyCredentialsAbsent("u", "")).toThrow(m.TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE);
    expect(m.assertCredentialFreeTenantProxy({ url: "http://example.com:8080/" })).toBe("http://example.com:8080/");
    expect(() => m.assertCredentialFreeTenantProxy({ url: "not a url" })).toThrow("invalid");
    expect(() => m.assertCredentialFreeTenantProxy({ url: "http://u:p@example.com/" })).toThrow(
      m.TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE
    );
  });

  it("compilePortPlan 分支", () => {
    const mapPort = (item: string): string => item;
    const plan = m.compilePortPlan(
      ["8080:80/tcp"],
      mapPort,
      () => new Error("fmt"),
      () => new Error("port")
    );
    expect(plan.published).toEqual([{ host: 8080, container: 80, protocol: "tcp" }]);
    const withIp = m.compilePortPlan(
      ["127.0.0.1:8080:80/udp", "[::1]:9090:90/tcp"],
      mapPort,
      () => new Error("fmt"),
      () => new Error("port")
    );
    expect(withIp.published.length).toBe(2);
    expect(withIp.published[0]!.protocol).toBe("udp");
    expect(() =>
      m.compilePortPlan(
        ["/tcp"],
        mapPort,
        () => new Error("fmt"),
        () => new Error("port")
      )
    ).toThrow("fmt");
    expect(() =>
      m.compilePortPlan(
        ["8080/"],
        mapPort,
        () => new Error("fmt"),
        () => new Error("port")
      )
    ).toThrow("fmt");
    expect(() =>
      m.compilePortPlan(
        ["8080:/tcp"],
        mapPort,
        () => new Error("fmt"),
        () => new Error("port")
      )
    ).toThrow("port");
    expect(() =>
      m.compilePortPlan(
        [":80/tcp"],
        mapPort,
        () => new Error("fmt"),
        () => new Error("port")
      )
    ).toThrow("port");
  });

  it("compileVolumePlan / calculateResourceLimits / environment 分支", () => {
    expect(
      m.compileVolumePlan(
        ["/host|/container"],
        () => new Error("empty"),
        () => new Error("fmt")
      )
    ).toHaveLength(1);
    expect(() =>
      m.compileVolumePlan(
        [""],
        () => new Error("empty"),
        () => new Error("fmt")
      )
    ).toThrow("empty");
    expect(() =>
      m.compileVolumePlan(
        ["bad"],
        () => new Error("empty"),
        () => new Error("fmt")
      )
    ).toThrow("fmt");
    expect(() =>
      m.compileVolumePlan(
        ["|/c"],
        () => new Error("empty"),
        () => new Error("fmt")
      )
    ).toThrow("fmt");

    const limits = m.calculateResourceLimits(
      { memory: 512, cpuUsage: 1.5, cpusetCpus: "0,1", memorySwap: 256, memorySwappiness: 50 },
      (v) => new Error("cpuset " + v)
    );
    expect(limits.memory).toBe(512 * 1024 * 1024);
    expect(limits.cpuQuota).toBe(15000);
    expect(limits.cpusetCpus).toBe("0,1");
    expect(() => m.calculateResourceLimits({ cpusetCpus: "0,x" }, (v) => new Error("cpuset " + v))).toThrow("cpuset x");
    const empty = m.calculateResourceLimits({ memory: 0, memorySwappiness: 150 }, (v) => new Error("cpuset " + v));
    expect(empty.memory).toBeUndefined();
    expect(empty.memorySwappiness).toBeUndefined();

    const env = m.collectEnvironment(["A=1", "B=hello=world", "raw", 42, "=bad", ""]);
    expect(env.values.get("A")).toBe("1");
    expect(env.values.get("B")).toBe("hello=world");
    expect(env.passthrough).toEqual(["raw", "=bad", ""]);

    const target = new Map<string, string>();
    m.addProxyEnvironment(target, "http://proxy.local:8080", "localhost", { username: "u", password: "p" });
    expect(target.get("HTTP_PROXY")).toContain("u:p@proxy.local:8080");
    expect(target.get("NO_PROXY")).toBe("localhost");
    const target2 = new Map<string, string>();
    m.addProxyEnvironment(target2, "http://proxy.local:8080");
    expect(target2.get("no_proxy")).toBeUndefined();
    expect(m.serializeEnvironment(new Map([["A", "1"]]), ["B"])).toEqual(["A=1", "B"]);
  });
});

interface CpuModule {
  DockerStatsRateSampler: new () => {
    sample(key: string, counters: Record<string, number | undefined>, timestamp?: number): Record<string, number>;
    clear(): void;
  };
  selectDockerNetworkStats(networks: unknown): {
    shouldSample: boolean;
    counters: { rxBytes?: number; txBytes?: number };
  };
  calculateContainerUsage(stats: unknown): number | undefined;
  buildDockerStatsSnapshot(
    stats: unknown,
    network: { rxBytes?: number; txBytes?: number },
    idleNetMs: number
  ): Record<string, unknown>;
}

describe("覆盖率补充：docker cpu stats", () => {
  const m = api<CpuModule>("containers/cpu-max-stats");

  it("sampler / selectDockerNetworkStats / calculateContainerUsage / snapshot", () => {
    const sampler = new m.DockerStatsRateSampler();
    expect(sampler.sample("k", { a: 100 }, 1000)).toEqual({});
    expect(sampler.sample("k", { a: 200, b: 5 }, 2000)).toEqual({ a: 100 });
    expect(sampler.sample("k", { a: 200, b: 5 }, 2000)).toEqual({});
    sampler.clear();
    expect(sampler.sample("k", { a: 1 }, 1000)).toEqual({});

    expect(m.selectDockerNetworkStats(null).shouldSample).toBe(false);
    expect(m.selectDockerNetworkStats({ eth0: { rx_bytes: 10, tx_bytes: 20 } })).toEqual({
      shouldSample: true,
      counters: { rxBytes: 10, txBytes: 20 },
    });
    expect(m.selectDockerNetworkStats({ eth1: { rx_bytes: 3 } }).counters.rxBytes).toBe(3);
    expect(m.selectDockerNetworkStats({ wlan0: { rx_bytes: 1 } }).counters.rxBytes).toBe(1);
    expect(m.selectDockerNetworkStats({ lo: { rx_bytes: 1 } }).counters.rxBytes).toBeUndefined();

    const stats = {
      cpu_stats: {
        cpu_usage: { total_usage: 200, percpu_usage: [1, 2] },
        system_cpu_usage: 1000,
        online_cpus: 2,
      },
      precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 500 },
      memory_stats: { usage: 100, limit: 1000, stats: { cache: 20 } },
    };
    expect(m.calculateContainerUsage(stats)).toBe(40);
    expect(m.calculateContainerUsage({})).toBeUndefined();
    const zero = {
      cpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 100 },
      precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 100 },
    };
    expect(m.calculateContainerUsage(zero)).toBe(0);
    const snapshot = m.buildDockerStatsSnapshot(stats, { rxBytes: 1, txBytes: 2 }, 3);
    expect(snapshot.memoryUsage).toBe(80);
    expect(snapshot.memoryUsagePercent).toBe(8);
  });
});

interface LeaseModule {
  MAX_STREAM_LEASE_TTL_MS: number;
  normalizeStreamLeaseExpiresAt(value: unknown, now?: number): number | undefined;
  ensureStreamLeaseSession(session: unknown): Record<string, unknown>;
  bindStreamLease(
    session: unknown,
    instanceUuid: string,
    expiresAt: unknown,
    now?: number,
    accessGrantUuid?: string
  ): number;
  hasActiveStreamLease(session: unknown, instanceUuid: string, now?: number): boolean;
  getBoundStreamInstances(session: unknown): string[];
  getStreamAccessGrantUuid(session: unknown, instanceUuid: string): string | undefined;
  getNextStreamLeaseExpiresAt(session: unknown): number | undefined;
  unbindStreamLease(session: unknown, instanceUuid: string): boolean;
  removeExpiredStreamLeases(session: unknown, now?: number): string[];
}

describe("覆盖率补充：stream leases", () => {
  const m = api<LeaseModule>("security/max-stream-lease");

  it("normalize / bind / expire / unbind 分支", () => {
    expect(m.normalizeStreamLeaseExpiresAt(5000, 1000)).toBe(5000);
    expect(() => m.normalizeStreamLeaseExpiresAt(undefined, 1000)).toThrow();
    expect(() => m.normalizeStreamLeaseExpiresAt("x", 1000)).toThrow();
    expect(() => m.normalizeStreamLeaseExpiresAt(1000, 1000)).toThrow();
    expect(m.normalizeStreamLeaseExpiresAt(Number.MAX_SAFE_INTEGER, 1000)).toBe(1000 + m.MAX_STREAM_LEASE_TTL_MS);

    const session = m.ensureStreamLeaseSession(undefined);
    expect(m.hasActiveStreamLease(session, "i1", 1000)).toBe(false);
    expect(() => m.bindStreamLease(session, "", 5000, 1000)).toThrow();
    const expiry = m.bindStreamLease(session, "i1", 5000, 1000, "grant-1");
    expect(expiry).toBe(5000);
    expect(m.hasActiveStreamLease(session, "i1", 2000)).toBe(true);
    expect(m.getBoundStreamInstances(session)).toEqual(["i1"]);
    expect(m.getStreamAccessGrantUuid(session, "i1")).toBe("grant-1");
    expect(m.getNextStreamLeaseExpiresAt(session)).toBe(5000);
    expect(m.getStreamAccessGrantUuid(undefined, "i1")).toBeUndefined();
    expect(m.getNextStreamLeaseExpiresAt(undefined)).toBeUndefined();
    expect(m.removeExpiredStreamLeases(undefined, 2000)).toEqual([]);
    expect(m.removeExpiredStreamLeases(session, 6000)).toEqual(["i1"]);
    expect(m.unbindStreamLease(session, "missing")).toBe(false);
    m.bindStreamLease(session, "i2", 9000, 1000);
    expect(m.getBoundStreamInstances(session)).toContain("i2");
    m.bindStreamLease(session, "i2", 9000, 1000, "grant-2");
    expect(m.getStreamAccessGrantUuid(session, "i2")).toBe("grant-2");
  });
});

describe("覆盖率补充：format bounded log", () => {
  const m = api<{ formatBoundedLogData(value: unknown, options: { maxChars: number; maxBytes: number }): string }>(
    "platform/format-bounded-log"
  );

  it("各种输入与上限", () => {
    expect(m.formatBoundedLogData(["hello"], { maxChars: 1000, maxBytes: 1000 })).toContain("hello");
    const big = m.formatBoundedLogData(["x".repeat(5000)], { maxChars: 200, maxBytes: 1000 });
    expect(big.length).toBeLessThanOrEqual(1000);
    expect(m.formatBoundedLogData([{ a: 1, b: "x" }], { maxChars: 1000, maxBytes: 1000 })).toContain("a");
    const cyclic: Record<string, unknown> = { a: 1 };
    cyclic.self = cyclic;
    expect(m.formatBoundedLogData([cyclic], { maxChars: 1000, maxBytes: 1000 })).toContain("[Circular]");
    expect(m.formatBoundedLogData([new Error("boom")], { maxChars: 1000, maxBytes: 1000 })).toContain("boom");
    expect(m.formatBoundedLogData("not-array", { maxChars: 1000, maxBytes: 1000 })).toBe("");
    expect(
      m.formatBoundedLogData(
        Array.from({ length: 20 }, (_, i) => i),
        { maxChars: 1000, maxBytes: 1000 }
      )
    ).toContain("more arguments");
    expect(m.formatBoundedLogData([undefined, null, true, 42, 1n], { maxChars: 1000, maxBytes: 1000 })).toBeTruthy();
  });
});

interface SocketSession {
  uuid?: string | null;
  event?: string | null;
  socket: {
    id?: string;
    emit(event: string, packet: unknown): void;
    handshake?: { address?: string };
    nsp?: { name?: string };
    request?: { headers?: Record<string, unknown> };
  };
}

interface PacketModule {
  Packet: new (
    uuid?: string | null,
    status?: number,
    event?: string | null,
    data?: unknown,
    code?: string
  ) => {
    uuid: string | null;
    status: number;
    event: string | null;
    data: unknown;
    code?: string;
  };
  parse(input: unknown): { status: number; event: string | null; data: unknown; code?: string };
  stringify(value: unknown): string;
  msg(session: SocketSession, event: string, data: unknown): void;
  response(session: SocketSession, data: unknown): void;
  responseError(session: SocketSession, err: unknown, options?: { disablePrint?: boolean }): void;
  error(session: SocketSession, event: string, err: unknown, options?: { disablePrint?: boolean }): void;
  addGlobalSocket(socket: { id: string; emit(event: string, packet: unknown): void }): void;
  delGlobalSocket(socket: { id: string; emit(event: string, packet: unknown): void }): void;
  socketObjects(): Map<string, { id: string; emit(event: string, packet: unknown): void }>;
  broadcast(event: string, data: unknown): void;
}

describe("覆盖率补充：socket packet response", () => {
  const m = api<PacketModule>("shared/socket-packet-response");

  it("Packet / parse / stringify", () => {
    const p = new m.Packet("u1", 200, "ev", { a: 1 });
    expect(p.uuid).toBe("u1");
    expect(p.code).toBeUndefined();
    const p2 = new m.Packet("u2", 500, "ev", "err", "UPLOAD_LEASE_EXPIRED");
    expect(p2.code).toBe("UPLOAD_LEASE_EXPIRED");
    expect(m.parse({ uuid: "u", status: 201, event: "e", data: 1 }).status).toBe(201);
    expect(m.parse({}).status).toBe(200);
    expect(m.parse({ uuid: "u", status: 500, event: "e", data: "x", code: "PROXY_INVALID" }).code).toBe(
      "PROXY_INVALID"
    );
    expect(m.parse(JSON.stringify({ status: 500, event: "e", data: 2 })).status).toBe(500);
    expect(m.parse(JSON.stringify({ status: 500, event: "e", data: "x", code: "SOCKET_ERR" })).code).toBe("SOCKET_ERR");
    expect(m.stringify({ a: 1 })).toBe('{"a":1}');
  });

  it("msg / response / error / broadcast", () => {
    const events: Array<{ name: string; packet: unknown }> = [];
    const socket = { id: "s1", emit: (name: string, packet: unknown): void => void events.push({ name, packet }) };
    const session: SocketSession = { uuid: "i1", event: "file/list", socket };
    m.msg(session, "file/list", { ok: 1 });
    m.response(session, { ok: 2 });
    m.responseError(session, new Error("boom"), { disablePrint: true });
    m.error(session, "file/list", "bad", { disablePrint: true });
    expect(events.length).toBeGreaterThanOrEqual(4);
    const appError = api<{ AppError: new (code: string, message: string) => Error }>("shared/app-error");
    m.responseError(session, new appError.AppError("UPLOAD_LEASE_EXPIRED", "lease expired"), {
      disablePrint: true,
    });
    const errorPacket = events[events.length - 1]!.packet as { code?: string };
    expect(errorPacket.code).toBe("UPLOAD_LEASE_EXPIRED");
    m.error(session, "file/list", new appError.AppError("PROXY_INVALID", "invalid proxy"), {
      disablePrint: true,
    });
    expect((events[events.length - 1]!.packet as { code?: string }).code).toBe("PROXY_INVALID");
    const globals = m.socketObjects();
    m.addGlobalSocket(socket);
    expect(globals.has("s1")).toBe(true);
    m.broadcast("file/list", { b: 1 });
    m.delGlobalSocket(socket);
    expect(globals.has("s1")).toBe(false);
  });
});

interface UploadBytesModule {
  resolveUploadWriterLeaseExpiresAt(
    value: { missionExpiresAt?: unknown; accessLeaseExpiresAt?: unknown; instanceEndAt?: unknown },
    now?: number
  ): number;
  assertValidUploadSize(value: unknown): number;
  assertValidUploadChunk(size: unknown, offset: unknown, length: unknown): { offset: number; length: number };
  assertUploadResumeAuthorized(
    value: { instanceUuid?: unknown; resumeToken?: unknown },
    instanceUuid: string,
    resumeToken: unknown
  ): void;
}

describe("覆盖率补充：upload bytes guards", () => {
  const m = api<UploadBytesModule>("files/upload/max-upload-bytes");

  it("lease / size / chunk / resume 分支", () => {
    expect(
      m.resolveUploadWriterLeaseExpiresAt(
        { missionExpiresAt: 5000, accessLeaseExpiresAt: 4000, instanceEndAt: 6000 },
        1000
      )
    ).toBe(4000);
    expect(m.resolveUploadWriterLeaseExpiresAt({ missionExpiresAt: 5000, accessLeaseExpiresAt: 4000 }, 1000)).toBe(
      4000
    );
    expect(() =>
      m.resolveUploadWriterLeaseExpiresAt({ missionExpiresAt: 500, accessLeaseExpiresAt: 4000 }, 1000)
    ).toThrow();
    expect(() =>
      m.resolveUploadWriterLeaseExpiresAt({ missionExpiresAt: 5000, accessLeaseExpiresAt: 500 }, 1000)
    ).toThrow();
    expect(() =>
      m.resolveUploadWriterLeaseExpiresAt(
        { missionExpiresAt: 5000, accessLeaseExpiresAt: 4000, instanceEndAt: 500 },
        1000
      )
    ).toThrow();
    expect(m.assertValidUploadSize(1024)).toBe(1024);
    expect(m.assertValidUploadSize(0)).toBe(0);
    expect(() => m.assertValidUploadSize(-1)).toThrow();
    expect(m.assertValidUploadChunk(1024, 0, 1024)).toEqual({ offset: 0, length: 1024 });
    expect(() => m.assertValidUploadChunk(1024, -1, 10)).toThrow();
    expect(() => m.assertValidUploadChunk(1024, 1000, 100)).toThrow();
    expect(() => m.assertUploadResumeAuthorized({ instanceUuid: "a", resumeToken: "t" }, "b", "t")).toThrow();
    expect(() => m.assertUploadResumeAuthorized({ instanceUuid: "a", resumeToken: "t" }, "a", "x")).toThrow();
    expect(() => m.assertUploadResumeAuthorized({ instanceUuid: "a", resumeToken: "t" }, "a", "")).toThrow();
    expect(() => m.assertUploadResumeAuthorized({ instanceUuid: "a", resumeToken: "tok" }, "a", "tok")).not.toThrow();
  });
});

interface MissionPassportModule {
  MissionPassport: new (
    now?: () => number,
    maxMissions?: number
  ) => {
    registerMission(
      password: string,
      mission: {
        name: string;
        end: number;
        count?: number;
        isDeleted?: boolean;
        parameter?: { instanceUuid?: unknown; accessGrantUuid?: unknown };
      }
    ): void;
    getMission(password: string, name: string): { name: string } | null;
    peekMission(password: string, name: string): { name: string } | null;
    consumeMission(password: string, name: string): { name: string } | null;
    takeMission(password: string, name: string): { name: string } | null;
    deleteMission(password: string): boolean;
    removeExpired(): number;
    revokeGrantBoundMissions(name: string, grant: { instanceUuid?: unknown; accessGrantUuid?: unknown }): number;
    revokeDownloadMissions(grant: { instanceUuid?: unknown; accessGrantUuid?: unknown }): number;
    revokeUploadMissions(grant: { instanceUuid?: unknown; accessGrantUuid?: unknown }): number;
    revokeAccessGrantMissions(accessGrantUuid: unknown): { stream: number; download: number; upload: number };
  };
}

describe("覆盖率补充：mission passport", () => {
  const m = api<MissionPassportModule>("security/max-active-missions");
  let now = 1000;
  const clock = (): number => now;

  it("register / get / peek / consume / take / delete 分支", () => {
    now = 1000;
    const passport = new m.MissionPassport(clock, 3);
    passport.registerMission("p1", { name: "download", end: 5000 });
    expect(passport.getMission("p1", "download")).not.toBeNull();
    expect(passport.getMission("p1", "other")).toBeNull();
    expect(passport.getMission("missing", "download")).toBeNull();
    passport.registerMission("p2", { name: "download", end: 5000, count: 2 });
    expect(passport.consumeMission("p2", "download")).not.toBeNull();
    expect(passport.consumeMission("p2", "download")).not.toBeNull();
    expect(passport.consumeMission("p2", "download")).toBeNull();
    passport.registerMission("p3", { name: "download", end: 5000 });
    expect(passport.peekMission("p3", "download")).not.toBeNull();
    expect(passport.takeMission("p3", "download")).not.toBeNull();
    expect(passport.takeMission("p3", "download")).toBeNull();
    expect(passport.deleteMission("p1")).toBe(true);
    expect(passport.deleteMission("p1")).toBe(false);

    expect(() => passport.registerMission("p4", { name: "x", end: 5000, count: 0 })).toThrow("DMN-10");
    passport.registerMission("pdel", { name: "x", end: 5000, isDeleted: true });
    expect(passport.getMission("pdel", "x")).toBeNull();
    passport.registerMission("p5", { name: "x", end: 5000 });
    expect(() => passport.registerMission("p5", { name: "x", end: 5000 })).toThrow("Duplicate");
    passport.registerMission("p6", { name: "x", end: 5000 });
    passport.registerMission("p7", { name: "x", end: 5000 });
    expect(() => passport.registerMission("p8", { name: "x", end: 5000 })).toThrow("Too many");
    now = 9999;
    expect(passport.getMission("p6", "x")).toBeNull();
    expect(passport.removeExpired()).toBeGreaterThan(0);
    now = 1000;
  });

  it("revoke 分支", () => {
    now = 1000;
    const passport = new m.MissionPassport(clock, 10);
    passport.registerMission("d1", {
      name: "download",
      end: 5000,
      parameter: { instanceUuid: "i1", accessGrantUuid: "g1" },
    });
    passport.registerMission("d2", {
      name: "upload",
      end: 5000,
      parameter: { instanceUuid: "i1", accessGrantUuid: "g1" },
    });
    passport.registerMission("s1", {
      name: "stream_channel",
      end: 5000,
      parameter: { instanceUuid: "i1", accessGrantUuid: "g1" },
    });
    expect(() => passport.revokeGrantBoundMissions("download", {})).toThrow("incomplete");
    expect(passport.revokeGrantBoundMissions("download", { instanceUuid: "i1", accessGrantUuid: "g1" })).toBe(1);
    expect(passport.revokeUploadMissions({ instanceUuid: "i1", accessGrantUuid: "g1" })).toBe(1);
    expect(passport.revokeDownloadMissions({ instanceUuid: "i2", accessGrantUuid: "g2" })).toBe(0);
    expect(() => passport.revokeAccessGrantMissions("")).toThrow("incomplete");
    passport.registerMission("d3", { name: "download", end: 5000, parameter: { accessGrantUuid: "g9" } });
    expect(passport.revokeAccessGrantMissions("g1")).toEqual({ stream: 1, download: 0, upload: 0 });
    expect(passport.revokeAccessGrantMissions("g9")).toEqual({ stream: 0, download: 1, upload: 0 });
  });
});
