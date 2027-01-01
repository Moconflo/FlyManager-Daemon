/**
 * 覆盖率补充：proxy-validator 的真实 TLS 成功路径（默认单测也带测试 CA）。
 * vitest.config.mjs 将 NODE_EXTRA_CA_CERTS 指向 fixtures/proxy-ca.pem；本文件用
 * fixtures 的服务器证书启动本地 TLS 目标，复用 E2E 的 SOCKS/HTTP/HTTPS 代理 helper。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as tls from "node:tls";
import {
  startHttpConnectProxy,
  startHttpsConnectProxy,
  startSocks4Proxy,
  startSocks5Proxy,
  type CloseableServer,
} from "./e2e/helpers.js";

const requireCjs = (await import("node:module")).createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
const validator = req("proxies/proxy-validator") as {
  validate(request: {
    server: string;
    protocol: "http" | "https" | "socks4" | "socks5";
    username: string;
    password: string;
    testUrl: string;
    timeoutMs: number;
  }): Promise<{ ok: boolean; reason?: string; code?: string }>;
};

const fixtures = path.join(process.cwd(), "src/tests/e2e/fixtures");
let target: tls.Server;
let targetPort = 0;
let targetNon2xx: tls.Server;
let targetNon2xxPort = 0;

function listenTls(handler: (socket: tls.TLSSocket) => void): Promise<tls.Server> {
  return new Promise((resolve, reject) => {
    const server = tls.createServer(
      {
        key: fs.readFileSync(path.join(fixtures, "proxy-server.key")),
        cert: fs.readFileSync(path.join(fixtures, "proxy-server.crt")),
      },
      handler
    );
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

beforeAll(async () => {
  target = await listenTls((socket) => {
    socket.once("data", () => {
      socket.end("HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    });
  });
  targetPort = (target.address() as { port: number }).port;
  targetNon2xx = await listenTls((socket) => {
    socket.once("data", () => {
      socket.end("HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    });
  });
  targetNon2xxPort = (targetNon2xx.address() as { port: number }).port;
});

afterAll(async () => {
  await new Promise<void>((resolve) => target.close(() => resolve()));
  await new Promise<void>((resolve) => targetNon2xx.close(() => resolve()));
});

describe("覆盖率补充：proxy-validator 真实 TLS 成功路径", () => {
  let httpsProxy: CloseableServer;
  let httpProxy: CloseableServer;
  let socks5Proxy: CloseableServer;
  let socks4Proxy: CloseableServer;

  beforeAll(async () => {
    httpsProxy = await startHttpsConnectProxy();
    httpProxy = await startHttpConnectProxy();
    socks5Proxy = await startSocks5Proxy();
    socks4Proxy = await startSocks4Proxy();
  });
  afterAll(async () => {
    await Promise.all([httpsProxy.close(), httpProxy.close(), socks5Proxy.close(), socks4Proxy.close()]);
  });

  const targetUrl = (): string => "https://127.0.0.1:" + targetPort + "/health";
  const badUrl = (): string => "https://127.0.0.1:" + targetNon2xxPort + "/health";

  it("HTTPS 代理：TLS→CONNECT→TLS 目标 2xx 成功", async () => {
    const result = await validator.validate({
      server: "127.0.0.1:" + httpsProxy.port,
      protocol: "https",
      username: "",
      password: "",
      testUrl: targetUrl(),
      timeoutMs: 10000,
    });
    expect(result).toEqual({ ok: true });
  });

  it("HTTP 代理：CONNECT→TLS 目标 2xx 成功", async () => {
    const result = await validator.validate({
      server: "127.0.0.1:" + httpProxy.port,
      protocol: "http",
      username: "",
      password: "",
      testUrl: targetUrl(),
      timeoutMs: 5000,
    });
    expect(result).toEqual({ ok: true });
  });

  it("SOCKS5 代理：握手→CONNECT→TLS 目标 2xx 成功", async () => {
    const result = await validator.validate({
      server: "127.0.0.1:" + socks5Proxy.port,
      protocol: "socks5",
      username: "",
      password: "",
      testUrl: targetUrl(),
      timeoutMs: 5000,
    });
    expect(result).toEqual({ ok: true });
  });

  it("SOCKS4 代理：握手→CONNECT→TLS 目标 2xx 成功", async () => {
    const result = await validator.validate({
      server: "127.0.0.1:" + socks4Proxy.port,
      protocol: "socks4",
      username: "",
      password: "",
      testUrl: targetUrl(),
      timeoutMs: 5000,
    });
    expect(result).toEqual({ ok: true });
  });

  it("HTTPS 代理到非 2xx 目标返回失败（已通过 TLS 但状态码不合规）", async () => {
    const result = await validator.validate({
      server: "127.0.0.1:" + httpsProxy.port,
      protocol: "https",
      username: "",
      password: "",
      testUrl: badUrl(),
      timeoutMs: 5000,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("非 2xx 状态");
  });
});
