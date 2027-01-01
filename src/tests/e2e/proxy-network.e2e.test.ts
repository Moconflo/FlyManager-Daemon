/**
 * 真实网络 E2E：本地 SOCKS4 / SOCKS5 / HTTP / HTTPS CONNECT 代理（真实 socket），TLS/HTTPS 目标，真实 DNS 边界。
 * 目标 URL 默认 https://example.com/（需要外网）；可用 FLYMANAGER_E2E_HTTPS_TARGET 覆盖。
 * HTTPS 代理的测试证书由 fixtures/proxy-ca.pem 签发，运行前需设置 NODE_EXTRA_CA_CERTS 指向该 CA。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  api,
  startHttpConnectProxy,
  startHttpsConnectProxy,
  startSocks4Proxy,
  startSocks5Proxy,
  type CloseableServer,
} from "./helpers.js";

interface ValidationRequest {
  server: string;
  protocol: "http" | "https" | "socks4" | "socks5";
  username: string;
  password: string;
  testUrl: string;
  timeoutMs: number;
}
interface ValidationResult {
  ok: boolean;
  reason?: string;
  code?: string;
}
const validator = api<{ validate(request: ValidationRequest): Promise<ValidationResult> }>("proxies/proxy-validator");
const urlDns = api<{
  assertSafeRemoteUrl(url: string): Promise<URL>;
  isUnsafeUrlError(error: unknown): boolean;
  isPublicIpAddress(address: string): boolean;
}>("security/url-dns");
const target = process.env.FLYMANAGER_E2E_HTTPS_TARGET || "https://example.com/";

describe("E2E: 真实代理与网络边界", () => {
  let socks: CloseableServer;
  let socksAuth: CloseableServer;
  let socksSilent: CloseableServer;
  let socksReject: CloseableServer;
  let socks4: CloseableServer;
  let socks4Reject: CloseableServer;
  let socks4Silent: CloseableServer;
  let httpProxy: CloseableServer;
  let httpReject: CloseableServer;
  let httpSilent: CloseableServer;
  let httpsProxy: CloseableServer;
  let httpsReject: CloseableServer;
  let httpsSilent: CloseableServer;

  beforeAll(async () => {
    socks = await startSocks5Proxy();
    socksAuth = await startSocks5Proxy({ username: "e2e", password: "secret" });
    socksSilent = await startSocks5Proxy({ silent: true });
    socksReject = await startSocks5Proxy({ rejectConnect: true });
    socks4 = await startSocks4Proxy();
    socks4Reject = await startSocks4Proxy({ rejectConnect: true });
    socks4Silent = await startSocks4Proxy({ silent: true });
    httpProxy = await startHttpConnectProxy();
    httpReject = await startHttpConnectProxy({ reject: true });
    httpSilent = await startHttpConnectProxy({ silent: true });
    httpsProxy = await startHttpsConnectProxy();
    httpsReject = await startHttpsConnectProxy({ reject: true });
    httpsSilent = await startHttpsConnectProxy({ silent: true });
  });

  afterAll(async () => {
    await Promise.all(
      [
        socks,
        socksAuth,
        socksSilent,
        socksReject,
        socks4,
        socks4Reject,
        socks4Silent,
        httpProxy,
        httpReject,
        httpSilent,
        httpsProxy,
        httpsReject,
        httpsSilent,
      ].map((server) => server.close())
    );
  });

  it("SOCKS5 无认证：真实 TCP + SOCKS5 握手 + TLS/HTTPS 探测成功", async () => {
    const result = await validator.validate({
      server: `127.0.0.1:${socks.port}`,
      protocol: "socks5",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 10000,
    });
    expect(result).toMatchObject({ ok: true });
  });

  it("SOCKS5 认证：正确凭据成功；错误凭据返回 PROXY_SOCKS5_AUTH_FAILED", async () => {
    const good = await validator.validate({
      server: `127.0.0.1:${socksAuth.port}`,
      protocol: "socks5",
      username: "e2e",
      password: "secret",
      testUrl: target,
      timeoutMs: 10000,
    });
    expect(good).toMatchObject({ ok: true });
    const bad = await validator.validate({
      server: `127.0.0.1:${socksAuth.port}`,
      protocol: "socks5",
      username: "e2e",
      password: "wrong",
      testUrl: target,
      timeoutMs: 3000,
    });
    expect(bad.ok).toBe(false);
    expect(bad.code).toBe("PROXY_SOCKS5_AUTH_FAILED");
  });

  it("SOCKS5 无响应代理超时返回 PROXY_SOCKS5_RESPONSE_TIMEOUT；CONNECT 被拒返回 PROXY_SOCKS5_CONNECT_FAILED", async () => {
    const silent = await validator.validate({
      server: `127.0.0.1:${socksSilent.port}`,
      protocol: "socks5",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 300,
    });
    expect(silent.ok).toBe(false);
    expect(silent.code).toBe("PROXY_SOCKS5_RESPONSE_TIMEOUT");
    const rejected = await validator.validate({
      server: `127.0.0.1:${socksReject.port}`,
      protocol: "socks5",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 3000,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.code).toBe("PROXY_SOCKS5_CONNECT_FAILED");
  });

  it("SOCKS4/4a 无认证：真实握手 + TLS 探测成功；拒绝/无响应返回稳定错误码", async () => {
    const ok = await validator.validate({
      server: `127.0.0.1:${socks4.port}`,
      protocol: "socks4",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 5000,
    });
    expect(ok.ok).toBe(true);

    const rejected = await validator.validate({
      server: `127.0.0.1:${socks4Reject.port}`,
      protocol: "socks4",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 5000,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.code).toBe("PROXY_SOCKS4_CONNECT_FAILED");

    const silent = await validator.validate({
      server: `127.0.0.1:${socks4Silent.port}`,
      protocol: "socks4",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 250,
    });
    expect(silent.ok).toBe(false);
    expect(silent.code).toBe("PROXY_SOCKS4_RESPONSE_TIMEOUT");
  });

  it("HTTP 代理：真实 CONNECT + TLS 探测成功；407 返回 PROXY_HTTP_CONNECT_FAILED；无响应超时", async () => {
    const good = await validator.validate({
      server: `127.0.0.1:${httpProxy.port}`,
      protocol: "http",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 10000,
    });
    expect(good).toMatchObject({ ok: true });
    const rejected = await validator.validate({
      server: `127.0.0.1:${httpReject.port}`,
      protocol: "http",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 3000,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.code).toBe("PROXY_HTTP_CONNECT_FAILED");
    const silent = await validator.validate({
      server: `127.0.0.1:${httpSilent.port}`,
      protocol: "http",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 300,
    });
    expect(silent.ok).toBe(false);
    expect(silent.code).toBe("PROXY_HTTP_RESPONSE_TIMEOUT");
  });

  it("HTTPS 代理：TLS 连接代理 + CONNECT + TLS 探测成功；407 返回 PROXY_HTTP_CONNECT_FAILED；无响应超时", async () => {
    const good = await validator.validate({
      server: `127.0.0.1:${httpsProxy.port}`,
      protocol: "https",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 10000,
    });
    expect(good).toMatchObject({ ok: true });
    const rejected = await validator.validate({
      server: `127.0.0.1:${httpsReject.port}`,
      protocol: "https",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 3000,
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.code).toBe("PROXY_HTTP_CONNECT_FAILED");
    const silent = await validator.validate({
      server: `127.0.0.1:${httpsSilent.port}`,
      protocol: "https",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 300,
    });
    expect(silent.ok).toBe(false);
    expect(silent.code).toBe("PROXY_HTTP_RESPONSE_TIMEOUT");
  });

  it("非法端点与无监听端口返回失败；公网/私网/不存在域名 DNS 判定正确", async () => {
    const invalid = await validator.validate({
      server: "127.0.0.1:0",
      protocol: "socks5",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 500,
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.code).toBe("PROXY_INVALID_ENDPOINT");

    const temp = await startSocks5Proxy();
    const closedPort = temp.port;
    await temp.close();
    const closed = await validator.validate({
      server: `127.0.0.1:${closedPort}`,
      protocol: "socks5",
      username: "",
      password: "",
      testUrl: target,
      timeoutMs: 500,
    });
    expect(closed.ok).toBe(false);

    await expect(urlDns.assertSafeRemoteUrl("https://example.com/")).resolves.toBeInstanceOf(URL);
    expect(urlDns.isPublicIpAddress("127.0.0.1")).toBe(false);
    for (const unsafe of ["http://127.0.0.1/", "http://localhost/"]) {
      let caught: unknown;
      try {
        await urlDns.assertSafeRemoteUrl(unsafe);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(Error);
      expect(urlDns.isUnsafeUrlError(caught)).toBe(true);
    }
    await expect(urlDns.assertSafeRemoteUrl("https://e2e-does-not-exist.invalid/")).rejects.toThrow();
  }, 30000);
});
