const channels = new Map();
const cleanups = new WeakMap();

export function addStream(sessionId, res) {
  if (!channels.has(sessionId)) channels.set(sessionId, new Set());
  const set = channels.get(sessionId);
  set.add(res);
  res.write(`retry: 2500\n`);
  res.write(`event: connected\ndata: ${JSON.stringify({ sessionId, at: new Date().toISOString() })}\n\n`);
  const heartbeat = setInterval(() => {
    try {
      res.write(`event: heartbeat\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`);
    } catch {
      cleanup();
    }
  }, 20_000);
  const cleanup = () => {
    clearInterval(heartbeat);
    cleanups.delete(res);
    set.delete(res);
    if (!set.size) channels.delete(sessionId);
  };
  cleanups.set(res, cleanup);
  res.on("close", cleanup);
  res.on("error", cleanup);
  return cleanup;
}

export function broadcast(sessionId, event, data) {
  const set = channels.get(sessionId);
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of [...set]) {
    try {
      res.write(payload);
    } catch {
      const cleanup = cleanups.get(res);
      if (cleanup) cleanup();
      else {
        set.delete(res);
        if (!set.size) channels.delete(sessionId);
      }
    }
  }
}
