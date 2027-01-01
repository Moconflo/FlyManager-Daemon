import * as __fly_ext_0 from "async-mutex";
import __fly_ext_1 from "path";
/**
 * 路径锁与文件锁协调器（files 模块）。
 */

/** async-mutex 在本模块用到的面。 */
interface AsyncMutexLike {
  runExclusive<R>(callback: () => Promise<R>): Promise<R>;
  acquire(): Promise<() => void>;
}

let __fly_exp_0;
let __fly_exp_1;
{
  const asyncMutex = __fly_ext_0 as unknown as { Mutex: new () => AsyncMutexLike };
  const path = __fly_ext_1;

  class FileLockCoordinator {
    locks = new Map<string, { mutex: AsyncMutexLike; users: number }>();
    fileLockGate = new asyncMutex.Mutex();
    activeFileLocks: Array<{ instanceUuid: string; filePath: string }> = [];
    fileLockWaiters: Array<() => void> = [];

    reserve(key: string): { mutex: AsyncMutexLike; users: number } {
      let entry = this.locks.get(key);
      if (!entry) {
        entry = { mutex: new asyncMutex.Mutex(), users: 0 };
        this.locks.set(key, entry);
      }
      entry.users += 1;
      return entry;
    }

    releaseReservation(key: string, entry: { mutex: AsyncMutexLike; users: number }): void {
      entry.users -= 1;
      if (entry.users === 0 && this.locks.get(key) === entry) {
        this.locks.delete(key);
      }
    }

    async withPathLock(key: string, callback: () => Promise<unknown>): Promise<unknown> {
      const entry = this.reserve(key);
      try {
        return await entry.mutex.runExclusive(callback);
      } finally {
        this.releaseReservation(key, entry);
      }
    }

    async withMultiPathLock(keys: string[], callback: () => Promise<unknown>): Promise<unknown> {
      const releases: Array<() => void> = [];
      const entries = Array.from(new Set(keys))
        .sort()
        .map((key) => ({ key, entry: this.reserve(key) }));
      try {
        for (const { entry } of entries) {
          releases.push(await entry.mutex.acquire());
        }
        return await callback();
      } finally {
        while (releases.length) {
          const release = releases.pop();
          try {
            release?.();
          } catch {
            /* best-effort: 锁/清理失败不阻断主流程 */
          }
        }
        for (const { key, entry } of entries) {
          this.releaseReservation(key, entry);
        }
      }
    }

    normalizeFilePath(filePath: string): string {
      const resolved = path.resolve(filePath);
      return process.platform === "win32" ? resolved.toLowerCase() : resolved;
    }

    isSameOrNestedPath(parent: string, child: string): boolean {
      const relative = path.relative(parent, child);
      return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
    }

    hasFileLockConflict(instanceUuid: string, paths: string[]): boolean {
      return this.activeFileLocks.some(
        (lock) =>
          lock.instanceUuid === instanceUuid &&
          paths.some(
            (filePath) =>
              this.isSameOrNestedPath(lock.filePath, filePath) || this.isSameOrNestedPath(filePath, lock.filePath)
          )
      );
    }

    async acquireFilePathLocks(instanceUuid: string, files: string[]): Promise<() => Promise<void>> {
      const normalized = Array.from(new Set(files.filter(Boolean).map((item) => this.normalizeFilePath(item)))).sort();
      if (normalized.length === 0) {
        return async () => {};
      }
      while (true) {
        let waiter: Promise<void> | undefined;
        const releaseGate = await this.fileLockGate.acquire();
        try {
          if (!this.hasFileLockConflict(instanceUuid, normalized)) {
            for (const filePath of normalized) {
              this.activeFileLocks.push({ instanceUuid, filePath });
            }
            return async () => {
              await this.releaseFilePathLocks(instanceUuid, normalized);
            };
          }
          waiter = new Promise<void>((resolve) => {
            this.fileLockWaiters.push(resolve);
          });
        } finally {
          releaseGate();
        }
        await waiter;
      }
    }

    async releaseFilePathLocks(instanceUuid: string, files: string[]): Promise<void> {
      let waiters: Array<() => void> = [];
      const releaseGate = await this.fileLockGate.acquire();
      try {
        for (const filePath of files) {
          const index = this.activeFileLocks.findIndex(
            (item) => item.instanceUuid === instanceUuid && item.filePath === filePath
          );
          if (index !== -1) {
            this.activeFileLocks.splice(index, 1);
          }
        }
        waiters = this.fileLockWaiters.splice(0);
      } finally {
        releaseGate();
      }
      waiters.forEach((resolve) => resolve());
    }

    async withFilePathLock<T>(instanceUuid: string, files: string | string[], callback: () => Promise<T>): Promise<T> {
      const release = await this.acquireFilePathLocks(instanceUuid, Array.isArray(files) ? files : [files]);
      try {
        return await callback();
      } finally {
        await release();
      }
    }
  }

  __fly_exp_0 = FileLockCoordinator;
  __fly_exp_1 = (): FileLockCoordinator => new FileLockCoordinator();
}
const __fly_api = {
  FileLockCoordinator: __fly_exp_0,
  createFileLockCoordinator: __fly_exp_1,
};
export default __fly_api;
