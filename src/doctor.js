import { loadConfig, validateConfig } from "./config.js";
import { StateStore } from "./state.js";

const config = loadConfig();
const warnings = validateConfig(config);
const state = new StateStore(config.stateFile);
state.load();

const report = {
  ok: true,
  dryRun: config.dryRun,
  stateFile: config.stateFile,
  bsc: {
    rpcConfigured: Boolean(config.bsc.rpcUrl),
    factories: config.bsc.dexFactories.map((factory) => factory.name),
    baseTokens: config.bsc.baseTokens.map((token) => token.symbol),
    pollMs: config.bsc.pollMs,
    maxBlockSpan: config.bsc.maxBlockSpan
  },
  x: {
    enabled: Boolean(config.x.bearerToken),
    usernames: config.x.usernames,
    pollMs: config.x.pollMs
  },
  telegram: {
    enabled: !config.dryRun,
    chatConfigured: Boolean(config.telegram.chatId)
  },
  filters: {
    smartWallets: config.filters.smartMoneyWallets.length,
    requireMemeKeyword: config.filters.requireMemeKeyword,
    minBaseLiquidity: config.filters.minBaseLiquidity,
    candidateTtlMinutes: config.filters.candidateTtlMinutes
  },
  state: {
    lastBscBlock: state.data.lastBscBlock,
    candidates: state.data.candidates.length,
    seenPairs: state.data.seenPairs.length,
    seenTweets: state.data.seenTweets.length
  },
  warnings
};

console.log(JSON.stringify(report, null, 2));
