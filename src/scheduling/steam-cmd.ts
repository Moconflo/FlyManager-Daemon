import __fly_ext_1 from "../platform/file-system.js";
import __fly_ext_2 from "path";
import __fly_ext_3 from "stream";
import __fly_ext_4 from "stream/promises";
/**
 * SteamCMD 初始化与下载（scheduling 模块）。
 */

import type * as NodeStream from "node:stream";

import type { Stats } from "node:fs";

const MAX_STEAM_CMD_ARCHIVE_BYTES = 134217728;

interface FsExtraLike {
  mkdirSync(dir: string, options: { recursive?: boolean; mode?: number }): void;
  lstatSync(target: string): Stats;
  existsSync(target: string): boolean;
  chmod(target: string, mode: number): Promise<void>;
  remove(target: string): Promise<void>;
}

import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import type { HttpClientPort, HttpClientStreamResponse } from "@flymanager/contracts/types";
import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_2 from "../platform/pty-path-frpc.js";
import __fly_dep_3 from "../platform/log4js-max-log.js";
import __fly_dep_4 from "../files/manager/file-manager.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const AppError = __fly_dep_0.AppError;

  const fsExtra = __fly_ext_1 as unknown as FsExtraLike;
  const path = __fly_ext_2;
  const stream = __fly_ext_3 as unknown as typeof NodeStream;
  const streamPromises = __fly_ext_4;
  const paths = __fly_dep_2;
  const logModule = __fly_dep_3;
  const log = logModule;
  const fileManagerModule = __fly_dep_4;
  const fileManager = fileManagerModule;

  __fly_exp_0 = MAX_STEAM_CMD_ARCHIVE_BYTES;

  class BoundedDownloadStream extends stream.Transform {
    receivedBytes = 0;

    override _transform(
      chunk: Buffer,
      _encoding: BufferEncoding,
      callback: (error?: Error | null, data?: Buffer) => void
    ): void {
      // Node 默认 decodeStrings=true：字符串分块在进入 _transform 前已转为 Buffer。
      const length = chunk.length;
      if (length > MAX_STEAM_CMD_ARCHIVE_BYTES - this.receivedBytes) {
        callback(new Error("SteamCMD archive exceeds its download size limit"));
        return;
      }
      this.receivedBytes += length;
      callback(null, chunk);
    }
  }

  function prepareSteamArchivePath(): string {
    return path.normalize(path.join(process.cwd(), "lib", "tmp_steamcmd.zip"));
  }

  async function downloadSteam(
    url: string,
    globalConfiguration: GlobalConfigurationInstance,
    httpClient: HttpClientPort
  ): Promise<string> {
    const archivePath = prepareSteamArchivePath();
    const relative = path.relative(process.cwd(), archivePath);
    const manager = new fileManager.default(process.cwd(), "utf-8", true, undefined, globalConfiguration);
    let response: HttpClientStreamResponse | undefined;
    log.default.info("Starting Steam command line tool download: " + url + " --> " + archivePath);
    const dir = path.dirname(archivePath);
    fsExtra.mkdirSync(dir, { recursive: true, mode: 448 });
    const dirStat = fsExtra.lstatSync(dir);
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
      throw new AppError("STEAM_CMD_ERROR", "SteamCMD archive directory is not safe");
    }
    let created = false;
    try {
      const currentResponse = await httpClient.request({
        url,
        responseType: "stream",
        timeout: 600000,
        maxContentLength: MAX_STEAM_CMD_ARCHIVE_BYTES,
        maxRedirects: 5,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36 FlyManager/10.0.0",
        },
      });
      response = currentResponse;
      const contentLength = currentResponse.headers["content-length"];
      if (contentLength != null && contentLength !== "") {
        const trimmed = String(Array.isArray(contentLength) ? contentLength[0] : contentLength).trim();
        if (!/^\d+$/.test(trimmed)) {
          throw new AppError("STEAM_CMD_ERROR", "SteamCMD archive has an invalid content length");
        }
        const size = Number(trimmed);
        if (!Number.isSafeInteger(size) || size > MAX_STEAM_CMD_ARCHIVE_BYTES) {
          throw new AppError("STEAM_CMD_ERROR", "SteamCMD archive exceeds its download size limit");
        }
      }
      if (fsExtra.existsSync(archivePath)) {
        const stat = fsExtra.lstatSync(archivePath);
        if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink > 1) {
          throw new AppError("STEAM_CMD_ERROR", "SteamCMD archive path is not safe");
        }
        await manager.delete(relative);
      }
      const writeStream = await manager.createWriteStream(relative);
      created = true;
      await streamPromises.pipeline(currentResponse.data, new BoundedDownloadStream(), writeStream);
      await fsExtra.chmod(archivePath, 493);
      return archivePath;
    } catch (err) {
      if (created) {
        try {
          await manager.delete(relative);
        } catch (cleanupErr) {
          log.default.warn("Failed to remove partial SteamCMD archive:", cleanupErr);
        }
      }
      throw err;
    } finally {
      response?.data.destroy();
    }
  }

  __fly_exp_1 = prepareSteamArchivePath;
  __fly_exp_2 = async function initSteamCmd(
    globalConfiguration: GlobalConfigurationInstance,
    httpClient: HttpClientPort
  ): Promise<void> {
    try {
      if (!fsExtra.existsSync(paths.STEAM_CMD_PATH) && paths.SYSTEM_TYPE === "win32") {
        const archive = await downloadSteam(paths.WINDOWS_STEAM_CMD_URL, globalConfiguration, httpClient);
        await new fileManager.default(process.cwd(), "utf-8", true, undefined, globalConfiguration).unzip(
          archive,
          "lib",
          "utf-8"
        );
        await fsExtra.remove(archive);
      }
    } catch (err) {
      log.default.error("Steam command line tool download failed: " + String(err));
    }
  };
  __fly_exp_3 = downloadSteam;
}
const __fly_api = {
  MAX_STEAM_CMD_ARCHIVE_BYTES: __fly_exp_0,
  prepareSteamArchivePath: __fly_exp_1,
  initSteamCmd: __fly_exp_2,
  downloadSteam: __fly_exp_3,
};
export default __fly_api;
