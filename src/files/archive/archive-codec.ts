import __fly_random_0 from "@flymanager/runtime-ports/random";
import type { ProcessPort, RandomPort } from "@flymanager/contracts/types";
import __fly_process_0 from "@flymanager/runtime-ports/process";
import __fly_ext_2 from "../../platform/file-system.js";
import __fly_ext_3 from "i18next";
import __fly_ext_4 from "path";
import type { FileOwner } from "@flymanager/contracts/types";
import type { I18nextModule } from "../../module-shapes.js";

import type { GlobalConfigurationInstance } from "../../platform/global-config.js";
import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../../instances/lifecycle/start-error-process.js";
import __fly_dep_3 from "../../platform/pty-path-frpc.js";
import __fly_dep_4 from "../../platform/i18next-translate.js";
import __fly_dep_5 from "./archive-security.js";
import __fly_dep_7 from "../../platform/log4js-max-log.js";
import __fly_dep_8 from "./is-zip-format.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const asRecord = __fly_dep_0.asRecord;
  const AppError = __fly_dep_1.AppError;
  interface ArchiveCommand {
    archivePath: string;
    arguments: string[];
    encoding: string;
  }
  interface ArchiveExecResult {
    stdout: string;
    stderr: string;
  }
  __fly_exp_0 = __fly_exp_1 = undefined;
  const fsExtra = __fly_ext_2;
  const utils = __fly_dep_2;
  const i18next = __fly_ext_3 as unknown as I18nextModule;
  const path = __fly_ext_4;
  const paths = __fly_dep_3;
  const i18n = __fly_dep_4;
  const archive = __fly_dep_5;
  const log = __fly_dep_7;
  const archive2 = __fly_dep_8;
  const utf8 = "utf-8";
  /** 归档调用方传入的属主来源可能是未知值；仅接受完整的数值 uid/gid 对。 */
  function fileOwnerOf(value: unknown): FileOwner | undefined {
    const record = asRecord(value);
    const uid = record.uid;
    const gid = record.gid;
    if (
      typeof uid !== "number" ||
      !Number.isSafeInteger(uid) ||
      typeof gid !== "number" ||
      !Number.isSafeInteger(gid)
    ) {
      return undefined;
    }
    return { uid, gid };
  }
  const items = ['"', "'", "?", "|", "&"];
  const items2 = ["ERRORS:", "ERROR:", "Open Errors:", "Missing volume", "Data Error", "Archives with Errors:"];
  const options = {
    invalidName: (0, i18next.t)("TXT_CODE_3aa9f36"),
    exitErr: (0, i18next.t)("TXT_CODE_2be83d36"),
    startErr: (0, i18next.t)("TXT_CODE_37d839a4"),
    timeoutErr: (0, i18next.t)("TXT_CODE_15c07350"),
  };
  class Archive extends Error {}
  function callback(event: string[]): void {
    if (
      event.some(
        (item: string) =>
          !(function (value2: string) {
            return items.every((item7: string) => !value2.includes(item7));
          })(item)
      )
    ) {
      throw new AppError("ARCHIVE_CODEC_ERROR", options.invalidName);
    }
  }
  function callback2(event2: ArchiveCommand, processPort: ProcessPort = __fly_process_0): Promise<boolean> {
    const dirname = path.dirname(event2.archivePath);
    log.default.info(
      "[archive-tool] " + paths.GOLANG_ZIP_PATH + " " + event2.arguments.join(" ") + " (cwd=" + dirname + ")"
    );
    const processWrapper = new utils.ProcessWrapper(
      paths.GOLANG_ZIP_PATH,
      event2.arguments,
      dirname,
      paths.ZIP_TIMEOUT_SECONDS,
      event2.encoding,
      {},
      processPort
    );
    processWrapper.setErrMsg(options);
    return processWrapper.start();
  }
  function callback3(stdout22: string): string {
    const stdout22Match = stdout22.match(/Missing volume\s*:\s*([^\s\n]+)/);
    if (stdout22Match) {
      return (0, i18n.$t)("TXT_CODE_c0401ba7", {
        file: stdout22Match[1],
      });
    } else {
      return (0, i18n.$t)("TXT_CODE_908a4ace");
    }
  }
  function callback4(err22: unknown): string {
    if (err22 instanceof Error) {
      return err22.message;
    } else {
      return String(err22);
    }
  }
  async function callback5(
    filePath122: string,
    output2: string,
    processPort: ProcessPort = __fly_process_0
  ): Promise<boolean> {
    const dirname2 = path.dirname(filePath122);
    const items3 = ["x", filePath122, "-o" + output2, "-aoa"];
    const filePath = ['"' + paths.SEVEN_ZIP_PATH + '"', ...items3.map((item2: string) => '"' + item2 + '"')].join(" ");
    try {
      await fsExtra.ensureDir(output2);
      log.default.info(
        (0, i18n.$t)("TXT_CODE_35d2ee7a", {
          command: filePath,
        })
      );
      const result = await (function (value10: string[], cwd: string): Promise<ArchiveExecResult> {
        return new Promise((callback6, reject) => {
          (0, processPort.execFile)(
            paths.SEVEN_ZIP_PATH,
            value10,
            {
              cwd: cwd,
              timeout: paths.ZIP_TIMEOUT_SECONDS * 1000,
              windowsHide: true,
              encoding: "utf8",
            },
            (err: Error | null, stdout: string, stderr: string) => {
              if (err) {
                reject(err);
              } else {
                callback6(
                  (function (value11: unknown, value12: unknown) {
                    if (value11 && typeof value11 == "object" && "stdout" in value11) {
                      const child = asRecord(value11);
                      return {
                        stdout: String(child.stdout || ""),
                        stderr: String(child.stderr || ""),
                      };
                    }
                    return {
                      stdout: String(value11 || ""),
                      stderr: String(value12 || ""),
                    };
                  })(stdout, stderr)
                );
              }
            }
          );
        });
      })(items3, dirname2);
      stdout2 = result.stdout;
      const message = items2.some((item8: string) => stdout2.includes(item8))
        ? stdout2.includes("Missing volume")
          ? callback3(stdout2)
          : stdout2.includes("Data Error")
            ? (0, i18n.$t)("TXT_CODE_b1ef1d4a")
            : stdout2.includes("Open Errors")
              ? (0, i18n.$t)("TXT_CODE_5778848e")
              : (function (value13) {
                  const items5 =
                    value13
                      .split("\n")
                      .map((item3: string) => item3.trim())
                      .find((item4: string) =>
                        ["ERROR", "Missing volume", "Data Error", "Open Errors", "Archives with Errors"].some(
                          (item9: string) => item4.includes(item9)
                        )
                      ) || String((0, i18n.$t)("TXT_CODE_11ecd5a9") || "");
                  if (items5.length > 100) {
                    return items5.slice(0, 100) + "...";
                  } else {
                    return items5;
                  }
                })(stdout2)
        : null;
      if (message) {
        log.default.error(
          (0, i18n.$t)("TXT_CODE_cacd8840", {
            message: message,
          })
        );
        throw new Archive(message);
      }
      (function (value15: string, warning: string) {
        if (warning.trim()) {
          log.default.warn(
            (0, i18n.$t)("TXT_CODE_8a9c6364", {
              warning: warning,
            })
          );
        }
        if (value15.includes("Everything is Ok")) {
          log.default.info((0, i18n.$t)("TXT_CODE_e96a91cd"));
          return;
        }
        const filePath2 = value15
          .split("\n")
          .filter((item5: string) => item5.trim())
          .slice(-3)
          .join("; ");
        log.default.info(
          (0, i18n.$t)("TXT_CODE_143db7d9", {
            result: filePath2,
          })
        );
      })(result.stdout, result.stderr);
      return true;
    } catch (err2) {
      const fn42 = callback4(err2);
      const message2 =
        err2 instanceof Archive
          ? err2.message
          : (value16 = fn42).includes("Missing volume")
            ? callback3(value16)
            : value16.includes("timeout")
              ? (0, i18n.$t)("TXT_CODE_1d1ec400")
              : value16.includes("ENOENT")
                ? (0, i18n.$t)("TXT_CODE_a0ede210")
                : value16.includes("Command failed")
                  ? (0, i18n.$t)("TXT_CODE_4fb3fad1")
                  : (0, i18n.$t)("TXT_CODE_f460677f");
      log.default.error(
        (0, i18n.$t)("TXT_CODE_1b688710", {
          message: message2,
          details: fn42.slice(0, 200),
        })
      );
      throw new AppError(
        "ARCHIVE_CODEC_ERROR",
        (0, i18n.$t)("TXT_CODE_ec7fc405", {
          message: message2,
        })
      );
    }
    // eslint-disable-next-line no-var -- 保持 var 提升语义，避免先使用后声明
    var stdout2: string;
    // eslint-disable-next-line no-var -- 保持 var 提升语义
    var value16: string;
  }
  async function callback7(
    filePath123: string,
    output3: string,
    event3?: string,
    processPort: ProcessPort = __fly_process_0
  ): Promise<boolean> {
    (function (value20: string) {
      if (!(0, archive2.isZipFormat)(value20)) {
        throw new AppError(
          "ARCHIVE_CODEC_ERROR",
          (0, i18n.$t)("TXT_CODE_69c42450", {
            fileExt: (0, archive2.getFileExtension)(value20),
          })
        );
      }
      if ((0, archive2.isMultiVolume)(value20)) {
        throw new AppError("ARCHIVE_CODEC_ERROR", (0, i18n.$t)("TXT_CODE_91d066aa"));
      }
    })(filePath123);
    try {
      return await callback2(
        (function (archivePath, filePath3, encoding = utf8) {
          return {
            archivePath: archivePath,
            encoding: encoding,
            arguments: [
              "--mode=2",
              "--zipPath=" + path.basename(archivePath),
              "--distDirPath=" + path.normalize(filePath3),
              "--code=" + encoding,
            ],
          };
        })(filePath123, output3, event3),
        processPort
      );
    } catch (err3) {
      const fn43 = callback4(err3);
      log.default.error(
        (0, i18n.$t)("TXT_CODE_842929d0", {
          message: fn43,
        })
      );
      throw new AppError(
        "ARCHIVE_CODEC_ERROR",
        (0, i18n.$t)("TXT_CODE_f0512848", {
          message: fn43,
        })
      );
    }
  }
  __fly_exp_1 = async function (
    filePath4: string,
    items6: string[],
    value22: string,
    value23: Record<string, unknown> = {},
    globalConfigurationArg?: GlobalConfigurationInstance,
    processPort: ProcessPort = __fly_process_0,
    random: RandomPort = __fly_random_0
  ): Promise<boolean> {
    const globalConfiguration = globalConfigurationArg;
    if (!globalConfiguration)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[files/archive/archive-codec] globalConfiguration is required");
    callback([filePath4, ...items6]);
    if (items6.length === 0) {
      throw new AppError("ARCHIVE_CODEC_ERROR", (0, i18next.t)("TXT_CODE_2038ec2c"));
    }
    const filePath5 = path.resolve(filePath4);
    if (items6.some((filePath6: string) => path.resolve(filePath6) === filePath5)) {
      throw new AppError("ARCHIVE_CODEC_ERROR", "DMN-06: archive output cannot also be a compression source");
    }
    const options2 = {
      ...archive.DEFAULT_ARCHIVE_SECURITY,
      ...globalConfiguration.config.archiveSecurity,
    };
    const flymanagerCompress = path.join(path.dirname(filePath5), ".flymanager-compress-");
    const filePath7 = await fsExtra.mkdtemp(flymanagerCompress);
    try {
      await fsExtra.chmod(filePath7, 448);
      await (0, archive.assertExtractedTreeSafe)(filePath7, path.dirname(filePath5), options2);
      const { stagedSources: stagedSources } = await (0, archive.freezeCompressionSources)(
        items6,
        filePath7,
        options2,
        value23.allowDirectories === true
      );
      const filePath8 = path.join(filePath7, ".flymanager-result-" + random.uuid() + ".zip");
      const result2 = await callback2(
        (function (archivePath2, items7, encoding2 = utf8) {
          if (items7.length === 0) {
            throw new AppError("ARCHIVE_CODEC_ERROR", (0, i18next.t)("TXT_CODE_2038ec2c"));
          }
          return {
            archivePath: archivePath2,
            encoding: encoding2,
            arguments: [
              "--mode=1",
              "--code=" + encoding2,
              "--zipPath=" + path.basename(archivePath2),
              ...items7.map((item6: string) => "--file=" + path.basename(item6)),
            ],
          };
        })(filePath8, stagedSources, value22),
        processPort
      );
      if (result2 !== true) {
        throw new AppError("ARCHIVE_CODEC_ERROR", "DMN-06: compression tool did not produce an archive");
      }
      await (0, archive.installIsolatedArchive)(
        filePath8,
        filePath5,
        options2.maxExpandedBytes,
        fileOwnerOf(value23.trustedOwner)
      );
      return true;
    } finally {
      await fsExtra.remove(filePath7);
    }
  };
  __fly_exp_0 = async function (
    value25: string,
    filePath9: string,
    value26?: string,
    value27?: unknown,
    globalConfigurationArg?: GlobalConfigurationInstance,
    processPort: ProcessPort = __fly_process_0
  ): Promise<boolean> {
    const globalConfiguration = globalConfigurationArg;
    if (!globalConfiguration)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[files/archive/archive-codec] globalConfiguration is required");
    callback([value25, filePath9]);
    const options3 = {
      ...archive.DEFAULT_ARCHIVE_SECURITY,
      ...globalConfiguration.config.archiveSecurity,
    };
    const isZipFormat = (0, archive2.isZipFormat)(value25);
    if (!isZipFormat && !options3.allowLegacyNonZipExtraction) {
      throw new AppError(
        "ARCHIVE_CODEC_ERROR",
        "DMN-06: 7z/RAR extraction is disabled until safe entry inspection is available"
      );
    }
    const filePath10 = path.resolve(filePath9);
    const flymanagerExtract = path.join(path.dirname(filePath10), ".flymanager-extract-");
    const filePath11 = await fsExtra.mkdtemp(flymanagerExtract);
    let output = path.join(filePath11, "output");
    try {
      await fsExtra.mkdir(output, {
        mode: 448,
      });
      const filePath12 = path.join(filePath11, "archive" + path.extname(value25).toLowerCase());
      await (0, archive.copyArchiveSourceToIsolation)(value25, filePath12, options3.maxExpandedBytes);
      if (isZipFormat) {
        await (0, archive.inspectZipArchive)(filePath12, filePath10, options3);
      }
      const check7zipStatus = await (0, archive2.check7zipStatus)();
      if (isZipFormat) {
        if (check7zipStatus) {
          try {
            await callback5(filePath12, output, processPort);
          } catch (err4) {
            await fsExtra.remove(output);
            output = path.join(filePath11, "fallback-output");
            await fsExtra.mkdir(output, {
              mode: 448,
            });
            await callback7(filePath12, output, value26 || utf8, processPort);
          }
        } else {
          await callback7(filePath12, output, value26 || utf8, processPort);
        }
      } else {
        if (!check7zipStatus) {
          throw new AppError("ARCHIVE_CODEC_ERROR", "DMN-06: legacy archive extractor is unavailable");
        }
        await callback5(filePath12, output, processPort);
      }
      await (0, archive.assertExtractedTreeSafe)(output, filePath10, options3);
      await (0, archive.mergeIsolatedTree)(output, filePath10, options3, fileOwnerOf(value27));
      return true;
    } finally {
      await fsExtra.remove(filePath11);
    }
  };
}
const __fly_api = {
  decompress: __fly_exp_0,
  compress: __fly_exp_1,
};
export default __fly_api;
