/**
 * 固定容量环形缓冲区（日志缓存）（shared 模块）。
 */

import __fly_dep_0 from "./app-error.js";

/** 环形缓冲区的公开面（声明导出用，避免暴露内部私有字段）。 */
export interface CircularBufferLike<T = unknown> {
  pushLog(items: string): void;
  push(value: T | undefined): void;
  getCache(): { items: (T | undefined)[]; wasDeleted: boolean };
  snapshot(): (T | undefined)[];
  reset(): void;
}

let __fly_exp_0: new <T = unknown>(limit: number) => CircularBufferLike<T>;
{
  const AppError = __fly_dep_0.AppError;

  class CircularBuffer<T = unknown> {
    private readonly limit: number;
    private readonly slots: (T | undefined)[];
    private readIndex = 0;
    private writeIndex = 0;
    private length = 0;
    private overflowed = false;

    constructor(limit: number) {
      if (limit <= 0) {
        throw new AppError("CIRCULAR_BUFFER_ERROR", "Capacity must be a positive integer");
      }
      this.limit = limit;
      this.slots = new Array<T | undefined>(limit);
    }

    pushLog(this: CircularBuffer<string>, items: string): void {
      for (
        let offset = 0;
        (offset < items.length || offset === 0) &&
        (this.push(items.substring(offset, offset + 256)), !(items.length <= 256));
        offset += 256
      ) {
        // 空循环体：行为在 for 条件中
      }
    }

    push(value: T | undefined): void {
      this.slots[this.writeIndex] = value;
      this.writeIndex = this.nextIndex(this.writeIndex);
      if (this.length < this.limit) {
        this.length += 1;
      } else {
        this.readIndex = this.nextIndex(this.readIndex);
        this.overflowed = true;
      }
    }

    getCache(): { items: (T | undefined)[]; wasDeleted: boolean } {
      const snapshot = this.snapshot();
      const wasDeleted = this.overflowed;
      this.reset();
      return { items: snapshot, wasDeleted };
    }

    snapshot(): (T | undefined)[] {
      return Array.from({ length: this.length }, (_value, offset) => {
        return this.slots[(this.readIndex + offset) % this.limit];
      });
    }

    reset(): void {
      this.readIndex = 0;
      this.writeIndex = 0;
      this.length = 0;
      this.overflowed = false;
    }

    private nextIndex(index: number): number {
      return (index + 1) % this.limit;
    }
  }

  __fly_exp_0 = CircularBuffer;
}
const __fly_api = {
  CircularBuffer: __fly_exp_0,
};
export default __fly_api;
