// Input sanitization:
//  1) NoSQL injection: drop any key starting with "$" or containing "." (e.g. {"$gt": ""}).
//  2) Strip HTML tags from strings so stored text can never carry markup.
const SKIP_TAG_STRIP = new Set(["password", "confirmPassword", "currentPassword", "newPassword"]);

export function clean(value, key = "") {
  if (Array.isArray(value)) return value.map((v) => clean(v, key));
  if (value && typeof value === "object") {
    for (const k of Object.keys(value)) {
      if (k.startsWith("$") || k.includes(".")) delete value[k];
      else value[k] = clean(value[k], k);
    }
    return value;
  }
  if (typeof value === "string" && !SKIP_TAG_STRIP.has(key)) {
    return value.replace(/<[^>]*>/g, "").trim();
  }
  return value;
}

export default function sanitize(req, _res, next) {
  if (req.body) clean(req.body);
  if (req.params) clean(req.params);
  if (req.query) clean(req.query);
  next();
}
