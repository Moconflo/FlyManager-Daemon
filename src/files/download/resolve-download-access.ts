/**
 * 下载访问租约与流租约强制执行（files 模块）。
 */

type TimerHandle = ReturnType<typeof setTimeout>;

interface LeaseOptions {
  now?: () => number;
  schedule?: (fn: () => void, delay: number) => TimerHandle;
  cancel?: (handle: TimerHandle) => void;
}

/** 参与下载租约的流（Readable/Writable 的最小公共面）。 */
interface LeaseStream {
  destroyed: boolean;
  destroy(error?: unknown): void;
  once(event: string, listener: (payload: unknown) => void): unknown;
}

import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_dep_0 from "../../shared/app-error.js";
let __fly_exp_0;
let __fly_exp_1;
{
  const AppError = __fly_dep_0.AppError;

  function asyncLeaseError(label: string, now: number, value: unknown): number {
    const timestamp = Number(value);
    if (!Number.isSafeInteger(timestamp) || timestamp <= now) {
      throw new AppError("RESOLVE_DOWNLOAD_ACCESS_ERROR", label + " is not a future timestamp");
    }
    return timestamp;
  }

  __fly_exp_0 = function resolveDownloadAccessLeaseExpiresAt(
    value: { accessLeaseExpiresAt: unknown },
    now: number = __fly_clock_0.now()
  ): number {
    if (!Number.isSafeInteger(now)) {
      throw new AppError("RESOLVE_DOWNLOAD_ACCESS_ERROR", "Download lease clock is invalid");
    }
    return asyncLeaseError("Download access lease", now, value.accessLeaseExpiresAt);
  };

  __fly_exp_1 = function enforceDownloadStreamLease(
    emitter: LeaseStream,
    emitter2: LeaseStream,
    value: unknown,
    options: LeaseOptions = {}
  ): () => void {
    const now = options.now?.() ?? __fly_clock_0.now();
    const expiresAt = asyncLeaseError("Download stream lease", now, value);
    const schedule = options.schedule ?? ((fn: () => void, delay: number) => setTimeout(fn, delay));
    const cancel = options.cancel ?? ((handle: TimerHandle) => clearTimeout(handle));
    let done = false;
    const handler = (): void => {
      if (!done) {
        done = true;
        cancel(timer);
      }
    };
    const timer = schedule(() => {
      if (emitter2 !== emitter) {
        emitter.destroy();
        emitter2.destroy(new Error("Download access lease expired"));
      } else {
        emitter2.destroy(new Error("Download access lease expired"));
      }
    }, expiresAt - now);
    timer.unref?.();
    emitter2.once("end", handler);
    emitter2.once("close", handler);
    emitter2.once("error", handler);
    if (emitter2 !== emitter) {
      emitter.once("error", (payload: unknown) => {
        if (!emitter2.destroyed) {
          emitter2.destroy(payload);
        }
      });
    }
    return handler;
  };
}
const __fly_api = {
  resolveDownloadAccessLeaseExpiresAt: __fly_exp_0,
  enforceDownloadStreamLease: __fly_exp_1,
};
export default __fly_api;
