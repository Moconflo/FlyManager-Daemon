/**
 * 出站 HTTP 适配器：把 axios 归一化为 types.ts 的 HttpClientPort。
 */
import axios from "axios";
import typeGuards from "../shared/type-guards.js";
import type { HttpClientPort, HttpClientStreamResponse } from "@flymanager/contracts/types";

let __fly_exp_0;
{
  const rawRequest = (config: Record<string, unknown>) =>
    (
      axios.request as unknown as (
        config: Record<string, unknown>
      ) => Promise<{ status: number; headers: unknown; data: unknown }>
    )(config);
  const rawGet = (url: string, config?: Record<string, unknown>) =>
    (axios.get as unknown as (url: string, config?: Record<string, unknown>) => Promise<{ data: unknown }>)(
      url,
      config
    );

  __fly_exp_0 = function createHttpClient(): HttpClientPort {
    return {
      async request(config) {
        const response = await rawRequest(config);
        return {
          status: response.status,
          headers: typeGuards.asRecord(response.headers),
          data: response.data as HttpClientStreamResponse["data"],
        };
      },
      async get(url, config) {
        const response = await rawGet(url, config);
        return { data: response.data };
      },
    };
  };
}

const __fly_api = {
  createHttpClient: __fly_exp_0,
};
export default __fly_api;
