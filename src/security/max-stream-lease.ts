/**
 * 流租约会话（绑定/过期/解绑）（security 模块）。
 */

const MAX_STREAM_LEASE_TTL_MS = 60000;

/** 挂在 socket.session.stream 上的流租约记录（字段惰性初始化，兼容历史落盘形态）。 */
interface StreamLeaseSession {
  instances?: Set<string> | string[];
  leaseExpiresAtByInstance?: Map<string, number> | Record<string, number>;
  accessGrantUuidByInstance?: Map<string, string> | Record<string, string>;
  instanceUuid?: string | undefined;
  check?: boolean;
}

import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_dep_0 from "../shared/app-error.js";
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
{
  const AppError = __fly_dep_0.AppError;

  function normalizeExpiry(input: unknown, now: number = __fly_clock_0.now()): number {
    if (typeof input !== "number" || !Number.isFinite(input) || input <= now) {
      throw new AppError("MAX_STREAM_LEASE_ERROR", "Stream lease expiry is invalid or expired");
    }
    return Math.min(Math.floor(input), Math.floor(now) + MAX_STREAM_LEASE_TTL_MS);
  }

  function instanceSet(session: StreamLeaseSession): Set<string> {
    if (!(session.instances instanceof Set)) {
      session.instances = new Set(Array.isArray(session.instances) ? session.instances : []);
    }
    return session.instances;
  }

  function expiryMap(session: StreamLeaseSession): Map<string, number> {
    if (session.leaseExpiresAtByInstance instanceof Map) {
      return session.leaseExpiresAtByInstance;
    }
    session.leaseExpiresAtByInstance = new Map(
      Object.entries(session.leaseExpiresAtByInstance || {}).filter(
        (item): item is [string, number] => typeof item[1] === "number"
      )
    );
    return session.leaseExpiresAtByInstance;
  }

  function grantMap(session: StreamLeaseSession): Map<string, string> {
    if (session.accessGrantUuidByInstance instanceof Map) {
      return session.accessGrantUuidByInstance;
    }
    session.accessGrantUuidByInstance = new Map(
      Object.entries(session.accessGrantUuidByInstance || {}).filter(
        (item): item is [string, string] => typeof item[1] === "string" && item[1].length > 0
      )
    );
    return session.accessGrantUuidByInstance;
  }

  function hasActiveLease(
    session: StreamLeaseSession | undefined,
    instanceUuid: string,
    now: number = __fly_clock_0.now()
  ): boolean {
    if (!session) {
      return false;
    }
    if (!instanceSet(session).has(instanceUuid)) {
      return false;
    }
    const expiresAt = expiryMap(session).get(instanceUuid);
    return typeof expiresAt === "number" && now < expiresAt;
  }

  function boundInstances(session: StreamLeaseSession | undefined): string[] {
    return session ? Array.from(instanceSet(session)) : [];
  }

  function unbindLease(session: StreamLeaseSession, instanceUuid: string): boolean {
    const instances = instanceSet(session);
    const deleted = instances.delete(instanceUuid);
    expiryMap(session).delete(instanceUuid);
    grantMap(session).delete(instanceUuid);
    if (session.instanceUuid === instanceUuid) {
      session.instanceUuid = instances.values().next().value;
    }
    session.check = instances.size > 0;
    return deleted;
  }

  __fly_exp_0 = MAX_STREAM_LEASE_TTL_MS;
  __fly_exp_1 = normalizeExpiry;
  __fly_exp_2 = function ensureStreamLeaseSession(session: StreamLeaseSession | undefined): StreamLeaseSession {
    const value: StreamLeaseSession = session || {};
    instanceSet(value);
    expiryMap(value);
    grantMap(value);
    return value;
  };
  __fly_exp_3 = function bindStreamLease(
    session: StreamLeaseSession,
    instanceUuid: string,
    expiresAt: unknown,
    now: number = __fly_clock_0.now(),
    accessGrantUuid?: string
  ): number {
    const uuid = String(instanceUuid || "").trim();
    if (!uuid) {
      throw new AppError("MAX_STREAM_LEASE_ERROR", "Stream lease instance is invalid");
    }
    const expiry = normalizeExpiry(expiresAt, now);
    instanceSet(session).add(uuid);
    expiryMap(session).set(uuid, expiry);
    const grant = String(accessGrantUuid || "").trim();
    if (grant) {
      grantMap(session).set(uuid, grant);
    } else {
      grantMap(session).delete(uuid);
    }
    session.instanceUuid = uuid;
    session.check = true;
    return expiry;
  };
  __fly_exp_4 = hasActiveLease;
  __fly_exp_5 = boundInstances;
  __fly_exp_6 = function getStreamAccessGrantUuid(
    session: StreamLeaseSession | undefined,
    instanceUuid: string
  ): string | undefined {
    return session ? grantMap(session).get(instanceUuid) : undefined;
  };
  __fly_exp_7 = function getNextStreamLeaseExpiresAt(session: StreamLeaseSession | undefined): number | undefined {
    if (!session) {
      return undefined;
    }
    const expiries = boundInstances(session)
      .map((uuid) => expiryMap(session).get(uuid))
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    return expiries.length > 0 ? Math.min(...expiries) : undefined;
  };
  __fly_exp_8 = unbindLease;
  __fly_exp_9 = function removeExpiredStreamLeases(
    session: StreamLeaseSession | undefined,
    now: number = __fly_clock_0.now()
  ): string[] {
    if (!session) {
      return [];
    }
    const expired = boundInstances(session).filter((uuid) => !hasActiveLease(session, uuid, now));
    for (const uuid of expired) {
      unbindLease(session, uuid);
    }
    return expired;
  };
}
const __fly_api = {
  MAX_STREAM_LEASE_TTL_MS: __fly_exp_0,
  normalizeStreamLeaseExpiresAt: __fly_exp_1,
  ensureStreamLeaseSession: __fly_exp_2,
  bindStreamLease: __fly_exp_3,
  hasActiveStreamLease: __fly_exp_4,
  getBoundStreamInstances: __fly_exp_5,
  getStreamAccessGrantUuid: __fly_exp_6,
  getNextStreamLeaseExpiresAt: __fly_exp_7,
  unbindStreamLease: __fly_exp_8,
  removeExpiredStreamLeases: __fly_exp_9,
};
export default __fly_api;
