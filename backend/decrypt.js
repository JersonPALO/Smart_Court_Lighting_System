// Decrypts one name_encrypted value from the database.
// Usage:  node decrypt.js "v1:<iv>:<tag>:<ciphertext>"
require("dotenv").config();
const crypto = require("crypto");

const value = process.argv[2];
if (!value) {
  console.log('Usage: node decrypt.js "v1:..."');
  process.exit(1);
}

// Stored format is  v1:<iv>:<auth tag>:<ciphertext>  (all hex)
const [version, ivHex, tagHex, dataHex] = value.split(":");

const decipher = crypto.createDecipheriv(
  "aes-256-gcm",
  Buffer.from(process.env.AES_SECRET_KEY, "utf8"), // the 32-character key from .env
  Buffer.from(ivHex, "hex")
);
decipher.setAuthTag(Buffer.from(tagHex, "hex"));

const name = Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]);
console.log(name.toString("utf8"));