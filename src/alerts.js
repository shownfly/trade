import { formatBigIntCompact, formatUnits, shortAddress } from "./abi.js";
import { htmlEscape } from "./telegram.js";

export function formatNewPairAlert(candidate) {
  const lines = [
    "<b>BSC 新池候选</b>",
    `${htmlEscape(candidate.tokenSymbol || "?")} / ${htmlEscape(candidate.baseSymbol)} on ${htmlEscape(candidate.factoryName)}`,
    "",
    `Token: <code>${candidate.tokenAddress}</code>`,
    `Pair: <code>${candidate.pairAddress}</code>`,
    `Name: ${htmlEscape(candidate.tokenName || "unknown")}`,
    `Liquidity: ${htmlEscape(candidate.baseLiquidityText || "unknown")} ${htmlEscape(candidate.baseSymbol)}`,
    `Supply: ${htmlEscape(candidate.totalSupplyText || "unknown")}`,
    `Block: ${candidate.blockNumber}`,
    `Tx: https://bscscan.com/tx/${candidate.txHash}`
  ];

  if (candidate.memeMatches?.length) {
    lines.splice(3, 0, `Meme tags: ${candidate.memeMatches.map(htmlEscape).join(", ")}`);
  }

  return lines.join("\n");
}

export function formatSmartMoneyAlert(event) {
  const { candidate, transfer } = event;
  const amountText = transfer.amountRaw
    ? `${formatBigIntCompact(transfer.amountRaw, candidate.decimals)} ${candidate.tokenSymbol || ""}`.trim()
    : "unknown";

  return [
    "<b>聪明钱早期进入</b>",
    `${htmlEscape(candidate.tokenSymbol || "?")} / ${htmlEscape(candidate.baseSymbol)} (${htmlEscape(candidate.factoryName)})`,
    "",
    `Wallet: <code>${transfer.to}</code> (${htmlEscape(shortAddress(transfer.to))})`,
    `Amount: ${htmlEscape(amountText)}`,
    `From: <code>${transfer.from}</code>`,
    `Token: <code>${candidate.tokenAddress}</code>`,
    `Pair age: ${Math.max(0, Math.round(event.pairAgeMinutes))} min`,
    `Block: ${transfer.blockNumber}`,
    `Tx: https://bscscan.com/tx/${transfer.txHash}`
  ].join("\n");
}

export function formatTweetAlert(event) {
  const { tweet, signals, matchedCandidates } = event;
  const candidates = matchedCandidates.length
    ? matchedCandidates.map((item) => `${item.tokenSymbol || "?"} ${shortAddress(item.tokenAddress)}`).join(", ")
    : "none";
  const signalLine = [
    signals.keywords.length ? `keywords=${signals.keywords.join(",")}` : null,
    signals.cashtags.length ? `cashtags=${signals.cashtags.join(",")}` : null,
    signals.addresses.length ? `contracts=${signals.addresses.map(shortAddress).join(",")}` : null
  ].filter(Boolean).join(" | ") || "account post";

  return [
    "<b>CZ / 何一 X 推文信号</b>",
    `Author: @${htmlEscape(tweet.username)}`,
    `Signals: ${htmlEscape(signalLine)}`,
    `Candidate match: ${htmlEscape(candidates)}`,
    "",
    htmlEscape(tweet.text),
    "",
    `Link: https://x.com/${encodeURIComponent(tweet.username)}/status/${tweet.id}`
  ].join("\n");
}

export function liquidityText(baseReserveRaw, decimals) {
  if (baseReserveRaw === null || baseReserveRaw === undefined) return "unknown";
  return formatUnits(baseReserveRaw, decimals, 4);
}
