/**
 * 真实环境 E2E 测试辅助：运行时模块加载、可关闭的本地 SOCKS4 / SOCKS5 / HTTP CONNECT 代理。
 * 这些测试不在默认离线 CI 中运行（默认 vitest 配置排除 src/tests/e2e）。
 */
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as net from "node:net";
import * as path from "node:path";
import * as tls from "node:tls";
import { fileURLToPath } from "node:url";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry?: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

export function api<T>(spec: string): T {
  return req(spec) as T;
}

export interface CloseableServer {
  port: number;
  close(): Promise<void>;
}

async function listen(server: net.Server): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  return (server.address() as net.AddressInfo).port;
}

async function closeServer(server: net.Server, sockets: Set<net.Socket>): Promise<void> {
  for (const socket of sockets) socket.destroy();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

export interface Socks5Options {
  username?: string;
  password?: string;
  silent?: boolean;
  rejectConnect?: boolean;
}

/** 最小 SOCKS5 代理（无认证或用户名/密码认证，CONNECT 域名转发）。 */
export async function startSocks5Proxy(options: Socks5Options = {}): Promise<CloseableServer> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((client) => {
    sockets.add(client);
    client.on("error", () => {});
    client.on("close", () => sockets.delete(client));
    if (options.silent) return;
    let stage: "greeting" | "auth" | "request" = "greeting";
    let buffer = Buffer.alloc(0);
    let removed = false;
    const consume = (): void => {
      for (;;) {
        if (stage === "greeting") {
          if (buffer.length < 2) return;
          const methodCount = buffer[1]!;
          if (buffer.length < 2 + methodCount) return;
          const methods = buffer.subarray(2, 2 + methodCount);
          buffer = buffer.subarray(2 + methodCount);
          const needsAuth = options.username !== undefined || options.password !== undefined;
          const chosen = needsAuth ? (methods.includes(2) ? 2 : 0xff) : methods.includes(0) ? 0 : 0xff;
          client.write(Buffer.from([5, chosen]));
          if (chosen === 0xff) {
            client.end();
            return;
          }
          stage = chosen === 2 ? "auth" : "request";
          continue;
        }
        if (stage === "auth") {
          if (buffer.length < 2) return;
          const userLength = buffer[1]!;
          if (buffer.length < 2 + userLength + 1) return;
          const passLength = buffer[2 + userLength]!;
          if (buffer.length < 3 + userLength + passLength) return;
          const user = buffer.subarray(2, 2 + userLength).toString("utf8");
          const pass = buffer.subarray(3 + userLength, 3 + userLength + passLength).toString("utf8");
          buffer = buffer.subarray(3 + userLength + passLength);
          const ok = user === (options.username ?? "") && pass === (options.password ?? "");
          client.write(Buffer.from([1, ok ? 0 : 1]));
          if (!ok) {
            client.end();
            return;
          }
          stage = "request";
          continue;
        }
        if (buffer.length < 4) return;
        if (buffer[0] !== 5 || buffer[1] !== 1) {
          client.end();
          return;
        }
        const addressType = buffer[3]!;
        let host = "";
        let port = 0;
        let offset = 0;
        if (addressType === 1) {
          if (buffer.length < 10) return;
          host = Array.from(buffer.subarray(4, 8)).join(".");
          port = buffer.readUInt16BE(8);
          offset = 10;
        } else if (addressType === 3) {
          if (buffer.length < 5) return;
          const length = buffer[4]!;
          if (buffer.length < 5 + length + 2) return;
          host = buffer.subarray(5, 5 + length).toString("utf8");
          port = buffer.readUInt16BE(5 + length);
          offset = 7 + length;
        } else {
          client.end();
          return;
        }
        const rest = buffer.subarray(offset);
        buffer = Buffer.alloc(0);
        if (options.rejectConnect) {
          client.write(Buffer.from([5, 1, 0, 1, 0, 0, 0, 0, 0, 0]));
          client.end();
          return;
        }
        if (!removed) {
          removed = true;
          client.off("data", onData);
        }
        const target = net.connect({ host, port }, () => {
          client.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
          if (rest.length) target.write(rest);
          client.pipe(target);
          target.pipe(client);
        });
        target.on("error", () => {
          try {
            client.write(Buffer.from([5, 1, 0, 1, 0, 0, 0, 0, 0, 0]));
          } catch (err) {
            void err;
          }
          client.end();
        });
        client.on("close", () => target.destroy());
        target.on("close", () => {
          if (!client.destroyed) client.end();
        });
        return;
      }
    };
    const onData = (chunk: Buffer): void => {
      buffer = Buffer.concat([buffer, chunk]);
      consume();
    };
    client.on("data", onData);
  });
  const port = await listen(server);
  return { port, close: () => closeServer(server, sockets) };
}

export interface Socks4Options {
  silent?: boolean;
  rejectConnect?: boolean;
}

/** 最小 SOCKS4/4a 代理（CONNECT 域名/IP 转发；无认证，可选静默或拒绝）。 */
export async function startSocks4Proxy(options: Socks4Options = {}): Promise<CloseableServer> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((client) => {
    sockets.add(client);
    client.on("error", () => {});
    client.on("close", () => sockets.delete(client));
    if (options.silent) return;
    let buffer = Buffer.alloc(0);
    let handled = false;
    const onData = (chunk: Buffer): void => {
      buffer = Buffer.concat([buffer, chunk]);
      if (handled || buffer.length < 9) return;
      if (buffer[0] !== 4 || buffer[1] !== 1) {
        client.end();
        return;
      }
      const port = buffer.readUInt16BE(2);
      const ip = Array.from(buffer.subarray(4, 8));
      const userIdEnd = buffer.indexOf(0, 8);
      if (userIdEnd === -1) return;
      let offset = userIdEnd + 1;
      let host = "";
      if (ip[0] === 0 && ip[1] === 0 && ip[2] === 0 && ip[3] !== 0) {
        const hostEnd = buffer.indexOf(0, offset);
        if (hostEnd === -1) return;
        host = buffer.subarray(offset, hostEnd).toString("utf8");
        offset = hostEnd + 1;
      } else {
        host = ip.join(".");
      }
      const rest = buffer.subarray(offset);
      handled = true;
      client.off("data", onData);
      if (options.rejectConnect) {
        client.write(Buffer.from([0, 91, 0, 0, 0, 0, 0, 0]));
        client.end();
        return;
      }
      const target = net.connect({ host, port }, () => {
        client.write(Buffer.from([0, 90, (port >> 8) & 255, port & 255, 0, 0, 0, 0]));
        if (rest.length) target.write(rest);
        client.pipe(target);
        target.pipe(client);
      });
      target.on("error", () => {
        try {
          client.write(Buffer.from([0, 91, 0, 0, 0, 0, 0, 0]));
        } catch (err) {
          void err;
        }
        client.end();
      });
      client.on("close", () => target.destroy());
      target.on("close", () => {
        if (!client.destroyed) client.end();
      });
    };
    client.on("data", onData);
  });
  const port = await listen(server);
  return { port, close: () => closeServer(server, sockets) };
}

export interface HttpProxyOptions {
  reject?: boolean;
  silent?: boolean;
}

/** 把普通 TCP/TLS 连接当作 HTTP CONNECT 代理连接处理（供 HTTP 与 HTTPS 代理辅助复用）。 */
function handleHttpConnectClient(client: net.Socket, options: HttpProxyOptions, sockets: Set<net.Socket>): void {
  sockets.add(client);
  client.on("error", () => {});
  client.on("close", () => sockets.delete(client));
  let buffer = "";
  const onData = (chunk: Buffer): void => {
    buffer += chunk.toString("utf8");
    if (options.silent) return;
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) return;
    const requestLine = buffer.slice(0, headerEnd).split("\r\n")[0] || "";
    const match = /^CONNECT\s+(\S+):(\d+)\s+HTTP\/1\.[01]$/.exec(requestLine);
    if (options.reject) {
      client.write("HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n");
      client.end();
      return;
    }
    if (!match) {
      client.write("HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n");
      client.end();
      return;
    }
    client.off("data", onData);
    const rest = Buffer.from(buffer.slice(headerEnd + 4));
    const target = net.connect({ host: match[1]!, port: Number(match[2]!) }, () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (rest.length) target.write(rest);
      client.pipe(target);
      target.pipe(client);
    });
    target.on("error", () => {
      try {
        client.write("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n");
      } catch (err) {
        void err;
      }
      client.end();
    });
    client.on("close", () => target.destroy());
    target.on("close", () => {
      if (!client.destroyed) client.end();
    });
  };
  client.on("data", onData);
}

/** 最小 HTTP CONNECT 代理（可返回 407 或保持静默，用于验证真实 HTTP 代理探测）。 */
export async function startHttpConnectProxy(options: HttpProxyOptions = {}): Promise<CloseableServer> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((client) => handleHttpConnectClient(client, options, sockets));
  const port = await listen(server);
  return { port, close: () => closeServer(server, sockets) };
}

/**
 * 最小 HTTPS CONNECT 代理：先完成到代理自身的 TLS 握手（证书由测试 CA 签发），
 * 再按 HTTP CONNECT 建立到目标的隧道。可返回 407 或保持静默。
 */
export async function startHttpsConnectProxy(options: HttpProxyOptions = {}): Promise<CloseableServer> {
  const sockets = new Set<net.Socket>();
  const server = tls.createServer(
    {
      key: fs.readFileSync(path.join(fixturesDir, "proxy-server.key")),
      cert: fs.readFileSync(path.join(fixturesDir, "proxy-server.crt")),
    },
    (client) => handleHttpConnectClient(client, options, sockets)
  );
  server.on("tlsClientError", () => {});
  const port = await listen(server);
  return { port, close: () => closeServer(server, sockets) };
}
