import __fly_ext_0 from "@flymanager/runtime-ports/crypto";
import __fly_ext_1 from "@flymanager/runtime-ports/fs-promises";
/**
 * Polaris 导入路由（prepare/publish/write/verify）（files 模块）。
 */

/** Polaris 路由请求体（字段随 action 不同，均做运行时校验）。 */
interface PolarisRequest {
  instanceUuid?: unknown;
  action?: unknown;
  job_id?: unknown;
  roots?: unknown;
  path?: unknown;
  offset?: unknown;
  content?: unknown;
  size?: unknown;
  sha256?: unknown;
  adminCapability?: unknown;
  allowSensitiveFields?: unknown;
  [key: string]: unknown;
}

interface NavigationRouter {
  routerApp: {
    on(event: string, handler: (payload: unknown, request: PolarisRequest) => unknown): void;
  };
}

interface PathLockCoordinator {
  withFilePathLock(instanceUuid: string, targetPath: string, action: () => Promise<unknown>): Promise<unknown>;
}

import type { InstanceTasksInstance } from "../../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_2 from "../../shared/error-shape.js";
import __fly_dep_4 from "../../security/daemon-admin-capability.js";
import __fly_dep_5 from "../../files/manager/windows-get-manager.js";
import __fly_dep_7 from "../../shared/socket-packet-response.js";
import __fly_dep_8 from "../../files/manager/new.js";

let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  const rawErrorCode = __fly_dep_2.rawErrorCode;
  const crypto = __fly_ext_0;
  const security = __fly_dep_4;
  const file = __fly_dep_5;

  function register(
    routerApp: NavigationRouter["routerApp"],
    services?: {
      pathLocks?: PathLockCoordinator;
      instanceTasks?: InstanceTasksInstance;
      globalConfiguration?: GlobalConfigurationInstance;
    }
  ): void {
    const navigation = { routerApp };
    const instanceTasks = services?.instanceTasks;
    if (!instanceTasks)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/polaris-prepare-publish] instanceTasks service is required"
      );
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/files-api/polaris-prepare-publish] globalConfiguration service is required"
      );
    const socketBase = __fly_dep_7;
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };

    let localPathLocks: PathLockCoordinator | null = null;
    function getPathLocks(): PathLockCoordinator {
      const injected = services?.pathLocks;
      if (injected) return injected;
      localPathLocks ||= new __fly_dep_8.FileLockCoordinator();
      return localPathLocks;
    }

    function assertValidImportPath(value: unknown): string {
      if (
        typeof value !== "string" ||
        !value ||
        value.length > 2048 ||
        value
          .split("/")
          .some(
            (part) =>
              !part ||
              /[\\:\x00-\x1f\x7f]/.test(part) ||
              [".", ".."].includes(part.normalize("NFKC")) ||
              /[. ]$/.test(part)
          )
      ) {
        throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Invalid import path");
      }
      if (value.split("/")[0]!.toLowerCase() === ".polaris-import") {
        throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Reserved import path");
      }
      return value;
    }

    navigation.routerApp.on("polaris/import", async (payload: unknown, request: PolarisRequest) => {
      try {
        security.requireAdminCapability(request, globalConfiguration.config.adminKey);
        const ctx = instanceTasks.getInstance(String(request.instanceUuid || ""));
        if (!ctx || ctx.status() !== 0 || ctx.config.polarisReviewHold !== true) {
          throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Import requires a stopped instance under review");
        }
        const jobId = String(request.job_id || "");
        if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
          throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Invalid import job");
        }
        const manager = await file.getWritableFileManager(ctx.instanceUuid, instanceTasks, globalConfiguration);
        const root = ".polaris-import/" + jobId;
        const result = await getPathLocks().withFilePathLock(ctx.instanceUuid, ctx.absoluteCwdPath(), async () => {
          if (ctx.status() !== 0 || ctx.config.polarisReviewHold !== true) {
            throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Import state changed");
          }
          for (const dir of [".polaris-import", root, root + "/files", root + "/bootstrap"]) {
            await manager.mkdir(dir);
          }
          if (request.action === "prepare") {
            return { ready: true };
          }
          const exists = async (targetPath: string): Promise<boolean> => {
            try {
              await __fly_ext_1.lstat(targetPath);
              return true;
            } catch (err) {
              if (rawErrorCode(err) === "ENOENT") return false;
              throw err;
            }
          };
          if (request.action === "publish") {
            if (!Array.isArray(request.roots) || request.roots.length > 10000) {
              throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Invalid import roots");
            }
            for (const item of request.roots) {
              const name = assertValidImportPath(item);
              if (name.includes("/")) {
                throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Invalid import root");
              }
              const sourcePath = manager.toAbsolutePath(root + "/files/" + name);
              const destinationPath = manager.toAbsolutePath(name);
              const bootstrapPath = manager.toAbsolutePath(root + "/bootstrap/" + name);
              if (await exists(sourcePath)) {
                if (await exists(destinationPath)) {
                  if (await exists(bootstrapPath)) {
                    throw new AppError(
                      "POLARIS_PREPARE_PUBLISH_ERROR",
                      "Import destination changed; administrator review required"
                    );
                  }
                  await manager.move(name, root + "/bootstrap/" + name);
                }
                await manager.move(root + "/files/" + name, name);
              } else if (!(await exists(destinationPath))) {
                throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Import data is missing");
              }
            }
            return { published: true };
          }
          const relative = assertValidImportPath(request.path);
          const target = root + "/files/" + relative;
          const parts = target.split("/");
          for (let index = 1; index < parts.length; index += 1) {
            await manager.mkdir(parts.slice(0, index).join("/"));
          }
          if (request.action === "directory") {
            await manager.mkdir(target);
            return { ok: true };
          }
          if (request.action === "write") {
            const offset = Number(request.offset);
            if (
              !Number.isSafeInteger(offset) ||
              offset < 0 ||
              offset > 107374182400 ||
              typeof request.content !== "string" ||
              request.content.length > 350000 ||
              !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(request.content)
            ) {
              throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Invalid import chunk");
            }
            const buffer = Buffer.from(request.content, "base64");
            const writer = await manager.openFileForWrite(target, false);
            try {
              const stat = await writer.handle.stat();
              if (stat.size < offset) throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Import offset mismatch");
              let written = 0;
              if (stat.size > offset) {
                const reader = await manager.openFileForRead(target);
                try {
                  written = Math.min(buffer.length, stat.size - offset);
                  const existing = Buffer.alloc(written);
                  if (
                    (await reader.handle.read(existing, 0, written, offset)).bytesRead !== written ||
                    !existing.equals(buffer.subarray(0, written))
                  ) {
                    throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Import source changed");
                  }
                } finally {
                  await reader.handle.close();
                }
              }
              while (written < buffer.length) {
                const outcome = await writer.handle.write(buffer, written, buffer.length - written, offset + written);
                if (!outcome.bytesWritten) throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Import write stalled");
                written += outcome.bytesWritten;
              }
              if (written > 0) await writer.handle.sync();
              return { offset: offset + buffer.length };
            } finally {
              await writer.handle.close();
            }
          }
          if (request.action === "verify") {
            const reader = await manager.openFileForRead(target);
            try {
              const hash = crypto.createHash("sha256");
              let size = 0;
              for await (const chunk of reader.handle.createReadStream({ autoClose: false })) {
                const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                hash.update(buffer);
                size += buffer.length;
              }
              const sha256 = hash.digest("hex");
              if (size !== request.size || sha256 !== request.sha256) {
                throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Import file verification failed");
              }
              return { verified: true, size, sha256 };
            } finally {
              await reader.handle.close();
            }
          }
          throw new AppError("POLARIS_PREPARE_PUBLISH_ERROR", "Unsupported import action");
        });
        socket.response(payload, result);
      } catch (err) {
        socket.responseError(payload, err instanceof Error ? err : new Error("Import failed"));
      }
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
