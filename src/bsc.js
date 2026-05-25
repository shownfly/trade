import {
  SELECTORS,
  TOPICS,
  decodeReserves,
  decodeStringResult,
  decodeUintResult,
  formatBigIntCompact,
  hexToNumber,
  liquidityText,
  normalizeAddress,
  splitWords,
  toHexBlock,
  topicToAddress,
  wordToAddress
} from "./abi.js";
import { retry, sleep } from "./rpc.js";

export class BscMonitor {
  constructor(config, rpc, state, logger) {
    this.config = config;
    this.rpc = rpc;
    this.state = state;
    this.logger = logger;
    this.stopped = false;
    this.baseTokenByAddress = new Map(config.bsc.baseTokens.map((token) => [token.address, token]));
  }

  async start(onEvent) {
    this.logger.info("BSC monitor started", {
      rpc: this.config.bsc.rpcUrl,
      factories: this.config.bsc.dexFactories.map((factory) => factory.name),
      pollMs: this.config.bsc.pollMs
    });

    while (!this.stopped) {
      try {
        await this.tick(onEvent);
        this.state.save();
      } catch (error) {
        this.logger.error("BSC monitor tick failed", { error: error.message });
      }
      await sleep(this.config.bsc.pollMs);
    }
  }

  stop() {
    this.stopped = true;
  }

  async tick(onEvent) {
    const latest = await retry(() => this.rpc.blockNumber(), { label: "eth_blockNumber" });
    const safeLatest = latest - this.config.bsc.confirmations;
    if (safeLatest <= 0) return;

    let fromBlock = this.nextFromBlock(safeLatest);
    if (fromBlock > safeLatest) {
      await this.scanSmartMoney(safeLatest, safeLatest, onEvent);
      return;
    }

    while (fromBlock <= safeLatest) {
      const toBlock = Math.min(safeLatest, fromBlock + this.config.bsc.maxBlockSpan - 1);
      await this.scanNewPairs(fromBlock, toBlock, onEvent);
      await this.scanSmartMoney(fromBlock, toBlock, onEvent);
      this.state.data.lastBscBlock = toBlock;
      fromBlock = toBlock + 1;
    }
  }

  nextFromBlock(safeLatest) {
    if (Number.isInteger(this.state.data.lastBscBlock)) {
      return this.state.data.lastBscBlock + 1;
    }
    if (Number.isInteger(this.config.bsc.startBlock)) {
      return this.config.bsc.startBlock;
    }
    return Math.max(0, safeLatest - this.config.bsc.initialLookbackBlocks);
  }

  async scanNewPairs(fromBlock, toBlock, onEvent) {
    for (const factory of this.config.bsc.dexFactories) {
      const logs = await retry(
        () => this.rpc.getLogs({
          address: factory.address,
          fromBlock: toHexBlock(fromBlock),
          toBlock: toHexBlock(toBlock),
          topics: [TOPICS.pairCreated]
        }),
        { label: `PairCreated ${factory.name}` }
      );

      for (const log of logs) {
        const pair = this.parsePairCreatedLog(log, factory);
        if (!pair || this.state.hasSeenPair(pair.pairAddress)) continue;
        this.state.markPair(pair.pairAddress);

        const candidate = await this.enrichPair(pair);
        if (!candidate) continue;
        if (!this.passesFilters(candidate)) {
          this.logger.info("New pair skipped by filters", {
            symbol: candidate.tokenSymbol,
            token: candidate.tokenAddress,
            liquidity: candidate.baseLiquidityText,
            memeMatches: candidate.memeMatches
          });
          continue;
        }

        this.state.upsertCandidate(candidate);
        await onEvent({ type: "new_pair", candidate });
      }
    }
  }

  async scanSmartMoney(fromBlock, toBlock, onEvent) {
    const wallets = this.config.filters.smartMoneyWallets;
    if (!wallets.length) return;

    const activeCandidates = this.state.getActiveCandidates(this.config.filters.candidateTtlMinutes);
    if (!activeCandidates.length) return;

    const walletTopics = wallets.map((wallet) => `0x${wallet.slice(2).padStart(64, "0")}`);
    for (const candidate of activeCandidates) {
      const startBlock = Math.max(
        candidate.blockNumber,
        this.state.getTokenScanBlock(candidate.tokenAddress, candidate.blockNumber),
        fromBlock
      );
      if (startBlock > toBlock) continue;

      const logs = await retry(
        () => this.rpc.getLogs({
          address: candidate.tokenAddress,
          fromBlock: toHexBlock(startBlock),
          toBlock: toHexBlock(toBlock),
          topics: [TOPICS.transfer, null, walletTopics]
        }),
        { label: `Transfer ${candidate.tokenSymbol || candidate.tokenAddress}` }
      );

      for (const log of logs) {
        const transfer = this.parseTransferLog(log);
        if (!transfer) continue;
        const key = `${transfer.txHash}:${transfer.logIndex}`;
        if (this.state.hasSeenSmartTransfer(key)) continue;

        this.state.markSmartTransfer(key);
        const pairAgeMinutes = this.pairAgeMinutes(candidate);
        if (pairAgeMinutes > this.config.filters.smartMoneyEarlyWindowMinutes) continue;

        await onEvent({
          type: "smart_money",
          candidate,
          transfer,
          pairAgeMinutes
        });
      }

      this.state.setTokenScanBlock(candidate.tokenAddress, toBlock + 1);
    }
  }

  parsePairCreatedLog(log, factory) {
    if (!log.topics || log.topics.length < 3) return null;
    const token0 = topicToAddress(log.topics[1]);
    const token1 = topicToAddress(log.topics[2]);
    const pairAddress = wordToAddress(splitWords(log.data)[0]);
    if (!token0 || !token1 || !pairAddress) return null;
    return {
      factoryName: factory.name,
      factoryAddress: factory.address,
      token0,
      token1,
      pairAddress,
      txHash: log.transactionHash,
      blockNumber: hexToNumber(log.blockNumber)
    };
  }

  parseTransferLog(log) {
    if (!log.topics || log.topics.length < 3) return null;
    return {
      from: topicToAddress(log.topics[1]),
      to: topicToAddress(log.topics[2]),
      amountRaw: decodeUintResult(log.data),
      txHash: log.transactionHash,
      blockNumber: hexToNumber(log.blockNumber),
      logIndex: hexToNumber(log.logIndex)
    };
  }

  async enrichPair(pair) {
    const base0 = this.baseTokenByAddress.get(pair.token0);
    const base1 = this.baseTokenByAddress.get(pair.token1);
    const base = base0 || base1;
    if (!base) return null;

    const tokenAddress = base0 ? pair.token1 : pair.token0;
    const [name, symbol, decimalsRaw, totalSupplyRaw, reserves, block] = await Promise.all([
      this.safeStringCall(tokenAddress, SELECTORS.name),
      this.safeStringCall(tokenAddress, SELECTORS.symbol),
      this.safeUintCall(tokenAddress, SELECTORS.decimals),
      this.safeUintCall(tokenAddress, SELECTORS.totalSupply),
      this.safeReserves(pair.pairAddress),
      this.safeBlock(pair.blockNumber)
    ]);

    const decimals = Number(decimalsRaw ?? 18n);
    const baseReserveRaw = reserves
      ? (pair.token0 === base.address ? reserves.reserve0 : reserves.reserve1)
      : null;
    const memeMatches = this.findMemeMatches(name, symbol);

    return {
      factoryName: pair.factoryName,
      factoryAddress: pair.factoryAddress,
      pairAddress: pair.pairAddress,
      tokenAddress,
      token0: pair.token0,
      token1: pair.token1,
      tokenName: name,
      tokenSymbol: symbol,
      decimals,
      totalSupplyRaw: totalSupplyRaw?.toString() ?? null,
      totalSupplyText: totalSupplyRaw === null || totalSupplyRaw === undefined
        ? "unknown"
        : formatBigIntCompact(totalSupplyRaw, decimals),
      baseAddress: base.address,
      baseSymbol: base.symbol,
      baseDecimals: base.decimals,
      baseLiquidityRaw: baseReserveRaw?.toString() ?? null,
      baseLiquidityText: baseReserveRaw === null ? "unknown" : liquidityText(baseReserveRaw, base.decimals),
      baseLiquidityNumber: baseReserveRaw === null ? null : Number(liquidityText(baseReserveRaw, base.decimals)),
      memeMatches,
      txHash: pair.txHash,
      blockNumber: pair.blockNumber,
      blockTimestamp: block?.timestamp ? hexToNumber(block.timestamp) : null,
      createdAt: block?.timestamp ? new Date(hexToNumber(block.timestamp) * 1000).toISOString() : new Date().toISOString()
    };
  }

  passesFilters(candidate) {
    if (this.config.filters.requireMemeKeyword && !candidate.memeMatches.length) return false;
    if (Number.isFinite(this.config.filters.minBaseLiquidity) && this.config.filters.minBaseLiquidity > 0) {
      if (candidate.baseLiquidityNumber === null || candidate.baseLiquidityNumber < this.config.filters.minBaseLiquidity) {
        return false;
      }
    }
    return true;
  }

  pairAgeMinutes(candidate) {
    const createdAt = Date.parse(candidate.createdAt);
    if (!Number.isFinite(createdAt)) return 0;
    return (Date.now() - createdAt) / 60000;
  }

  findMemeMatches(name, symbol) {
    const haystack = `${name || ""} ${symbol || ""}`.toLowerCase();
    return this.config.filters.memeKeywords.filter((keyword) => haystack.includes(keyword.toLowerCase()));
  }

  async safeStringCall(address, selector) {
    try {
      return decodeStringResult(await this.rpc.ethCall(address, selector));
    } catch (error) {
      this.logger.debug("String eth_call failed", { address, selector, error: error.message });
      return null;
    }
  }

  async safeUintCall(address, selector) {
    try {
      return decodeUintResult(await this.rpc.ethCall(address, selector));
    } catch (error) {
      this.logger.debug("Uint eth_call failed", { address, selector, error: error.message });
      return null;
    }
  }

  async safeReserves(pairAddress) {
    try {
      return decodeReserves(await this.rpc.ethCall(pairAddress, SELECTORS.getReserves));
    } catch (error) {
      this.logger.debug("getReserves failed", { pairAddress, error: error.message });
      return null;
    }
  }

  async safeBlock(blockNumber) {
    try {
      return await this.rpc.getBlockByNumber(blockNumber, false);
    } catch {
      return null;
    }
  }
}
