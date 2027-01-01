import __fly_ext_0 from "path";
/**
 * 下载发送/限速/范围解析（files 模块）。
 */
import type { Readable, Transform } from "node:stream";

/** Range 解析结果：invalid 表示非法/不可满足，其余为闭区间 [start, end]。 */
type DownloadRange = { start: number; end: number } | { invalid: true };

/** 下载文件句柄（fs.promises FileHandle 子集）。 */
interface FileHandleLike {
  close(): Promise<void>;
  createReadStream(options?: { start?: number; end?: number; autoClose?: boolean }): Readable;
}

interface FileStatLike {
  size: number;
}

/** 响应对象事件面（真实 ServerResponse 或测试替身）。 */
interface ResponseLike {
  once(event: string, listener: () => void): unknown;
  removeListener(event: string, listener: () => void): unknown;
}

/** Koa 上下文在发送下载时用到的面。 */
interface DownloadContextLike {
  request?: { headers?: Record<string, string | string[] | undefined> };
  status: number;
  set(key: string, value: string): void;
  body?: unknown;
  res: ResponseLike;
}

import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_2 from "./resolve-download-access.js";
import __fly_dep_3 from "./transform-count.js";
import __fly_dep_4 from "../../shared/app-error.js";

/** 对外只暴露标准 Transform 构造面，避免私有字段进入声明文件。 */
let __fly_exp_0: new (count: number) => Transform;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const asFunction = __fly_dep_0.asFunction;
  const asUnknownArray = __fly_dep_0.asUnknownArray;

  const path = __fly_ext_0;
  const file = __fly_dep_2;
  const throttleModule = __fly_dep_3;
  const ThrottleTransform = throttleModule.ThrottleTransform;

  function resolveDownloadRange(value: unknown, size: number): DownloadRange | undefined {
    if (value == null || value === "") {
      return undefined;
    }
    if (!Number.isSafeInteger(size) || size < 0) {
      return { invalid: true };
    }
    const header = Array.isArray(value) ? asUnknownArray(value)[0] : value;
    const match = /^bytes=(\d*)-(\d*)$/i.exec(String(header).trim());
    if (!match || size === 0 || (!match[1] && !match[2])) {
      return { invalid: true };
    }
    if (!match[1]) {
      const suffix = Number(match[2]);
      if (!Number.isSafeInteger(suffix) || suffix <= 0) {
        return { invalid: true };
      }
      return { start: Math.max(0, size - suffix), end: size - 1 };
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) {
      return { invalid: true };
    }
    return { start, end: Math.min(end, size - 1) };
  }

  __fly_exp_0 = ThrottleTransform;
  __fly_exp_1 = function proxyIncomingMessage(stream: Readable, rate: number): Readable {
    if (!Number.isFinite(rate) || rate <= 0) {
      return stream;
    }
    let throttled: Transform | undefined;
    const ensureThrottle = (): Transform => {
      if (!throttled) {
        throttled = new ThrottleTransform(rate);
        stream.pipe(throttled);
      }
      return throttled;
    };
    const proxy: Readable = new Proxy(stream, {
      get(target, key) {
        if (key === "on" || key === "addListener" || key === "once") {
          return function (event: string, listener: (...args: unknown[]) => void) {
            if (["end", "close", "error", "data", "readable"].includes(event)) {
              ensureThrottle()[key](event, listener);
              return proxy;
            }
            target[key](event, listener);
            return proxy;
          };
        }
        if (key === "pipe") {
          return function (dest: NodeJS.WritableStream, options?: { end?: boolean }) {
            return ensureThrottle().pipe(dest, options);
          };
        }
        if (key === "unpipe") {
          return function (dest: NodeJS.WritableStream) {
            return ensureThrottle().unpipe(dest);
          };
        }
        const value: unknown = Reflect.get(target, key, target);
        const fn = asFunction(value);
        if (fn) {
          return fn.bind(target);
        }
        return value;
      },
      set: (target, key, value) => Reflect.set(target, key, value, target),
    });
    return proxy;
  };
  __fly_exp_2 = resolveDownloadRange;

  __fly_exp_3 = async function sendFile(
    ctx: DownloadContextLike,
    fileName: string,
    fileHandle: FileHandleLike,
    stat: FileStatLike,
    lease: unknown,
    onStream?: (source: Readable, piped: Readable) => void,
    onFinish?: (complete: boolean) => void,
    globalConfigurationArg?: GlobalConfigurationInstance
  ): Promise<void> {
    const globalConfiguration = globalConfigurationArg;
    if (!globalConfiguration)
      throw new __fly_dep_4.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[files/download/throttle-transform-proxy] globalConfiguration is required"
      );
    const downloadRate = Number(globalConfiguration.config.downloadSpeedRate) || 0;
    const range = resolveDownloadRange(ctx.request?.headers?.range, stat.size);
    if (range && "invalid" in range) {
      ctx.status = 416;
      ctx.set("Content-Range", "bytes */" + stat.size);
      ctx.set("Accept-Ranges", "bytes");
      ctx.set("Content-Length", "0");
      await fileHandle.close().catch(() => {});
      ctx.body = "";
      return;
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? Math.max(0, stat.size - 1);
    const headers: Record<string, string> = (() => {
      const encoded = encodeURIComponent(path.basename(fileName));
      const result: Record<string, string> = {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="' + encoded + "\"; filename*=UTF-8''" + encoded,
        "X-Content-Type-Options": "nosniff",
      };
      if (typeof stat.size === "number") {
        result["Content-Length"] = (stat.size === 0 ? 0 : end - start + 1).toString();
      }
      return result;
    })();
    headers["Accept-Ranges"] = "bytes";
    if (range) {
      headers["Content-Range"] = "bytes " + start + "-" + end + "/" + stat.size;
    }
    for (const [key, value] of Object.entries(headers)) {
      ctx.set(key, value);
    }
    ctx.status = range ? 206 : 200;
    const readStream = fileHandle.createReadStream(
      stat.size === 0 ? { autoClose: true } : { start, end, autoClose: true }
    );
    const piped: Readable = downloadRate <= 0 ? readStream : readStream.pipe(new ThrottleTransform(downloadRate));
    file.enforceDownloadStreamLease(readStream, piped, lease);
    onStream?.(readStream, piped);
    if (onFinish) {
      let done = false;
      const result = ctx.res;
      const hasResponseEvents = typeof result?.once === "function" && typeof result.removeListener === "function";
      const cleanup = (): void => {
        if (hasResponseEvents) {
          result.removeListener("finish", finishHandler);
          result.removeListener("close", closeHandler);
          result.removeListener("error", closeHandler);
        }
        piped.removeListener("end", finishHandler);
        piped.removeListener("close", closeHandler);
        piped.removeListener("error", closeHandler);
      };
      const finishHandler = (): void => {
        if (!done) {
          done = true;
          cleanup();
          onFinish(!range || (range.start === 0 && range.end === stat.size - 1));
        }
      };
      const closeHandler = (): void => {
        if (!done) {
          done = true;
          cleanup();
        }
      };
      if (hasResponseEvents) {
        result.once("finish", finishHandler);
        result.once("close", closeHandler);
        result.once("error", closeHandler);
        piped.once("error", closeHandler);
      } else {
        piped.once("end", finishHandler);
        piped.once("close", closeHandler);
        piped.once("error", closeHandler);
      }
    }
    ctx.body = piped;
  };
}
const __fly_api = {
  ThrottleTransform: __fly_exp_0,
  proxyIncomingMessage: __fly_exp_1,
  resolveDownloadRange: __fly_exp_2,
  sendFile: __fly_exp_3,
};
export default __fly_api;
