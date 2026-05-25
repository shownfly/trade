import fs from "node:fs";
import path from "node:path";
import { normalizeAddress } from "./abi.js";

const DEFAULT_DEX_FACTORIES = "PancakeSwapV2:0xca143ce32fe78f1f7019d7d551a6402fc5350c73";
const DEFAULT_BASE_TOKENS = [
  "WBNB:0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c:18",
  "USDT:0x55d398326f99059ff775485246999027b3197955:18",
  "USDC:0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d:18",
  "BUSD:0xe9e7cea3dedca5984780bafc599bd69add087d56:18",
  "FDUSD:0xc5f0f7b66764f6ec8c8dff7ba683102295e16409:18"
].join(",");

export function loadConfig(cwd = process.cwd()) {
  loadDotEnv(path.join(cwd, ".env"));

  const smartMoneyWallets = parseAddressList(env("SMART_MONEY_WALLETS", ""));
  const telegramToken = env("TELEGRAM_BOT_TOKEN", "");
  const telegramChatId = env("TELEGRAM_CHAT_ID", "");
  const dryRun = boolEnv("ALERT_DRY_RUN", false) || !telegramToken || !telegramChatId;

  return {
    cwd,
    dryRun,
    stateFile: path.resolve(cwd, env("STATE_FILE", ".data/state.json")),
    telegram: {
      token: telegramToken,
      chatId: telegramChatId,
      sendStartupMessage: boolEnv("SEND_STARTUP_MESSAGE", true)
    },
    bsc: {
      rpcUrl: env("BSC_RPC_URL", "https://bsc-dataseed.bnbchain.org"),
      confirmations: intEnv("BSC_CONFIRMATIONS", 1),
      pollMs: intEnv("BSC_POLL_MS", 5000),
      maxBlockSpan: intEnv("BSC_MAX_BLOCK_SPAN", 80),
      initialLookbackBlocks: intEnv("BSC_INITIAL_LOOKBACK_BLOCKS", 20),
      startBlock: optionalIntEnv("BSC_START_BLOCK"),
      dexFactories: parseFactories(env("DEX_FACTORIES", DEFAULT_DEX_FACTORIES)),
      baseTokens: parseBaseTokens(env("BASE_TOKENS", DEFAULT_BASE_TOKENS))
    },
    x: {
      bearerToken: env("X_BEARER_TOKEN", ""),
      usernames: parseList(env("X_USERNAMES", "cz_binance,heyibinance")).map((item) => item.replace(/^@/, "")),
      pollMs: intEnv("X_POLL_MS", 15000),
      alertAllTweets: boolEnv("X_ALERT_ALL_TWEETS", false),
      alertOnFirstRun: boolEnv("X_ALERT_ON_FIRST_RUN", false),
      keywords: parseList(env("X_KEYWORDS", "meme,memecoin,BNB Chain,BSC,BNB,launch,fairlaunch,pump,token,CA,contract,$"))
    },
    filters: {
      smartMoneyWallets,
      smartMoneyEarlyWindowMinutes: intEnv("SMART_MONEY_EARLY_WINDOW_MINUTES", 90),
      minBaseLiquidity: Number(env("MIN_BASE_LIQUIDITY", "0")),
      requireMemeKeyword: boolEnv("REQUIRE_MEME_KEYWORD", false),
      memeKeywords: parseList(env("MEME_KEYWORDS", "meme,pepe,inu,shib,doge,cat,dog,baby,moon,cz,yi,binance,bnb,pump")),
      candidateTtlMinutes: intEnv("CANDIDATE_TTL_MINUTES", 360)
    }
  };
}

export function validateConfig(config) {
  const warnings = [];
  if (config.dryRun) {
    warnings.push("Telegram token/chat id missing or ALERT_DRY_RUN=true; alerts will be printed to console.");
  }
  if (!config.x.bearerToken) {
    warnings.push("X_BEARER_TOKEN is missing; X/Twitter monitoring will be disabled.");
  }
  if (!config.filters.smartMoneyWallets.length) {
    warnings.push("SMART_MONEY_WALLETS is empty; smart-money early-entry monitoring will be disabled.");
  }
  if (!config.bsc.rpcUrl) {
    throw new Error("BSC_RPC_URL is required.");
  }
  if (!config.bsc.dexFactories.length) {
    throw new Error("DEX_FACTORIES must contain at least one valid factory.");
  }
  if (!config.bsc.baseTokens.length) {
    throw new Error("BASE_TOKENS must contain at least one valid base token.");
  }
  return warnings;
}

function env(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

function intEnv(name, fallback) {
  const value = Number(env(name, String(fallback)));
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function optionalIntEnv(name) {
  const raw = process.env[name];
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.trunc(value) : null;
}

function boolEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return ["1", "true", "yes", "y", "on"].includes(raw.toLowerCase());
}

function parseList(value) {
  return String(value || "")
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseAddressList(value) {
  return parseList(value).map(normalizeAddress).filter(Boolean);
}

function parseFactories(value) {
  return parseList(value).map((entry) => {
    const [name, address] = entry.includes(":") ? entry.split(":") : ["Factory", entry];
    const normalized = normalizeAddress(address);
    return normalized ? { name: name.trim() || "Factory", address: normalized } : null;
  }).filter(Boolean);
}

function parseBaseTokens(value) {
  return parseList(value).map((entry) => {
    const [symbol, address, decimals = "18"] = entry.split(":");
    const normalized = normalizeAddress(address);
    if (!symbol || !normalized) return null;
    return {
      symbol: symbol.trim().toUpperCase(),
      address: normalized,
      decimals: Number(decimals) || 18
    };
  }).filter(Boolean);
}

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = rawValue.replace(/^["']|["']$/g, "");
  }
}
