import __fly_ext_0 from "@flymanager/runtime-ports/crypto";
import __fly_ext_1 from "@flymanager/runtime-ports/fs";
import __fly_ext_2 from "node:path";

/** PQC 能力探测结果（detect 的缓存）。 */
interface PqcCapabilityStatus {
  node: string;
  openssl: string;
  mlKem: boolean;
  mlDsa: boolean;
  slhDsa: boolean;
  hybridTls: boolean;
  tlsGroups: string;
  fallback: boolean;
}

/** 混合 KEM 密钥/密文 JSON 载荷（校验前，字段逐个收窄）。 */
/** 校验通过的混合 KEM 载荷。 */
import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../shared/error-shape.js";
import __fly_dep_2 from "../shared/app-error.js";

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
let __fly_exp_12;
let __fly_exp_13;
let __fly_exp_14;
let __fly_exp_15;
let __fly_exp_16;
let __fly_exp_17;
let __fly_exp_18;
let __fly_exp_19;
let __fly_exp_20;
let __fly_exp_21;
let __fly_exp_22;
let __fly_exp_23;
let __fly_exp_24;
{
  const parseJsonUnknown = __fly_dep_0.parseJsonUnknown;
  const isRecord = __fly_dep_0.isRecord;
  const asString = __fly_dep_0.asString;
  // 后量子（PQC）密码工具层：混合 KEM（X25519 + ML-KEM-768）、ML-DSA 签名、
  // AES-256-GCM 静态封装（密钥材料自动生成并 0600 保存）、TLS 混合组策略。
  // 运行环境不支持 ML-KEM/ML-DSA 时自动降级为经典算法（并可通过 getPqcStatus 查看）。

  const rawErrorCode = __fly_dep_1.rawErrorCode;
  const AppError = __fly_dep_2.AppError;
  const crypto = __fly_ext_0;
  const fs = __fly_ext_1;
  const path = __fly_ext_2;

  const MASTER_KEY_ENV = "FLYMANAGER_PQC_MASTER_KEY_FILE";
  const TLS_GROUPS_ENV = "FLYMANAGER_PQC_TLS_GROUPS";
  const SEALED_PREFIX = "pqc1:";
  const HYBRID_CT_PREFIX = "pqc-hybrid-ct-v1:";
  const HYBRID_PUB_PREFIX = "pqc-hybrid-kem-pub-v1:";
  const HYBRID_PRIV_PREFIX = "pqc-hybrid-kem-priv-v1:";
  const AT_REST_INFO = "FlyManager/PQC/at-rest/v1";
  const HYBRID_INFO = "FlyManager/PQC/hybrid-kem-v1";
  const PQ_TLS_GROUPS = "X25519MLKEM768:SecP256r1MLKEM768";
  const CLASSIC_TLS_GROUPS = "X25519:secp256r1:secp384r1";

  let cachedStatus: PqcCapabilityStatus | null = null;
  function detect() {
    if (cachedStatus) {
      return cachedStatus;
    }
    const openssl = String(process.versions.openssl || "");
    const osslParts = openssl.split(".").map(Number);
    const opensslMajor = Number.isFinite(osslParts[0]) ? osslParts[0] : 0;
    const opensslMinor = Number.isFinite(osslParts[1]) ? osslParts[1] : 0;
    let mlKem = false;
    let mlDsa = false;
    let slhDsa = false;
    try {
      crypto.generateKeyPairSync("ml-kem-768");
      mlKem = typeof crypto.encapsulate === "function" && typeof crypto.decapsulate === "function";
    } catch (_err) {
      /* best-effort: 敏感缓冲/临时值清零失败不阻断主流程 */
    }
    try {
      crypto.generateKeyPairSync("ml-dsa-65");
      mlDsa = true;
    } catch (_err) {
      /* best-effort: 敏感缓冲/临时值清零失败不阻断主流程 */
    }
    try {
      crypto.generateKeyPairSync("slh-dsa-sha2-128s");
      slhDsa = true;
    } catch (_err) {
      /* best-effort: 敏感缓冲/临时值清零失败不阻断主流程 */
    }
    const hybridTls = mlKem && (opensslMajor! > 3 || (opensslMajor! === 3 && opensslMinor! >= 5));
    cachedStatus = {
      node: process.versions.node,
      openssl: openssl,
      mlKem: mlKem,
      mlDsa: mlDsa,
      slhDsa: slhDsa,
      hybridTls: hybridTls,
      tlsGroups: hybridTls ? PQ_TLS_GROUPS : CLASSIC_TLS_GROUPS,
      fallback: !hybridTls,
    };
    return cachedStatus;
  }

  __fly_exp_0 = PQ_TLS_GROUPS;
  __fly_exp_1 = CLASSIC_TLS_GROUPS;
  __fly_exp_2 = SEALED_PREFIX;
  __fly_exp_3 = function () {
    const status = detect();
    return {
      ...status,
      tlsGroups: getTlsEcdhCurve(),
    };
  };

  function envOverride() {
    const value = String(process.env[TLS_GROUPS_ENV] || "").trim();
    if (!value) {
      return null;
    }
    if (value.toLowerCase() === "off" || value.toLowerCase() === "classic") {
      return CLASSIC_TLS_GROUPS;
    }
    return value;
  }
  // 供 tls.connect / https.createServer 的 ecdhCurve 使用的组列表（PQ 优先，按运行环境降级）。
  function getTlsEcdhCurve() {
    const override = envOverride();
    if (override) {
      return override;
    }
    const status = detect();
    return status.hybridTls ? PQ_TLS_GROUPS + ":" + CLASSIC_TLS_GROUPS : CLASSIC_TLS_GROUPS;
  }
  __fly_exp_4 = getTlsEcdhCurve;
  __fly_exp_5 = function (options: Record<string, unknown>): Record<string, unknown> {
    const next = {
      ...(options || {}),
    };
    if (!next.ecdhCurve) {
      next.ecdhCurve = getTlsEcdhCurve();
    }
    return next;
  };
  __fly_exp_6 = function (httpsModule: { globalAgent?: { options?: { ecdhCurve?: string | undefined } } }): void {
    try {
      if (httpsModule && httpsModule.globalAgent && httpsModule.globalAgent.options) {
        httpsModule.globalAgent.options.ecdhCurve = getTlsEcdhCurve();
      }
    } catch (_err) {
      /* best-effort: 敏感缓冲/临时值清零失败不阻断主流程 */
    }
  };

  function keyPath() {
    const override = String(process.env[MASTER_KEY_ENV] || "").trim();
    if (override) {
      return path.resolve(override);
    }
    return path.resolve(process.cwd(), "data", ".pqc", "master.key");
  }
  __fly_exp_7 = keyPath;
  function ensureDir(dir: string): void {
    try {
      fs.mkdirSync(dir, {
        recursive: true,
        mode: 0o700,
      });
    } catch (_err) {
      /* best-effort: 敏感缓冲/临时值清零失败不阻断主流程 */
    }
  }
  function readKey(keyPathValue: string): Buffer | null {
    try {
      const buf = fs.readFileSync(keyPathValue);
      if (buf.length === 32) {
        return buf;
      }
    } catch (_err) {
      /* best-effort: 敏感缓冲/临时值清零失败不阻断主流程 */
    }
    return null;
  }
  // 一旦某个密钥文件在“解密/读取”场景缺失，就记住该路径：本进程内后续的
  // seal() 不会再偷偷新建密钥覆盖旧数据（fail-closed）。恢复密钥文件后重启生效。
  const missingKeyPaths = new Set<string>();
  function getMasterKey(keyPathValue: string = keyPath(), createIfMissing: boolean = true): Buffer {
    if (missingKeyPaths.has(keyPathValue)) {
      throw new AppError(
        "PQC_CRYPTO_ERROR",
        "PQC master key is missing; refusing to create a new one (restore " + keyPathValue + ")"
      );
    }
    const existing = readKey(keyPathValue);
    if (existing) {
      return existing;
    }
    if (!createIfMissing) {
      missingKeyPaths.add(keyPathValue);
      throw new AppError("PQC_CRYPTO_ERROR", "PQC master key not found: " + keyPathValue);
    }
    ensureDir(path.dirname(keyPathValue));
    const fresh = crypto.randomBytes(32);
    try {
      const fd = fs.openSync(keyPathValue, "wx", 0o600);
      try {
        fs.writeSync(fd, fresh);
      } finally {
        fs.closeSync(fd);
      }
      return fresh;
    } catch (err) {
      if (err && (rawErrorCode(err) === "EEXIST" || String(rawErrorCode(err) || "").indexOf("EACCES") === 0)) {
        const raced = readKey(keyPathValue);
        if (raced) {
          return raced;
        }
      }
      throw err;
    }
  }
  __fly_exp_8 = getMasterKey;
  function deriveAtRestKey(masterKey: Buffer): Buffer {
    return Buffer.from(crypto.hkdfSync("sha256", masterKey, Buffer.alloc(0), Buffer.from(AT_REST_INFO, "utf8"), 32));
  }
  function sealWithKey(keyBuf: Buffer, plaintext: string, aad?: unknown): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", keyBuf, iv);
    if (aad) {
      cipher.setAAD(Buffer.from(String(aad), "utf8"));
    }
    const ciphertext = Buffer.concat([cipher.update(Buffer.from(String(plaintext), "utf8")), cipher.final()]);
    const tag = cipher.getAuthTag();
    return (
      SEALED_PREFIX +
      iv.toString("base64url") +
      ":" +
      tag.toString("base64url") +
      ":" +
      ciphertext.toString("base64url")
    );
  }
  function openWithKey(keyBuf: Buffer, token: unknown, aad?: unknown): string {
    const text = String(token == null ? "" : token);
    if (!text.startsWith(SEALED_PREFIX)) {
      return text;
    }
    const parts = text.slice(SEALED_PREFIX.length).split(":");
    if (parts.length !== 3) {
      throw new AppError("PQC_CRYPTO_ERROR", "PQC sealed value is malformed");
    }
    const iv = Buffer.from(parts[0]!, "base64url");
    const tag = Buffer.from(parts[1]!, "base64url");
    const ciphertext = Buffer.from(parts[2]!, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyBuf, iv);
    if (aad) {
      decipher.setAAD(Buffer.from(String(aad), "utf8"));
    }
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  }
  const seal = function (plaintext: string | null | undefined, aad?: unknown): string | null | undefined {
    if (plaintext === undefined || plaintext === null || String(plaintext) === "") {
      return plaintext;
    }
    return sealWithKey(deriveAtRestKey(getMasterKey()), plaintext, aad);
  };
  __fly_exp_9 = seal;
  const open = function (token: string | null | undefined, aad?: unknown): string | null | undefined {
    if (token === undefined || token === null || String(token) === "") {
      return token;
    }
    if (!isSealed(String(token))) {
      return String(token);
    }
    // 解密路径不允许自动生成密钥：密钥缺失时抛错，避免“新建密钥 → 旧密文永久解不开”。
    return openWithKey(deriveAtRestKey(getMasterKey(keyPath(), false)), token, aad);
  };
  __fly_exp_10 = open;
  // 跨组件（web 读取 daemon 配置）时用显式 key 文件路径。
  __fly_exp_11 = function (keyFile: string, plaintext: string, aad?: unknown): string {
    return sealWithKey(deriveAtRestKey(getMasterKey(path.resolve(keyFile))), plaintext, aad);
  };
  __fly_exp_12 = function (
    keyFile: string,
    token: string | null | undefined,
    aad?: unknown
  ): string | null | undefined {
    if (token === undefined || token === null || String(token) === "") {
      return token;
    }
    if (!isSealed(String(token))) {
      return String(token);
    }
    return openWithKey(deriveAtRestKey(getMasterKey(path.resolve(keyFile), false)), token, aad);
  };
  const isSealed = function (value: unknown): boolean {
    return typeof value === "string" && value.indexOf(SEALED_PREFIX) === 0;
  };
  __fly_exp_13 = isSealed;
  __fly_exp_14 = function (value: string | null | undefined, aad?: unknown): string | null | undefined {
    if (value === undefined || value === null || value === "") {
      return value;
    }
    return seal(String(value), aad);
  };
  __fly_exp_15 = function (value: string | null | undefined, aad?: unknown): string | null | undefined {
    if (value === undefined || value === null || value === "") {
      return value;
    }
    if (!isSealed(String(value))) {
      return String(value);
    }
    return open(String(value), aad);
  };

  // ---- 混合 KEM：X25519 ECDH + ML-KEM-768，共享密钥经 HKDF-SHA256 组合 ----
  function requireMlKem() {
    const status = detect();
    if (!status.mlKem) {
      throw new AppError("PQC_CRYPTO_ERROR", "当前 Node/OpenSSL 不支持 ML-KEM，无法使用混合后量子密钥交换");
    }
  }
  __fly_exp_16 = function () {
    requireMlKem();
    const x = crypto.generateKeyPairSync("x25519");
    const kem = crypto.generateKeyPairSync("ml-kem-768");
    return {
      publicKey: {
        x25519: x.publicKey
          .export({
            type: "spki",
            format: "pem",
          })
          .toString(),
        mlkem: kem.publicKey
          .export({
            type: "spki",
            format: "pem",
          })
          .toString(),
      },
      privateKey: {
        x25519: x.privateKey
          .export({
            type: "pkcs8",
            format: "pem",
          })
          .toString(),
        mlkem: kem.privateKey
          .export({
            type: "pkcs8",
            format: "pem",
          })
          .toString(),
      },
    };
  };
  __fly_exp_17 = function (keyPair: { publicKey: { x25519: string; mlkem: string } }): string {
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        x25519: keyPair.publicKey.x25519,
        mlkem: keyPair.publicKey.mlkem,
      }),
      "utf8"
    ).toString("base64url");
    return HYBRID_PUB_PREFIX + payload;
  };
  __fly_exp_18 = function (keyPair: { privateKey: { x25519: string; mlkem: string } }): string {
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        x25519: keyPair.privateKey.x25519,
        mlkem: keyPair.privateKey.mlkem,
      }),
      "utf8"
    ).toString("base64url");
    return HYBRID_PRIV_PREFIX + payload;
  };
  function parseBundle(prefix: string, value: unknown): { v: number; x25519: string; mlkem: string } {
    const text = String(value == null ? "" : value);
    if (!text.startsWith(prefix)) {
      throw new AppError("PQC_CRYPTO_ERROR", "PQC hybrid key has unexpected format");
    }
    const parsed = parseJsonUnknown(Buffer.from(text.slice(prefix.length), "base64url").toString("utf8"));
    if (!isRecord(parsed) || parsed.v !== 1 || typeof parsed.x25519 !== "string" || typeof parsed.mlkem !== "string") {
      throw new AppError("PQC_CRYPTO_ERROR", "PQC hybrid key payload is invalid");
    }
    return { v: 1, x25519: parsed.x25519, mlkem: parsed.mlkem };
  }
  function combineSecrets(xShared: Buffer, kemShared: Buffer): Buffer {
    return Buffer.from(
      crypto.hkdfSync(
        "sha256",
        Buffer.concat([xShared, kemShared]),
        Buffer.alloc(0),
        Buffer.from(HYBRID_INFO, "utf8"),
        32
      )
    );
  }
  __fly_exp_19 = function (publicKeyText: unknown): { ciphertext: string; sharedKey: Buffer } {
    requireMlKem();
    const parsed = parseBundle(HYBRID_PUB_PREFIX, publicKeyText);
    const recipientX = crypto.createPublicKey(parsed.x25519);
    const recipientKem = crypto.createPublicKey(parsed.mlkem);
    const ephemeralX = crypto.generateKeyPairSync("x25519");
    const xShared = crypto.diffieHellman({
      privateKey: ephemeralX.privateKey,
      publicKey: recipientX,
    });
    const encapsulated = crypto.encapsulate(recipientKem);
    const sharedKey = combineSecrets(xShared, encapsulated.sharedKey);
    const ciphertext = Buffer.from(
      JSON.stringify({
        v: 1,
        x25519: ephemeralX.publicKey
          .export({
            type: "spki",
            format: "pem",
          })
          .toString(),
        mlkem: encapsulated.ciphertext.toString("base64url"),
      }),
      "utf8"
    ).toString("base64url");
    return {
      ciphertext: HYBRID_CT_PREFIX + ciphertext,
      sharedKey: sharedKey,
    };
  };
  __fly_exp_20 = function (privateKeyText: unknown, ciphertextText: unknown): Buffer {
    requireMlKem();
    const parsedKey = parseBundle(HYBRID_PRIV_PREFIX, privateKeyText);
    const text = String(ciphertextText == null ? "" : ciphertextText);
    if (!text.startsWith(HYBRID_CT_PREFIX)) {
      throw new AppError("PQC_CRYPTO_ERROR", "PQC hybrid ciphertext has unexpected format");
    }
    const parsedCt = parseJsonUnknown(Buffer.from(text.slice(HYBRID_CT_PREFIX.length), "base64url").toString("utf8"));
    if (
      !isRecord(parsedCt) ||
      parsedCt.v !== 1 ||
      typeof parsedCt.x25519 !== "string" ||
      typeof parsedCt.mlkem !== "string"
    ) {
      throw new AppError("PQC_CRYPTO_ERROR", "PQC hybrid ciphertext payload is invalid");
    }
    const xShared = crypto.diffieHellman({
      privateKey: crypto.createPrivateKey(parsedKey.x25519),
      publicKey: crypto.createPublicKey(parsedCt.x25519),
    });
    const kemShared = crypto.decapsulate(
      crypto.createPrivateKey(parsedKey.mlkem),
      Buffer.from(parsedCt.mlkem, "base64url")
    );
    return combineSecrets(xShared, kemShared);
  };

  // ---- ML-DSA 签名（默认 ML-DSA-65；不支持时降级 Ed25519 并在 status 中标注） ----
  function signingAlgorithm() {
    const status = detect();
    return status.mlDsa ? "ml-dsa-65" : "ed25519";
  }
  __fly_exp_21 = signingAlgorithm;
  __fly_exp_22 = function () {
    const algorithm = signingAlgorithm();
    const pair =
      algorithm === "ml-dsa-65" ? crypto.generateKeyPairSync("ml-dsa-65") : crypto.generateKeyPairSync("ed25519");
    return {
      algorithm: algorithm,
      publicKey: pair.publicKey
        .export({
          type: "spki",
          format: "pem",
        })
        .toString(),
      privateKey: pair.privateKey
        .export({
          type: "pkcs8",
          format: "pem",
        })
        .toString(),
    };
  };
  __fly_exp_23 = function (data: string | Buffer, privateKeyPem: unknown): string {
    return crypto
      .sign(null, Buffer.from(data), crypto.createPrivateKey(asString(privateKeyPem) ?? ""))
      .toString("base64");
  };
  __fly_exp_24 = function (data: string | Buffer, publicKeyPem: unknown, signatureBase64: unknown): boolean {
    try {
      return crypto.verify(
        null,
        Buffer.from(data),
        crypto.createPublicKey(asString(publicKeyPem) ?? ""),
        Buffer.from(String(signatureBase64 || ""), "base64")
      );
    } catch (_err) {
      return false;
    }
  };
}
const __fly_api = {
  PQ_TLS_GROUPS: __fly_exp_0,
  CLASSIC_TLS_GROUPS: __fly_exp_1,
  SEALED_PREFIX: __fly_exp_2,
  getPqcStatus: __fly_exp_3,
  getTlsEcdhCurve: __fly_exp_4,
  applyTlsGroups: __fly_exp_5,
  applyTlsGroupsToGlobalAgent: __fly_exp_6,
  getMasterKeyPath: __fly_exp_7,
  getMasterKey: __fly_exp_8,
  seal: __fly_exp_9,
  open: __fly_exp_10,
  sealWithKeyFile: __fly_exp_11,
  openWithKeyFile: __fly_exp_12,
  isSealed: __fly_exp_13,
  sealField: __fly_exp_14,
  openField: __fly_exp_15,
  generateHybridKeyPair: __fly_exp_16,
  exportHybridPublicKey: __fly_exp_17,
  exportHybridPrivateKey: __fly_exp_18,
  hybridEncapsulate: __fly_exp_19,
  hybridDecapsulate: __fly_exp_20,
  getSigningAlgorithm: __fly_exp_21,
  generateSigningKeyPair: __fly_exp_22,
  sign: __fly_exp_23,
  verify: __fly_exp_24,
};
export default __fly_api;
