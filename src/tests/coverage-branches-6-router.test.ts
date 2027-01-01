/**
 * 覆盖率补充测试：server/files-api/instance-file-router 的下载/上传路由分支。
 *
 * 路由处理器通过 @koa/router 的 stack 直接调用；实例、任务通行证、文件管理器、上传/下载
 * 会话与文件锁均替换为内存替身。不启动 HTTP 服务、不访问真实实例目录。
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";
import { Readable, Writable } from "node:stream";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}
const appError = api<{
  AppError: new (code: string, message: string) => Error;
  errorCodeOf(value: unknown): string | undefined;
}>("shared/app-error");

interface UploadedFile {
  filepath: string;
  originalFilename?: string;
  size?: number;
}

interface FakeCtx {
  body: unknown;
  status: number;
  params: Record<string, string>;
  query: Record<string, unknown>;
  res: { headersSent: boolean };
  request: { files?: { file?: UploadedFile | UploadedFile[] } };
  response: { set(field: string, value: string): void; status?: number; body?: unknown };
  set(field: string, value: string): void;
  headers: Record<string, string>;
}

interface RouterLayer {
  methods: string[];
  path: string;
  stack: Array<(ctx: FakeCtx) => Promise<unknown>>;
}

interface Router {
  stack: RouterLayer[];
}

interface MissionParameter {
  instanceUuid: string;
  fileName: string;
  uploadDir: string;
  accessGrantUuid: string | undefined;
  accessLeaseExpiresAt: unknown;
  allowBackupReadonlyAfterInstanceEnd: unknown;
}

interface Mission {
  parameter: MissionParameter;
  end: number;
}

interface InstanceLike {
  instanceUuid: string;
  absoluteCwdPath(): string;
  config: {
    fileCode: string | undefined;
    endTime: number;
    docker?: { image: string };
  };
}

interface ReadHandle {
  close(): Promise<unknown>;
  createReadStream(options: { autoClose: boolean }): Readable;
}

interface WriteHandle {
  close(): Promise<unknown>;
  truncate(length: number): Promise<unknown>;
  createWriteStream(options: { autoClose: boolean }): Writable;
}

interface ReadResult {
  absolutePath: string;
  handle: ReadHandle;
  stats: { size: number };
}

interface TempReadResult {
  handle: ReadHandle;
  size: number;
}

interface UploadWriterLike {
  id: string | undefined;
  stopToken: string | undefined;
  resumeToken: string | undefined;
  leaseExpiresAt: number;
  received: Array<{ start: number; end: number }>;
  size: number;
  instanceUuid: string;
  cwd: string;
  accessGrantUuid: string | undefined;
  path: string;
  getAffectedPaths(): string[];
  matchesAccessGrant(value: unknown): boolean;
  assertActiveLease(): Promise<void>;
  renewLease(value: unknown): Promise<void>;
  stop(): Promise<void>;
  init(): Promise<void>;
  completeEmptyUpload(): Promise<boolean>;
  writeFromHandle(sourceHandle: unknown, offset: unknown, length: unknown): Promise<void>;
}

interface MissionPassportModule {
  missionPassport: {
    getMission(password: string, name: string): Mission | null;
    consumeMission(password: string, name: string): Mission | null;
    takeMission(password: string, name: string): Mission | null;
    deleteMission(password: string): void;
  };
}

interface InstanceTasksModule {
  default: {
    getInstance(instanceUuid: string): InstanceLike | undefined;
    GLOBAL_INSTANCE_UUID: string;
  };
}

interface TicketMonitorModule {
  default: {
    markAccepted(password: unknown): boolean;
    markRejected(password: unknown): boolean;
    markFailed(password: unknown): boolean;
  };
}

interface DownloadSessionModule {
  default: {
    begin(identity: { instanceUuid: string; accessGrantUuid: string }): { sessionId: string };
    attach(session: unknown, source: unknown, output: unknown): () => void;
    cancel(session: unknown): boolean;
  };
}

interface UploadSessionModule {
  default: {
    begin(
      identity: { instanceUuid: string; accessGrantUuid?: string | undefined },
      expiresAt: unknown
    ): { sessionId: string };
    attach(session: unknown, source: unknown, output: unknown): () => void;
    cancel(session: unknown): boolean;
    assertActive(session: unknown): void;
  };
}

interface LockModule {
  default: {
    withFilePathLock<T>(instanceUuid: string, files: string | string[], callback: () => Promise<T>): Promise<T>;
    withPathLock(key: string, callback: () => Promise<unknown>): Promise<unknown>;
  };
}

interface FileManagerModule {
  default: unknown;
}

interface UploadManagerModule {
  MAX_ACTIVE_UPLOADS_PER_NODE: number;
  matchesUploadToken(value: { stopToken?: unknown } | null | undefined, token: unknown): boolean;
  default: {
    get(id: string): UploadWriterLike | undefined;
    add(writer: UploadWriterLike): string;
    delete(id: string): boolean;
    getByPath(filePath: string): { id: string; writer: UploadWriterLike } | undefined;
  };
}

interface MaxUploadModule {
  MAX_LEGACY_UPLOAD_BYTES: number;
  MAX_UPLOAD_PIECE_BYTES: number;
  assertValidUploadSize(value: unknown): number;
  resolveUploadWriterLeaseExpiresAt(value: {
    missionExpiresAt?: unknown;
    accessLeaseExpiresAt?: unknown;
    instanceEndAt?: unknown;
  }): number;
  assertUploadResumeAuthorized(
    writer: { instanceUuid?: unknown; resumeToken?: unknown },
    instanceUuid: string,
    token: unknown
  ): void;
  openVerifiedUploadTempFile(targetPath: string, maxSize: unknown): Promise<TempReadResult>;
}

interface ResolveOwnerModule {
  resolveInstanceFileOwner(value: unknown): Promise<{ uid: number; gid: number } | undefined>;
}

interface ResolveDownloadModule {
  resolveDownloadAccessLeaseExpiresAt(value: {
    accessLeaseExpiresAt?: unknown;
    instanceEndAt?: unknown;
    allowBackupReadonlyAfterInstanceEnd?: unknown;
  }): number;
}

interface ThrottleProxyModule {
  sendFile(
    ctx: FakeCtx,
    absolutePath: string,
    handle: unknown,
    stats: { size: number },
    lease: number,
    onStream: (source: unknown, output: unknown) => void
  ): Promise<void>;
}

interface CheckNameClearModule {
  clearUploadFiles(files: unknown): void;
}

interface UploadWriterModule {
  default: unknown;
}

interface ConfigModule {
  createGlobalConfiguration(): {
    config: {
      forbiddenDownloadFiles:
        | {
            global?: string[];
            dockerImages?: Record<string, string[]>;
          }
        | undefined;
    };
  };
}

const configModule = api<ConfigModule>("platform/global-config");
const globalConfiguration = configModule.createGlobalConfiguration();
const uploadManager = {
  get: (id: string) => uploadManagerModule.default.get(id),
  add: (writer: UploadWriterLike) => uploadManagerModule.default.add(writer),
  delete: (id: string) => uploadManagerModule.default.delete(id),
  getByPath: (filePath: string) => uploadManagerModule.default.getByPath(filePath),
};
const router = api<{ createInstanceFileRouter(): Router }>(
  "server/files-api/instance-file-router"
).createInstanceFileRouter();
const missionModule = api<MissionPassportModule>("security/max-active-missions");
const instanceTasksModule = api<InstanceTasksModule>("instances/lifecycle/instance-tasks");
const ticketModule = api<TicketMonitorModule>("files/download/download-ticket-monitor");
const instanceTasksForRoutes = new Proxy(
  {},
  {
    get: (_target, prop): unknown => Reflect.get(instanceTasksModule.default as object, prop) as unknown,
  }
);
api<{ configureTransferServices(services: unknown): void }>(
  "server/files-api/instance-file-router"
).configureTransferServices({
  get ticketMonitor() {
    return ticketModule.default;
  },
  get downloadSessions() {
    return downloadSessionModule.default;
  },
  get uploadSessions() {
    return uploadSessionModule.default;
  },
  get pathLocks() {
    return lockModule.default;
  },
  get missionPassport() {
    return missionModule.missionPassport;
  },
  instanceTasks: instanceTasksForRoutes,
  globalConfiguration,
  uploadManager,
});
const downloadSessionModule = api<DownloadSessionModule>("files/download/download-session-manager");
const uploadSessionModule = api<UploadSessionModule>("files/upload/upload-session-manager");
const lockModule = api<LockModule>("files/manager/new");
const fileManagerModule = api<FileManagerModule>("files/manager/file-manager");
const uploadManagerModule = api<UploadManagerModule>("files/upload/upload-manager");
const maxUploadModule = api<MaxUploadModule>("files/upload/max-upload-bytes");
const ownerModule = api<ResolveOwnerModule>("files/manager/resolve-owner-apply");
const downloadAccessModule = api<ResolveDownloadModule>("files/download/resolve-download-access");
const proxyModule = api<ThrottleProxyModule>("files/download/throttle-transform-proxy");
const checkNameClearModule = api<CheckNameClearModule>("files/manager/check-name-clear");
const writerModule = api<UploadWriterModule>("files/upload/upload-lease-expired");

// 保存原始导出，afterAll 恢复。
const originalMissionPassport = missionModule.missionPassport;
const originalInstanceTasks = instanceTasksModule.default;
const originalTicket = ticketModule.default;
const originalDownloadSession = downloadSessionModule.default;
const originalUploadSession = uploadSessionModule.default;
const originalLock = lockModule.default;
const originalFileManager = fileManagerModule.default;
const originalUploadManager = uploadManagerModule.default;
const originalMatchesUploadToken = uploadManagerModule.matchesUploadToken;
const originalMaxUpload = {
  assertValidUploadSize: maxUploadModule.assertValidUploadSize,
  resolveUploadWriterLeaseExpiresAt: maxUploadModule.resolveUploadWriterLeaseExpiresAt,
  assertUploadResumeAuthorized: maxUploadModule.assertUploadResumeAuthorized,
  openVerifiedUploadTempFile: maxUploadModule.openVerifiedUploadTempFile,
};
const originalOwner = ownerModule.resolveInstanceFileOwner;
const originalDownloadAccess = downloadAccessModule.resolveDownloadAccessLeaseExpiresAt;
const originalProxy = proxyModule.sendFile;
const originalClearUploadFiles = checkNameClearModule.clearUploadFiles;
const originalWriter = writerModule.default;
const originalForbiddenDownloadFiles = globalConfiguration.config.forbiddenDownloadFiles;

const state = {
  getMission: null as Mission | null,
  consumeMission: null as Mission | null,
  takeMission: null as Mission | null,
  deletedMissions: [] as string[],
  accepted: [] as unknown[],
  rejected: [] as unknown[],
  failed: [] as unknown[],
  instances: new Map<string, InstanceLike>(),
  downloadBegin: [] as Array<{ instanceUuid: string; accessGrantUuid: string }>,
  downloadAttach: [] as unknown[][],
  downloadCancel: [] as unknown[],
  downloadLastSession: undefined as { sessionId: string } | undefined,
  uploadBegin: [] as Array<{ instanceUuid?: string; accessGrantUuid?: string | undefined; expiresAt: unknown }>,
  uploadAttach: [] as unknown[][],
  uploadCancel: [] as unknown[],
  uploadAssertCalls: 0,
  uploadAssertThrows: false,
  uploadLastSession: undefined as { sessionId: string } | undefined,
  fileLocks: [] as Array<{ instanceUuid: string; files: string | string[] }>,
  pathLocks: [] as string[],
  lockThrows: false,
  fileManagerNewCalls: [] as unknown[][],
  forbiddenDownloadFiles: [] as string[],
  checkFileName: (_name: string): boolean => true,
  checkResult: (_name: string): boolean => true,
  checkPath: (_target: string): boolean => true,
  isFileForbidden: (_pattern: string, _absolutePath: string, _items: string[]): boolean => false,
  forbiddenCalls: [] as Array<{ pattern: string; absolutePath: string; items: string[] }>,
  toAbsolutePath: (target: string): string => target,
  openFileForRead: async (name: string): Promise<ReadResult> => {
    const handle = makeReadHandle();
    return { absolutePath: "/abs/" + name, handle, stats: { size: 5 } };
  },
  openFileForWrite: async (_target: string): Promise<{ handle: WriteHandle }> => ({ handle: makeWriteHandle() }),
  unzip: async (_source: string, _target: string, _code: string): Promise<unknown> => undefined,
  unzipCalls: [] as Array<{ source: string; target: string; code: string }>,
  readHandle: undefined as ReadHandle | undefined,
  writeHandle: undefined as WriteHandle | undefined,
  resolveOwnerCalls: [] as unknown[],
  resolveOwnerResult: undefined as { uid: number; gid: number } | undefined,
  resolveOwnerThrows: false,
  resolveLeaseCalls: [] as unknown[],
  resolveLeaseResult: Date.now() + 600000,
  resolveLeaseThrows: false,
  sendFileCalls: [] as unknown[][],
  sendFileMode: "stream" as "stream" | "none" | "throw",
  clearUploadFilesCalls: [] as unknown[],
  assertValidUploadSizeCalls: [] as unknown[],
  assertValidUploadSizeThrows: false,
  resolveUploadLeaseCalls: [] as unknown[],
  resolveUploadLeaseResult: Date.now() + 600000,
  assertResumeCalls: [] as unknown[][],
  assertResumeThrows: false,
  openTempCalls: [] as unknown[][],
  openTempThrows: false,
  openTempHandle: undefined as ReadHandle | undefined,
  matchesToken: (_writer: { stopToken?: unknown } | null | undefined, _token: unknown): boolean => true,
  fsExists: (_target: string): boolean => false,
  fsExistsCalls: [] as string[],
  registry: new Map<string, UploadWriterLike>(),
  registryCounter: 0,
  registryAddCalls: [] as UploadWriterLike[],
  registryDeleteCalls: [] as string[],
  registryGetCalls: [] as string[],
  registryGetByPathCalls: [] as string[],
  registryGetImpl: undefined as ((id: string) => UploadWriterLike | undefined) | undefined,
  writer: {
    getPathCalls: [] as Array<{ instanceUuid: string; filePath: string; filename: string; overwrite: boolean }>,
    getPath: async (instanceUuid: string, filePath: string, filename: string, _overwrite: boolean): Promise<string> =>
      path.join("/cwd", instanceUuid === "" ? "cwd" : filePath, filename),
    initThrows: false,
    completeThrows: false,
    assertActiveThrows: false,
    matchesAccessGrant: (_writer: UploadWriterLike, _value: unknown): boolean => true,
    initCalls: [] as UploadWriterLike[],
    completeCalls: [] as UploadWriterLike[],
    stopCalls: [] as UploadWriterLike[],
    stopThrows: false,
    writeThrows: false,
    renewCalls: [] as Array<{ writer: UploadWriterLike; value: unknown }>,
    assertActiveCalls: 0,
    writeFromHandleCalls: [] as Array<{ sourceHandle: unknown; offset: unknown; length: unknown }>,
    constructors: [] as unknown[][],
  },
};

class FakeUploadWriter implements UploadWriterLike {
  instanceUuid: string;
  cwd: string;
  filename: string;
  size: number;
  unzip: boolean;
  zipCode: string;
  path: string;
  accessGrantUuid: string | undefined;
  id: string | undefined;
  stopToken: string | undefined;
  resumeToken: string | undefined;
  leaseExpiresAt: number;
  received: Array<{ start: number; end: number }> = [];

  constructor(
    instanceUuid: string,
    cwd: string,
    filename: string,
    size: number,
    unzip: boolean,
    zipCode: string,
    pathInput: string,
    capability: unknown,
    leaseValue: unknown,
    trustedOwner: unknown,
    withUnzip: unknown,
    accessGrantUuid?: string
  ) {
    this.instanceUuid = instanceUuid;
    this.cwd = cwd;
    this.filename = filename;
    this.size = size;
    this.unzip = unzip;
    this.zipCode = zipCode;
    this.path = pathInput;
    this.accessGrantUuid = accessGrantUuid;
    this.leaseExpiresAt = typeof leaseValue === "number" ? leaseValue : 0;
    state.writer.constructors.push([
      instanceUuid,
      cwd,
      filename,
      size,
      unzip,
      zipCode,
      pathInput,
      capability,
      leaseValue,
      trustedOwner,
      withUnzip,
      accessGrantUuid,
    ]);
  }
  matchesAccessGrant(value: unknown): boolean {
    return state.writer.matchesAccessGrant(this, value);
  }
  async assertActiveLease(): Promise<void> {
    state.writer.assertActiveCalls += 1;
    if (state.writer.assertActiveThrows)
      throw new appError.AppError("UPLOAD_LEASE_EXPIRED", "Access denied: writer lease inactive");
  }
  async renewLease(value: unknown): Promise<void> {
    state.writer.renewCalls.push({ writer: this, value });
  }
  async stop(): Promise<void> {
    state.writer.stopCalls.push(this);
    if (state.writer.stopThrows) throw new Error("writer stop failed");
  }
  async init(): Promise<void> {
    state.writer.initCalls.push(this);
    if (state.writer.initThrows) throw new Error("writer init failed");
  }
  async completeEmptyUpload(): Promise<boolean> {
    state.writer.completeCalls.push(this);
    if (state.writer.completeThrows) throw new Error("empty upload failed");
    return false;
  }
  async writeFromHandle(sourceHandle: unknown, offset: unknown, length: unknown): Promise<void> {
    state.writer.writeFromHandleCalls.push({ sourceHandle, offset, length });
    if (state.writer.writeThrows) throw new Error("write from handle failed");
  }
  getAffectedPaths(): string[] {
    return this.unzip ? [this.path, this.cwd] : [this.path];
  }
  static async getPath(instanceUuid: string, filePath: string, filename: string, overwrite: boolean): Promise<string> {
    state.writer.getPathCalls.push({ instanceUuid, filePath, filename, overwrite });
    return await state.writer.getPath(instanceUuid, filePath, filename, overwrite);
  }
}

class FakeFileManager {
  forbiddenDownloadFiles: string[];
  constructor(...args: unknown[]) {
    state.fileManagerNewCalls.push(args);
    this.forbiddenDownloadFiles = state.forbiddenDownloadFiles;
  }
  check(name: string): boolean {
    return state.checkResult(name);
  }
  toAbsolutePath(target: string): string {
    return state.toAbsolutePath(target);
  }
  checkPath(target: string): boolean {
    return state.checkPath(target);
  }
  async openFileForRead(name: string): Promise<ReadResult> {
    return await state.openFileForRead(name);
  }
  async openFileForWrite(target: string): Promise<{ handle: WriteHandle }> {
    return await state.openFileForWrite(target);
  }
  async unzip(source: string, target: string, code: string): Promise<unknown> {
    state.unzipCalls.push({ source, target, code });
    return await state.unzip(source, target, code);
  }
  static checkFileName(name: string): boolean {
    return state.checkFileName(name);
  }
  static isFileForbidden(pattern: string, absolutePath: string, items: string[]): boolean {
    state.forbiddenCalls.push({ pattern, absolutePath, items });
    return state.isFileForbidden(pattern, absolutePath, items);
  }
}

function makeReadHandle(): ReadHandle & { closeCalls: number } {
  const handle = {
    closeCalls: 0,
    async close(): Promise<void> {
      handle.closeCalls += 1;
    },
    createReadStream(_options: { autoClose: boolean }): Readable {
      return Readable.from([Buffer.from("payload")]);
    },
  };
  return handle;
}

function makeWriteHandle(): WriteHandle & { closeCalls: number; truncateCalls: number[]; chunks: Buffer[] } {
  const handle = {
    closeCalls: 0,
    truncateCalls: [] as number[],
    chunks: [] as Buffer[],
    async close(): Promise<void> {
      handle.closeCalls += 1;
    },
    async truncate(length: number): Promise<void> {
      handle.truncateCalls.push(length);
    },
    createWriteStream(_options: { autoClose: boolean }): Writable {
      return new Writable({
        write(chunk: unknown, _encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
          handle.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          callback();
        },
      });
    },
  };
  return handle;
}

function makeMission(overrides: Partial<MissionParameter> = {}): Mission {
  const now = Date.now();
  return {
    parameter: {
      instanceUuid: "instance-1",
      fileName: "file.txt",
      uploadDir: "uploads",
      accessGrantUuid: "grant-1",
      accessLeaseExpiresAt: now + 600000,
      allowBackupReadonlyAfterInstanceEnd: false,
      ...overrides,
    },
    end: now + 600000,
  };
}

function makeInstance(overrides: Partial<InstanceLike> = {}): InstanceLike {
  return {
    instanceUuid: "instance-1",
    absoluteCwdPath: (): string => "/cwd",
    config: { fileCode: "file-code", endTime: Date.now() + 600000 },
    ...overrides,
  };
}

function makeCtx(
  params: Record<string, string> = {},
  query: Record<string, unknown> = {},
  files?: UploadedFile | UploadedFile[],
  headersSent = false
): FakeCtx {
  const headers: Record<string, string> = {};
  const ctx: FakeCtx = {
    body: undefined,
    status: 200,
    params,
    query,
    res: { headersSent },
    request: files === undefined ? {} : { files: { file: files } },
    response: {
      set(field: string, value: string): void {
        headers[field] = value;
      },
    },
    set(field: string, value: string): void {
      headers[field] = value;
    },
    headers,
  };
  return ctx;
}

function statusOf(ctx: FakeCtx): number | undefined {
  return (ctx.body as { status?: number } | undefined)?.status;
}

function route(method: "GET" | "HEAD" | "POST", routePath: string): (ctx: FakeCtx) => Promise<unknown> {
  const candidates = router.stack.filter((layer) => layer.path === routePath && layer.methods.includes(method));
  const layer =
    method === "HEAD"
      ? candidates.find(
          (candidate) => candidate.methods.filter((m) => ["GET", "HEAD", "POST"].includes(m)).length === 1
        )
      : candidates.find((candidate) => candidate.methods.includes(method));
  const handler = layer?.stack[0];
  if (!handler) throw new Error("route not found: " + method + " " + routePath);
  return handler;
}

function installStubs(): void {
  missionModule.missionPassport = {
    getMission: (): Mission | null => state.getMission,
    consumeMission: (): Mission | null => state.consumeMission,
    takeMission: (): Mission | null => state.takeMission,
    deleteMission: (password: string): void => {
      state.deletedMissions.push(password);
    },
  };
  instanceTasksModule.default = {
    getInstance: (uuid: string): InstanceLike | undefined => state.instances.get(uuid),
    GLOBAL_INSTANCE_UUID: "global0001",
  };
  ticketModule.default = {
    markAccepted: (password: unknown): boolean => {
      state.accepted.push(password);
      return true;
    },
    markRejected: (password: unknown): boolean => {
      state.rejected.push(password);
      return true;
    },
    markFailed: (password: unknown): boolean => {
      state.failed.push(password);
      return true;
    },
  };
  downloadSessionModule.default = {
    begin: (identity: { instanceUuid: string; accessGrantUuid: string }): { sessionId: string } => {
      state.downloadBegin.push(identity);
      const session = { sessionId: "download-session" };
      state.downloadLastSession = session;
      return session;
    },
    attach: (session: unknown, source: unknown, output: unknown): (() => void) => {
      state.downloadAttach.push([session, source, output]);
      return (): void => undefined;
    },
    cancel: (session: unknown): boolean => {
      state.downloadCancel.push(session);
      return true;
    },
  };
  uploadSessionModule.default = {
    begin: (
      identity: { instanceUuid: string; accessGrantUuid?: string | undefined },
      expiresAt: unknown
    ): { sessionId: string } => {
      state.uploadBegin.push({ ...identity, expiresAt });
      const session = { sessionId: "upload-session" };
      state.uploadLastSession = session;
      return session;
    },
    attach: (session: unknown, source: unknown, output: unknown): (() => void) => {
      state.uploadAttach.push([session, source, output]);
      return (): void => undefined;
    },
    cancel: (session: unknown): boolean => {
      state.uploadCancel.push(session);
      return true;
    },
    assertActive: (_session: unknown): void => {
      state.uploadAssertCalls += 1;
      if (state.uploadAssertThrows) throw new Error("upload session inactive");
    },
  };
  lockModule.default = {
    withFilePathLock: async <T>(
      instanceUuid: string,
      files: string | string[],
      callback: () => Promise<T>
    ): Promise<T> => {
      state.fileLocks.push({ instanceUuid, files });
      if (state.lockThrows) throw new Error("file lock failed");
      return await callback();
    },
    withPathLock: async (key: string, callback: () => Promise<unknown>): Promise<unknown> => {
      state.pathLocks.push(key);
      return await callback();
    },
  };
  fileManagerModule.default = FakeFileManager;
  uploadManagerModule.default = {
    get: (id: string): UploadWriterLike | undefined => {
      state.registryGetCalls.push(id);
      if (state.registryGetImpl) return state.registryGetImpl(id);
      return state.registry.get(id);
    },
    add: (writer: UploadWriterLike): string => {
      state.registryCounter += 1;
      const id = "writer-" + state.registryCounter;
      writer.id = id;
      state.registry.set(id, writer);
      state.registryAddCalls.push(writer);
      return id;
    },
    delete: (id: string): boolean => {
      state.registryDeleteCalls.push(id);
      return state.registry.delete(id);
    },
    getByPath: (filePath: string): { id: string; writer: UploadWriterLike } | undefined => {
      state.registryGetByPathCalls.push(filePath);
      for (const [id, writer] of state.registry.entries()) {
        if (writer.path === filePath) return { id, writer };
      }
      return undefined;
    },
  };
  uploadManagerModule.matchesUploadToken = (
    writer: { stopToken?: unknown } | null | undefined,
    token: unknown
  ): boolean => state.matchesToken(writer, token);
  maxUploadModule.assertValidUploadSize = (value: unknown): number => {
    state.assertValidUploadSizeCalls.push(value);
    if (state.assertValidUploadSizeThrows) throw new Error("Access denied: Invalid upload size");
    return Number(value);
  };
  maxUploadModule.resolveUploadWriterLeaseExpiresAt = (value: {
    missionExpiresAt?: unknown;
    accessLeaseExpiresAt?: unknown;
    instanceEndAt?: unknown;
  }): number => {
    state.resolveUploadLeaseCalls.push(value);
    return state.resolveUploadLeaseResult;
  };
  maxUploadModule.assertUploadResumeAuthorized = (
    writer: { instanceUuid?: unknown; resumeToken?: unknown },
    instanceUuid: string,
    token: unknown
  ): void => {
    state.assertResumeCalls.push([writer, instanceUuid, token]);
    if (state.assertResumeThrows) throw new Error("Access denied: Original upload resume token is required");
  };
  maxUploadModule.openVerifiedUploadTempFile = async (
    targetPath: string,
    maxSize: unknown
  ): Promise<TempReadResult> => {
    state.openTempCalls.push([targetPath, maxSize]);
    if (state.openTempThrows) throw new Error("temp upload failed");
    const handle = state.openTempHandle ?? makeReadHandle();
    state.openTempHandle = handle;
    return { handle, size: 5 };
  };
  ownerModule.resolveInstanceFileOwner = async (value: unknown): Promise<{ uid: number; gid: number } | undefined> => {
    state.resolveOwnerCalls.push(value);
    if (state.resolveOwnerThrows) throw new Error("owner resolve failed");
    return state.resolveOwnerResult;
  };
  downloadAccessModule.resolveDownloadAccessLeaseExpiresAt = (value: {
    accessLeaseExpiresAt?: unknown;
    instanceEndAt?: unknown;
    allowBackupReadonlyAfterInstanceEnd?: unknown;
  }): number => {
    state.resolveLeaseCalls.push(value);
    if (state.resolveLeaseThrows) throw new Error("download lease expired");
    return state.resolveLeaseResult;
  };
  proxyModule.sendFile = async (
    ctx: FakeCtx,
    absolutePath: string,
    handle: unknown,
    stats: { size: number },
    lease: number,
    onStream: (source: unknown, output: unknown) => void
  ): Promise<void> => {
    state.sendFileCalls.push([ctx, absolutePath, handle, stats, lease]);
    if (state.sendFileMode === "throw") throw new Error("send failed");
    if (state.sendFileMode === "stream") onStream(handle, undefined);
  };
  checkNameClearModule.clearUploadFiles = (files: unknown): void => {
    state.clearUploadFilesCalls.push(files);
  };
  writerModule.default = FakeUploadWriter;
}

function resetState(): void {
  state.getMission = null;
  state.consumeMission = null;
  state.takeMission = null;
  state.deletedMissions = [];
  state.accepted = [];
  state.rejected = [];
  state.failed = [];
  state.instances = new Map();
  state.downloadBegin = [];
  state.downloadAttach = [];
  state.downloadCancel = [];
  state.downloadLastSession = undefined;
  state.uploadBegin = [];
  state.uploadAttach = [];
  state.uploadCancel = [];
  state.uploadAssertCalls = 0;
  state.uploadAssertThrows = false;
  state.uploadLastSession = undefined;
  state.fileLocks = [];
  state.pathLocks = [];
  state.lockThrows = false;
  state.fileManagerNewCalls = [];
  state.forbiddenDownloadFiles = [];
  state.checkFileName = () => true;
  state.checkResult = () => true;
  state.checkPath = () => true;
  state.isFileForbidden = () => false;
  state.forbiddenCalls = [];
  state.toAbsolutePath = (target: string): string => target;
  state.openFileForRead = async (name: string): Promise<ReadResult> => {
    const handle = makeReadHandle();
    state.readHandle = handle;
    return { absolutePath: "/abs/" + name, handle, stats: { size: 5 } };
  };
  state.openFileForWrite = async (): Promise<{ handle: WriteHandle }> => {
    const handle = makeWriteHandle();
    state.writeHandle = handle;
    return { handle };
  };
  state.unzip = async (): Promise<unknown> => undefined;
  state.unzipCalls = [];
  state.readHandle = undefined;
  state.writeHandle = undefined;
  state.resolveOwnerCalls = [];
  state.resolveOwnerResult = undefined;
  state.resolveOwnerThrows = false;
  state.resolveLeaseCalls = [];
  state.resolveLeaseResult = Date.now() + 600000;
  state.resolveLeaseThrows = false;
  state.sendFileCalls = [];
  state.sendFileMode = "stream";
  state.clearUploadFilesCalls = [];
  state.assertValidUploadSizeCalls = [];
  state.assertValidUploadSizeThrows = false;
  state.resolveUploadLeaseCalls = [];
  state.resolveUploadLeaseResult = Date.now() + 600000;
  state.assertResumeCalls = [];
  state.assertResumeThrows = false;
  state.openTempCalls = [];
  state.openTempThrows = false;
  state.openTempHandle = undefined;
  state.matchesToken = () => true;
  state.fsExists = () => false;
  state.fsExistsCalls = [];
  state.registry = new Map();
  state.registryCounter = 0;
  state.registryAddCalls = [];
  state.registryDeleteCalls = [];
  state.registryGetCalls = [];
  state.registryGetByPathCalls = [];
  state.registryGetImpl = undefined;
  state.writer.getPathCalls = [];
  state.writer.getPath = async (instanceUuid: string, filePath: string, filename: string): Promise<string> =>
    path.join("/cwd", instanceUuid === "" ? "cwd" : filePath, filename);
  state.writer.initThrows = false;
  state.writer.completeThrows = false;
  state.writer.assertActiveThrows = false;
  state.writer.matchesAccessGrant = () => true;
  state.writer.initCalls = [];
  state.writer.completeCalls = [];
  state.writer.stopCalls = [];
  state.writer.stopThrows = false;
  state.writer.writeThrows = false;
  state.writer.renewCalls = [];
  state.writer.assertActiveCalls = 0;
  state.writer.writeFromHandleCalls = [];
  state.writer.constructors = [];
  globalConfiguration.config.forbiddenDownloadFiles = {
    global: ["*.secret"],
    dockerImages: { "image-secret": ["*.docker-secret"] },
  };
}

const fsExtraModule = requireCjs("fs-extra") as { existsSync: (target: string) => boolean };
const originalExistsSync = fsExtraModule.existsSync;
fsExtraModule.existsSync = (target: string): boolean => {
  state.fsExistsCalls.push(target);
  return state.fsExists(target);
};

installStubs();

beforeEach(() => {
  resetState();
});

afterAll(() => {
  missionModule.missionPassport = originalMissionPassport;
  instanceTasksModule.default = originalInstanceTasks;
  ticketModule.default = originalTicket;
  downloadSessionModule.default = originalDownloadSession;
  uploadSessionModule.default = originalUploadSession;
  lockModule.default = originalLock;
  fileManagerModule.default = originalFileManager;
  uploadManagerModule.default = originalUploadManager;
  uploadManagerModule.matchesUploadToken = originalMatchesUploadToken;
  maxUploadModule.assertValidUploadSize = originalMaxUpload.assertValidUploadSize;
  maxUploadModule.resolveUploadWriterLeaseExpiresAt = originalMaxUpload.resolveUploadWriterLeaseExpiresAt;
  maxUploadModule.assertUploadResumeAuthorized = originalMaxUpload.assertUploadResumeAuthorized;
  maxUploadModule.openVerifiedUploadTempFile = originalMaxUpload.openVerifiedUploadTempFile;
  ownerModule.resolveInstanceFileOwner = originalOwner;
  downloadAccessModule.resolveDownloadAccessLeaseExpiresAt = originalDownloadAccess;
  proxyModule.sendFile = originalProxy;
  checkNameClearModule.clearUploadFiles = originalClearUploadFiles;
  writerModule.default = originalWriter;
  globalConfiguration.config.forbiddenDownloadFiles = originalForbiddenDownloadFiles;
  fsExtraModule.existsSync = originalExistsSync;
});

describe("覆盖率补充：instance-file-router HEAD download", () => {
  it("覆盖无任务、无实例、非法文件名、非法目标、租约异常与 headersSent", async () => {
    const handler = route("HEAD", "/download/:key/:fileName");
    await handler(makeCtx({ key: "k", fileName: "file.txt" }));
    expect(statusOf(makeCtx())).toBeUndefined();

    const noMission = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(noMission);
    expect(statusOf(noMission)).toBe(500);
    expect(noMission.body).toMatchObject({ code: "FILE_TASK_NOT_FOUND" });

    const invalidParams = makeCtx({ key: "k", fileName: "x".repeat(1025) });
    await handler(invalidParams);
    expect(statusOf(invalidParams)).toBe(500);
    expect(invalidParams.body).toMatchObject({ code: "FILE_INVALID_REQUEST" });

    state.getMission = makeMission();
    const noInstance = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(noInstance);
    expect(statusOf(noInstance)).toBe(500);

    state.instances.set("instance-1", makeInstance());
    state.checkFileName = () => false;
    const badName = makeCtx({ key: "k", fileName: "bad/name" });
    await handler(badName);
    expect(statusOf(badName)).toBe(500);

    state.checkFileName = () => true;
    state.checkResult = () => false;
    const badTarget = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(badTarget);
    expect(statusOf(badTarget)).toBe(500);

    state.checkResult = () => true;
    state.resolveLeaseThrows = true;
    const leaseFailure = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(leaseFailure);
    expect(statusOf(leaseFailure)).toBe(500);

    state.resolveLeaseThrows = false;
    const headersSent = makeCtx({ key: "k", fileName: "file.txt" }, {}, undefined, true);
    state.getMission = null;
    await handler(headersSent);
    expect(headersSent.body).toBeUndefined();
    expect(headersSent.headers).toEqual({});
  });

  it("成功时设置 no-store 与 200，并携带租约参数", async () => {
    state.getMission = makeMission();
    state.instances.set("instance-1", makeInstance());
    const ctx = makeCtx({ key: "k", fileName: "file.txt" });
    await route("HEAD", "/download/:key/:fileName")(ctx);
    expect(ctx.status).toBe(200);
    expect(ctx.headers["Cache-Control"]).toBe("no-store");
    expect(state.resolveLeaseCalls).toHaveLength(1);
    expect(state.resolveLeaseCalls[0]).toEqual({
      accessLeaseExpiresAt: state.getMission.parameter.accessLeaseExpiresAt,
      instanceEndAt: state.instances.get("instance-1")?.config.endTime,
      allowBackupReadonlyAfterInstanceEnd: false,
    });
    expect(state.fileManagerNewCalls[0]?.[0]).toBe("/cwd");
  });
});

describe("覆盖率补充：instance-file-router GET download", () => {
  it("覆盖无任务、无实例、租约失败、非法文件名/目标与打开失败", async () => {
    const handler = route("GET", "/download/:key/:fileName");
    const noMission = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(noMission);
    expect(statusOf(noMission)).toBe(500);
    expect(state.rejected).toEqual(["k"]);
    expect(state.deletedMissions).toContain("k");

    state.consumeMission = makeMission();
    const noInstance = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(noInstance);
    expect(state.accepted).toEqual(["k"]);
    expect(state.failed).toEqual(["k"]);
    expect(state.uploadCancel).toEqual([]);
    expect(state.downloadCancel).toHaveLength(1);
    expect(state.deletedMissions).toContain("k");

    state.instances.set("instance-1", makeInstance());
    state.resolveLeaseThrows = true;
    const leaseFailure = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(leaseFailure);
    expect(statusOf(leaseFailure)).toBe(500);
    expect(state.failed).toContain("k");

    state.resolveLeaseThrows = false;
    state.checkFileName = () => false;
    const badName = makeCtx({ key: "k", fileName: "bad/name" });
    await handler(badName);
    expect(statusOf(badName)).toBe(500);

    state.checkFileName = () => true;
    state.checkResult = () => false;
    const badTarget = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(badTarget);
    expect(statusOf(badTarget)).toBe(500);

    state.checkResult = () => true;
    state.openFileForRead = async (): Promise<ReadResult> => {
      throw new Error("open failed");
    };
    const openFailure = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(openFailure);
    expect(statusOf(openFailure)).toBe(500);
  });

  it("覆盖全局/镜像禁用文件、下载流异常与 headersSent", async () => {
    const handler = route("GET", "/download/:key/:fileName");
    state.consumeMission = makeMission();
    state.instances.set(
      "instance-1",
      makeInstance({
        config: { fileCode: "file-code", endTime: Date.now() + 600000, docker: { image: "image-secret" } },
      })
    );
    state.isFileForbidden = () => true;
    const forbidden = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(forbidden);
    expect(statusOf(forbidden)).toBe(500);
    expect(state.forbiddenCalls[0]?.pattern).toBe("file.txt");
    expect(state.forbiddenCalls[0]?.items).toEqual(["*.secret", "*.docker-secret"]);
    expect(state.readHandle && (state.readHandle as ReadHandle & { closeCalls: number }).closeCalls).toBe(1);
    expect(state.failed).toContain("k");

    state.isFileForbidden = () => false;
    state.sendFileMode = "throw";
    const sendFailure = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(sendFailure);
    expect(statusOf(sendFailure)).toBe(500);
    expect(state.failed).toContain("k");

    state.sendFileMode = "stream";
    state.isFileForbidden = () => false;
    state.checkFileName = () => true;
    state.checkResult = () => true;
    state.openFileForRead = async (name: string): Promise<ReadResult> => {
      const handle = makeReadHandle();
      state.readHandle = handle;
      return { absolutePath: "/abs/" + name, handle, stats: { size: 5 } };
    };
    state.sendFileMode = "throw";
    const headersSent = makeCtx({ key: "k", fileName: "file.txt" }, {}, undefined, true);
    await handler(headersSent);
    expect(headersSent.body).toBeUndefined();
  });

  it("无 accessGrant 成功下载、不取消会话且不删除任务", async () => {
    state.consumeMission = makeMission({ accessGrantUuid: undefined });
    state.instances.set("instance-1", makeInstance());
    const handler = route("GET", "/download/:key/:fileName");
    const ctx = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(ctx);
    expect(state.downloadBegin).toEqual([]);
    expect(state.downloadAttach).toEqual([]);
    expect(state.downloadCancel).toEqual([]);
    expect(state.deletedMissions).not.toContain("k");
    expect(state.failed).toEqual([]);
    expect(state.sendFileCalls.length).toBe(1);
  });

  it("有 accessGrant 成功下载时 attach 会话；无 onStream 时取消并删除任务", async () => {
    state.consumeMission = makeMission();
    state.instances.set("instance-1", makeInstance());
    const handler = route("GET", "/download/:key/:fileName");
    const ctx = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(ctx);
    expect(state.downloadBegin).toHaveLength(1);
    expect(state.downloadAttach).toHaveLength(1);
    expect(state.downloadCancel).toEqual([]);
    expect(state.deletedMissions).not.toContain("k");

    state.consumeMission = makeMission();
    state.sendFileMode = "none";
    const noStream = makeCtx({ key: "k", fileName: "file.txt" });
    await handler(noStream);
    expect(state.downloadCancel).toHaveLength(1);
    expect(state.downloadAttach).toHaveLength(1);
    expect(state.deletedMissions).toContain("k");
  });
});

describe("覆盖率补充：instance-file-router POST upload", () => {
  const uploadHandler = (): ((ctx: FakeCtx) => Promise<unknown>) => route("POST", "/upload/:key");

  it("覆盖无任务、无实例、无文件与多文件/单文件分支", async () => {
    const noTask = makeCtx({ key: "k" });
    await uploadHandler()(noTask);
    expect(statusOf(noTask)).toBe(500);
    expect(noTask.body).toMatchObject({ code: "FILE_TASK_NOT_FOUND" });
    expect(state.deletedMissions).toContain("k");

    state.takeMission = makeMission();
    const noInstance = makeCtx({ key: "k" });
    await uploadHandler()(noInstance);
    expect(statusOf(noInstance)).toBe(500);

    state.instances.set("instance-1", makeInstance());
    const noFile = makeCtx({ key: "k" });
    await uploadHandler()(noFile);
    expect(statusOf(noFile)).toBe(500);
    expect(state.clearUploadFilesCalls).toEqual([]);
    expect(state.uploadCancel).toHaveLength(1);

    state.openTempHandle = makeReadHandle();
    state.writeHandle = makeWriteHandle();
    const single = makeCtx({ key: "k" }, {}, { filepath: "/tmp/upload", originalFilename: "name.txt" });
    await uploadHandler()(single);
    expect(single.body).toBe("OK");
    expect(state.clearUploadFilesCalls).toHaveLength(1);

    state.openTempHandle = makeReadHandle();
    state.writeHandle = makeWriteHandle();
    const multiple = makeCtx({ key: "k" }, {}, [
      { filepath: "/tmp/upload1", originalFilename: "one.txt" },
      { filepath: "/tmp/upload2", originalFilename: "two.txt" },
    ]);
    await uploadHandler()(multiple);
    expect(multiple.body).toBe("OK");
    expect(state.clearUploadFilesCalls).toHaveLength(2);
  });

  it("覆盖非法文件名、非法目标、解压与 overwrite 冲突重命名", async () => {
    state.takeMission = makeMission();
    state.instances.set("instance-1", makeInstance());
    state.checkFileName = () => false;
    const badName = makeCtx({ key: "k" }, {}, { filepath: "/tmp/upload", originalFilename: "bad/name" });
    await uploadHandler()(badName);
    expect(statusOf(badName)).toBe(500);

    state.checkFileName = () => true;
    state.checkPath = () => false;
    const badTarget = makeCtx({ key: "k" }, {}, { filepath: "/tmp/upload", originalFilename: "name.txt" });
    await uploadHandler()(badTarget);
    expect(statusOf(badTarget)).toBe(500);
    expect(state.uploadCancel).toHaveLength(2);

    state.checkPath = () => true;
    state.fsExists = () => true;
    state.openTempHandle = makeReadHandle();
    state.writeHandle = makeWriteHandle();
    const overwriteTrue = makeCtx(
      { key: "k" },
      { overwrite: "true" },
      {
        filepath: "/tmp/upload",
        originalFilename: "name.txt",
      }
    );
    await uploadHandler()(overwriteTrue);
    expect(overwriteTrue.body).toBe("OK");

    state.fsExistsCalls = [];
    state.fsExists = (): boolean => state.fsExistsCalls.length < 3;
    state.openTempHandle = makeReadHandle();
    state.writeHandle = makeWriteHandle();
    const collision = makeCtx(
      { key: "k" },
      { overwrite: "false" },
      {
        filepath: "/tmp/upload",
        originalFilename: "name.txt",
      }
    );
    await uploadHandler()(collision);
    expect(collision.body).toBe("OK");
    expect(state.fsExistsCalls.some((target) => target.includes("name-copy-2.txt"))).toBe(true);

    state.fsExists = () => false;
    state.openTempHandle = makeReadHandle();
    state.writeHandle = makeWriteHandle();
    const unzip = makeCtx(
      { key: "k" },
      { unzip: "1", code: "zipcode" },
      {
        filepath: "/tmp/upload",
        originalFilename: "archive.zip",
      }
    );
    await uploadHandler()(unzip);
    expect(unzip.body).toBe("OK");
    expect(state.unzipCalls.length).toBe(1);
    expect(state.unzipCalls[0]?.target).toBe(".");
    expect(state.unzipCalls[0]?.code).toBe("zipcode");
  });

  it("覆盖打开临时文件失败、写流失败、owner 失败与 headers 回调", async () => {
    state.takeMission = makeMission();
    state.instances.set("instance-1", makeInstance());
    state.openTempThrows = true;
    const openFailure = makeCtx({ key: "k" }, {}, { filepath: "/tmp/upload", originalFilename: "name.txt" });
    await uploadHandler()(openFailure);
    expect(statusOf(openFailure)).toBe(500);

    state.openTempThrows = false;
    state.openTempHandle = makeReadHandle();
    state.writeHandle = makeWriteHandle();
    state.uploadAssertThrows = true;
    const writeFailure = makeCtx({ key: "k" }, {}, { filepath: "/tmp/upload", originalFilename: "name.txt" });
    await uploadHandler()(writeFailure);
    expect(statusOf(writeFailure)).toBe(500);
    expect(state.writeHandle && (state.writeHandle as WriteHandle & { truncateCalls: number[] }).truncateCalls).toEqual(
      [0]
    );

    state.uploadAssertThrows = false;
    state.resolveOwnerThrows = true;
    const managersBeforeOwnerFailure = state.fileManagerNewCalls.length;
    const ownerFailure = makeCtx({ key: "k" }, {}, { filepath: "/tmp/upload", originalFilename: "name.txt" });
    await uploadHandler()(ownerFailure);
    expect(statusOf(ownerFailure)).toBe(500);
    expect(state.fileManagerNewCalls.length).toBe(managersBeforeOwnerFailure);

    state.resolveOwnerThrows = false;
    state.resolveOwnerResult = { uid: 1, gid: 2 };
    state.openTempHandle = makeReadHandle();
    state.writeHandle = makeWriteHandle();
    const ownerSuccess = makeCtx({ key: "k" }, {}, { filepath: "/tmp/upload", originalFilename: "name.txt" });
    await uploadHandler()(ownerSuccess);
    expect(ownerSuccess.body).toBe("OK");
    expect(state.fileManagerNewCalls.some((call) => call[3] === state.resolveOwnerResult)).toBe(true);
  });
});

function registerWriter(writer: UploadWriterLike, id: string): void {
  writer.id = id;
  state.registry.set(id, writer);
}

describe("覆盖率补充：instance-file-router POST upload-new", () => {
  const uploadNew = (): ((ctx: FakeCtx) => Promise<unknown>) => route("POST", "/upload-new/:key");

  it("停止续传：覆盖缺失 writer、令牌、目标校验与成功", async () => {
    const missing = makeCtx({ key: "missing" }, { stop: "1" });
    await uploadNew()(missing);
    expect(statusOf(missing)).toBe(500);
    expect(state.deletedMissions).toContain("missing");

    const writer = new FakeUploadWriter(
      "instance-1",
      "/cwd",
      "file.txt",
      4,
      false,
      "",
      "/cwd/uploads/file.txt",
      "cap",
      Date.now() + 600000,
      undefined,
      undefined,
      "grant-1"
    );
    writer.stopToken = "stop-token";
    registerWriter(writer, "writer-stop");
    state.matchesToken = () => false;
    const badToken = makeCtx({ key: "writer-stop" }, { stop: "1", stopToken: "wrong" });
    await uploadNew()(badToken);
    expect(statusOf(badToken)).toBe(500);

    state.matchesToken = () => true;
    state.checkPath = () => false;
    const badTarget = makeCtx({ key: "writer-stop" }, { stop: "1", stopToken: "stop-token" });
    await uploadNew()(badTarget);
    expect(statusOf(badTarget)).toBe(500);

    state.checkPath = () => true;
    const ok = makeCtx({ key: "writer-stop" }, { stop: "1", stopToken: "stop-token" });
    await uploadNew()(ok);
    expect(ok.body).toBe("OK");
    expect(state.writer.stopCalls).toContain(writer);
    expect(state.registryDeleteCalls).toContain("writer-stop");
    expect(state.fileLocks.length).toBeGreaterThan(0);

    state.writer.stopThrows = true;
    const stopFailed = makeCtx({ key: "writer-stop" }, { stop: "1", stopToken: "stop-token" });
    state.registry.set("writer-stop", writer);
    await uploadNew()(stopFailed);
    expect(statusOf(stopFailed)).toBe(500);
  });

  it("非停止路径：无任务、无实例、非法大小、失效 writer id 与锁失败", async () => {
    const invalidQuery = makeCtx({ key: "k" }, { filename: ["not-a-string"] });
    await uploadNew()(invalidQuery);
    expect(statusOf(invalidQuery)).toBe(500);
    expect(invalidQuery.body).toMatchObject({ code: "FILE_INVALID_REQUEST" });

    const noMission = makeCtx({ key: "k" }, { filename: "file.txt" });
    await uploadNew()(noMission);
    expect(statusOf(noMission)).toBe(500);
    expect(noMission.body).toMatchObject({ code: "FILE_TASK_NOT_FOUND" });

    state.takeMission = makeMission();
    const noInstance = makeCtx({ key: "k" }, { filename: "file.txt" });
    await uploadNew()(noInstance);
    expect(statusOf(noInstance)).toBe(500);

    state.instances.set("instance-1", makeInstance());
    state.assertValidUploadSizeThrows = true;
    const badSize = makeCtx({ key: "k" }, { filename: "file.txt", size: "x" });
    await uploadNew()(badSize);
    expect(statusOf(badSize)).toBe(500);

    state.assertValidUploadSizeThrows = false;
    const missingId = makeCtx({ key: "k" }, { filename: "file.txt", size: "4", expectedUploadId: "missing" });
    await uploadNew()(missingId);
    expect(statusOf(missingId)).toBe(500);

    state.lockThrows = true;
    const lockFailure = makeCtx({ key: "k" }, { filename: "file.txt", size: "4" });
    await uploadNew()(lockFailure);
    expect(statusOf(lockFailure)).toBe(500);
    expect(state.uploadCancel.length).toBeGreaterThan(0);
  });

  it("创建新 writer 并覆盖解压前等待、accessGrant 裁剪与全局实例", async () => {
    state.takeMission = makeMission({ accessGrantUuid: "   " });
    state.instances.set("instance-1", makeInstance({ instanceUuid: "global0001" }));
    state.writer.assertActiveThrows = true;
    const afterLockFailure = makeCtx({ key: "k" }, { filename: "file.txt", size: "4" });
    await uploadNew()(afterLockFailure);
    expect(statusOf(afterLockFailure)).toBe(500);
    expect(afterLockFailure.body).toMatchObject({ code: "UPLOAD_LEASE_EXPIRED" });
    expect(state.writer.constructors.length).toBe(1);
    expect(state.writer.constructors[0]?.[11]).toBeUndefined();
    expect(state.writer.initCalls.length).toBe(1);
    expect(state.uploadCancel.length).toBe(1);

    state.writer.assertActiveThrows = false;
    state.takeMission = makeMission();
    state.instances.set("instance-1", makeInstance());
    const created = makeCtx({ key: "k" }, { filename: "file.txt", size: "4" });
    await uploadNew()(created);
    expect(created.body).toMatchObject({ status: 200 });
    const body = created.body as { status?: number; data?: { id?: string } };
    expect(body.status).toBe(200);
    expect(body.data?.id).toBe("writer-1");
    expect(state.writer.completeCalls.length).toBeGreaterThan(0);
    expect(state.uploadCancel.length).toBeGreaterThan(0);
  });

  it("续传：无 id 时按路径续约、授权不匹配、大小不同重建与 init 失败", async () => {
    state.takeMission = makeMission();
    state.instances.set("instance-1", makeInstance());
    const existing = new FakeUploadWriter(
      "instance-1",
      "/cwd",
      "file.txt",
      4,
      false,
      "",
      "/cwd/uploads/file.txt",
      "cap",
      Date.now() + 600000,
      undefined,
      undefined,
      "grant-1"
    );
    registerWriter(existing, "existing-1");
    const renewed = makeCtx({ key: "k" }, { filename: "file.txt", size: "4" });
    await uploadNew()(renewed);
    expect(renewed.body).toMatchObject({ status: 200 });
    expect(state.writer.renewCalls.some((call) => call.writer === existing)).toBe(true);
    expect(state.writer.getPathCalls.length).toBeGreaterThan(0);

    state.writer.matchesAccessGrant = () => false;
    const mismatch = makeCtx({ key: "k" }, { filename: "file.txt", size: "4" });
    await uploadNew()(mismatch);
    expect(statusOf(mismatch)).toBe(500);
    state.writer.matchesAccessGrant = () => true;

    const beforeStop = state.writer.stopCalls.length;
    const sizeChanged = makeCtx({ key: "k" }, { filename: "file.txt", size: "5" });
    await uploadNew()(sizeChanged);
    expect(sizeChanged.body).toMatchObject({ status: 200 });
    expect(state.writer.stopCalls.length).toBeGreaterThan(beforeStop);
    expect(state.writer.constructors.length).toBeGreaterThan(0);

    state.writer.initThrows = true;
    const initFailure = makeCtx({ key: "k" }, { filename: "file2.txt", size: "4" });
    await uploadNew()(initFailure);
    expect(statusOf(initFailure)).toBe(500);
    expect(state.registryDeleteCalls.length).toBeGreaterThan(0);
    state.writer.initThrows = false;
  });

  it("续传：指定 id 续约、大小变化拒绝、writer 两次查询不一致与 resume 校验失败", async () => {
    state.takeMission = makeMission();
    state.instances.set("instance-1", makeInstance());
    const existing = new FakeUploadWriter(
      "instance-1",
      "/cwd",
      "file.txt",
      4,
      false,
      "",
      "/cwd/uploads/file.txt",
      "cap",
      Date.now() + 600000,
      undefined,
      undefined,
      "grant-1"
    );
    registerWriter(existing, "existing-id");
    const renewed = makeCtx({ key: "k" }, { filename: "file.txt", size: "4", expectedUploadId: "existing-id" });
    await uploadNew()(renewed);
    expect(renewed.body).toMatchObject({ status: 200 });
    expect(state.writer.renewCalls.some((call) => call.writer === existing)).toBe(true);

    const sizeChanged = makeCtx({ key: "k" }, { filename: "file.txt", size: "5", expectedUploadId: "existing-id" });
    await uploadNew()(sizeChanged);
    expect(statusOf(sizeChanged)).toBe(500);

    state.writer.assertActiveThrows = true;
    const leaseInactive = makeCtx({ key: "k" }, { filename: "file.txt", size: "4", expectedUploadId: "existing-id" });
    await uploadNew()(leaseInactive);
    expect(statusOf(leaseInactive)).toBe(500);
    expect(leaseInactive.body).toMatchObject({ code: "UPLOAD_LEASE_EXPIRED" });
    state.writer.assertActiveThrows = false;

    state.assertResumeThrows = true;
    const resumeFailure = makeCtx({ key: "k" }, { filename: "file.txt", size: "4", expectedUploadId: "existing-id" });
    await uploadNew()(resumeFailure);
    expect(statusOf(resumeFailure)).toBe(500);
    state.assertResumeThrows = false;

    const other = new FakeUploadWriter(
      "instance-1",
      "/cwd",
      "file.txt",
      4,
      false,
      "",
      "/cwd/uploads/file.txt",
      "cap",
      Date.now() + 600000,
      undefined,
      undefined,
      "grant-1"
    );
    registerWriter(other, "other");
    let lookups = 0;
    state.registryGetImpl = (id: string): UploadWriterLike | undefined => {
      lookups += 1;
      if (id !== "existing-id") return state.registry.get(id);
      return lookups === 1 ? existing : other;
    };
    const changedWriter = makeCtx({ key: "k" }, { filename: "file.txt", size: "4", expectedUploadId: "existing-id" });
    await uploadNew()(changedWriter);
    expect(statusOf(changedWriter)).toBe(500);
  });
});

describe("覆盖率补充：instance-file-router POST upload-piece", () => {
  const uploadPiece = (): ((ctx: FakeCtx) => Promise<unknown>) => route("POST", "/upload-piece/:id");

  it("覆盖无文件、缺失 writer、无效令牌与成功分片", async () => {
    const noFile = makeCtx({ id: "writer-1" });
    await uploadPiece()(noFile);
    expect(statusOf(noFile)).toBe(500);
    expect(state.clearUploadFilesCalls).toEqual([]);

    const missing = makeCtx({ id: "missing" }, { offset: "0" }, [
      { filepath: "/tmp/piece", originalFilename: "piece.bin" },
    ]);
    await uploadPiece()(missing);
    expect(statusOf(missing)).toBe(500);
    expect(state.clearUploadFilesCalls).toHaveLength(1);

    const writer = new FakeUploadWriter(
      "instance-1",
      "/cwd",
      "file.bin",
      8,
      false,
      "",
      "/cwd/uploads/file.bin",
      "cap",
      Date.now() + 600000,
      undefined,
      undefined,
      "grant-1"
    );
    writer.stopToken = "stop-token";
    registerWriter(writer, "writer-piece");
    state.matchesToken = () => false;
    const badToken = makeCtx(
      { id: "writer-piece" },
      { offset: "0", uploadToken: "bad" },
      {
        filepath: "/tmp/piece",
        originalFilename: "piece.bin",
      }
    );
    await uploadPiece()(badToken);
    expect(statusOf(badToken)).toBe(500);

    state.matchesToken = () => true;
    state.openTempHandle = makeReadHandle();
    const success = makeCtx(
      { id: "writer-piece" },
      { offset: "4", uploadToken: "token" },
      {
        filepath: "/tmp/piece",
        originalFilename: "piece.bin",
      }
    );
    await uploadPiece()(success);
    expect(success.body).toBe("OK");
    expect(state.writer.writeFromHandleCalls.length).toBe(1);
    expect(state.writer.writeFromHandleCalls[0]?.sourceHandle).toBe(state.openTempHandle);
    expect(state.writer.writeFromHandleCalls[0]?.offset).toBe(4);
    expect(state.writer.writeFromHandleCalls[0]?.length).toBe(5);
    expect(state.clearUploadFilesCalls).toHaveLength(3);
  });

  it("覆盖 writer 租约失败、临时文件失败、锁失败与写分片失败", async () => {
    const writer = new FakeUploadWriter(
      "instance-1",
      "/cwd",
      "file.bin",
      8,
      false,
      "",
      "/cwd/uploads/file.bin",
      "cap",
      Date.now() + 600000,
      undefined,
      undefined,
      "grant-1"
    );
    registerWriter(writer, "writer-piece");
    state.matchesToken = () => true;

    state.writer.assertActiveThrows = true;
    const leaseFailure = makeCtx(
      { id: "writer-piece" },
      { offset: "0" },
      {
        filepath: "/tmp/piece",
        originalFilename: "piece.bin",
      }
    );
    await uploadPiece()(leaseFailure);
    expect(statusOf(leaseFailure)).toBe(500);
    expect(leaseFailure.body).toMatchObject({ code: "UPLOAD_LEASE_EXPIRED" });
    state.writer.assertActiveThrows = false;

    state.openTempThrows = true;
    const tempFailure = makeCtx(
      { id: "writer-piece" },
      { offset: "0" },
      {
        filepath: "/tmp/piece",
        originalFilename: "piece.bin",
      }
    );
    await uploadPiece()(tempFailure);
    expect(statusOf(tempFailure)).toBe(500);
    state.openTempThrows = false;

    state.openTempHandle = makeReadHandle();
    state.lockThrows = true;
    const lockFailure = makeCtx(
      { id: "writer-piece" },
      { offset: "0" },
      {
        filepath: "/tmp/piece",
        originalFilename: "piece.bin",
      }
    );
    await uploadPiece()(lockFailure);
    expect(statusOf(lockFailure)).toBe(500);
    state.lockThrows = false;

    state.openTempHandle = makeReadHandle();
    state.writer.writeThrows = true;
    const writeFailure = makeCtx(
      { id: "writer-piece" },
      { offset: "0" },
      {
        filepath: "/tmp/piece",
        originalFilename: "piece.bin",
      }
    );
    await uploadPiece()(writeFailure);
    expect(statusOf(writeFailure)).toBe(500);
    expect(state.clearUploadFilesCalls.length).toBeGreaterThan(0);
  });
});
