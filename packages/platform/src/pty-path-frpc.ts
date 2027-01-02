/**
 * 运行路径/平台相关常量（platform 模块）。
 */

import * as os from "node:os";
import * as path from "node:path";

const platform = os.platform();
const arch = os.arch();
const ext = platform === "win32" ? ".exe" : "";

function libPath(name: string): string {
  return path.normalize(path.join(process.cwd(), "lib", name));
}

function platformName(base: string): string {
  return base + "_" + platform + "_" + arch + ext;
}

const PTY_PATH = libPath(platformName("pty"));
const FRPC_PATH = libPath(platformName("frpc"));
const FILENAME_BLACKLIST = ["\\", "/", ".", "'", '"', "?", "*", "<", ">"];
const LOCAL_PRESET_LANG_PATH = path.normalize(path.join(process.cwd(), "language"));
const IGNORE = "[IGNORE_LOG]";
const SYSTEM_TYPE = platform;
const ZIP_TIMEOUT_SECONDS = 2400;
const GOLANG_ZIP_PATH = libPath(platformName("file_zip"));
const STEAM_CMD_PATH = libPath(platform === "win32" ? "steamcmd.exe" : "steamcmd_" + arch);
const WINDOWS_STEAM_CMD_URL = "https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip";
const SEVEN_ZIP_NAME = platformName("7z");
const SEVEN_ZIP_PATH = libPath(SEVEN_ZIP_NAME);

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
let __fly_exp_9;
let __fly_exp_10;
let __fly_exp_11;
{
  __fly_exp_0 = PTY_PATH;
  __fly_exp_1 = FRPC_PATH;
  __fly_exp_2 = FILENAME_BLACKLIST;
  __fly_exp_3 = LOCAL_PRESET_LANG_PATH;
  __fly_exp_4 = IGNORE;
  __fly_exp_5 = SYSTEM_TYPE;
  __fly_exp_6 = ZIP_TIMEOUT_SECONDS;
  __fly_exp_7 = GOLANG_ZIP_PATH;
  __fly_exp_8 = STEAM_CMD_PATH;
  __fly_exp_9 = WINDOWS_STEAM_CMD_URL;
  __fly_exp_10 = SEVEN_ZIP_NAME;
  __fly_exp_11 = SEVEN_ZIP_PATH;
}
const __fly_api = {
  PTY_PATH: __fly_exp_0,
  FRPC_PATH: __fly_exp_1,
  FILENAME_BLACKLIST: __fly_exp_2,
  LOCAL_PRESET_LANG_PATH: __fly_exp_3,
  IGNORE: __fly_exp_4,
  SYSTEM_TYPE: __fly_exp_5,
  ZIP_TIMEOUT_SECONDS: __fly_exp_6,
  GOLANG_ZIP_PATH: __fly_exp_7,
  STEAM_CMD_PATH: __fly_exp_8,
  WINDOWS_STEAM_CMD_URL: __fly_exp_9,
  SEVEN_ZIP_NAME: __fly_exp_10,
  SEVEN_ZIP_PATH: __fly_exp_11,
};
export default __fly_api;
