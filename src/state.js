import fs from "node:fs";
import path from "node:path";

export class StateStore {
  constructor(file) {
    this.file = file;
    this.data = {
      lastBscBlock: null,
      seenPairs: [],
      seenTweets: [],
      seenSmartTransfers: [],
      tokenSmartScanBlock: {},
      candidates: [],
      xUsers: {},
      xSinceIds: {}
    };
  }

  load() {
    if (!fs.existsSync(this.file)) return;
    const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
    this.data = { ...this.data, ...parsed };
  }

  save() {
    this.prune();
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, `${JSON.stringify(this.data, null, 2)}\n`);
  }

  hasSeenPair(pairAddress) {
    return this.data.seenPairs.includes(pairAddress);
  }

  markPair(pairAddress) {
    if (!this.hasSeenPair(pairAddress)) this.data.seenPairs.push(pairAddress);
  }

  upsertCandidate(candidate) {
    const index = this.data.candidates.findIndex((item) => item.pairAddress === candidate.pairAddress);
    if (index >= 0) {
      this.data.candidates[index] = { ...this.data.candidates[index], ...candidate };
    } else {
      this.data.candidates.push(candidate);
    }
  }

  getActiveCandidates(ttlMinutes) {
    const minCreatedAt = Date.now() - ttlMinutes * 60 * 1000;
    return this.data.candidates.filter((candidate) => {
      const createdAt = Date.parse(candidate.createdAt || 0);
      return Number.isFinite(createdAt) && createdAt >= minCreatedAt;
    });
  }

  hasSeenTweet(tweetId) {
    return this.data.seenTweets.includes(tweetId);
  }

  markTweet(tweetId) {
    if (!this.hasSeenTweet(tweetId)) this.data.seenTweets.push(tweetId);
  }

  hasSeenSmartTransfer(key) {
    return this.data.seenSmartTransfers.includes(key);
  }

  markSmartTransfer(key) {
    if (!this.hasSeenSmartTransfer(key)) this.data.seenSmartTransfers.push(key);
  }

  getTokenScanBlock(tokenAddress, fallbackBlock) {
    return this.data.tokenSmartScanBlock[tokenAddress] ?? fallbackBlock;
  }

  setTokenScanBlock(tokenAddress, blockNumber) {
    this.data.tokenSmartScanBlock[tokenAddress] = blockNumber;
  }

  prune() {
    this.data.seenPairs = this.data.seenPairs.slice(-5000);
    this.data.seenTweets = this.data.seenTweets.slice(-2000);
    this.data.seenSmartTransfers = this.data.seenSmartTransfers.slice(-5000);
    const minCreatedAt = Date.now() - 3 * 24 * 60 * 60 * 1000;
    this.data.candidates = this.data.candidates.filter((candidate) => {
      const createdAt = Date.parse(candidate.createdAt || 0);
      return Number.isFinite(createdAt) && createdAt >= minCreatedAt;
    });
  }
}
