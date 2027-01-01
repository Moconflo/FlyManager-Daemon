/**
 * 覆盖率补充测试：files/upload/upload-lease-expired 的构造校验、租约、写入与清理分支。
 *
 * 在加载目标模块前替换 files/manager/file-manager 与 upload-manager 的默认导出，使其只与本测试的
 * 内存句柄交互；不访问真实上传目录，不发起网络/进程。
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface FakeHandle {
  truncate(length: number): Promise<unknown>;
  write(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesWritten: number }>;
  close(): Promise<unknown>;
  truncateCalls: number[];
  writeCalls: Array<{ offset: number; length: number; position: number }>;
  closeCalls: number;
}

interface SourceHandle {
  read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
}

interface FakeManager {
  toAbsolutePath(target?: string): string;
  checkPath(target: string): boolean;
  openFileForWrite(target: string): Promise<{ handle: FakeHandle }>;
  unzip(source: string, target: string, code: string): Promise<unknown>;
}

interface WriterInstance {
  instanceUuid: string;
  cwd: string;
  filename: string;
  size: number;
  path: string;
  zipCode: string;
  handle: FakeHandle | null;
  id: string | undefined;
  received: Array<{ start: number; end: number }>;
  accessGrantRevoked: boolean;
  leaseExpiresAt: number;
  isLeaseActive(now?: number): boolean;
  assertActiveLease(now?: number): Promise<void>;
  renewLease(value: unknown): Promise<void>;
  ownsMission(instanceUuid: string, capability: unknown): boolean;
  matchesAccessGrant(value: unknown): boolean;
  markAccessGrantRevoked(): boolean;
  init(): Promise<void>;
  write(offset: number, chunk: Buffer): Promise<void>;
  completeEmptyUpload(): Promise<boolean>;
  getAffectedPaths(): string[];
  done(): Promise<void>;
  stop(): Promise<void>;
  truncateCanceledUpload(): Promise<void>;
  releaseWriterResources(): Promise<void>;
  writeFromHandle(source: SourceHandle, offset: number, length: number, unknownValue?: unknown): Promise<void>;
  addWrittenRange(start: number, end: number): void;
  isFullyCovered(): boolean;
}

interface UploadWriterConstructor {
  new (
    instanceUuid: string,
    cwd: string,
    filename: string,
    size: number,
    unzip: boolean,
    zipCode: string,
    pathInput: string,
    capability: Buffer | string | undefined,
    leaseValue: unknown,
    trustedOwner: unknown,
    withUnzipTreeOperationLease: ((action: () => Promise<void>) => Promise<unknown>) | undefined,
    accessGrantUuid: string | undefined,
    globalConfiguration: unknown,
    uploadManager: unknown
  ): WriterInstance;
  getPath(
    instanceUuid: string,
    filePath: string,
    filename: string,
    overwrite: boolean,
    globalConfiguration: unknown
  ): Promise<string>;
}

interface UploadWriterModule {
  UPLOAD_LEASE_EXPIRED_MESSAGE: string;
  UPLOAD_ACCESS_REVOKED_MESSAGE: string;
  default: UploadWriterConstructor;
}

interface FsExtraLike {
  access(target: string): Promise<void>;
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fly-c2-writer-"));

const fmState = {
  base: root,
  checkFileName: (_name: string): boolean => true,
  checkPath: (_target: string): boolean => true,
  openFileForWrite: async (_target: string): Promise<{ handle: FakeHandle }> => ({ handle: makeHandle() }),
  unzipCalls: [] as Array<{ source: string; target: string; code: string }>,
  unzip: async (_source: string, _target: string, _code: string): Promise<unknown> => undefined,
  toAbsolutePath: (target?: string): string => path.join(root, target ?? ""),
};

class FakeFileManager implements FakeManager {
  constructor(_topPath: string, _fileCode?: string, _isGlobalInstance?: boolean, _trustedOwner?: unknown) {}
  static checkFileName(name: string): boolean {
    return fmState.checkFileName(name);
  }
  toAbsolutePath(target?: string): string {
    return fmState.toAbsolutePath(target);
  }
  checkPath(target: string): boolean {
    return fmState.checkPath(target);
  }
  openFileForWrite(target: string): Promise<{ handle: FakeHandle }> {
    return fmState.openFileForWrite(target);
  }
  async unzip(source: string, target: string, code: string): Promise<unknown> {
    fmState.unzipCalls.push({ source, target, code });
    return await fmState.unzip(source, target, code);
  }
}

const fileManagerModule = api<{ default: unknown }>("files/manager/file-manager");
const originalFileManager = fileManagerModule.default;
fileManagerModule.default = FakeFileManager;

const deletedIds: string[] = [];
const uploadManager = {
  delete: (id: string): boolean => {
    deletedIds.push(id);
    return true;
  },
};

const writerModule = api<UploadWriterModule>("files/upload/upload-lease-expired");
const globalConfiguration = api<{ createGlobalConfiguration(): unknown }>(
  "platform/global-config"
).createGlobalConfiguration();
const UploadWriter = writerModule.default;
const fsExtra = requireCjs("fs-extra") as FsExtraLike;

function makeHandle(): FakeHandle {
  return {
    truncateCalls: [],
    writeCalls: [],
    closeCalls: 0,
    async truncate(length: number): Promise<void> {
      this.truncateCalls.push(length);
    },
    async write(_buffer: Buffer, _offset: number, length: number, position: number): Promise<{ bytesWritten: number }> {
      this.writeCalls.push({ offset: _offset, length, position });
      return { bytesWritten: length };
    },
    async close(): Promise<void> {
      this.closeCalls += 1;
    },
  };
}

function makeSource(data: Buffer): SourceHandle {
  return {
    async read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }> {
      const chunk = data.subarray(position, position + length);
      chunk.copy(buffer, offset);
      return { bytesRead: chunk.length };
    },
  };
}

function makeWriter(
  options: {
    size?: number;
    filename?: string;
    capability?: string | undefined;
    lease?: unknown;
    unzip?: boolean;
    withUnzip?: (action: () => Promise<void>) => Promise<unknown>;
    accessGrantUuid?: string;
    pathInput?: string;
  } = {}
): WriterInstance {
  return new UploadWriter(
    "instance-1",
    root,
    options.filename ?? "file.bin",
    options.size ?? 4,
    options.unzip ?? false,
    "zip-code",
    options.pathInput ?? path.join(root, "file.bin"),
    options.capability === undefined ? "capability" : options.capability,
    options.lease ?? Date.now() + 600000,
    undefined,
    options.withUnzip,
    options.accessGrantUuid,
    globalConfiguration,
    uploadManager
  );
}

beforeEach(() => {
  fmState.checkFileName = () => true;
  fmState.checkPath = () => true;
  fmState.openFileForWrite = async (): Promise<{ handle: FakeHandle }> => ({ handle: makeHandle() });
  fmState.unzipCalls = [];
  fmState.unzip = async (): Promise<unknown> => undefined;
  deletedIds.length = 0;
});

afterAll(() => {
  fileManagerModule.default = originalFileManager;
  fs.rmSync(root, { recursive: true, force: true });
});

describe("覆盖率补充：upload writer construction and lease", () => {
  it("构造校验覆盖非法大小、文件名、能力与租约", () => {
    expect(() => makeWriter({ size: -1 })).toThrow(/Invalid upload size/);
    fmState.checkFileName = () => false;
    expect(() => makeWriter({ filename: "bad/name" })).toThrow(/Malformed file name/);
    let invalidNameError: unknown;
    try {
      makeWriter({ filename: "bad/name" });
    } catch (err) {
      invalidNameError = err;
    }
    const appErrorModule = api<{
      AppError: new (code: string, message: string) => Error;
      isAppError(value: unknown): boolean;
      errorCodeOf(value: unknown): string | undefined;
    }>("shared/app-error");
    expect(invalidNameError).toBeInstanceOf(appErrorModule.AppError);
    expect(appErrorModule.isAppError(invalidNameError)).toBe(true);
    expect(appErrorModule.errorCodeOf(invalidNameError)).toBe("UPLOAD_INVALID_NAME");
    fmState.checkFileName = () => true;
    expect(() => makeWriter({ capability: "" })).toThrow(/Missing upload mission capability/);
    expect(() => makeWriter({ lease: 0 })).toThrow(/Invalid upload mission lease/);
    expect(() => makeWriter({ lease: "not-a-number" })).toThrow(/Invalid upload mission lease/);
    expect(() => makeWriter({ lease: Date.now() - 1 })).toThrow(writerModule.UPLOAD_LEASE_EXPIRED_MESSAGE);
    let expiredError: unknown;
    try {
      makeWriter({ lease: Date.now() - 1 });
    } catch (err) {
      expiredError = err;
    }
    expect(appErrorModule.errorCodeOf(expiredError)).toBe("UPLOAD_LEASE_EXPIRED");

    const writer = makeWriter({ lease: Date.now() + 1000 });
    expect(writer.leaseExpiresAt).toBeGreaterThan(Date.now());
    expect(writer.isLeaseActive()).toBe(true);
    expect(writer.isLeaseActive(writer.leaseExpiresAt + 1)).toBe(false);
  });

  it("assertActiveLease / renewLease / ownsMission / access grant 分支", async () => {
    const expiring = makeWriter({ lease: Date.now() + 1000 });
    await expect(expiring.assertActiveLease(expiring.leaseExpiresAt + 1)).rejects.toThrow(
      writerModule.UPLOAD_LEASE_EXPIRED_MESSAGE
    );
    await expect(expiring.assertActiveLease(expiring.leaseExpiresAt + 1)).rejects.toThrow(
      writerModule.UPLOAD_LEASE_EXPIRED_MESSAGE
    );

    const revoked = makeWriter({ accessGrantUuid: "grant-1" });
    expect(revoked.markAccessGrantRevoked()).toBe(true);
    await expect(revoked.assertActiveLease()).rejects.toThrow(writerModule.UPLOAD_ACCESS_REVOKED_MESSAGE);

    const noGrant = makeWriter();
    expect(noGrant.markAccessGrantRevoked()).toBe(false);
    expect(noGrant.matchesAccessGrant("")).toBe(true);
    expect(noGrant.matchesAccessGrant("grant-1")).toBe(false);
    const granted = makeWriter({ accessGrantUuid: " grant-1 " });
    expect(granted.matchesAccessGrant("grant-1")).toBe(true);
    expect(granted.matchesAccessGrant("other")).toBe(false);

    const renewable = makeWriter({ lease: Date.now() + 1000 });
    const next = Date.now() + 5000;
    await renewable.renewLease(next);
    expect(renewable.leaseExpiresAt).toBe(next);
    const future = Date.now() + 10000;
    await expect(renewable.renewLease(0)).rejects.toThrow(/Invalid upload mission lease/);
    await expect(renewable.renewLease(future)).resolves.toBeUndefined();

    const owner = makeWriter();
    expect(owner.ownsMission("instance-1", "capability")).toBe(true);
    expect(owner.ownsMission("instance-1", "different")).toBe(false);
    expect(owner.ownsMission("instance-2", "capability")).toBe(false);
    expect(owner.ownsMission("instance-1", "")).toBe(false);
    expect(owner.ownsMission("instance-1", undefined)).toBe(false);
  });
});

describe("覆盖率补充：upload writer static getPath", () => {
  it("overwrite / 无冲突 / 复制名 / 上限与非法目标", async () => {
    const overwrite = await UploadWriter.getPath("instance-1", "dir", "file.bin", true, globalConfiguration);
    expect(overwrite).toBe(path.join(root, "dir", "file.bin"));

    fs.mkdirSync(path.join(root, "dir"), { recursive: true });
    fs.writeFileSync(path.join(root, "dir", "file.bin"), "x");
    const renamed = await UploadWriter.getPath("instance-1", "dir", "file.bin", false, globalConfiguration);
    expect(renamed).toBe(path.join(root, "dir", "file-copy.bin"));
    fs.writeFileSync(path.join(root, "dir", "file-copy.bin"), "x");
    const renamedAgain = await UploadWriter.getPath("instance-1", "dir", "file.bin", false, globalConfiguration);
    expect(renamedAgain).toBe(path.join(root, "dir", "file-copy-2.bin"));

    fmState.checkPath = () => false;
    await expect(UploadWriter.getPath("instance-1", "dir", "free.bin", true, globalConfiguration)).rejects.toThrow(
      /Invalid destination/
    );
    fmState.checkPath = () => true;

    const originalAccess = fsExtra.access;
    fsExtra.access = async (): Promise<void> => undefined;
    try {
      await expect(UploadWriter.getPath("instance-1", "dir", "many.bin", false, globalConfiguration)).rejects.toThrow(
        /File name already exists/
      );
    } finally {
      fsExtra.access = originalAccess;
    }
  });
});

describe("覆盖率补充：upload writer init and write", () => {
  it("init 成功、重复调用、打开失败、租约中途失效与 truncate 失败", async () => {
    const writer = makeWriter();
    const firstHandle = makeHandle();
    let openCalls = 0;
    fmState.openFileForWrite = async (): Promise<{ handle: FakeHandle }> => {
      openCalls += 1;
      return { handle: firstHandle };
    };
    await writer.init();
    expect(openCalls).toBe(1);
    expect(writer.handle).toBe(firstHandle);
    expect(firstHandle.truncateCalls).toEqual([4]);
    await writer.init();
    expect(openCalls).toBe(1);

    fmState.openFileForWrite = async (): Promise<{ handle: FakeHandle }> => {
      throw new Error("open failed");
    };
    const openFailure = makeWriter();
    await expect(openFailure.init()).rejects.toThrow(/open failed/);

    const midFailure = makeWriter({ accessGrantUuid: "grant-1" });
    fmState.openFileForWrite = async (): Promise<{ handle: FakeHandle }> => {
      midFailure.markAccessGrantRevoked();
      return { handle: makeHandle() };
    };
    await expect(midFailure.init()).rejects.toThrow(writerModule.UPLOAD_ACCESS_REVOKED_MESSAGE);
    expect(midFailure.handle).toBeNull();

    const truncateFailure = makeWriter();
    const failingHandle = makeHandle();
    failingHandle.truncate = async (): Promise<void> => {
      throw new Error("truncate failed");
    };
    fmState.openFileForWrite = async (): Promise<{ handle: FakeHandle }> => ({ handle: failingHandle });
    await expect(truncateFailure.init()).rejects.toThrow(/truncate failed/);
    expect(failingHandle.closeCalls).toBe(1);
  });

  it("write 覆盖未打开、非法分片、成功写满、租约中途失效", async () => {
    const unopened = makeWriter();
    await expect(unopened.write(0, Buffer.from("ab"))).rejects.toThrow(/File is not opened/);
    await expect(unopened.write(0, Buffer.from(""))).rejects.toThrow(/Invalid upload chunk/);
    await expect(unopened.write(5, Buffer.from("ab"))).rejects.toThrow(/Invalid upload chunk/);

    const writer = makeWriter();
    writer.id = "writer-1";
    const handle = makeHandle();
    fmState.openFileForWrite = async (): Promise<{ handle: FakeHandle }> => ({ handle });
    await writer.init();
    await writer.write(0, Buffer.from("abcd"));
    expect(writer.received).toEqual([{ start: 0, end: 4 }]);
    expect(writer.isFullyCovered()).toBe(true);
    expect(writer.handle).toBeNull();
    expect(deletedIds).toEqual(["writer-1"]);

    const expiring = makeWriter({ accessGrantUuid: "grant-1" });
    const expiringHandle = makeHandle();
    expiringHandle.write = async (): Promise<{ bytesWritten: number }> => {
      expiring.markAccessGrantRevoked();
      return { bytesWritten: 2 };
    };
    expiring.handle = expiringHandle;
    await expect(expiring.write(0, Buffer.from("ab"))).rejects.toThrow(writerModule.UPLOAD_ACCESS_REVOKED_MESSAGE);

    const padded = makeWriter({ size: 4 });
    const paddedHandle = makeHandle();
    paddedHandle.write = async (): Promise<{ bytesWritten: number }> => ({ bytesWritten: 4 });
    padded.handle = paddedHandle;
    await padded.write(0, Buffer.from("ab"));
    expect(padded.received).toEqual([{ start: 0, end: 2 }]);
  });

  it("completeEmptyUpload / getAffectedPaths / isFullyCovered / addWrittenRange", async () => {
    const nonEmpty = makeWriter({ size: 4 });
    await expect(nonEmpty.completeEmptyUpload()).resolves.toBe(false);

    const empty = makeWriter({ size: 0 });
    empty.id = "empty-id";
    await expect(empty.completeEmptyUpload()).resolves.toBe(true);
    expect(deletedIds).toContain("empty-id");

    expect(makeWriter({ unzip: false }).getAffectedPaths()).toEqual([path.join(root, "file.bin")]);
    expect(makeWriter({ unzip: true }).getAffectedPaths()).toEqual([path.join(root, "file.bin"), root]);

    const rangeWriter = makeWriter();
    rangeWriter.addWrittenRange(2, 2);
    expect(rangeWriter.received).toEqual([]);
    rangeWriter.addWrittenRange(0, 2);
    expect(rangeWriter.received).toEqual([{ start: 0, end: 2 }]);
    expect(rangeWriter.isFullyCovered()).toBe(false);
    rangeWriter.addWrittenRange(2, 4);
    expect(rangeWriter.isFullyCovered()).toBe(true);
    const extra = makeWriter();
    extra.received = [
      { start: 0, end: 2 },
      { start: 3, end: 4 },
    ];
    expect(extra.isFullyCovered()).toBe(false);
  });
});

describe("覆盖率补充：upload writer done/stop/from-handle", () => {
  it("done 覆盖非解压、直接解压与租约包装解压", async () => {
    const plain = makeWriter({ unzip: false });
    await plain.done();
    expect(fmState.unzipCalls).toEqual([]);

    const direct = makeWriter({ unzip: true, pathInput: path.join(root, "archive.zip") });
    await direct.done();
    expect(fmState.unzipCalls).toEqual([{ source: path.join(root, "archive.zip"), target: ".", code: "zip-code" }]);

    const wrapped = makeWriter({
      unzip: true,
      pathInput: path.join(root, "wrapped.zip"),
      withUnzip: async (action: () => Promise<void>): Promise<void> => {
        await action();
      },
    });
    await wrapped.done();
    expect(fmState.unzipCalls).toHaveLength(2);
  });

  it("stop 覆盖 truncate 失败、close 失败、无句柄与 id 清理", async () => {
    const truncateFails = makeWriter();
    truncateFails.id = "stop-truncate";
    const badTruncate = makeHandle();
    badTruncate.truncate = async (): Promise<void> => {
      throw new Error("truncate failure");
    };
    truncateFails.handle = badTruncate;
    await expect(truncateFails.stop()).rejects.toThrow(/truncate failure/);
    expect(badTruncate.closeCalls).toBe(1);
    expect(truncateFails.handle).toBeNull();
    expect(deletedIds).toContain("stop-truncate");

    const closeFails = makeWriter();
    const badClose = makeHandle();
    badClose.close = async (): Promise<void> => {
      throw new Error("close failure");
    };
    closeFails.handle = badClose;
    await expect(closeFails.stop()).resolves.toBeUndefined();
    expect(closeFails.handle).toBeNull();

    const noHandle = makeWriter();
    noHandle.id = "stop-no-handle";
    await expect(noHandle.stop()).resolves.toBeUndefined();
    expect(deletedIds).toContain("stop-no-handle");

    const noHandleNoId = makeWriter();
    await expect(noHandleNoId.truncateCanceledUpload()).resolves.toBeUndefined();
    await expect(noHandleNoId.releaseWriterResources()).resolves.toBeUndefined();
    const withHandle = makeWriter();
    withHandle.handle = makeHandle();
    await withHandle.truncateCanceledUpload();
    await withHandle.releaseWriterResources();
    expect(withHandle.handle).toBeNull();
  });

  it("writeFromHandle 覆盖未打开、非法分片、短读、零写与部分写", async () => {
    const unopened = makeWriter();
    await expect(unopened.writeFromHandle(makeSource(Buffer.from("abcd")), 0, 4)).rejects.toThrow(/File is not opened/);
    await expect(unopened.writeFromHandle(makeSource(Buffer.from("abcd")), 0, 0)).rejects.toThrow(
      /Invalid upload chunk/
    );

    {
      const noRead = makeWriter();
      noRead.handle = makeHandle();
      const emptySource: SourceHandle = {
        async read(): Promise<{ bytesRead: number }> {
          return { bytesRead: 0 };
        },
      };
      await expect(noRead.writeFromHandle(emptySource, 0, 4)).rejects.toThrow(/ended before its verified size/);
    }

    const zeroWrite = makeWriter();
    zeroWrite.handle = makeHandle();
    zeroWrite.handle.write = async (): Promise<{ bytesWritten: number }> => ({ bytesWritten: 0 });
    await expect(zeroWrite.writeFromHandle(makeSource(Buffer.from("abcd")), 0, 4)).rejects.toThrow(
      /Failed to write upload chunk/
    );

    const partial = makeWriter();
    partial.handle = makeHandle();
    partial.handle.write = async (): Promise<{ bytesWritten: number }> => ({ bytesWritten: 1 });
    await partial.writeFromHandle(makeSource(Buffer.from("abcd")), 0, 4);
    expect(partial.received).toEqual([{ start: 0, end: 4 }]);
    expect(partial.handle).toBeNull();

    const success = makeWriter();
    success.id = "from-handle";
    const successHandle = makeHandle();
    success.handle = successHandle;
    await success.writeFromHandle(makeSource(Buffer.from("abcd")), 0, 4);
    expect(success.received).toEqual([{ start: 0, end: 4 }]);
    expect(successHandle.writeCalls.length).toBe(1);
    expect(deletedIds).toContain("from-handle");
  });
});
