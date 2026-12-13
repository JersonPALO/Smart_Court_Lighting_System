// Local test only: a signed "payment paid" notification with NO amount
require("dotenv").config();
const crypto = require("crypto");

const ref = process.argv[2];
const body = JSON.stringify({
  data: { attributes: { type: "checkout_session.payment.paid",
    data: { attributes: { reference_number: ref } } } },
});
const t = Math.floor(Date.now() / 1000);
const sig = crypto.createHmac("sha256", process.env.PAYMONGO_WEBHOOK_SECRET)
  .update(`${t}.${body}`).digest("hex");

fetch("http://localhost:5000/api/paymongo/webhook", {
  method: "POST",
  headers: { "Content-Type": "application/json", "paymongo-signature": `t=${t},te=${sig}` },
  body,
}).then((r) => console.log("Server answered:", r.status));