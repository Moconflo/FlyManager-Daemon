/**
 * 受限实例环境变量白名单（instances 模块）。
 */

const POSIX_ENV_KEYS = new Set([
  "PATH",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "TERM",
  "TMPDIR",
  "JAVA_HOME",
  "JRE_HOME",
  "DOTNET_ROOT",
]);

const WINDOWS_ENV_KEYS = new Set([
  "PATH",
  "PATHEXT",
  "SYSTEMROOT",
  "WINDIR",
  "COMSPEC",
  "TEMP",
  "TMP",
  "OS",
  "PROCESSOR_ARCHITECTURE",
  "PROCESSOR_IDENTIFIER",
  "NUMBER_OF_PROCESSORS",
  "JAVA_HOME",
  "JRE_HOME",
  "DOTNET_ROOT",
]);

function createSafeInstanceEnvironment(
  env: Record<string, unknown> | null | undefined,
  runAsUser = "",
  platform: string = process.platform
): Record<string, string> {
  const allowed = platform === "win32" ? WINDOWS_ENV_KEYS : POSIX_ENV_KEYS;
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(env || {})) {
    if (value != null && allowed.has(key.toUpperCase())) {
      result[key] = String(value);
    }
  }
  const user = String(runAsUser || "").trim();
  if (user && platform !== "win32") {
    result.USER = user;
    result.LOGNAME = user;
    result.HOME = "/home/" + user;
  }
  return result;
}

let __fly_exp_0;
{
  __fly_exp_0 = createSafeInstanceEnvironment;
}
const __fly_api = {
  createSafeInstanceEnvironment: __fly_exp_0,
};
export default __fly_api;
