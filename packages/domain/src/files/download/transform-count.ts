import __fly_ext_0 from "node:stream";
/**
 * 限速 Transform 流（每秒最多 count 块）（files 模块）。
 */

import type { Transform, TransformCallback } from "node:stream";
import type * as NodeStreamType from "node:stream";

/** 对外只暴露标准 Transform 构造面，避免私有字段进入声明文件。 */
let __fly_exp_0: new (count: number) => Transform;
{
  const streamModule = __fly_ext_0 as unknown as typeof NodeStreamType;

  class ThrottleTransform extends streamModule.Transform {
    private readonly delayMs: number;
    private releaseTimer: ReturnType<typeof setTimeout> | undefined;

    constructor(count: number) {
      super();
      const min = Number.isFinite(count) && count > 0 ? Math.min(count, 1000) : 1000;
      this.delayMs = 1000 / min;
    }

    override _transform(value: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
      this.releaseTimer = setTimeout(() => {
        this.releaseTimer = undefined;
        callback(null, value);
      }, this.delayMs);
    }

    override _destroy(err: Error | null, callback: (error?: Error | null) => void): void {
      if (this.releaseTimer) {
        clearTimeout(this.releaseTimer);
      }
      this.releaseTimer = undefined;
      callback(err);
    }
  }

  __fly_exp_0 = ThrottleTransform;
}
const __fly_api = {
  ThrottleTransform: __fly_exp_0,
};
export default __fly_api;
