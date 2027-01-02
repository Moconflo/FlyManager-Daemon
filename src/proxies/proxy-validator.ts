import assertNeverModule from "../shared/assert-never.js";
import __fly_ext_0 from "@flymanager/runtime-ports/net";
import __fly_ext_1 from "node:tls";
/**
 * 代理可用性探测（SOCKS5 / TCP 直连），由 proxy-service 调用；测试可注入替身。
 */
import type { Socket } from "node:net";
import type { ProxyProtocol, ProxyValidationRequest } from "@flymanager/contracts/types";
import type { ProxyValidationResult } from "@flymanager/contracts/error-codes";

import __fly_dep_0 from "../shared/app-error.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const appErrorModule = __fly_dep_0;
  const AppError = appErrorModule.AppError;
  const errorMessage = appErrorModule.errorMessage;
  const net = __fly_ext_0 as unknown as {
    createConnection(options: { host: string; port: number }): Socket;
    isIP(input: string): number;
  };
  const tls = __fly_ext_1 as unknown as {
    connect(options: Record<string, unknown>): Socket;
  };
  let connectProxy = testProxyServer;

  function parseProxyEndpoint(endpoint: unknown): { host: string; port: number } {
    const endpointText = String(endpoint || "").trim();
    const endpointUrl = endpointText.includes("://") ? endpointText : "socks5://" + endpointText;
    const url2 = new URL(endpointUrl);
    const port = Number(url2.port || "1080");
    if (!url2.hostname || !Number.isFinite(port) || port <= 0 || port > 65535) {
      throw new AppError("PROXY_INVALID_ENDPOINT", "代理地址格式无效");
    }
    return {
      host: url2.hostname,
      port: port,
    };
  }
  function openTcpSocket(host: string, port2: number, connectTimeoutMs: number): Promise<Socket> {
    return new Promise<Socket>((callback, reject) => {
      const connection2 = net.createConnection({
        host: host,
        port: port2,
      });
      const connectTimer = setTimeout(() => {
        connection2.destroy(new AppError("PROXY_CONNECT_TIMEOUT", "代理 TCP 连接超时"));
      }, connectTimeoutMs);
      const connectCleanup = () => clearTimeout(connectTimer);
      connection2.once("connect", () => {
        connectCleanup();
        callback(connection2);
      });
      connection2.once("error", (payload: Error) => {
        connectCleanup();
        reject(payload);
      });
    });
  }
  function openTlsProxySocket(host: string, port2: number, connectTimeoutMs: number): Promise<Socket> {
    return new Promise<Socket>((resolve, reject) => {
      const connection2 = tls.connect({
        host: host,
        port: port2,
        // IP 地址不能作为 SNI（RFC 6066）；此时由 host 完成证书主机名校验。
        ...(net.isIP(host) ? {} : { servername: host }),
        rejectUnauthorized: true,
      });
      let settled = false;
      const cleanup = () => {
        clearTimeout(connectTimer);
        connection2.off("secureConnect", onSecureConnect);
        connection2.off("error", onError);
      };
      const onSecureConnect = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(connection2);
      };
      const onError = (payload: Error) => {
        if (settled) {
          connection2.destroy();
          return;
        }
        settled = true;
        cleanup();
        connection2.destroy();
        reject(new AppError("PROXY_TLS_CONNECT_FAILED", "HTTPS 代理 TLS 连接失败：" + payload.message));
      };
      const connectTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        connection2.destroy();
        reject(new AppError("PROXY_TLS_CONNECT_TIMEOUT", "HTTPS 代理 TLS 连接超时"));
      }, connectTimeoutMs);
      connection2.on("secureConnect", onSecureConnect);
      connection2.once("error", onError);
    });
  }
  function readSocks5Reply(socksSocket2: Socket, readTimeoutMs: number): Promise<Buffer> {
    return new Promise<Buffer>((resolve2, reject2) => {
      const readTimer = setTimeout(
        () => reject2(new AppError("PROXY_SOCKS5_RESPONSE_TIMEOUT", "SOCKS5 响应超时")),
        readTimeoutMs
      );
      const readCleanup = () => {
        clearTimeout(readTimer);
        socksSocket2.off("data", onData);
        socksSocket2.off("error", onError);
      };
      const onData = (dataChunk: Buffer) => {
        readCleanup();
        resolve2(dataChunk);
      };
      const onError = (socketError: Error) => {
        readCleanup();
        reject2(socketError);
      };
      socksSocket2.once("data", onData);
      socksSocket2.once("error", onError);
    });
  }
  function probeTargetOverSocket(socket: Socket, targetUrl: URL, timeoutMs: number): Promise<ProxyValidationResult> {
    return new Promise<ProxyValidationResult>((resolve3) => {
      const connection = tls.connect({
        socket: socket,
        servername: targetUrl.hostname,
        rejectUnauthorized: true,
      });
      const httpTimer = setTimeout(() => {
        connection.destroy();
        resolve3({
          ok: false,
          reason: "代理 HTTPS 检测超时",
        });
      }, timeoutMs);
      connection.once("secureConnect", () => {
        const requestTarget = targetUrl.pathname + (targetUrl.search || "");
        connection.write(
          "GET " +
            requestTarget +
            " HTTP/1.1\r\nHost: " +
            targetUrl.host +
            "\r\nConnection: close\r\nUser-Agent: FlyManagerProxyCheck/1.0\r\n\r\n"
        );
      });
      connection.once("data", (payload2: Buffer) => {
        clearTimeout(httpTimer);
        const httpStatusLine = payload2.toString("utf8", 0, Math.min(payload2.length, 128)).split(/\r?\n/)[0] || "";
        const httpStatusCode = Number(httpStatusLine.split(/\s+/)[1]);
        connection.destroy();
        resolve3(
          httpStatusCode >= 200 && httpStatusCode < 300
            ? {
                ok: true,
              }
            : {
                ok: false,
                reason: "代理 HTTPS 检测返回非 2xx 状态：" + (httpStatusLine || "无响应"),
              }
        );
      });
      connection.once("error", (payload3: Error) => {
        clearTimeout(httpTimer);
        resolve3({
          ok: false,
          reason: "代理 TLS/HTTP 检测失败：" + payload3.message,
        });
      });
    });
  }
  function readHttpConnectResponse(socket: Socket, timeoutMs: number): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      let buffer = "";
      const timer = setTimeout(() => {
        cleanup();
        reject(new AppError("PROXY_HTTP_RESPONSE_TIMEOUT", "HTTP 代理响应超时"));
      }, timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        socket.off("data", onData);
        socket.off("error", onError);
      };
      const onData = (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        if (buffer.includes("\r\n\r\n")) {
          cleanup();
          resolve(buffer);
        }
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };
      socket.on("data", onData);
      socket.on("error", onError);
    });
  }
  async function probeHttpConnectProxy(
    proxyConfig: ProxyValidationRequest,
    socket: Socket
  ): Promise<ProxyValidationResult> {
    try {
      const targetUrl = new URL(proxyConfig.testUrl);
      const targetPort = Number(targetUrl.port || (targetUrl.protocol === "https:" ? 443 : 80));
      const authority = targetUrl.hostname + ":" + targetPort;
      socket.write(
        "CONNECT " + authority + " HTTP/1.1\r\nHost: " + authority + "\r\nProxy-Connection: keep-alive\r\n\r\n"
      );
      const response = await readHttpConnectResponse(socket, proxyConfig.timeoutMs);
      const statusLine = response.split("\r\n")[0] || "";
      const status = Number(statusLine.split(/\s+/)[1]);
      if (status !== 200) {
        throw new AppError("PROXY_HTTP_CONNECT_FAILED", "HTTP 代理 CONNECT 失败，状态码 " + (statusLine || "无响应"));
      }
      return await probeTargetOverSocket(socket, targetUrl, proxyConfig.timeoutMs);
    } catch (err) {
      socket.destroy();
      throw err;
    }
  }
  async function testHttpProxy(proxyConfig: ProxyValidationRequest): Promise<ProxyValidationResult> {
    const { host, port } = parseProxyEndpoint(proxyConfig.server);
    const socket = await openTcpSocket(host, port, proxyConfig.timeoutMs);
    return probeHttpConnectProxy(proxyConfig, socket);
  }
  async function testHttpsProxy(proxyConfig: ProxyValidationRequest): Promise<ProxyValidationResult> {
    const { host, port } = parseProxyEndpoint(proxyConfig.server);
    const socket = await openTlsProxySocket(host, port, proxyConfig.timeoutMs);
    return probeHttpConnectProxy(proxyConfig, socket);
  }

  function readSocks4Reply(socket: Socket, timeoutMs: number): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      let buffer = Buffer.alloc(0);
      const timer = setTimeout(() => {
        cleanup();
        reject(new AppError("PROXY_SOCKS4_RESPONSE_TIMEOUT", "SOCKS4 响应超时"));
      }, timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        socket.off("data", onData);
        socket.off("error", onError);
      };
      const onData = (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length >= 8) {
          cleanup();
          resolve(buffer);
        }
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };
      socket.on("data", onData);
      socket.on("error", onError);
    });
  }
  async function testSocks4Proxy(proxyConfig: ProxyValidationRequest): Promise<ProxyValidationResult> {
    const targetUrl = new URL(proxyConfig.testUrl);
    const { host, port } = parseProxyEndpoint(proxyConfig.server);
    const socket = await openTcpSocket(host, port, proxyConfig.timeoutMs);
    try {
      const targetPort = Number(targetUrl.port || (targetUrl.protocol === "https:" ? 443 : 80));
      const userId = Buffer.from(String(proxyConfig.username || ""), "utf8");
      // SOCKS4a：DSTIP=0.0.0.1 + 末尾域名；避免在代理侧解析域名。
      socket.write(
        Buffer.concat([
          Buffer.from([4, 1, (targetPort >> 8) & 255, targetPort & 255, 0, 0, 0, 1]),
          userId,
          Buffer.from([0]),
          Buffer.from(targetUrl.hostname, "utf8"),
          Buffer.from([0]),
        ])
      );
      const reply = await readSocks4Reply(socket, proxyConfig.timeoutMs);
      if (reply.length < 8 || reply[0] !== 0 || reply[1] !== 90) {
        throw new AppError("PROXY_SOCKS4_CONNECT_FAILED", "SOCKS4 CONNECT 失败，状态码 " + String(reply[1]));
      }
      return await probeTargetOverSocket(socket, targetUrl, proxyConfig.timeoutMs);
    } catch (err) {
      socket.destroy();
      throw err;
    }
  }
  const PROXY_PROTOCOLS: readonly ProxyProtocol[] = ["http", "https", "socks4", "socks5"];
  function isProxyProtocol(value: string): value is ProxyProtocol {
    return PROXY_PROTOCOLS.some((protocol) => protocol === value);
  }
  async function testProxyServer(proxyConfig: ProxyValidationRequest): Promise<ProxyValidationResult> {
    try {
      const protocol = String(proxyConfig.protocol || "").toLowerCase();
      if (isProxyProtocol(protocol)) {
        switch (protocol) {
          case "http":
            return await testHttpProxy(proxyConfig);
          case "https":
            return await testHttpsProxy(proxyConfig);
          case "socks4":
            return await testSocks4Proxy(proxyConfig);
          case "socks5":
            break;
          default:
            return assertNeverModule.assertNever(protocol);
        }
      }
      if (protocol === "socks5") {
        return await (async function (testRequest: ProxyValidationRequest): Promise<ProxyValidationResult> {
          const url3 = new URL(testRequest.testUrl);
          const socket = await (async function (tunnelConfig: ProxyValidationRequest, targetUrl: URL): Promise<Socket> {
            const { host: proxyHost, port: proxyPort } = parseProxyEndpoint(tunnelConfig.server);
            const socksSocket = await openTcpSocket(proxyHost, proxyPort, tunnelConfig.timeoutMs);
            try {
              const usernameBytes = Buffer.from(String(tunnelConfig.username || ""), "utf8");
              const passwordBytes = Buffer.from(String(tunnelConfig.password || ""), "utf8");
              const authMethods = usernameBytes.length || passwordBytes.length ? [2, 0] : [0];
              socksSocket.write(Buffer.from([5, authMethods.length, ...authMethods]));
              const socksGreeting = await readSocks5Reply(socksSocket, tunnelConfig.timeoutMs);
              if (socksGreeting[0] !== 5 || socksGreeting[1] === 255) {
                throw new AppError("PROXY_SOCKS5_AUTH_METHOD_UNSUPPORTED", "SOCKS5 代理认证方式不可用");
              }
              if (socksGreeting[1] === 2) {
                if (usernameBytes.length > 255 || passwordBytes.length > 255) {
                  throw new AppError("PROXY_SOCKS5_CREDENTIALS_TOO_LONG", "SOCKS5 用户名或密码过长");
                }
                socksSocket.write(
                  Buffer.concat([
                    Buffer.from([1, usernameBytes.length]),
                    usernameBytes,
                    Buffer.from([passwordBytes.length]),
                    passwordBytes,
                  ])
                );
                if ((await readSocks5Reply(socksSocket, tunnelConfig.timeoutMs))[1] !== 0) {
                  throw new AppError("PROXY_SOCKS5_AUTH_FAILED", "SOCKS5 代理认证失败");
                }
              }
              const hostnameBytes = Buffer.from(targetUrl.hostname, "utf8");
              if (hostnameBytes.length > 255) {
                throw new AppError("PROXY_TARGET_HOST_TOO_LONG", "检测目标主机名过长");
              }
              const flags = Number(targetUrl.port || (targetUrl.protocol === "https:" ? 443 : 80));
              socksSocket.write(
                Buffer.concat([
                  Buffer.from([5, 1, 0, 3, hostnameBytes.length]),
                  hostnameBytes,
                  Buffer.from([(flags >> 8) & 255, flags & 255]),
                ])
              );
              const socksConnectReply = await readSocks5Reply(socksSocket, tunnelConfig.timeoutMs);
              if (socksConnectReply[1] !== 0) {
                throw new AppError(
                  "PROXY_SOCKS5_CONNECT_FAILED",
                  "SOCKS5 CONNECT 失败，状态码 " + socksConnectReply[1]
                );
              }
              return socksSocket;
            } catch (err) {
              socksSocket.destroy();
              throw err;
            }
          })(testRequest, url3);
          return await probeTargetOverSocket(socket, url3, testRequest.timeoutMs);
        })(proxyConfig);
      }
      const { host: testHost, port: testPort } = parseProxyEndpoint(proxyConfig.server);
      (await openTcpSocket(testHost, testPort, proxyConfig.timeoutMs)).destroy();
      return {
        ok: true,
      };
    } catch (err2) {
      const code = appErrorModule.errorCodeOf(err2);
      return {
        ok: false,
        reason: errorMessage(err2) || String(err2),
        ...(code ? { code: code } : {}),
      };
    }
  }
  __fly_exp_0 = function validate(request: ProxyValidationRequest): Promise<ProxyValidationResult> {
    return connectProxy(request);
  };
  __fly_exp_1 = function (validatorFn?: typeof testProxyServer): void {
    connectProxy = validatorFn || testProxyServer;
  };
}
const __fly_api = {
  validate: __fly_exp_0,
  setProxyValidatorForTests: __fly_exp_1,
};
export default __fly_api;
