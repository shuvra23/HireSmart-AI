function createThrottle({ limit, windowMs }) {
  const attempts = new Map();
  function check(key) {
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter((time) => now - time < windowMs);
    attempts.set(key, recent);
    return recent.length < limit;
  }
  function record(key) {
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter((time) => now - time < windowMs);
    recent.push(now);
    attempts.set(key, recent);
    if (attempts.size > 10000) {
      for (const [entry, times] of attempts) if (times.every((time) => now - time >= windowMs)) attempts.delete(entry);
    }
  }
  function clear(key) { attempts.delete(key); }
  return { check, record, clear };
}

module.exports = { createThrottle };
