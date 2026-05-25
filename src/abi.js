export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export const TOPICS = {
  pairCreated: "0x0d3648bd0f6ba80134a33ba9275ac585d9d315f0ad8355cddefde31afa28d0e9",
  transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
};

export const SELECTORS = {
  name: "0x06fdde03",
  symbol: "0x95d89b41",
  decimals: "0x313ce567",
  totalSupply: "0x18160ddd",
  getReserves: "0x0902f1ac",
  token0: "0x0dfe1681",
  token1: "0xd21220a7",
  balanceOf: "0x70a08231"
};

export function normalizeAddress(value) {
  if (!value) return null;
  const lower = String(value).trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(lower)) return null;
  return lower;
}

export function strip0x(value) {
  return String(value || "").startsWith("0x") ? String(value).slice(2) : String(value || "");
}

export function toHexBlock(value) {
  if (value === "latest" || value === "pending" || value === "earliest") return value;
  return `0x${BigInt(value).toString(16)}`;
}

export function hexToBigInt(value) {
  if (!value || value === "0x") return 0n;
  return BigInt(value);
}

export function hexToNumber(value) {
  return Number(hexToBigInt(value));
}

export function splitWords(data) {
  const clean = strip0x(data);
  if (!clean) return [];
  const words = [];
  for (let i = 0; i < clean.length; i += 64) {
    words.push(clean.slice(i, i + 64).padStart(64, "0"));
  }
  return words;
}

export function topicToAddress(topic) {
  const clean = strip0x(topic).padStart(64, "0");
  return normalizeAddress(`0x${clean.slice(-40)}`);
}

export function wordToAddress(word) {
  const clean = String(word || "").padStart(64, "0");
  return normalizeAddress(`0x${clean.slice(-40)}`);
}

export function padTopicAddress(address) {
  const normalized = normalizeAddress(address);
  if (!normalized) throw new Error(`Invalid EVM address: ${address}`);
  return `0x${strip0x(normalized).padStart(64, "0")}`;
}

export function decodeUintResult(data) {
  const words = splitWords(data);
  if (!words.length) return 0n;
  return BigInt(`0x${words[0]}`);
}

export function decodeAddressResult(data) {
  const words = splitWords(data);
  if (!words.length) return null;
  return wordToAddress(words[0]);
}

export function decodeStringResult(data) {
  const clean = strip0x(data);
  if (!clean) return null;

  const words = splitWords(data);
  if (words.length === 1) {
    return decodeBytesAsUtf8(words[0]);
  }

  const offset = Number(BigInt(`0x${words[0]}`));
  if (Number.isFinite(offset) && offset >= 32 && clean.length >= (offset + 32) * 2) {
    const lengthStart = offset * 2;
    const length = Number(BigInt(`0x${clean.slice(lengthStart, lengthStart + 64)}`));
    const dataStart = lengthStart + 64;
    if (Number.isFinite(length) && length >= 0 && clean.length >= dataStart + length * 2) {
      return decodeBytesAsUtf8(clean.slice(dataStart, dataStart + length * 2));
    }
  }

  return decodeBytesAsUtf8(clean);
}

export function decodeReserves(data) {
  const words = splitWords(data);
  if (words.length < 2) return null;
  return {
    reserve0: BigInt(`0x${words[0]}`),
    reserve1: BigInt(`0x${words[1]}`),
    blockTimestampLast: words[2] ? Number(BigInt(`0x${words[2]}`)) : null
  };
}

export function encodeBalanceOf(address) {
  return `${SELECTORS.balanceOf}${strip0x(padTopicAddress(address))}`;
}

export function formatUnits(value, decimals = 18, precision = 6) {
  const amount = typeof value === "bigint" ? value : BigInt(value || 0);
  const scale = 10n ** BigInt(decimals);
  const whole = amount / scale;
  const fraction = amount % scale;
  if (precision <= 0) return whole.toString();
  const fractionText = fraction.toString().padStart(decimals, "0").slice(0, precision).replace(/0+$/, "");
  return fractionText ? `${whole}.${fractionText}` : whole.toString();
}

export function formatBigIntCompact(value, decimals = 18) {
  const numeric = Number(formatUnits(value, decimals, 4));
  if (!Number.isFinite(numeric)) return formatUnits(value, decimals, 2);
  if (numeric >= 1_000_000_000) return `${(numeric / 1_000_000_000).toFixed(2)}B`;
  if (numeric >= 1_000_000) return `${(numeric / 1_000_000).toFixed(2)}M`;
  if (numeric >= 1_000) return `${(numeric / 1_000).toFixed(2)}K`;
  return numeric.toFixed(numeric >= 1 ? 4 : 8).replace(/0+$/, "").replace(/\.$/, "");
}

export function liquidityText(baseReserveRaw, decimals) {
  if (baseReserveRaw === null || baseReserveRaw === undefined) return "unknown";
  return formatUnits(baseReserveRaw, decimals, 4);
}

export function shortAddress(address) {
  const normalized = normalizeAddress(address);
  if (!normalized) return String(address || "");
  return `${normalized.slice(0, 6)}...${normalized.slice(-4)}`;
}

export function uniq(values) {
  return [...new Set(values.filter(Boolean))];
}

function decodeBytesAsUtf8(hex) {
  const clean = strip0x(hex).replace(/(00)+$/g, "");
  if (!clean) return null;
  try {
    const text = Buffer.from(clean, "hex").toString("utf8").replace(/\u0000/g, "").trim();
    return text || null;
  } catch {
    return null;
  }
}
