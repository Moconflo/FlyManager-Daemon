import __fly_ext_0 from "@flymanager/runtime-ports/net";
/**
 * Minecraft 服务器 Legacy Ping 状态（instances 模块）。
 */
import type { Socket } from "node:net";

interface ServerStatus {
  online: boolean;
  host: string;
  port: number;
  version: string;
  motd: string;
  current_players: number | string;
  max_players: number | string;
  latency: number;
}

let __fly_exp_0;
{
  const netModule = __fly_ext_0;

  __fly_exp_0 = class MCServerStatus {
    port: number;
    host: string;
    status: ServerStatus;
    client: Socket | null = null;

    constructor(port: number, host: string) {
      this.port = port;
      this.host = host;
      this.status = this.createOfflineStatus();
    }

    createOfflineStatus(): ServerStatus {
      return {
        online: false,
        host: this.host,
        port: this.port,
        version: "",
        motd: "",
        current_players: 0,
        max_players: 0,
        latency: 0,
      };
    }

    connectSocket(callback: () => void): Socket {
      return netModule.connect({ host: this.host, port: this.port, timeout: 15000 }, callback);
    }

    sendLegacyListPing(): void {
      this.client?.write(Buffer.from([254, 1]));
    }

    parseLegacyListPing(payload: Buffer): ServerStatus {
      const parts = payload.toString().split("\0\0");
      return {
        online: true,
        host: this.host,
        port: this.port,
        // eslint-disable-next-line no-control-regex -- 与既有协议字段清洗保持一致
        version: (parts[2] || "").replace(/\u0000/g, ""),
        // eslint-disable-next-line no-control-regex -- 与既有协议字段清洗保持一致
        motd: (parts[3] || "").replace(/\u0000/g, ""),
        // eslint-disable-next-line no-control-regex -- 与既有协议字段清洗保持一致
        current_players: (parts[4] || "").replace(/\u0000/g, ""),
        // eslint-disable-next-line no-control-regex -- 与既有协议字段清洗保持一致
        max_players: (parts[5] || "").replace(/\u0000/g, ""),
        latency: this.status.latency,
      };
    }

    getStatus(): Promise<ServerStatus> {
      return new Promise<ServerStatus>((resolve, reject) => {
        const startedAt = new Date().getTime();
        this.status = this.createOfflineStatus();
        this.client = this.connectSocket(() => {
          this.status.latency = Math.round(new Date().getTime() - startedAt);
          this.sendLegacyListPing();
        });
        this.client?.on("data", (payload: Buffer) => {
          this.status = this.parseLegacyListPing(payload);
          this.client?.end();
          resolve(this.status);
          this.destroy();
        });
        this.client?.on("end", () => {
          resolve(this.status);
          this.destroy();
        });
        this.client?.on("error", (err: Error) => {
          reject(err);
          this.destroy();
        });
      });
    }

    destroy(): void {
      this.client?.removeAllListeners();
    }

    async asyncStatus(): Promise<ServerStatus> {
      return await this.getStatus();
    }
  };
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
