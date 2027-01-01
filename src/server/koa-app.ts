import __fly_ext_0 from "koa";
import __fly_ext_1 from "koa-body";
/**
 * 初始化 Koa 应用（中间件/前缀/路由）（server 模块）。
 */
import type Koa from "koa";
import type { Context } from "koa";

type KoaApplication = InstanceType<typeof Koa>;

import __fly_dep_1 from "../shared/remove-trail.js";
import __fly_dep_3 from "./files-api/is-upload-request.js";
import __fly_dep_4 from "./files-api/instance-file-router.js";
import __fly_dep_5 from "../platform/log4js-max-log.js";
import __fly_dep_6 from "../shared/runtime-metrics.js";
import __fly_dep_7 from "../shared/app-error.js";

/** 组合根注入的传输服务：同时满足文件路由与上传中间件对 services 的真实签名。 */
type KoaTransferServices = NonNullable<Parameters<typeof __fly_dep_4.configureTransferServices>[0]> &
  NonNullable<Parameters<typeof __fly_dep_3.configureTransferServices>[0]>;

let __fly_exp_0;
{
  // koa 是 CJS（`export =`）包、koa-body 是原生 ESM 包：Node 的默认导入互操作已给出实际值，
  // 无需再检查 __esModule 或取 `.default`。
  const Koa = __fly_ext_0 as unknown as new () => KoaApplication;
  const koaBody = __fly_ext_1;
  const utils = __fly_dep_1;
  const file = __fly_dep_3;
  const routerModule = __fly_dep_4;
  const logModule = __fly_dep_5;
  const log = logModule;
  const runtimeMetrics = __fly_dep_6;

  __fly_exp_0 = function initKoa(services?: KoaTransferServices): KoaApplication {
    routerModule.configureTransferServices?.(services);
    file.configureTransferServices?.(services);
    const router = routerModule.createInstanceFileRouter();
    const app = new Koa();
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new __fly_dep_7.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/koa-app] globalConfiguration service is required"
      );
    const conf = globalConfiguration.config;
    app.use(async (ctx: Context, next) => {
      const startedAt = process.hrtime.bigint();
      try {
        await next();
      } finally {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
        runtimeMetrics.recordHttpRequest(ctx.status, durationMs);
        if (ctx.status >= 500 || durationMs >= 1000) {
          log.default.warn("[http] slow/error request", {
            method: ctx.method,
            status: ctx.status,
            durationMs: Math.round(durationMs),
          });
        }
      }
    });
    app.use(file.uploadSpeedLimitMiddleware);
    app.use(file.uploadFileCheckMiddleware);
    app.use(
      koaBody({
        multipart: true,
        formidable: {
          maxFileSize: 104857600,
          maxFiles: 1,
        },
        jsonLimit: "10mb",
        onError(err: Error) {
          log.default.error("koaBody Lib Error:", err);
        },
      })
    );
    app.use(async (ctx: Context, next) => {
      await next();
      ctx.response.set("Access-Control-Allow-Origin", "*");
      ctx.response.set("Access-Control-Allow-Methods", "POST, GET, PUT, DELETE, OPTIONS");
      ctx.response.set(
        "Access-Control-Allow-Headers",
        "Content-Type, Cookie, Accept-Encoding, User-Agent, Host, Referer, X-Requested-With, Accept, Accept-Language, Cache-Control, Connection, X-Request-Token"
      );
      ctx.response.set("X-Power-by", "FlyManager");
    });
    if (conf.prefix != "") {
      const prefix = conf.prefix;
      app.use(async (ctx: Context, next) => {
        if (ctx.url.startsWith(prefix)) {
          const url = ctx.url;
          ctx.url = ctx.url.slice(prefix.length);
          if (!ctx.url.startsWith("/")) {
            ctx.url = "/" + ctx.url;
          }
          await next();
          ctx.url = url;
        } else {
          ctx.redirect(utils.removeTrail(prefix, "/") + ctx.url);
        }
      });
    }
    app.use(router.routes()).use(router.allowedMethods());
    return app;
  };
}
const __fly_api = {
  initKoa: __fly_exp_0,
};
export default __fly_api;
