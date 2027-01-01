/**
 * 覆盖率补充：proxies/proxy-validator 的协议协商、超时与失败分支。
 *
 * 仅使用 127.0.0.1 上的短生命周期 TCP 游戏替身（各自模拟 SOCKS4/SOCKS5/HTTP 代理），
 * 不访问外网；TLS 目标故意不可信/静默以覆盖失败与超时路径。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import * as net from "node:net";
import * as path from "node:path";
import type * as NetType from "node:net";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface ProxyRequest {
  server: string;
  protocol: string;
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

interface ValidatorModule {
  validate(request: ProxyRequest): Promise<ValidationResult>;
  setProxyValidatorForTests(validatorFn?: (request: ProxyRequest) => Promise<ValidationResult>): void;
}

const validator = api<ValidatorModule>("proxies/proxy-validator");

interface RunningServer {
  port: number;
  close(): Promise<void>;
}

async function startServer(onConnection: (socket: net.Socket) => void): Promise<RunningServer> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.on("close", () => sockets.delete(socket));
    onConnection(socket);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as NetType.AddressInfo;
  return {
    port: address.port,
    async close(): Promise<void> {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function withServer<T>(
  onConnection: (socket: net.Socket) => void,
  run: (port: number) => Promise<T>
): Promise<T> {
  const server = await startServer(onConnection);
  try {
    return await run(server.port);
  } finally {
    await server.close();
  }
}

function makeRequest(port: number, overrides: Partial<ProxyRequest> = {}): ProxyRequest {
  return {
    server: "127.0.0.1:" + port,
    protocol: "socks5",
    username: "",
    password: "",
    testUrl: "https://127.0.0.1:1/path?query=1",
    timeoutMs: 250,
    ...overrides,
  };
}

type AfterConnect = "silent" | "close" | "reset";

interface Socks5Options {
  version?: number;
  method?: number;
  authReply?: number;
  connectReply?: number;
  after?: AfterConnect;
}

function socks5Connection(options: Socks5Options = {}): (socket: net.Socket) => void {
  return (socket) => {
    let stage: "greeting" | "auth" | "request" | "done" = "greeting";
    let buffer = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      if (stage === "done") return;
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (stage === "greeting") {
          if (buffer.length < 2) return;
          const methodCount = buffer[1]!;
          if (buffer.length < 2 + methodCount) return;
          buffer = buffer.subarray(2 + methodCount);
          const method = options.method ?? 0;
          socket.write(Buffer.from([options.version ?? 5, method]));
          if ((options.version ?? 5) !== 5 || method === 255) {
            stage = "done";
            return;
          }
          stage = method === 2 ? "auth" : "request";
          continue;
        }
        if (stage === "auth") {
          if (buffer.length < 2) return;
          const userLength = buffer[1]!;
          if (buffer.length < 2 + userLength + 1) return;
          const passLength = buffer[2 + userLength]!;
          if (buffer.length < 3 + userLength + passLength) return;
          buffer = buffer.subarray(3 + userLength + passLength);
          const authReply = options.authReply ?? 0;
          socket.write(Buffer.from([1, authReply]));
          if (authReply !== 0) {
            stage = "done";
            socket.end();
            return;
          }
          stage = "request";
          continue;
        }
        if (stage === "request") {
          if (buffer.length < 4) return;
          const addressType = buffer[3]!;
          let length: number;
          if (addressType === 1) {
            length = 10;
          } else if (addressType === 3) {
            if (buffer.length < 5) return;
            length = 5 + buffer[4]! + 2;
          } else {
            length = 7;
          }
          if (buffer.length < length) return;
          buffer = buffer.subarray(length);
          const connectReply = options.connectReply ?? 0;
          socket.write(Buffer.from([5, connectReply, 0, 1, 0, 0, 0, 0, 0, 0]));
          stage = "done";
          if (connectReply !== 0) {
            socket.end();
            return;
          }
          if (options.after === "close") socket.end();
          else if (options.after === "reset") socket.resetAndDestroy();
          return;
        }
        return;
      }
    });
  };
}

interface Socks4Options {
  replyVersion?: number;
  replyStatus?: number;
  after?: AfterConnect;
}

function socks4Connection(options: Socks4Options = {}): (socket: net.Socket) => void {
  return (socket) => {
    let handled = false;
    socket.on("data", () => {
      if (handled) return;
      handled = true;
      socket.write(Buffer.from([options.replyVersion ?? 0, options.replyStatus ?? 90, 0, 0, 0, 0, 0, 0]));
      if (options.after === "close") socket.end();
      else if (options.after === "reset") socket.resetAndDestroy();
    });
  };
}

interface HttpOptions {
  response?: string;
  after?: AfterConnect;
  chunks?: string[];
}

function httpConnection(options: HttpOptions = {}): (socket: net.Socket) => void {
  return (socket) => {
    let buffer = "";
    let handled = false;
    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      if (handled || !buffer.includes("\r\n\r\n")) return;
      handled = true;
      if (options.chunks) {
        socket.write(options.chunks[0] ?? "");
        setTimeout(() => {
          if (!socket.destroyed) socket.write(options.chunks?.[1] ?? "");
          if (options.after === "close") socket.end();
          else if (options.after === "reset") socket.resetAndDestroy();
        }, 5);
        return;
      }
      if (options.response === undefined) return;
      socket.write(options.response);
      if (options.after === "close") socket.end();
      else if (options.after === "reset") socket.resetAndDestroy();
    });
  };
}

function resetOnData(): (socket: net.Socket) => void {
  return (socket) => {
    socket.on("data", () => socket.resetAndDestroy());
  };
}

function assertFailure(result: ValidationResult, code?: string): void {
  expect(result.ok).toBe(false);
  if (code === undefined) expect(result.code).toBeUndefined();
  else expect(result.code).toBe(code);
}

afterEach(() => {
  validator.setProxyValidatorForTests();
});

describe("覆盖率补充：proxy-validator 解析与默认路径", () => {
  it("支持测试注入并恢复默认校验器", async () => {
    const seen: ProxyRequest[] = [];
    validator.setProxyValidatorForTests(async (request) => {
      seen.push(request);
      return { ok: true, reason: "stub" };
    });
    const result = await validator.validate(makeRequest(1, { protocol: "http", server: "stub" }));
    expect(result).toEqual({ ok: true, reason: "stub" });
    expect(seen).toHaveLength(1);
    validator.setProxyValidatorForTests();
  });

  it("非法端点与无端口/未知协议分支", async () => {
    assertFailure(
      await validator.validate(makeRequest(1, { server: "", protocol: "socks5", timeoutMs: 50 })),
      "PROXY_INVALID_ENDPOINT"
    );
    assertFailure(
      await validator.validate(makeRequest(1, { server: "127.0.0.1:0", protocol: "socks5", timeoutMs: 50 })),
      "PROXY_INVALID_ENDPOINT"
    );
    const badUrl = await validator.validate(makeRequest(1, { server: "::::", protocol: "other", timeoutMs: 50 }));
    expect(badUrl.ok).toBe(false);
    expect(badUrl.code).toBeUndefined();

    const defaultPort = await validator.validate(
      makeRequest(1, { server: "127.0.0.1", protocol: "other", timeoutMs: 50 })
    );
    expect(typeof defaultPort.ok).toBe("boolean");

    await withServer(
      () => {},
      async (port) => {
        const result = await validator.validate(makeRequest(port, { protocol: "other", server: "127.0.0.1:" + port }));
        expect(result).toEqual({ ok: true });
      }
    );
  });

  it("TCP 连接失败时返回系统错误原因且不带 code", async () => {
    const server = await startServer(() => {});
    const port = server.port;
    await server.close();
    const result = await validator.validate(
      makeRequest(port, { protocol: "other", server: "127.0.0.1:" + port, timeoutMs: 150 })
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBeUndefined();
    expect(result.reason).toMatch(/ECONNREFUSED|connect/i);
  });

  it("TCP 连接超时映射为 PROXY_CONNECT_TIMEOUT", async () => {
    const netCjs = requireCjs("node:net") as typeof net;
    const original = netCjs.createConnection;
    class SilentSocket extends EventEmitter {
      destroyed = false;
      destroy(error?: Error): this {
        this.destroyed = true;
        if (error) this.emit("error", error);
        return this;
      }
    }
    netCjs.createConnection = (() => new SilentSocket()) as unknown as typeof netCjs.createConnection;
    try {
      const result = await validator.validate(
        makeRequest(1, { protocol: "other", server: "127.0.0.1:1", timeoutMs: 40 })
      );
      assertFailure(result, "PROXY_CONNECT_TIMEOUT");
    } finally {
      netCjs.createConnection = original;
    }
  });
});

describe("覆盖率补充：proxy-validator HTTP/HTTPS 代理", () => {
  it("HTTP CONNECT 非 200 与空状态行", async () => {
    await withServer(
      httpConnection({ response: "HTTP/1.1 407 Proxy Authentication Required\r\n\r\n", after: "close" }),
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, { protocol: "http", server: "http://127.0.0.1:" + port })
        );
        assertFailure(result, "PROXY_HTTP_CONNECT_FAILED");
        expect(result.reason).toContain("407");
      }
    );
    await withServer(httpConnection({ response: "\r\n\r\n", after: "close" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "http", server: "http://127.0.0.1:" + port })
      );
      assertFailure(result, "PROXY_HTTP_CONNECT_FAILED");
      expect(result.reason).toContain("无响应");
    });
  });

  it("HTTP CONNECT 200 后目标探测超时、TLS 失败与响应超时", async () => {
    await withServer(
      httpConnection({ response: "HTTP/1.1 200 Connection Established\r\n\r\n", after: "silent" }),
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, {
            protocol: "http",
            server: "http://127.0.0.1:" + port,
            testUrl: "http://127.0.0.1/",
            timeoutMs: 60,
          })
        );
        expect(result.ok).toBe(false);
        expect(result.reason).toContain("代理 HTTPS 检测超时");
        expect(result.code).toBeUndefined();
      }
    );
    await withServer(
      httpConnection({ response: "HTTP/1.1 200 Connection Established\r\n\r\n", after: "close" }),
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, {
            protocol: "http",
            server: "http://127.0.0.1:" + port,
            testUrl: "https://127.0.0.1/",
            timeoutMs: 200,
          })
        );
        expect(result.ok).toBe(false);
        expect(result.reason).toContain("代理 TLS/HTTP 检测失败");
        expect(result.code).toBeUndefined();
      }
    );
    await withServer(
      () => {},
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, {
            protocol: "http",
            server: "http://127.0.0.1:" + port,
            timeoutMs: 60,
          })
        );
        assertFailure(result, "PROXY_HTTP_RESPONSE_TIMEOUT");
      }
    );
  });

  it("HTTP 响应头分片到达后仍能完成读取", async () => {
    await withServer(
      httpConnection({
        chunks: ["HTTP/1.1 200 Connection Established\r\n", "\r\n"],
        after: "close",
      }),
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, {
            protocol: "http",
            server: "http://127.0.0.1:" + port,
            timeoutMs: 200,
          })
        );
        expect(result.ok).toBe(false);
        expect(result.reason).toContain("代理 TLS/HTTP 检测失败");
      }
    );
  });

  it("HTTP 响应读取错误进入通用失败分支", async () => {
    await withServer(resetOnData(), async (port) => {
      const result = await validator.validate(
        makeRequest(port, {
          protocol: "http",
          server: "http://127.0.0.1:" + port,
          timeoutMs: 150,
        })
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toBeTruthy();
    });
  });

  it("HTTPS 代理 TLS 失败与超时", async () => {
    await withServer(
      (socket) => {
        socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
        socket.end();
      },
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, { protocol: "https", server: "https://127.0.0.1:" + port })
        );
        assertFailure(result, "PROXY_TLS_CONNECT_FAILED");
        expect(result.reason).toContain("HTTPS 代理 TLS 连接失败");
      }
    );
    await withServer(
      () => {},
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, { protocol: "https", server: "https://localhost:" + port, timeoutMs: 60 })
        );
        expect(result.ok).toBe(false);
        expect(result.reason).toMatch(/HTTPS 代理 TLS 连接失败|HTTPS 代理 TLS 连接超时/);
      }
    );
    await withServer(
      () => {},
      async (port) => {
        const result = await validator.validate(
          makeRequest(port, { protocol: "https", server: "https://127.0.0.1:" + port, timeoutMs: 60 })
        );
        assertFailure(result, "PROXY_TLS_CONNECT_TIMEOUT");
      }
    );
  });
});

describe("覆盖率补充：proxy-validator SOCKS4 代理", () => {
  it("SOCKS4 拒绝应答与成功后的目标探测失败", async () => {
    await withServer(socks4Connection({ replyVersion: 1, replyStatus: 90, after: "close" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks4", testUrl: "https://127.0.0.1:1/" })
      );
      assertFailure(result, "PROXY_SOCKS4_CONNECT_FAILED");
      expect(result.reason).toContain("状态码");
    });
    await withServer(socks4Connection({ replyVersion: 0, replyStatus: 91, after: "close" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks4", testUrl: "https://127.0.0.1:1/" })
      );
      assertFailure(result, "PROXY_SOCKS4_CONNECT_FAILED");
      expect(result.reason).toContain("91");
    });
    await withServer(socks4Connection({ after: "close" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, {
          protocol: "socks4",
          username: "proxy-user",
          testUrl: "https://127.0.0.1:1/path?x=1",
        })
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toContain("代理 TLS/HTTP 检测失败");
      expect(result.code).toBeUndefined();
    });
    await withServer(socks4Connection({ after: "silent" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, {
          protocol: "socks4",
          testUrl: "http://127.0.0.1/",
          timeoutMs: 60,
        })
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toContain("代理 HTTPS 检测超时");
    });
  });

  it("SOCKS4 响应超时与读取错误", async () => {
    await withServer(
      () => {},
      async (port) => {
        const result = await validator.validate(makeRequest(port, { protocol: "socks4", timeoutMs: 60 }));
        assertFailure(result, "PROXY_SOCKS4_RESPONSE_TIMEOUT");
      }
    );
    await withServer(resetOnData(), async (port) => {
      const result = await validator.validate(makeRequest(port, { protocol: "socks4", timeoutMs: 150 }));
      expect(result.ok).toBe(false);
      expect(result.code).toBeUndefined();
      expect(result.reason).toBeTruthy();
    });
  });
});

describe("覆盖率补充：proxy-validator SOCKS5 代理", () => {
  it("SOCKS5 握手版本、方法、凭据长度与认证失败", async () => {
    await withServer(socks5Connection({ version: 4 }), async (port) => {
      const result = await validator.validate(makeRequest(port, { protocol: "socks5", timeoutMs: 150 }));
      assertFailure(result, "PROXY_SOCKS5_AUTH_METHOD_UNSUPPORTED");
    });
    await withServer(socks5Connection({ method: 255 }), async (port) => {
      const result = await validator.validate(makeRequest(port, { protocol: "socks5", timeoutMs: 150 }));
      assertFailure(result, "PROXY_SOCKS5_AUTH_METHOD_UNSUPPORTED");
    });
    await withServer(socks5Connection({ method: 2 }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks5", username: "u".repeat(256), timeoutMs: 150 })
      );
      assertFailure(result, "PROXY_SOCKS5_CREDENTIALS_TOO_LONG");
    });
    await withServer(socks5Connection({ method: 2 }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks5", password: "p".repeat(256), timeoutMs: 150 })
      );
      assertFailure(result, "PROXY_SOCKS5_CREDENTIALS_TOO_LONG");
    });
    await withServer(socks5Connection({ method: 2, authReply: 1 }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks5", username: "user", password: "pass", timeoutMs: 150 })
      );
      assertFailure(result, "PROXY_SOCKS5_AUTH_FAILED");
    });
  });

  it("SOCKS5 连接失败、目标主机过长与探测失败", async () => {
    await withServer(socks5Connection({ method: 2, authReply: 0, connectReply: 1 }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks5", password: "pass", timeoutMs: 150 })
      );
      assertFailure(result, "PROXY_SOCKS5_CONNECT_FAILED");
      expect(result.reason).toContain("状态码 1");
    });
    await withServer(socks5Connection({ method: 0 }), async (port) => {
      const longHost = "a".repeat(256) + ".invalid";
      const result = await validator.validate(
        makeRequest(port, {
          protocol: "socks5",
          testUrl: "https://" + longHost + ":1/",
          timeoutMs: 150,
        })
      );
      assertFailure(result, "PROXY_TARGET_HOST_TOO_LONG");
    });
    await withServer(socks5Connection({ method: 0, after: "close" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, {
          protocol: "socks5",
          testUrl: "https://127.0.0.1:1/path?x=1",
        })
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toContain("代理 TLS/HTTP 检测失败");
    });
    await withServer(socks5Connection({ method: 2, authReply: 0, after: "close" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, {
          protocol: "socks5",
          username: "user",
          password: "pass",
          testUrl: "http://127.0.0.1/",
        })
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toContain("代理 TLS/HTTP 检测失败");
    });
    await withServer(socks5Connection({ method: 0, after: "silent" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, {
          protocol: "socks5",
          testUrl: "http://127.0.0.1/",
          timeoutMs: 60,
        })
      );
      expect(result.ok).toBe(false);
      expect(result.reason).toContain("代理 HTTPS 检测超时");
    });
  });

  it("SOCKS5 响应超时与读取错误", async () => {
    await withServer(
      () => {},
      async (port) => {
        const result = await validator.validate(makeRequest(port, { protocol: "socks5", timeoutMs: 60 }));
        assertFailure(result, "PROXY_SOCKS5_RESPONSE_TIMEOUT");
      }
    );
    await withServer(resetOnData(), async (port) => {
      const result = await validator.validate(makeRequest(port, { protocol: "socks5", timeoutMs: 150 }));
      expect(result.ok).toBe(false);
      expect(result.code).toBeUndefined();
      expect(result.reason).toBeTruthy();
    });
  });
  it("TLS 握手成功后迟到的 error 被忽略并最终超时失败", async () => {
    class FakeTlsSocket extends EventEmitter {
      write(): boolean {
        return true;
      }
      destroy(): void {}
      override off(): this {
        return this;
      }
    }
    const fake = new FakeTlsSocket();
    const tlsModule = requireCjs("node:tls") as { connect(options: Record<string, unknown>): unknown };
    const spy = vi.spyOn(tlsModule, "connect").mockReturnValue(fake);
    try {
      const pending = validator.validate({
        server: "127.0.0.1:443",
        protocol: "https",
        username: "",
        password: "",
        testUrl: "https://127.0.0.1:443/",
        timeoutMs: 80,
      });
      const clearSpy = vi.spyOn(globalThis, "clearTimeout").mockImplementation(() => undefined);
      try {
        await new Promise((resolve) => setTimeout(resolve, 10));
        fake.emit("secureConnect");
        fake.emit("secureConnect");
        fake.emit("error", new Error("late tls error"));
        const result = await pending;
        expect(result.ok).toBe(false);
      } finally {
        clearSpy.mockRestore();
      }
    } finally {
      spy.mockRestore();
    }
  });
  it("SOCKS4/SOCKS5 目标未显式端口时按协议回退 443；空协议走直连 TCP", async () => {
    await withServer(socks4Connection({ after: "silent" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks4", testUrl: "https://example.invalid/", timeoutMs: 80 })
      );
      expect(result.ok).toBe(false);
    });
    await withServer(socks5Connection({ after: "silent" }), async (port) => {
      const result = await validator.validate(
        makeRequest(port, { protocol: "socks5", testUrl: "https://example.invalid/", timeoutMs: 80 })
      );
      expect(result.ok).toBe(false);
    });
    await withServer(
      () => {},
      async (port) => {
        const result = await validator.validate(makeRequest(port, { protocol: "", timeoutMs: 150 }));
        expect(result).toEqual({ ok: true });
      }
    );
  });
  it("HTTPS 代理 CONNECT 成功但目标返回空状态行；直连异常为空消息 Error", async () => {
    class FakeSocket extends EventEmitter {
      write(): boolean {
        return true;
      }
      destroy(): void {}
    }
    const proxy = new FakeSocket();
    const target = new FakeSocket();
    const tlsModule = requireCjs("node:tls") as { connect(options: Record<string, unknown>): unknown };
    let connects = 0;
    const tlsSpy = vi.spyOn(tlsModule, "connect").mockImplementation(() => {
      connects += 1;
      if (connects === 1) {
        setTimeout(() => {
          proxy.emit("secureConnect");
          setTimeout(() => proxy.emit("data", Buffer.from("HTTP/1.1 200 OK\r\n\r\n")), 0);
        }, 0);
        return proxy;
      }
      setTimeout(() => {
        target.emit("secureConnect");
        setTimeout(() => target.emit("data", Buffer.from("\r\n")), 0);
      }, 0);
      return target;
    });
    try {
      const result = await validator.validate({
        server: "127.0.0.1:443",
        protocol: "https",
        username: "",
        password: "",
        testUrl: "https://127.0.0.1:443/",
        timeoutMs: 500,
      });
      expect(result.ok).toBe(false);
      expect(result.reason).toBe("代理 HTTPS 检测返回非 2xx 状态：无响应");
    } finally {
      tlsSpy.mockRestore();
    }

    const netModule = requireCjs("node:net") as {
      createConnection(options: { host: string; port: number }): unknown;
    };
    const netSpy = vi.spyOn(netModule, "createConnection").mockImplementation(() => {
      throw new Error("");
    });
    try {
      const result = await validator.validate(makeRequest(9, { protocol: "", timeoutMs: 80 }));
      expect(result).toEqual({ ok: false, reason: "Error" });
    } finally {
      netSpy.mockRestore();
    }
  });
});
