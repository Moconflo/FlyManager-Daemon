/**
 * socket 协议包/响应/广播（shared 模块）。
 */
import type { SocketLike, SocketSession } from "@flymanager/contracts/types";
import type { GlobalConfigurationInstance } from "../platform/global-config.js";

class Packet {
  uuid: string | null;
  status: number;
  event: string | null;
  data: unknown;
  code?: string;

  constructor(
    uuid: string | null = null,
    status = 200,
    event: string | null = null,
    data: unknown = null,
    code?: string
  ) {
    this.uuid = uuid;
    this.status = status;
    this.event = event;
    this.data = data;
    if (code) this.code = code;
  }
}

import __fly_dep_0 from "./type-guards.js";
import __fly_dep_2 from "../platform/i18next-translate.js";
import __fly_dep_3 from "./response.js";
import __fly_dep_4 from "../platform/log4js-max-log.js";
import __fly_dep_5 from "../platform/pty-path-frpc.js";
import __fly_dep_7 from "./sanitize-client-error.js";
import __fly_dep_8 from "./app-error.js";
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
{
  const asRecord = __fly_dep_0.asRecord;
  const asString = __fly_dep_0.asString;
  const parseJsonUnknown = __fly_dep_0.parseJsonUnknown;

  const i18n = __fly_dep_2;
  const ResponseModule = __fly_dep_3;
  const Response = ResponseModule.default;
  const logModule = __fly_dep_4;
  const log = logModule;
  const paths = __fly_dep_5;
  const utils = __fly_dep_7;
  const appError = __fly_dep_8;
  const globals = new Map<string, SocketLike>();

  function asSocketSession(value: unknown): SocketSession {
    const record = asRecord(value);
    const socket = record.socket;
    if (!socket || typeof socket !== "object" || typeof (socket as { emit?: unknown }).emit !== "function") {
      throw new TypeError("invalid socket session");
    }
    return value as SocketSession;
  }

  function buildPacket(
    session: SocketSession,
    status: number,
    event: string | null,
    data: unknown,
    code?: string
  ): Packet {
    return new Packet(session.uuid, status, event ?? null, data, code);
  }

  function emitEvent(session: SocketSession, event: string | null, data: unknown): void {
    if (event) {
      session.socket.emit(event, data);
    }
  }

  function collectSecrets(globalConfigurationArg?: GlobalConfigurationInstance): unknown[] {
    const conf = globalConfigurationArg?.config;
    return conf
      ? [
          conf.key,
          conf.adminKey,
          conf.proxyService?.tunnel?.key,
          conf.proxyService?.tunnel?.password,
          conf.proxyService?.pool?.provider?.key,
        ]
      : [];
  }

  function respondOrLog(
    session: SocketSession,
    event: string | null,
    data: unknown,
    origin: unknown,
    options?: { disablePrint?: boolean }
  ): void {
    if (String(origin).includes(paths.IGNORE) && session.event) {
      session.socket.emit(session.event, data);
      return;
    }
    if (!options?.disablePrint) {
      log.default.warn(
        i18n.$t("TXT_CODE_protocol.socketErr", {
          id: session.socket.id,
          address: session.socket.handshake?.address,
          event: session.event,
        }),
        origin
      );
    }
    emitEvent(session, event, data);
  }

  function msg(rawSession: unknown, event: string, data: unknown): void {
    const session = asSocketSession(rawSession);
    session.socket.emit(event, buildPacket(session, 200, event, data));
  }

  __fly_exp_0 = Packet;
  __fly_exp_1 = function response(rawSession: unknown, data: unknown): void {
    const session = asSocketSession(rawSession);
    emitEvent(session, session.event ?? null, buildPacket(session, 200, session.event ?? null, data));
  };
  __fly_exp_2 = function responseError(
    rawSession: unknown,
    err: unknown,
    options?: { disablePrint?: boolean },
    globalConfigurationArg?: GlobalConfigurationInstance
  ): void {
    const session = asSocketSession(rawSession);
    const packet = buildPacket(
      session,
      500,
      session.event ?? null,
      utils.sanitizeClientErrorPayload(err ? String(err) : err, collectSecrets(globalConfigurationArg)),
      appError.errorCodeOf(err)
    );
    respondOrLog(session, session.event ?? null, packet, err, options);
  };
  __fly_exp_3 = msg;
  __fly_exp_4 = function error(
    rawSession: unknown,
    event: string,
    err: unknown,
    options?: { disablePrint?: boolean },
    globalConfigurationArg?: GlobalConfigurationInstance
  ): void {
    const session = asSocketSession(rawSession);
    respondOrLog(
      session,
      event,
      buildPacket(
        session,
        500,
        event,
        utils.sanitizeClientErrorPayload(err, collectSecrets(globalConfigurationArg)),
        appError.errorCodeOf(err)
      ),
      err,
      options
    );
  };
  __fly_exp_5 = function parse(input: unknown): Packet {
    const asPacketRecord = (
      value: unknown
    ): {
      uuid: string | null;
      status: number;
      event: string | null;
      data: unknown;
      code: string | undefined;
    } => {
      const record = asRecord(value);
      return {
        uuid: asString(record.uuid) ?? null,
        status: typeof record.status === "number" ? record.status : 200,
        event: asString(record.event) ?? null,
        data: record.data,
        code: asString(record.code),
      };
    };
    if (typeof input === "object") {
      const value = asPacketRecord(input);
      return new Packet(value.uuid, value.status, value.event, value.data, value.code);
    }
    const parsed = asPacketRecord(parseJsonUnknown(String(input)));
    return new Packet(null, parsed.status, parsed.event, parsed.data, parsed.code);
  };
  __fly_exp_6 = function stringify(value: unknown): string {
    return JSON.stringify(value);
  };
  __fly_exp_7 = function addGlobalSocket(socket: SocketLike): void {
    globals.set(socket.id, socket);
  };
  __fly_exp_8 = function delGlobalSocket(socket: SocketLike): void {
    globals.delete(socket.id);
  };
  __fly_exp_9 = function socketObjects(): Map<string, SocketLike> {
    return globals;
  };
  __fly_exp_10 = function broadcast(event: string, data: unknown): void {
    globals.forEach((socket) => {
      msg(new Response(null, socket), event, data);
    });
  };
}
const __fly_api = {
  Packet: __fly_exp_0,
  response: __fly_exp_1,
  responseError: __fly_exp_2,
  msg: __fly_exp_3,
  error: __fly_exp_4,
  parse: __fly_exp_5,
  stringify: __fly_exp_6,
  addGlobalSocket: __fly_exp_7,
  delGlobalSocket: __fly_exp_8,
  socketObjects: __fly_exp_9,
  broadcast: __fly_exp_10,
};
export default __fly_api;
