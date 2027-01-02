/** Result 辅助构造函数：成功/失败分支由 ok 字段区分。 */
import type { Result } from "./types.js";

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

export type { Result } from "./types.js";
