/**
 * 跨模块契约测试：`POST /upload-piece/:id` 必须按 `UploadWriter.writeFromHandle(sourceHandle, offset, length)`
 * 的真实签名调用上传写入器。
 *
 * 与按模块桩化的单元测试不同，本用例使用真实的路由处理器、真实的 UploadWriter、真实的临时文件校验与
 * 路径锁，仅替换上传任务表（按 id 取出 writer）与令牌校验，从而验证“调用点 ↔ 实现”的跨模块契约。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

interface RouterLayer {
  methods: string[];
  path: string;
  stack: Array<(ctx: unknown) => Promise<unknown>>;
}
interface Router {
  stack: RouterLayer[];
}
interface UploadWriterInstance {
  id: string | undefined;
  writeFromHandle(sourceHandle: unknown, offset: number, length: number): Promise<void>;
  init(): Promise<void>;
  releaseWriterResources(): Promise<void>;
}
interface UploadWriterModule {
  default: new (
    instanceUuid: string,
    cwd: string,
    filename: string,
    size: number,
    unzip: boolean,
    zipCode: string,
    pathInput: string,
    capability: string,
    leaseValue: unknown,
    trustedOwner: unknown,
    withUnzipTreeOperationLease: unknown,
    accessGrantUuid: string | undefined,
    globalConfiguration: unknown,
    uploadManager: unknown
  ) => UploadWriterInstance;
}
interface UploadManagerModule {
  matchesUploadToken(writer: unknown, token: unknown): boolean;
}

describe("upload-piece 跨模块契约（真实 UploadWriter）", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fm-upload-piece-"));
  const targetPath = path.join(tmpDir, "target.bin");
  const chunkPath = path.join(tmpDir, "chunk.bin");
  const writerId = "contract-writer";
  const uploadManager = api<UploadManagerModule>("files/upload/upload-manager");
  const originalMatchesToken = uploadManager.matchesUploadToken;
  const routerModule = api<{
    createInstanceFileRouter(): Router;
    configureTransferServices(services: unknown): void;
  }>("server/files-api/instance-file-router");
  const router = routerModule.createInstanceFileRouter();
  const writerUploadManager = { delete: (_id: string): boolean => true };
  const Writer = api<UploadWriterModule>("files/upload/upload-lease-expired").default;
  const globalConfiguration = api<{ createGlobalConfiguration(): unknown }>(
    "platform/global-config"
  ).createGlobalConfiguration();
  let writer: UploadWriterInstance;

  beforeAll(async () => {
    fs.writeFileSync(chunkPath, Buffer.from("abc"));
    writer = new Writer(
      "contract-instance",
      tmpDir,
      "target.bin",
      5,
      false,
      "utf-8",
      targetPath,
      "contract-capability",
      Date.now() + 600000,
      undefined,
      undefined,
      undefined,
      globalConfiguration,
      writerUploadManager
    );
    await writer.init();
    const instanceTasks = api<{
      createInstanceTasks(globalConfiguration?: unknown): unknown;
    }>("instances/lifecycle/instance-tasks").createInstanceTasks(globalConfiguration);
    routerModule.configureTransferServices({
      globalConfiguration,
      instanceTasks,
      uploadManager: {
        get: (id: string): unknown => (id === writerId ? writer : undefined),
        delete: (): boolean => true,
        add: (): string => "",
        getByPath: (): unknown => undefined,
        getByPathInside: (): unknown[] => [],
      },
    });
    uploadManager.matchesUploadToken = (): boolean => true;
  });

  afterAll(async () => {
    uploadManager.matchesUploadToken = originalMatchesToken;
    await writer.releaseWriterResources().catch(() => undefined);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("以 (sourceHandle, offset, length) 顺序写入真实文件并标记上传区间", async () => {
    const layer = router.stack.find((item) => item.methods.includes("POST") && item.path === "/upload-piece/:id");
    expect(layer).toBeDefined();
    const handler = layer!.stack[0]!;
    const ctx = {
      params: { id: writerId },
      query: { offset: "2", uploadToken: "token" },
      request: { files: { file: { filepath: chunkPath, originalFilename: "chunk.bin" } } },
      body: undefined as unknown,
      status: 200,
      res: { headersSent: false },
      response: { set: (): void => undefined },
    };
    await handler(ctx);
    expect(ctx.body).toBe("OK");
    await writer.releaseWriterResources();
    const content = fs.readFileSync(targetPath);
    expect(content.length).toBe(5);
    expect(content.subarray(0, 2).toString("latin1")).toBe("\u0000\u0000");
    expect(content.subarray(2, 5).toString("utf8")).toBe("abc");
  });
});
