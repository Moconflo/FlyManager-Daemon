import __fly_ext_0 from "@flymanager/runtime-ports/crypto";
/**
 * daemon admin capability 校验与敏感字段能力（security 模块）。
 */

import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../shared/app-error.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const asUnknownArray = __fly_dep_0.asUnknownArray;
  const AppError = __fly_dep_1.AppError;

  const crypto = __fly_ext_0 as unknown as { timingSafeEqual(a: Buffer, b: Buffer): boolean };

  function verifyAdminCapability(value: unknown, expected: unknown): boolean {
    const actualBuffer = Buffer.from(String(value ?? ""), "utf8");
    const expectedBuffer = Buffer.from(String(expected ?? ""), "utf8");
    return (
      actualBuffer.length !== 0 &&
      expectedBuffer.length !== 0 &&
      actualBuffer.length === expectedBuffer.length &&
      crypto.timingSafeEqual(actualBuffer, expectedBuffer)
    );
  }

  function requireAdminCapability(request: { adminCapability?: unknown } | null | undefined, expected: unknown): void {
    if (!String(expected ?? "").trim()) {
      throw new AppError(
        "DAEMON_ADMIN_CAPABILITY_ERROR",
        "Daemon admin capability is not configured; migrate this node before privileged requests"
      );
    }
    if (!verifyAdminCapability(request == null ? undefined : request.adminCapability, expected)) {
      throw new AppError(
        "DAEMON_ADMIN_CAPABILITY_ERROR",
        "Independent daemon admin capability is required for this request"
      );
    }
  }

  function requireSensitiveFieldCapability(
    request: { allowSensitiveFields?: unknown; adminCapability?: unknown } | null | undefined,
    expected: unknown
  ): string[] {
    const fields = asUnknownArray(request?.allowSensitiveFields).map((item) => String(item));
    if (fields.length === 0) {
      return [];
    }
    requireAdminCapability(request, expected);
    return fields;
  }

  function stripAdminCapabilityFields(value: Record<string, unknown>): Record<string, unknown> {
    const result: Record<string, unknown> = { ...value };
    delete result.allowSensitiveFields;
    delete result.adminCapability;
    return result;
  }

  __fly_exp_0 = verifyAdminCapability;
  __fly_exp_1 = requireAdminCapability;
  __fly_exp_2 = requireSensitiveFieldCapability;
  __fly_exp_3 = stripAdminCapabilityFields;
}
const __fly_api = {
  verifyAdminCapability: __fly_exp_0,
  requireAdminCapability: __fly_exp_1,
  requireSensitiveFieldCapability: __fly_exp_2,
  stripAdminCapabilityFields: __fly_exp_3,
};
export default __fly_api;
