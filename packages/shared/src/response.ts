/**
 * 请求/响应包装类（shared 模块）。
 */
import type { SocketLike } from "@flymanager/contracts/types";

class Response {
  uuid: string | null;
  socket: SocketLike;
  session: Record<string, unknown>;
  event: string | null;
  [key: string]: unknown;

  constructor(uuid: unknown = null, socket: unknown, session: unknown = {}, event: unknown = null) {
    this.uuid = uuid as string | null;
    this.socket = socket as SocketLike;
    this.session = session as Record<string, unknown>;
    this.event = event as string | null;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 保留既有响应构建器签名
  response(_value: unknown): this {
    return this;
  }
}

let __fly_exp_0;
{
  __fly_exp_0 = Response;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
