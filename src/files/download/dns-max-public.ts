import __fly_ext_1 from "@flymanager/runtime-ports/http";
import __fly_ext_2 from "@flymanager/runtime-ports/https";
import __fly_ext_3 from "stream";
import __fly_ext_4 from "stream/promises";
/**
 * 公共下载流（安全 DNS/重定向/大小限制）（files 模块）。
 */
import type { Transform, TransformCallback } from "node:stream";
import type { HttpClientPort } from "@flymanager/contracts/types";

import type * as NodeStreamType from "node:stream";

const MAX_PUBLIC_DOWNLOAD_RESPONSE_BYTES = 4294967296;
const DEFAULT_PUBLIC_DOWNLOAD_TIMEOUT_MS = 30000;
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);
const STRIPPED_HEADERS = new Set(["authorization", "cookie", "proxy-authorization"]);

/** 公共下载流选项（`openPublicDownloadStream`）。 */
interface PublicDownloadOptions {
  maxBytes?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  headers?: Record<string, unknown>;
  [key: string]: unknown;
}

/** 公共下载流返回的响应（axios responseType=stream 后的形态）。 */
interface PublicDownloadResponse {
  status: number;
  headers: Record<string, unknown>;
  data: Transform;
}

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../../security/url-dns.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  const asString = __fly_dep_0.asString;
  const asAgentOptions = __fly_dep_0.asAgentOptions;
  const asUnknownArray = __fly_dep_0.asUnknownArray;
  const AppError = __fly_dep_1.AppError;

  const http = __fly_ext_1;
  const https = __fly_ext_2;
  const stream = __fly_ext_3 as unknown as typeof NodeStreamType;
  const streamPromises = __fly_ext_4 as unknown as {
    pipeline(source: NodeJS.ReadableStream, destination: NodeJS.WritableStream): Promise<void>;
  };
  const network = __fly_dep_2;

  __fly_exp_0 = MAX_PUBLIC_DOWNLOAD_RESPONSE_BYTES;
  __fly_exp_1 = DEFAULT_PUBLIC_DOWNLOAD_TIMEOUT_MS;

  class BoundedTransform extends stream.Transform {
    maxBytes: number;
    receivedBytes = 0;

    constructor(maxBytes: number) {
      super();
      this.maxBytes = maxBytes;
    }

    override _transform(chunk: Buffer | string, encoding: BufferEncoding, callback: TransformCallback): void {
      const length = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, encoding);
      if (length > this.maxBytes - this.receivedBytes) {
        callback(new Error("Public download response size limit exceeded"));
        return;
      }
      this.receivedBytes += length;
      callback(null, chunk);
    }
  }

  function assertContentLength(header: unknown, maxBytes: number): void {
    if (header == null || header === "") {
      return;
    }
    const raw = String(Array.isArray(header) ? header[0] : header).trim();
    if (!/^\d+$/.test(raw)) {
      throw new AppError("DNS_MAX_PUBLIC_ERROR", "Invalid public download content length");
    }
    const size = Number(raw);
    if (!Number.isSafeInteger(size) || size > maxBytes) {
      throw new AppError("DNS_MAX_PUBLIC_ERROR", "Public download response size limit exceeded");
    }
  }

  function applyLimit(source: NodeJS.ReadableStream, maxBytes: number): Transform {
    const bounded = new BoundedTransform(maxBytes);
    streamPromises.pipeline(source, bounded).catch(() => {});
    return bounded;
  }

  const isDownloadRedirect = (status: number): boolean => REDIRECT_CODES.has(status);
  __fly_exp_2 = isDownloadRedirect;

  const headersAfterRedirect = (headers: Record<string, unknown>, from: URL, to: URL): Record<string, unknown> => {
    if (from.origin === to.origin) {
      return { ...headers };
    }
    return Object.fromEntries(Object.entries(headers).filter(([key]) => !STRIPPED_HEADERS.has(key.toLowerCase())));
  };
  __fly_exp_3 = headersAfterRedirect;

  const headerValue = (value: unknown): string => {
    const first = Array.isArray(value) ? asString(asUnknownArray(value)[0]) : asString(value);
    return first || "";
  };
  const safeOrigin = (value: unknown): string => {
    try {
      return new URL(String(value)).origin;
    } catch {
      return "[invalid-url]";
    }
  };

  __fly_exp_4 = async function openPublicDownloadStream(
    url: string,
    options: PublicDownloadOptions = {},
    httpClient: HttpClientPort
  ): Promise<PublicDownloadResponse> {
    const maxBytes = (() => {
      const value = Number(options.maxBytes ?? MAX_PUBLIC_DOWNLOAD_RESPONSE_BYTES);
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new AppError("DNS_MAX_PUBLIC_ERROR", "Invalid public download response byte limit");
      }
      return value;
    })();
    const timeout = (() => {
      const value = Number(options.timeoutMs ?? DEFAULT_PUBLIC_DOWNLOAD_TIMEOUT_MS);
      if (!Number.isSafeInteger(value) || value < 1000 || value > 600000) {
        throw new AppError("DNS_MAX_PUBLIC_ERROR", "Invalid public download timeout");
      }
      return value;
    })();
    const resolver = network.createSafeDnsResolver();
    const lookup = network.createSafeLookup(resolver);
    const httpAgent = new http.Agent(asAgentOptions(lookup));
    const httpsAgent = new https.Agent(asAgentOptions(lookup));
    let target = await network.assertSafeRemoteUrl(url, resolver);
    let headers: Record<string, unknown> = { ...(options.headers || {}) };
    for (let attempt = 0; attempt <= 5; attempt += 1) {
      const response = await httpClient.request({
        method: "get",
        url: target.toString(),
        headers,
        responseType: "stream",
        timeout,
        signal: options.signal,
        maxRedirects: 0,
        proxy: false,
        httpAgent,
        httpsAgent,
        validateStatus: (status: number) => (status >= 200 && status < 300) || isDownloadRedirect(status),
      });
      if (!isDownloadRedirect(response.status)) {
        try {
          assertContentLength(response.headers["content-length"], maxBytes);
          const data = applyLimit(response.data, maxBytes);
          return { status: response.status, headers: response.headers, data };
        } catch (err) {
          response.data.destroy();
          throw err;
        }
      }
      response.data.destroy();
      if (attempt === 5) {
        throw new AppError("DNS_MAX_PUBLIC_ERROR", "Too many redirects while downloading from " + safeOrigin(url));
      }
      const location = headerValue(response.headers.location);
      if (!location) {
        throw new AppError(
          "DNS_MAX_PUBLIC_ERROR",
          "Redirect response from " + safeOrigin(target) + " is missing location"
        );
      }
      const next = await network.assertSafeRemoteUrl(new URL(location, target).toString(), resolver);
      headers = headersAfterRedirect(headers, target, next);
      target = next;
    }
    throw new AppError("DNS_MAX_PUBLIC_ERROR", "Failed to download from " + safeOrigin(url));
  };
}
const __fly_api = {
  MAX_PUBLIC_DOWNLOAD_RESPONSE_BYTES: __fly_exp_0,
  DEFAULT_PUBLIC_DOWNLOAD_TIMEOUT_MS: __fly_exp_1,
  isDownloadRedirect: __fly_exp_2,
  headersAfterRedirect: __fly_exp_3,
  openPublicDownloadStream: __fly_exp_4,
};
export default __fly_api;
