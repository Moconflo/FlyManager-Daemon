/**
 * 实例日志流监听表（instances 模块）。
 */

const MAX_STREAM_LISTENER_INSTANCES = 10000;
const MAX_STREAM_LISTENERS_PER_INSTANCE = 256;

/** 监听表里的 socket.io 服务端连接（本模块用到的面）。 */
interface StreamListenerSocket {
  id: string;
  connected: boolean;
  emit(event: string, data: unknown): void;
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../shared/daemon-protocol-event.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const AppError = __fly_dep_0.AppError;

  const streamEvents = __fly_dep_1;

  __fly_exp_0 = MAX_STREAM_LISTENER_INSTANCES;
  __fly_exp_1 = MAX_STREAM_LISTENERS_PER_INSTANCE;

  __fly_exp_2 = class ListenerRegistry {
    listenMap = new Map<string, StreamListenerSocket[]>();

    requestForward(socket: StreamListenerSocket, instanceUuid: string): void {
      this.pruneDisconnected(instanceUuid);
      const sockets = this.resolveSockets(instanceUuid);
      if (sockets.some((item) => item.id === socket.id)) {
        throw new AppError(
          "MAX_STREAM_LISTENER_ERROR",
          "This Socket " + socket.id + " already exists in the specified instance listening table"
        );
      }
      if (sockets.length >= MAX_STREAM_LISTENERS_PER_INSTANCE) {
        throw new AppError("MAX_STREAM_LISTENER_ERROR", "Too many stream listeners for this instance");
      }
      sockets.push(socket);
    }

    cannelForward(socket: StreamListenerSocket, instanceUuid: string): boolean {
      const sockets = this.listenMap.get(instanceUuid);
      if (!sockets) {
        return false;
      }
      const remaining = sockets.filter((item) => item.id !== socket.id);
      if (remaining.length === 0) {
        this.listenMap.delete(instanceUuid);
      } else {
        this.listenMap.set(instanceUuid, remaining);
      }
      return remaining.length !== sockets.length;
    }

    cancelAllForwards(socket: StreamListenerSocket): void {
      for (const [uuid, sockets] of this.listenMap) {
        const remaining = sockets.filter((item) => item.id !== socket.id && item.connected);
        if (remaining.length === 0) {
          this.listenMap.delete(uuid);
        } else if (remaining.length !== sockets.length) {
          this.listenMap.set(uuid, remaining);
        }
      }
    }

    forward(instanceUuid: string, data: unknown): void {
      for (const socket of this.connectedSockets(instanceUuid)) {
        socket.emit(streamEvents.InstanceStreamEvent.Stdout, data);
      }
    }

    forwardViaCallback(instanceUuid: string, callback: (socket: StreamListenerSocket) => void): void {
      for (const socket of this.connectedSockets(instanceUuid)) {
        callback(socket);
      }
    }

    hasListenInstance(instanceUuid: string): boolean {
      this.pruneDisconnected(instanceUuid);
      return (this.listenMap.get(instanceUuid)?.length ?? 0) > 0;
    }

    resolveSockets(instanceUuid: string): StreamListenerSocket[] {
      const existing = this.listenMap.get(instanceUuid);
      if (existing) {
        return existing;
      }
      if (this.listenMap.size >= MAX_STREAM_LISTENER_INSTANCES) {
        throw new AppError("MAX_STREAM_LISTENER_ERROR", "Too many instance stream listener groups");
      }
      const sockets: StreamListenerSocket[] = [];
      this.listenMap.set(instanceUuid, sockets);
      return sockets;
    }

    connectedSockets(instanceUuid: string): StreamListenerSocket[] {
      this.pruneDisconnected(instanceUuid);
      return this.listenMap.get(instanceUuid) ?? [];
    }

    pruneDisconnected(instanceUuid: string): void {
      const sockets = this.listenMap.get(instanceUuid);
      if (!sockets) {
        return;
      }
      const connected = sockets.filter((item) => item?.connected);
      if (connected.length === 0) {
        this.listenMap.delete(instanceUuid);
      } else if (connected.length !== sockets.length) {
        this.listenMap.set(instanceUuid, connected);
      }
    }
  };
}
const __fly_api = {
  MAX_STREAM_LISTENER_INSTANCES: __fly_exp_0,
  MAX_STREAM_LISTENERS_PER_INSTANCE: __fly_exp_1,
  default: __fly_exp_2,
};
export default __fly_api;
