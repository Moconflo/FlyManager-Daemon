/**
 * 配置脱敏工具（proxies 模块）。
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}
function asUnknownArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function redactProxyServiceConfig(value: unknown, stats: unknown): Record<string, unknown> {
  const config = asRecord(value);
  const tunnel = asRecord(config.tunnel);
  const pool = asRecord(config.pool);
  const provider = asRecord(pool.provider);
  return {
    mode: config.mode,
    defaultPolicy: config.defaultPolicy,
    autoProxyImages: [...asUnknownArray(config.autoProxyImages)],
    tunnel: {
      keyConfigured: Boolean(String(tunnel.key || "").trim()),
      passwordConfigured: Boolean(String(tunnel.password || "").trim()),
      server: tunnel.server,
      area: tunnel.area,
      isp: tunnel.isp,
      minLiveSeconds: tunnel.minLiveSeconds,
      maxRequestsPerMinute: tunnel.maxRequestsPerMinute,
      protocol: tunnel.protocol,
    },
    pool: {
      fetchBatch: pool.fetchBatch,
      targetSize: pool.targetSize,
      minAvailable: pool.minAvailable,
      refreshIntervalSeconds: pool.refreshIntervalSeconds,
      provider: {
        keyConfigured: Boolean(String(provider.key || "").trim()),
        area: provider.area,
        isp: provider.isp,
        protocol: provider.protocol,
      },
    },
    stats,
  };
}

function settingRequiresAdminCapability(flag: unknown): boolean {
  return (
    !!flag &&
    typeof flag === "object" &&
    !Array.isArray(flag) &&
    Object.keys(flag).some((item) => item !== "language" && item !== "adminCapability")
  );
}

function redactInstanceConfigSecrets(flag: unknown): unknown {
  if (!flag || typeof flag !== "object" || Array.isArray(flag)) {
    return flag;
  }
  const source = asRecord(flag);
  const { rconPassword, ...rest } = source;
  const extraServiceConfig = source.extraServiceConfig;
  const proxy = source.proxy;
  const customProxy = asRecord(proxy).customProxy;
  if (extraServiceConfig && typeof extraServiceConfig === "object" && !Array.isArray(extraServiceConfig)) {
    const { openFrpToken, ...extra } = asRecord(extraServiceConfig);
    rest.extraServiceConfig = {
      ...extra,
      openFrpTokenConfigured: Boolean(String(openFrpToken || "").trim()),
    };
  }
  if (proxy && typeof proxy === "object" && !Array.isArray(proxy)) {
    rest.proxy = { ...asRecord(proxy) };
    if (customProxy && typeof customProxy === "object" && !Array.isArray(customProxy)) {
      const { password, ...custom } = asRecord(customProxy);
      asRecord(rest.proxy).customProxy = {
        ...custom,
        passwordConfigured: Boolean(String(password || "").trim()),
      };
    }
  }
  return { ...rest, rconPasswordConfigured: Boolean(String(rconPassword || "").trim()) };
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  __fly_exp_0 = redactProxyServiceConfig;
  __fly_exp_1 = settingRequiresAdminCapability;
  __fly_exp_2 = redactInstanceConfigSecrets;
}
const __fly_api = {
  redactProxyServiceConfig: __fly_exp_0,
  settingRequiresAdminCapability: __fly_exp_1,
  redactInstanceConfigSecrets: __fly_exp_2,
};
export default __fly_api;
