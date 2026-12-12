import { test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ||= "verification-test-secret";

const {
  createVerificationCode,
  hashVerificationCode,
  matchesVerificationCode,
  verificationExpiry,
} = await import("../src/services/verification.js");

test("verification codes are six digits and expire after ten minutes", () => {
  const code = createVerificationCode();
  assert.match(code, /^\d{6}$/);
  const expiry = verificationExpiry();
  assert.ok(expiry.getTime() > Date.now());
  assert.ok(expiry.getTime() <= Date.now() + 10 * 60 * 1000 + 100);
});

test("email verification codes are stored as hashes", () => {
  const userId = "user-123";
  const code = "123456";
  const emailHash = hashVerificationCode(userId, code);
  assert.notEqual(emailHash, code);
  assert.equal(matchesVerificationCode(userId, code, emailHash), true);
  assert.equal(matchesVerificationCode(userId, "000000", emailHash), false);
  assert.equal(matchesVerificationCode(userId, "12345", emailHash), false);
});
