/**
 * 覆盖率补充测试：上传入口、流监听注册表、下载会话/票据、输出缓冲、Linux 运行用户。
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

interface UploadContext {
  url: string;
  origin: string;
  method?: string;
  request?: { headers?: Record<string, string | string[] | undefined> };
}

describe("覆盖率补充：is-upload-request", () => {
  const m = api<{
    isUploadRequest(ctx: UploadContext): boolean;
    uploadFileCheckMiddleware(ctx: UploadContext, next: () => Promise<unknown>): Promise<unknown>;
  }>("server/files-api/is-upload-request");

  it("isUploadRequest / middleware 分支", async () => {
    expect(m.isUploadRequest({ url: "/x", origin: "http://localhost" })).toBe(false);
    expect(m.isUploadRequest({ url: "/x", origin: "http://localhost", request: { headers: {} } })).toBe(false);
    expect(
      m.isUploadRequest({
        url: "/x",
        origin: "http://localhost",
        request: { headers: { "content-type": "multipart/form-data" } },
      })
    ).toBe(true);
    expect(
      m.isUploadRequest({
        url: "/x",
        origin: "http://localhost",
        request: { headers: { "content-type": ["text/plain", "multipart/mixed"] } },
      })
    ).toBe(true);
    await expect(
      m.uploadFileCheckMiddleware({ url: "/x", origin: "http://localhost" }, async () => "ok")
    ).resolves.toBe("ok");
    await expect(
      m.uploadFileCheckMiddleware(
        {
          url: "/upload/path",
          origin: "http://localhost",
          request: { headers: { "content-type": "multipart/form-data" } },
        },
        async () => "never"
      )
    ).rejects.toThrow();
  });
});

interface FakeSocket {
  id: string;
  connected: boolean;
  emit(event: string, data: unknown): void;
}

interface ListenerRegistry {
  requestForward(socket: FakeSocket, instanceUuid: string): void;
  cannelForward(socket: FakeSocket, instanceUuid: string): boolean;
  cancelAllForwards(socket: FakeSocket): void;
  forward(instanceUuid: string, data: unknown): void;
  forwardViaCallback(instanceUuid: string, callback: (socket: FakeSocket) => void): void;
  hasListenInstance(instanceUuid: string): boolean;
  resolveSockets(instanceUuid: string): FakeSocket[];
  connectedSockets(instanceUuid: string): FakeSocket[];
  pruneDisconnected(instanceUuid: string): void;
}

describe("覆盖率补充：stream listener registry", () => {
  const mod = api<{
    default: new () => ListenerRegistry;
    MAX_STREAM_LISTENERS_PER_INSTANCE: number;
    MAX_STREAM_LISTENER_INSTANCES: number;
  }>("instances/output/max-stream-listener");

  it("requestForward / cancel / forward 分支", () => {
    const reg = new mod.default();
    const make = (id: string, connected = true): FakeSocket => ({
      id,
      connected,
      emit: (): void => undefined,
    });
    const a = make("a");
    const b = make("b");
    reg.requestForward(a, "i1");
    expect(reg.hasListenInstance("i1")).toBe(true);
    expect(() => reg.requestForward(a, "i1")).toThrow("already exists");
    expect(reg.cannelForward(a, "i1")).toBe(true);
    expect(reg.cannelForward(a, "i1")).toBe(false);
    expect(reg.cannelForward(make("x"), "missing")).toBe(false);
    reg.requestForward(a, "i1");
    reg.requestForward(b, "i2");
    reg.cancelAllForwards(a);
    expect(reg.hasListenInstance("i1")).toBe(false);
    reg.requestForward(b, "i1");
    let count = 0;
    reg.forward("i1", { data: 1 });
    reg.forwardViaCallback("i1", () => (count += 1));
    expect(count).toBe(1);
    b.connected = false;
    reg.pruneDisconnected("i1");
    expect(reg.connectedSockets("i1").length).toBe(0);
    expect(reg.pruneDisconnected("i1")).toBeUndefined();
    const s1 = reg.resolveSockets("i3");
    expect(reg.resolveSockets("i3")).toBe(s1);
    const reg2 = new mod.default();
    for (let i = 0; i < mod.MAX_STREAM_LISTENER_INSTANCES; i += 1) {
      reg2.resolveSockets("bulk-" + i);
    }
    expect(() => reg2.resolveSockets("overflow")).toThrow();
  });
});

interface FakeStream {
  destroyed: boolean;
  destroy(): void;
  off(event: string, listener: () => void): unknown;
  once(event: string, listener: () => void): unknown;
}

function makeStream(): FakeStream {
  return {
    destroyed: false,
    destroy(): void {
      this.destroyed = true;
    },
    off: (): unknown => undefined,
    once: (): unknown => undefined,
  };
}

interface DownloadSessionManager {
  begin(value: { instanceUuid?: unknown; accessGrantUuid?: unknown }): {
    sessionId: string;
    instanceUuid: string;
    accessGrantUuid: string;
  };
  attach(
    value: { sessionId: string; instanceUuid?: string; accessGrantUuid?: string },
    source: FakeStream,
    output: FakeStream
  ): () => void;
  cancel(value: { sessionId: string }): boolean;
  revoke(value: { instanceUuid?: unknown; accessGrantUuid?: unknown }): number;
  revokeByAccessGrantUuid(value: unknown): number;
  count(filter?: { instanceUuid?: string; accessGrantUuid?: string }): number;
}

describe("覆盖率补充：download session manager", () => {
  const mod = api<{ DownloadSessionManager: new () => DownloadSessionManager }>(
    "files/download/download-session-manager"
  );

  it("begin / attach / cancel / revoke / count 分支", () => {
    const mgr = new mod.DownloadSessionManager();
    expect(() => mgr.begin({})).toThrow("incomplete");
    const s1 = mgr.begin({ instanceUuid: "i1", accessGrantUuid: "g1" });
    const s2 = mgr.begin({ instanceUuid: "i1", accessGrantUuid: "g2" });
    expect(mgr.count()).toBe(2);
    expect(mgr.count({ instanceUuid: "i1" })).toBe(2);
    expect(mgr.count({ instanceUuid: "i2" })).toBe(0);
    const src = makeStream();
    const out = makeStream();
    const cleanup = mgr.attach({ sessionId: s1.sessionId, instanceUuid: "i1", accessGrantUuid: "g1" }, src, out);
    expect(typeof cleanup).toBe("function");
    const src2 = makeStream();
    const out2 = makeStream();
    mgr.attach({ sessionId: s2.sessionId, instanceUuid: "i1", accessGrantUuid: "g2" }, src2, out2);
    expect(mgr.cancel({ sessionId: "missing" })).toBe(false);
    expect(mgr.cancel({ sessionId: s2.sessionId })).toBe(true);
    expect(out2.destroyed).toBe(true);
    expect(mgr.revoke({ instanceUuid: "i1", accessGrantUuid: "g1" })).toBe(1);
    expect(() => mgr.revokeByAccessGrantUuid("")).toThrow("incomplete");
    const s3 = mgr.begin({ instanceUuid: "i3", accessGrantUuid: "g3" });
    expect(mgr.revokeByAccessGrantUuid("g3")).toBe(1);
    expect(mgr.cancel(s3)).toBe(false);
  });
});

interface DownloadTicketMonitor {
  register(value: { password?: unknown; instanceUuid?: unknown; maxAttempts?: unknown; expiresAt?: unknown }): boolean;
  markAccepted(password: unknown): boolean;
  markRejected(password: unknown): boolean;
  markFailed(password: unknown): boolean;
  getStatus(value: { password?: unknown; instanceUuid?: unknown }): { state: string };
  getActiveTicket(value: unknown): { state: string; acceptedAttempts: number } | undefined;
  removeExpired(): number;
}

describe("覆盖率补充：download ticket monitor", () => {
  const mod = api<{
    DownloadTicketMonitor: new (now?: () => number, maxTickets?: number, retentionMs?: number) => DownloadTicketMonitor;
  }>("files/download/download-ticket-monitor");

  it("register / mark* / status / expire 分支", () => {
    let now = 1000;
    const monitor = new mod.DownloadTicketMonitor(() => now, 2, 10000);
    expect(monitor.register({})).toBe(false);
    expect(monitor.register({ password: "p", instanceUuid: "i", maxAttempts: 0, expiresAt: 5000 })).toBe(false);
    expect(monitor.register({ password: "p", instanceUuid: "i", expiresAt: 500 })).toBe(false);
    expect(monitor.register({ password: "p", instanceUuid: "i", expiresAt: 5000 })).toBe(true);
    expect(monitor.register({ password: "p", instanceUuid: "i", maxAttempts: 3, expiresAt: 5000 })).toBe(true);
    expect(monitor.register({ password: "q", instanceUuid: "i", expiresAt: 5000 })).toBe(true);
    expect(monitor.register({ password: "r", instanceUuid: "i", expiresAt: 5000 })).toBe(false);
    expect(monitor.markAccepted("p")).toBe(true);
    expect(monitor.markRejected("p")).toBe(true);
    expect(monitor.markRejected("p")).toBe(true);
    expect(monitor.getStatus({ password: "p", instanceUuid: "i" }).state).toBe("started");
    expect(monitor.getStatus({ password: "p", instanceUuid: "other" }).state).toBe("unavailable");
    expect(monitor.markFailed("p")).toBe(true);
    expect(monitor.markFailed("p")).toBe(true);
    expect(monitor.markRejected("p")).toBe(false);
    expect(monitor.markAccepted("missing")).toBe(false);
    expect(monitor.markRejected("missing")).toBe(false);
    expect(monitor.markFailed("missing")).toBe(false);
    const ticket = monitor.getActiveTicket("q");
    expect(ticket).toBeDefined();
    now = 20000;
    expect(monitor.getActiveTicket("q")).toBeUndefined();
    expect(monitor.getStatus({ password: "q", instanceUuid: "i" }).state).toBe("unavailable");
    expect(monitor.removeExpired()).toBeGreaterThanOrEqual(1);
    expect(monitor.register({ password: "z", instanceUuid: "i", expiresAt: 90000 })).toBe(true);
  });
});

interface OutputBuffer {
  append(uuid: string, content: string): void;
  setPending(uuid: string, content: string): void;
  discard(uuid: string): void;
  trimOverflow(): void;
  flush(): Promise<void>;
  pending: Map<string, string>;
  pendingChars: number;
}

describe("覆盖率补充：output log buffer", () => {
  const mod = api<{ InstanceOutputLogBuffer: new () => OutputBuffer; MAX_BUFFER_CHARS: number }>(
    "server/output-log-buffer"
  );

  it("append / setPending / discard / flush 分支", async () => {
    const buf = new mod.InstanceOutputLogBuffer();
    buf.append("", "x");
    buf.append("u1", "");
    buf.append("u1", "hello");
    expect(buf.pending.get("u1")).toBe("hello");
    buf.setPending("u1", "");
    expect(buf.pending.has("u1")).toBe(false);
    buf.append("u2", "x".repeat(5000));
    expect(buf.pending.get("u2")).toBeTruthy();
    buf.setPending("u3", "abc");
    buf.discard("u3");
    expect(buf.pending.has("u3")).toBe(false);
    buf.discard("missing");
    await buf.flush();
  });
});

describe("覆盖率补充：get-linux-system", () => {
  const m = api<{
    getRunAsUserParams(value: { config: { runAs?: string } }): Promise<{ isEnableRunAs: boolean; runAsName?: string }>;
    getLinuxSystemId(runAsName: string): Promise<{ uid: number; gid: number }>;
  }>("shared/get-linux-system");

  it("禁用分支与非法用户分支", async () => {
    await expect(m.getRunAsUserParams({ config: {} })).resolves.toMatchObject({ isEnableRunAs: false });
    await expect(m.getRunAsUserParams({ config: { runAs: "   " } })).resolves.toMatchObject({ isEnableRunAs: false });
    await expect(m.getLinuxSystemId("no-such-user-flymanager-xyz")).rejects.toThrow();
  });
});
