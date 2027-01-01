import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const daemonRoot = process.cwd();
const requireCjs = createRequire(path.join(daemonRoot, "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(): ((spec: string) => unknown) & Record<string, unknown>;
};

interface InstanceConfigLike {
  nickname: string;
  cwd: string;
  rconPassword: string;
  rconPort: number;
  extraServiceConfig: { openFrpToken: string; openFrpTunnelId: string };
  proxy: { customProxy: { username: string; password: string } };
  secretList: string[];
  tag: string[];
  emptySecret: string;
  docker: { labels: unknown[] };
  [key: string]: unknown;
}

interface InstanceBaseModule {
  sealInstanceConfigSecrets(config: unknown, instanceUuid: string): InstanceConfigLike;
  openInstanceConfigSecrets(config: unknown, instanceUuid: string): InstanceConfigLike;
  storeInstanceConfig(instanceUuid: string, config: unknown): void;
}

interface StorageSubsystemModule {
  default: {
    store(module: string, uuid: string, value: unknown): void;
    load<T>(module: string, ctor: new () => T, uuid: string): T;
    list(module: string): string[];
    readFile(filePath: string): string;
    writeFile(filePath: string, content: string): void;
  };
}

const UUID_SEALED = "aabbccdd00112233aabbccdd00112233";
const UUID_LEGACY = "bbccddee00112233bbccddee00112233";

class StoredInstanceConfig {
  nickname = "";
  cwd = "";
  rconPassword = "";
  rconPort = 0;
  extraServiceConfig: { openFrpToken: string; openFrpTunnelId: string } = {
    openFrpToken: "",
    openFrpTunnelId: "",
  };
  proxy: { customProxy: { username: string; password: string } } = {
    customProxy: { username: "", password: "" },
  };
  secretList: string[] = [];
  tag: string[] = [];
  emptySecret = "";
  docker: { labels: unknown[] } = { labels: [] };
}

function sampleConfig(): InstanceConfigLike {
  return {
    nickname: "demo-instance",
    cwd: "/srv/instances/demo",
    rconPassword: "rcon-s3cret",
    rconPort: 25575,
    extraServiceConfig: { openFrpToken: "frp-token-value", openFrpTunnelId: "tunnel-42" },
    proxy: { customProxy: { username: "proxy-user", password: "proxy-pass" } },
    secretList: ["list-secret-1", "list-secret-2"],
    tag: ["survival", "public"],
    emptySecret: "",
    docker: { labels: [] },
  };
}

let tempRoot = "";
let originalCwd = "";
let originalMasterKeyEnv: string | undefined;
let instanceBase: InstanceBaseModule;
let storage: StorageSubsystemModule["default"];

beforeAll(() => {
  originalCwd = process.cwd();
  originalMasterKeyEnv = process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "fly-daemon-instance-secrets-"));
  process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = path.join(tempRoot, "pqc-master.key");
  // Storage.DATA_PATH 在模块装配时按 process.cwd() 固定：先切到临时目录再创建 require。
  process.chdir(tempRoot);
  const req = runtime.createIsolatedTestLoader();
  instanceBase = req("instances/lifecycle/instance-base") as InstanceBaseModule;
  storage = (req("platform/subsystem-new") as StorageSubsystemModule).default;
});

afterAll(() => {
  process.chdir(originalCwd);
  if (originalMasterKeyEnv === undefined) {
    delete process.env.FLYMANAGER_PQC_MASTER_KEY_FILE;
  } else {
    process.env.FLYMANAGER_PQC_MASTER_KEY_FILE = originalMasterKeyEnv;
  }
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

describe("实例配置敏感字段 PQC 落盘加密", () => {
  it("store 后磁盘文件中的敏感字段为 pqc1: 密文，非敏感字段不变", () => {
    const config = sampleConfig();
    const sealed = instanceBase.sealInstanceConfigSecrets(config, UUID_SEALED);
    expect(sealed).not.toBe(config);
    expect(sealed.rconPassword).toMatch(/^pqc1:/);
    expect(sealed.extraServiceConfig.openFrpToken).toMatch(/^pqc1:/);
    expect(sealed.proxy.customProxy.password).toMatch(/^pqc1:/);
    expect(sealed.secretList).toHaveLength(2);
    expect(sealed.secretList[0]).toMatch(/^pqc1:/);
    expect(sealed.rconPort).toBe(25575);
    expect(sealed.extraServiceConfig.openFrpTunnelId).toBe("tunnel-42");
    expect(sealed.tag).toEqual(["survival", "public"]);
    expect(sealed.emptySecret).toBe("");

    instanceBase.storeInstanceConfig(UUID_SEALED, config);

    const relativePath = "InstanceConfig/" + UUID_SEALED + ".json";
    const fileText = storage.readFile(relativePath);
    const raw = JSON.parse(fileText) as InstanceConfigLike;
    expect(raw.rconPassword).toMatch(/^pqc1:/);
    expect(raw.extraServiceConfig.openFrpToken).toMatch(/^pqc1:/);
    expect(raw.proxy.customProxy.password).toMatch(/^pqc1:/);
    expect(raw.secretList[0]).toMatch(/^pqc1:/);
    expect(raw.nickname).toBe("demo-instance");
    expect(raw.cwd).toBe("/srv/instances/demo");
    expect(raw.rconPort).toBe(25575);
    expect(raw.extraServiceConfig.openFrpTunnelId).toBe("tunnel-42");
    expect(raw.tag).toEqual(["survival", "public"]);
    expect(raw.emptySecret).toBe("");
    expect(fileText).not.toContain("rcon-s3cret");
    expect(fileText).not.toContain("frp-token-value");
    expect(fileText).not.toContain("proxy-pass");
    // 内存中的实例配置保持明文，避免 RCON/代理等功能读到密文。
    expect(config.rconPassword).toBe("rcon-s3cret");
    expect(storage.list("InstanceConfig")).toContain(UUID_SEALED);
  });

  it("load + 解封后还原明文，且保留配置类原型", () => {
    const loaded = storage.load("InstanceConfig", StoredInstanceConfig, UUID_SEALED);
    expect(loaded).toBeInstanceOf(StoredInstanceConfig);
    expect(loaded.rconPassword).toMatch(/^pqc1:/);
    const config = instanceBase.openInstanceConfigSecrets(loaded, UUID_SEALED);
    expect(config).toBe(loaded);
    expect(config.rconPassword).toBe("rcon-s3cret");
    expect(config.extraServiceConfig.openFrpToken).toBe("frp-token-value");
    expect(config.proxy.customProxy.password).toBe("proxy-pass");
    expect(config.secretList).toEqual(["list-secret-1", "list-secret-2"]);
    expect(config.nickname).toBe("demo-instance");
    expect(config.rconPort).toBe(25575);
    expect(config.tag).toEqual(["survival", "public"]);
  });

  it("旧明文文件仍可加载，再次保存后转为密封", () => {
    const legacyPlain = {
      nickname: "legacy-instance",
      cwd: "/srv/instances/legacy",
      rconPassword: "legacy-pass",
      extraServiceConfig: { openFrpToken: "legacy-token", openFrpTunnelId: "legacy-tunnel" },
    };
    const relativePath = "InstanceConfig/" + UUID_LEGACY + ".json";
    storage.writeFile(relativePath, JSON.stringify(legacyPlain, null, 4));

    const loaded = storage.load("InstanceConfig", StoredInstanceConfig, UUID_LEGACY);
    const config = instanceBase.openInstanceConfigSecrets(loaded, UUID_LEGACY);
    expect(config.rconPassword).toBe("legacy-pass");
    expect(config.extraServiceConfig.openFrpToken).toBe("legacy-token");
    expect(config.nickname).toBe("legacy-instance");

    instanceBase.storeInstanceConfig(UUID_LEGACY, config);
    const resavedText = storage.readFile(relativePath);
    const resaved = JSON.parse(resavedText) as InstanceConfigLike;
    expect(resaved.rconPassword).toMatch(/^pqc1:/);
    expect(resaved.extraServiceConfig.openFrpToken).toMatch(/^pqc1:/);
    expect(resaved.nickname).toBe("legacy-instance");
    expect(resavedText).not.toContain("legacy-pass");
  });

  it("非敏感键、空字符串与非字符串敏感值保持原样", () => {
    const unchanged = {
      nickname: "n",
      cwd: "/x",
      startCommand: "java -jar server.jar",
      tag: ["a", "b"],
      rconPort: 25575,
      extraServiceConfig: { openFrpTunnelId: "t1" },
      docker: { containerName: "c1", ports: [{ host: 25565 }] },
      rconPassword: "",
      token: 123,
      secret: { nested: "plain" },
    };
    const sealed = instanceBase.sealInstanceConfigSecrets(unchanged, UUID_SEALED);
    expect(sealed).toEqual(unchanged);
  });

  it("context 绑定实例 uuid：AAD 不匹配时拒绝解密", () => {
    const sealed = instanceBase.sealInstanceConfigSecrets(sampleConfig(), UUID_SEALED);
    expect(() => instanceBase.openInstanceConfigSecrets({ rconPassword: sealed.rconPassword }, UUID_LEGACY)).toThrow();
  });
});
