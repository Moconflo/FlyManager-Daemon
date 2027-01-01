import __fly_ext_0 from "stream-throttle";
import __fly_ext_1 from "stream/promises";
/**
 * 公共下载并发限制与限速（files 模块）。
 */
import type { Readable, Transform, Writable } from "node:stream";

import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import type { HttpClientPort } from "@flymanager/contracts/types";
import __fly_dep_0 from "../../platform/global-config.js";
import __fly_dep_1 from "./dns-max-public.js";
import __fly_dep_2 from "../../shared/app-error.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const streamPromises = __fly_ext_1;
  const streamThrottle = __fly_ext_0 as { Throttle: new (options: { rate: number }) => Transform };
  const config = __fly_dep_0;
  const file = __fly_dep_1;

  const MAX_CONCURRENT_PUBLIC_DOWNLOADS = config.MAX_DAEMON_PUBLIC_DOWNLOADS;
  __fly_exp_0 = MAX_CONCURRENT_PUBLIC_DOWNLOADS;

  __fly_exp_1 = function resolvePublicDownloadConcurrencyLimit(value: unknown): number {
    const count = Number(value);
    if (!Number.isSafeInteger(count) || count <= 0) {
      return MAX_CONCURRENT_PUBLIC_DOWNLOADS;
    }
    return Math.min(count, MAX_CONCURRENT_PUBLIC_DOWNLOADS);
  };

  class PublicDownloadService {
    downloadingCount = 0;
    httpClient: HttpClientPort;

    constructor(httpClient: HttpClientPort) {
      this.httpClient = httpClient;
    }

    async downloadFromUrl(
      value: string,
      next: () => Promise<Writable>,
      globalConfigurationArg?: GlobalConfigurationInstance
    ): Promise<void> {
      const globalConfiguration = globalConfigurationArg;
      if (!globalConfiguration)
        throw new __fly_dep_2.AppError(
          "SERVICE_NOT_CONFIGURED",
          "[files/download/max-concurrent-public] globalConfiguration is required"
        );
      let downloadStream: { data: Readable } | undefined;
      this.downloadingCount += 1;
      try {
        const resolved = await file.openPublicDownloadStream(
          value,
          {
            maxBytes: file.MAX_PUBLIC_DOWNLOAD_RESPONSE_BYTES,
          },
          this.httpClient
        );
        downloadStream = resolved;
        const writable = await next();
        const uploadSpeedRate = globalConfiguration.config.uploadSpeedRate;
        if (uploadSpeedRate > 0) {
          await streamPromises.pipeline(
            resolved.data,
            new streamThrottle.Throttle({ rate: uploadSpeedRate * 64 * 1024 }),
            writable
          );
        } else {
          await streamPromises.pipeline(resolved.data, writable);
        }
      } finally {
        if (downloadStream != null) {
          downloadStream.data.destroy();
        }
        this.downloadingCount -= 1;
      }
    }
  }

  __fly_exp_2 = PublicDownloadService;
}
const __fly_api = {
  MAX_CONCURRENT_PUBLIC_DOWNLOADS: __fly_exp_0,
  resolvePublicDownloadConcurrencyLimit: __fly_exp_1,
  PublicDownloadService: __fly_exp_2,
};
export type PublicDownloadServiceInstance = InstanceType<typeof __fly_api.PublicDownloadService>;
export default __fly_api;
