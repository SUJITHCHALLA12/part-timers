const crypto = require("crypto");

function hashOtp(secret, phone, code) {
  return crypto.createHmac("sha256", secret).update(`${phone}:${code}`).digest();
}

module.exports = { hashOtp };
