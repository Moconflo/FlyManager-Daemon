/**
 * 上传请求校验与限速中间件（files 模块）。
 */
import type { Readable } from "node:stream";

interface MissionPassportLike {
  getMission(token: string, name: string): unknown;
}

interface HeaderCarrier {
  headers?: Record<string, string | string[] | undefined>;
}

/** Koa 上下文在上传中间件中用到的最小面。 */
interface UploadContext {
  url: string;
  origin: string;
  request?: HeaderCarrier;
  req: Readable;
}

import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import type { UploadManagerInstance } from "../../files/upload/upload-manager.js";

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_3 from "../../platform/log4js-max-log.js";
import __fly_dep_4 from "../../security/max-active-missions.js";
import __fly_dep_5 from "../../files/upload/upload-manager.js";
import __fly_dep_6 from "../../files/upload/max-upload-bytes.js";
import __fly_dep_7 from "../../files/download/throttle-transform-proxy.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const AppError = __fly_dep_0.AppError;
  const logModule = __fly_dep_3;
  const log = logModule;
  let transferServices: {
    missionPassport?: MissionPassportLike;
    globalConfiguration?: GlobalConfigurationInstance;
    uploadManager?: UploadManagerInstance;
  } | null = null;
  __fly_exp_0 = (
    services: {
      missionPassport?: MissionPassportLike;
      globalConfiguration?: GlobalConfigurationInstance;
      uploadManager?: UploadManagerInstance;
    } = {}
  ): void => {
    transferServices = services;
  };
  let localMissionPassport: MissionPassportLike | null = null;
  function getMissionPassport(): MissionPassportLike {
    const injected = transferServices?.missionPassport;
    if (injected) return injected;
    localMissionPassport ||= new __fly_dep_4.MissionPassport();
    return localMissionPassport;
  }
  const tokenModule = __fly_dep_5;
  function getUploadManager(): UploadManagerInstance {
    const injected = transferServices?.uploadManager;
    if (!injected)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/is-upload-request] uploadManager service is required"
      );
    return injected;
  }
  const matchesUploadToken = tokenModule.matchesUploadToken;
  const file = __fly_dep_6;
  const proxy = __fly_dep_7;

  function isUploadRequest(ctx: UploadContext): boolean {
    let contentType = ctx.request?.headers?.["content-type"];
    if (Array.isArray(contentType)) {
      contentType = contentType.join(";");
    }
    return String(contentType ?? "")
      .toLowerCase()
      .includes("multipart");
  }

  function lastPathSegment(ctx: UploadContext): string {
    const parts = new URL(ctx.url, ctx.origin).pathname.split("/");
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      if (parts[index]) {
        return parts[index]!;
      }
    }
    return "";
  }

  function assertUploadRequestAllowed(ctx: UploadContext, tokenCandidate: string): boolean {
    const token = getUploadManager().get(tokenCandidate);
    if (token) {
      const uploadToken = new URL(ctx.url, ctx.origin).searchParams.get("uploadToken");
      const matched = matchesUploadToken(token, uploadToken);
      if (matched) {
        const contentLength = ctx.request?.headers?.["content-length"];
        if (contentLength == null || contentLength === "") {
          throw new AppError("IS_UPLOAD_REQUEST_ERROR", "Access denied: Upload piece Content-Length is required");
        }
        const size = Number(Array.isArray(contentLength) ? contentLength[0] : contentLength);
        if (!Number.isSafeInteger(size) || size < 0 || size > file.MAX_UPLOAD_PIECE_REQUEST_BYTES) {
          throw new AppError("IS_UPLOAD_REQUEST_ERROR", "Access denied: Upload piece request size limit exceeded");
        }
      }
      return matched;
    }
    return Boolean(tokenCandidate && getMissionPassport().getMission(tokenCandidate, "upload"));
  }

  __fly_exp_1 = isUploadRequest;

  __fly_exp_2 = async function uploadFileCheckMiddleware(
    ctx: UploadContext,
    next: () => Promise<unknown>
  ): Promise<unknown> {
    try {
      if (isUploadRequest(ctx)) {
        if (!assertUploadRequestAllowed(ctx, lastPathSegment(ctx))) {
          throw new AppError("IS_UPLOAD_REQUEST_ERROR", "Access denied: Invalid multipart request!");
        }
      }
      return await next();
    } catch (err) {
      log.default.error(
        "uploadFileCheckMiddleware error: " +
          (err && typeof err === "object" && "message" in err ? String(err.message) : "")
      );
      throw err;
    }
  };

  __fly_exp_3 = async function uploadSpeedLimitMiddleware(
    ctx: UploadContext,
    next: () => Promise<unknown>
  ): Promise<unknown> {
    if (isUploadRequest(ctx)) {
      const rate = Number(transferServices?.globalConfiguration?.config.uploadSpeedRate) || 0;
      if (rate > 0) {
        ctx.req = proxy.proxyIncomingMessage(ctx.req, rate);
      }
    }
    return await next();
  };
}
const __fly_api = {
  configureTransferServices: __fly_exp_0,
  isUploadRequest: __fly_exp_1,
  uploadFileCheckMiddleware: __fly_exp_2,
  uploadSpeedLimitMiddleware: __fly_exp_3,
};
export default __fly_api;
