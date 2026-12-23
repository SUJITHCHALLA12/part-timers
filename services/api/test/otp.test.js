const assert = require("node:assert/strict");
const test = require("node:test");
const { hashOtp } = require("../otp");

test("OTP hashes are deterministic for the same secret and input", () => {
  assert.deepEqual(hashOtp("secret", "+919876543210", "123456"), hashOtp("secret", "+919876543210", "123456"));
});

test("OTP hashes are bound to their secret and phone number", () => {
  const hash = hashOtp("secret", "+919876543210", "123456");

  assert.notDeepEqual(hash, hashOtp("different-secret", "+919876543210", "123456"));
  assert.notDeepEqual(hash, hashOtp("secret", "+919876543211", "123456"));
});
