function env() {
  return globalThis.__ACADIENCE_ENV || process.env || {};
}

function emit(level, event, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...meta,
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);

  if (level === "error") {
    const webhook = env().ACADIENCE_ALERT_WEBHOOK_URL;
    if (webhook) {
      fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: line,
      }).catch(() => {});
    }
  }
}

export const logger = {
  info(event, meta) {
    emit("info", event, meta);
  },
  warn(event, meta) {
    emit("warn", event, meta);
  },
  error(event, meta) {
    emit("error", event, meta);
  },
};
