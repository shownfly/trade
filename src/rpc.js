import { hexToNumber } from "./abi.js";

export class JsonRpcClient {
  constructor(url, { timeoutMs = 12000 } = {}) {
    this.url = url;
    this.timeoutMs = timeoutMs;
    this.nextId = 1;
  }

  async blockNumber() {
    return hexToNumber(await this.call("eth_blockNumber"));
  }

  async getLogs(filter) {
    return this.call("eth_getLogs", [filter]);
  }

  async ethCall(to, data, blockTag = "latest") {
    return this.call("eth_call", [{ to, data }, blockTag]);
  }

  async getBlockByNumber(blockNumber, fullTransactions = false) {
    const tag = typeof blockNumber === "number" ? `0x${blockNumber.toString(16)}` : blockNumber;
    return this.call("eth_getBlockByNumber", [tag, fullTransactions]);
  }

  async call(method, params = []) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const id = this.nextId++;

    try {
      const response = await fetch(this.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
        signal: controller.signal
      });

      const text = await response.text();
      if (!response.ok) {
        throw new Error(`RPC HTTP ${response.status}: ${text.slice(0, 300)}`);
      }

      const payload = JSON.parse(text);
      if (payload.error) {
        throw new Error(`RPC ${method} error ${payload.error.code ?? ""}: ${payload.error.message ?? "unknown error"}`);
      }
      return payload.result;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export async function retry(fn, { attempts = 3, delayMs = 600, label = "operation" } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      await sleep(delayMs * attempt);
    }
  }
  throw new Error(`${label} failed after ${attempts} attempts: ${lastError?.message || lastError}`);
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
