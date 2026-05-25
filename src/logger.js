export function createLogger() {
  return {
    info: (message, meta) => log("info", message, meta),
    warn: (message, meta) => log("warn", message, meta),
    error: (message, meta) => log("error", message, meta),
    debug: (message, meta) => {
      if (process.env.DEBUG) log("debug", message, meta);
    }
  };
}

function log(level, message, meta) {
  const time = new Date().toISOString();
  const suffix = meta === undefined ? "" : ` ${safeJson(meta)}`;
  const line = `[${time}] ${level.toUpperCase()} ${message}${suffix}`;
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

function safeJson(value) {
  try {
    return JSON.stringify(value, (_, item) => typeof item === "bigint" ? item.toString() : item);
  } catch {
    return String(value);
  }
}
