/**
 * 实例文件属主解析与应用（files 模块）。
 */

import type getLinuxSystemModule from "../../shared/get-linux-system.js";
import type { FileOwner } from "@flymanager/contracts/types";
import type { InstanceOwnerTarget } from "@flymanager/contracts/instance-targets";

/** 属主解析目标的实例面（实际传入的实例对象）。 */
type OwnerTarget = InstanceOwnerTarget;

interface OwnerResolver {
  platform: string;
  daemonUid: number | undefined;
  resolveRunAs: typeof getLinuxSystemModule.getRunAsUserParams;
}

import __fly_dep_0 from "../../shared/get-linux-system.js";
let __fly_exp_0;
let __fly_exp_1;
{
  const utils = __fly_dep_0;

  function defaultResolver(): OwnerResolver {
    return {
      platform: process.platform,
      daemonUid: typeof process.getuid === "function" ? process.getuid() : undefined,
      resolveRunAs: utils.getRunAsUserParams,
    };
  }

  __fly_exp_0 = async function resolveInstanceFileOwner(
    value: OwnerTarget,
    resolver: OwnerResolver = defaultResolver()
  ): Promise<FileOwner | undefined> {
    if (
      value.instanceUuid === "global0001" ||
      value.config.processType === "docker" ||
      resolver.platform === "win32" ||
      resolver.daemonUid !== 0
    ) {
      return;
    }
    if (!String(value.config.runAs || "").trim()) {
      return;
    }
    let stat: Awaited<ReturnType<typeof getLinuxSystemModule.getRunAsUserParams>>;
    try {
      stat = await resolver.resolveRunAs(value);
    } catch {
      return;
    }
    if (
      !stat.isEnableRunAs ||
      !Number.isSafeInteger(stat.uid) ||
      !Number.isSafeInteger(stat.gid) ||
      Number(stat.uid) <= 0 ||
      Number(stat.gid) <= 0
    ) {
      return undefined;
    }
    return { uid: Number(stat.uid), gid: Number(stat.gid) };
  };

  __fly_exp_1 = async function applyTrustedFileOwner(
    value: { chown(uid: number, gid: number): Promise<void> },
    owner: FileOwner | undefined
  ): Promise<void> {
    if (owner) {
      try {
        await value.chown(owner.uid, owner.gid);
      } catch {
        // best-effort: 忽略 chown 失败
      }
    }
  };
}
const __fly_api = {
  resolveInstanceFileOwner: __fly_exp_0,
  applyTrustedFileOwner: __fly_exp_1,
};
export default __fly_api;
