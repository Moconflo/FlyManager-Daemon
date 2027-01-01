/**
 * 第三方 SDK 的模块形状别名（仅用于收窄 require() 结果）。
 *
 * 这些别名描述外部依赖的运行时导出形状，不属于 daemon 的公共领域契约；
 * 公共契约（配置、协议、实例、文件、代理等领域类型）只放在 types.ts。
 * 领域/模块代码应通过本文件引用 SDK 形状别名，避免第三方类型进入公共契约。
 */
import type * as FsExtraTypes from "fs-extra";
import type * as IconvLiteTypes from "iconv-lite";
import type * as I18nextTypes from "i18next";
import type * as NodeStreamZipTypes from "node-stream-zip";
import type { Middleware as KoaMiddlewareType } from "koa";
import type * as UuidTypes from "uuid";

export type FsExtraModule = typeof FsExtraTypes;
export type IconvLiteModule = typeof IconvLiteTypes;
export type I18nextModule = typeof I18nextTypes;
export type NodeStreamZipModule = typeof NodeStreamZipTypes;
export type UuidModule = typeof UuidTypes;
export type KoaMiddleware = KoaMiddlewareType;
