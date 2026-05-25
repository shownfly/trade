import { formatNewPairAlert, formatSmartMoneyAlert, formatTweetAlert } from "./alerts.js";
import { BscMonitor } from "./bsc.js";
import { loadConfig, validateConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { JsonRpcClient } from "./rpc.js";
import { StateStore } from "./state.js";
import { TelegramNotifier } from "./telegram.js";
import { XMonitor } from "./x.js";

const logger = createLogger();
const config = loadConfig();
const warnings = validateConfig(config);
for (const warning of warnings) logger.warn(warning);

const state = new StateStore(config.stateFile);
state.load();

const notifier = new TelegramNotifier(config, logger);
const rpc = new JsonRpcClient(config.bsc.rpcUrl);
const bscMonitor = new BscMonitor(config, rpc, state, logger);
const xMonitor = new XMonitor(config, state, logger);

let shuttingDown = false;

async function main() {
  logger.info("Alert bot booting", {
    dryRun: config.dryRun,
    stateFile: config.stateFile
  });

  if (config.telegram.sendStartupMessage) {
    await safeNotify([
      "<b>BSC Meme Alert Bot started</b>",
      `Mode: ${config.dryRun ? "dry-run" : "telegram"}`,
      `Factories: ${config.bsc.dexFactories.map((factory) => factory.name).join(", ")}`,
      `X users: ${config.x.usernames.map((name) => `@${name}`).join(", ")}`,
      `Smart wallets: ${config.filters.smartMoneyWallets.length}`
    ].join("\n"));
  }

  await Promise.all([
    bscMonitor.start(handleEvent),
    xMonitor.start(handleEvent, () => state.getActiveCandidates(config.filters.candidateTtlMinutes))
  ]);
}

async function handleEvent(event) {
  if (event.type === "new_pair") {
    logger.info("New pair candidate", {
      symbol: event.candidate.tokenSymbol,
      token: event.candidate.tokenAddress,
      pair: event.candidate.pairAddress
    });
    await safeNotify(formatNewPairAlert(event.candidate));
    return;
  }

  if (event.type === "smart_money") {
    logger.info("Smart money early entry", {
      symbol: event.candidate.tokenSymbol,
      wallet: event.transfer.to,
      tx: event.transfer.txHash
    });
    await safeNotify(formatSmartMoneyAlert(event));
    return;
  }

  if (event.type === "tweet") {
    logger.info("X tweet signal", {
      username: event.tweet.username,
      tweetId: event.tweet.id,
      candidates: event.matchedCandidates.length
    });
    await safeNotify(formatTweetAlert(event));
  }
}

async function safeNotify(text) {
  try {
    await notifier.send(text);
  } catch (error) {
    logger.error("Notification failed", { error: error.message });
  }
}

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}, stopping...`);
  bscMonitor.stop();
  xMonitor.stop();
  state.save();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

main().catch((error) => {
  logger.error("Fatal error", { error: error.stack || error.message });
  state.save();
  process.exitCode = 1;
});
