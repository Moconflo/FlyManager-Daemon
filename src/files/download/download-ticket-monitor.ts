/**
 * 下载临时票据监控（files 模块）。
 */

const DOWNLOAD_TICKET_MONITOR_RETENTION_MS = 45000;

interface Ticket {
  instanceUuid: string;
  expiresAt: number;
  maxAttempts: number;
  acceptedAttempts: number;
  state: string;
}

import __fly_dep_0 from "../../security/max-active-missions.js";
let __fly_exp_0;
let __fly_exp_1;
{
  const instance = __fly_dep_0;
  __fly_exp_0 = DOWNLOAD_TICKET_MONITOR_RETENTION_MS;

  class DownloadTicketMonitor {
    now: () => number;
    maxTickets: number;
    retentionMs: number;
    tickets = new Map<string, Ticket>();

    constructor(
      now: () => number = Date.now,
      maxTickets: number = instance.MAX_ACTIVE_MISSIONS,
      retentionMs: number = DOWNLOAD_TICKET_MONITOR_RETENTION_MS
    ) {
      this.now = now;
      this.maxTickets = maxTickets;
      this.retentionMs = retentionMs;
      const timer = setInterval(() => this.removeExpired(), 15000);
      timer.unref?.();
    }

    removeExpired(): number {
      const timestamp = this.now();
      let removed = 0;
      for (const [key, ticket] of this.tickets) {
        if (!(ticket.expiresAt > timestamp)) {
          this.tickets.delete(key);
          removed += 1;
        }
      }
      return removed;
    }

    register(value: {
      password?: unknown;
      instanceUuid?: unknown;
      maxAttempts?: unknown;
      expiresAt?: unknown;
    }): boolean {
      const password = String(value.password || "").trim();
      const instanceUuid = String(value.instanceUuid || "").trim();
      const maxAttempts = (() => {
        const attempts = value.maxAttempts === undefined ? instance.MIN_MISSION_COUNT : Number(value.maxAttempts);
        if (
          !Number.isSafeInteger(attempts) ||
          attempts < instance.MIN_MISSION_COUNT ||
          attempts > instance.MAX_MISSION_COUNT
        ) {
          return null;
        }
        return attempts;
      })();
      const expiresAt = Math.min(Number(value.expiresAt), this.now() + this.retentionMs);
      if (
        !password ||
        !instanceUuid ||
        maxAttempts === null ||
        !Number.isSafeInteger(expiresAt) ||
        expiresAt <= this.now()
      ) {
        return false;
      }
      this.removeExpired();
      if (!this.tickets.has(password) && this.tickets.size >= this.maxTickets) {
        return false;
      }
      this.tickets.set(password, {
        instanceUuid,
        expiresAt,
        maxAttempts,
        acceptedAttempts: 0,
        state: "pending",
      });
      return true;
    }

    markAccepted(password: unknown): boolean {
      const ticket = this.getActiveTicket(password);
      if (!ticket) {
        return false;
      }
      ticket.acceptedAttempts += 1;
      if (ticket.state === "pending") {
        ticket.state = "started";
      }
      return true;
    }

    markRejected(password: unknown): boolean {
      const ticket = this.getActiveTicket(password);
      if (!ticket || ticket.state === "failed") {
        return false;
      }
      if (ticket.acceptedAttempts >= ticket.maxAttempts) {
        ticket.state = "retry_exhausted";
      }
      return true;
    }

    markFailed(password: unknown): boolean {
      const ticket = this.getActiveTicket(password);
      if (!ticket || ticket.state === "retry_exhausted") {
        return false;
      }
      ticket.state = "failed";
      return true;
    }

    getStatus(value: { password?: unknown; instanceUuid?: unknown }): { state: string } {
      const password = String(value?.password || "").trim();
      const instanceUuid = String(value?.instanceUuid || "").trim();
      const ticket = this.getActiveTicket(password);
      if (ticket && instanceUuid && ticket.instanceUuid === instanceUuid) {
        return { state: ticket.state };
      }
      return { state: "unavailable" };
    }

    getActiveTicket(value: unknown): Ticket | undefined {
      const password = String(value || "").trim();
      const ticket = this.tickets.get(password);
      if (!ticket) {
        return undefined;
      }
      if (ticket.expiresAt > this.now()) {
        return ticket;
      }
      this.tickets.delete(password);
      return undefined;
    }
  }

  __fly_exp_1 = DownloadTicketMonitor;
}
const __fly_api = {
  DOWNLOAD_TICKET_MONITOR_RETENTION_MS: __fly_exp_0,
  DownloadTicketMonitor: __fly_exp_1,
};
export default __fly_api;
