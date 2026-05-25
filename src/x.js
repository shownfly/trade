import { normalizeAddress, uniq } from "./abi.js";
import { sleep } from "./rpc.js";

export class XMonitor {
  constructor(config, state, logger) {
    this.config = config;
    this.state = state;
    this.logger = logger;
    this.stopped = false;
  }

  async start(onEvent, getCandidates) {
    if (!this.config.x.bearerToken) {
      this.logger.warn("X monitor disabled because X_BEARER_TOKEN is missing.");
      return;
    }

    this.logger.info("X monitor started", {
      usernames: this.config.x.usernames,
      pollMs: this.config.x.pollMs
    });

    while (!this.stopped) {
      try {
        await this.tick(onEvent, getCandidates);
        this.state.save();
      } catch (error) {
        this.logger.error("X monitor tick failed", { error: error.message });
      }
      await sleep(this.config.x.pollMs);
    }
  }

  stop() {
    this.stopped = true;
  }

  async tick(onEvent, getCandidates) {
    for (const username of this.config.x.usernames) {
      const userId = await this.resolveUserId(username);
      if (!userId) continue;

      const tweets = await this.fetchUserTweets(userId, username);
      if (!tweets.length) continue;

      tweets.sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1);
      const isFirstRun = !this.state.data.xSinceIds[userId];

      for (const tweet of tweets) {
        if (this.state.hasSeenTweet(tweet.id)) continue;
        this.state.markTweet(tweet.id);
        this.state.data.xSinceIds[userId] = maxTweetId(this.state.data.xSinceIds[userId], tweet.id);

        if (isFirstRun && !this.config.x.alertOnFirstRun) continue;

        const signals = this.extractSignals(tweet.text);
        const matchedCandidates = matchCandidates(signals, getCandidates());
        const relevant = this.config.x.alertAllTweets
          || signals.keywords.length
          || signals.cashtags.length
          || signals.addresses.length
          || matchedCandidates.length;

        if (!relevant) continue;

        await onEvent({
          type: "tweet",
          tweet: { ...tweet, username },
          signals,
          matchedCandidates
        });
      }
    }
  }

  async resolveUserId(username) {
    const cached = this.state.data.xUsers[username];
    if (cached?.id) return cached.id;

    const payload = await this.request(`https://api.x.com/2/users/by/username/${encodeURIComponent(username)}?user.fields=verified`);
    const id = payload?.data?.id;
    if (!id) {
      this.logger.warn("X user not found", { username });
      return null;
    }

    this.state.data.xUsers[username] = {
      id,
      username: payload.data.username,
      name: payload.data.name,
      verified: payload.data.verified
    };
    return id;
  }

  async fetchUserTweets(userId, username) {
    const params = new URLSearchParams({
      max_results: "5",
      exclude: "replies,retweets",
      "tweet.fields": "created_at,entities,public_metrics,lang"
    });
    const sinceId = this.state.data.xSinceIds[userId];
    if (sinceId) params.set("since_id", sinceId);

    const payload = await this.request(`https://api.x.com/2/users/${encodeURIComponent(userId)}/tweets?${params}`);
    if (payload?.meta?.result_count === 0) return [];
    if (!Array.isArray(payload?.data)) return [];
    return payload.data.map((tweet) => ({ ...tweet, username }));
  }

  extractSignals(text) {
    const addresses = uniq((text.match(/0x[a-fA-F0-9]{40}/g) || []).map(normalizeAddress));
    const cashtags = uniq((text.match(/\$[A-Za-z][A-Za-z0-9_]{1,15}/g) || []).map((tag) => tag.toUpperCase()));
    const lower = text.toLowerCase();
    const keywords = this.config.x.keywords.filter((keyword) => {
      if (keyword === "$") return cashtags.length > 0;
      return lower.includes(keyword.toLowerCase());
    });
    return { addresses, cashtags, keywords };
  }

  async request(url) {
    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${this.config.x.bearerToken}`,
        accept: "application/json"
      }
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const reset = response.headers.get("x-rate-limit-reset");
      const resetAt = reset ? new Date(Number(reset) * 1000).toISOString() : null;
      throw new Error(`X API HTTP ${response.status}: ${JSON.stringify(payload)}${resetAt ? ` reset=${resetAt}` : ""}`);
    }
    return payload;
  }
}

export function matchCandidates(signals, candidates) {
  const addressSet = new Set(signals.addresses);
  const tagSet = new Set(signals.cashtags.map((tag) => tag.replace(/^\$/, "").toUpperCase()));

  return candidates.filter((candidate) => {
    if (addressSet.has(candidate.tokenAddress) || addressSet.has(candidate.pairAddress)) return true;
    const symbol = String(candidate.tokenSymbol || "").toUpperCase();
    return symbol && tagSet.has(symbol);
  });
}

function maxTweetId(current, next) {
  if (!current) return next;
  return BigInt(next) > BigInt(current) ? next : current;
}
