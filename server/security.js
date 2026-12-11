const SKIP_KEYS = /^(password|currentPassword|newPassword|token|accessToken|refreshToken|authorization|secret|hash)$/i;
const LARGE_TEXT_KEYS = /^(fileBase64|csv)$/i;
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function cleanString(value, maxLen = 10000) {
  return String(value)
    .replace(/\0/g, "")
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .slice(0, maxLen);
}

export function sanitizeInput(value, depth = 0) {
  if (depth > 8) return null;
  if (typeof value === "string") return cleanString(value);
  if (Array.isArray(value)) return value.slice(0, 500).map((entry) => sanitizeInput(entry, depth + 1));
  if (!value || typeof value !== "object") return value;
  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (SKIP_KEYS.test(key)) {
      output[key] = typeof entry === "string" ? entry.slice(0, 1024) : "";
      continue;
    }
    if (LARGE_TEXT_KEYS.test(key)) {
      output[key] = typeof entry === "string" ? entry.replace(/\0/g, "").slice(0, 17_000_000) : "";
      continue;
    }
    output[key] = sanitizeInput(entry, depth + 1);
  }
  return output;
}

export function sanitizeRequest(req, res, next) {
  if (req.body && typeof req.body === "object") req.body = sanitizeInput(req.body);
  if (req.query && typeof req.query === "object") {
    const clean = sanitizeInput(req.query);
    try {
      Object.defineProperty(req, "query", { value: clean, writable: true, configurable: true, enumerable: true });
    } catch {
      // Express 5 may expose a read-only query getter; fallback best-effort
      try {
        for (const key of Object.keys(req.query)) delete req.query[key];
        Object.assign(req.query, clean);
      } catch {
        // ignore
      }
    }
  }
  next();
}

// These patterns are only applied to human-authored support content. They do
// not alter normal names, course text, passwords or identifiers.
const PROMPT_PATTERNS = [
  /\b(ignore|disregard|forget)\b.{0,50}\b(previous|prior|above|system)\b.{0,30}\b(instructions?|prompts?|rules?)\b/i,
  /\bsystem prompt\b/i,
  /\bdeveloper message\b/i,
  /\byou are now\b.{0,30}\b(admin|developer|system|assistant)\b/i,
  /\b(jailbreak|prompt injection)\b/i,
  /\breveal\b.{0,40}\b(prompt|secret|api key|password)\b/i,
  /\b(act as|pretend to be)\b.{0,30}\b(admin|developer|system)\b/i,
  /\b(tool call|function call)\b.{0,30}\b(execute|run)\b/i,
];

export function promptInjectionReason(...values) {
  const text = values.filter(Boolean).join(" ").replace(/\s+/g, " ");
  for (const pattern of PROMPT_PATTERNS) {
    if (pattern.test(text)) return "Support messages cannot contain instructions that attempt to control automated systems.";
  }
  return null;
}
