/**
 * 品牌化 ID 类型：用名义标记区分语义相同但类型不同的字符串标识。
 */
/** 品牌类型工具：用名义标记区分语义不同但底层结构相同的值。 */
export type Brand<T, Name extends string> = T & { readonly __brand: Name };

/** 代理记录 ID：与实例 UUID、任务 ID 等字符串名义区分。 */
export type ProxyId = Brand<string, "ProxyId">;

/** 异步任务 ID：与代理记录 ID、实例 UUID 等字符串名义区分。 */
export type TaskId = Brand<string, "TaskId">;

/** 实例 UUID：与代理记录 ID、任务 ID 等字符串名义区分。 */
export type InstanceUuid = Brand<string, "InstanceUuid">;

/** 授权码 UUID：上传/下载/任务通行证的授权标识。 */
export type AccessGrantUuid = Brand<string, "AccessGrantUuid">;

/** 上传/下载会话 ID。 */
export type SessionId = Brand<string, "SessionId">;

/** 上传停止令牌 / 恢复令牌：两种用途分开建模，避免互相替换。 */
export type UploadStopToken = Brand<string, "UploadStopToken">;
export type UploadResumeToken = Brand<string, "UploadResumeToken">;
