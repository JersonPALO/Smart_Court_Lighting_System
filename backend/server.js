// =====================================================================
//  Court Lighting Rental System - Backend (Node.js + Express + MySQL)
//
//  What this server does:
//    1. Shows the public court status (free / in use, lights on / off).
//    2. Creates a booking and sends the customer to PayMongo (GCash).
//    3. Receives PayMongo's "payment paid" webhook and marks the court
//       as occupied. THIS is what turns the signal light green.
//    4. Gives the admin a protected dashboard.
//
//  Security measures in this file (look for the [SECURITY] tags):
//    - Webhook signature check, so nobody can fake a payment
//    - JWT admin login with expiry, logout and login rate limit
//    - Customer names are encrypted in the database (AES-256-GCM)
//    - The public API no longer exposes names or payment details
//    - Input validation, request size limit, security headers, CORS
//    - Database transactions so two people cannot book the same court
// =====================================================================

// ===== IMPORTS =====
require("dotenv").config();
require("dotenv").config({ path: require("path").join(__dirname, ".env"), override: true });
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const axios = require("axios");
const mysql = require("mysql2/promise");

// ===== CONFIG (everything comes from the .env file) =====
const IS_PROD = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT || 5000);
const FRONTEND_URL = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || "";

// The customer account (there is just one). It is created in the database the
// first time the server starts. After that, ACCOUNT_PASSWORD can be removed from .env.
const ACCOUNT_USERNAME = process.env.ACCOUNT_USERNAME || "";
const ACCOUNT_PASSWORD = process.env.ACCOUNT_PASSWORD || "";
const ACCOUNT_NAME = process.env.ACCOUNT_NAME || "";
const ACCOUNT_EMAIL = process.env.ACCOUNT_EMAIL || "";
const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{3,30}$/;

// The rules for a new password (used when a customer changes their password)
function passwordProblem(password, username = "") {
  if (password.length < 8) return "The new password needs at least 8 characters.";
  if (Buffer.byteLength(password) > 72) return "The new password is too long (72 characters at most).";
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return "The new password needs at least one letter and one number.";
  if (username && password.toLowerCase().includes(username.toLowerCase())) return "The new password cannot contain your username.";
  return "";
}

// Optional VIEW-ONLY demo account for presentations. It can look at the dashboard
// but cannot reset anything, and customer names are hidden from it.
// Leave DEMO_PASSWORD empty to switch the demo account off.
const DEMO_USER = process.env.DEMO_USER || "demo";
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "";

const PAYMONGO_SECRET_KEY = process.env.PAYMONGO_SECRET_KEY || "";
// Webhook secret (starts with "whsk_") from the PayMongo dashboard.
const PAYMONGO_WEBHOOK_SECRET = (process.env.PAYMONGO_WEBHOOK_SECRET || "").trim();
// Development shortcut only: lets you test the webhook with curl. Ignored in production.
const ALLOW_UNSIGNED_WEBHOOK = !IS_PROD && process.env.ALLOW_UNSIGNED_WEBHOOK === "true";

// Secret used to sign admin login tokens. If it is missing we make a temporary one,
// which simply means admins have to log in again every time the server restarts.
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString("hex");

// 32-character key for encrypting customer names.
const AES_KEY = Buffer.from(process.env.AES_SECRET_KEY || "", "utf8");

// Prices in CENTAVOS per hour (1 peso = 100 centavos). The frontend reads these
// from the server, so prices are only defined in ONE place.
const RATES = {
  coveredCourt: 50000, // P500 / hour
  openCourt: 40000, // P400 / hour
  coveredLight: 10000, // P100 / hour
  openLight: 8000, // P80 / hour
};

const HOLD_MINUTES = 15; // an unpaid booking reserves the court for this long
const ADMIN_TOKEN_TTL = "1h"; // admin must log in again after this
const MAX_HOURS = 24;
const NAME_PATTERN = /^[\p{L}\p{M}0-9 .,'’-]{2,60}$/u; // letters, numbers, space . , ' -
const BOOKING_REF_PATTERN = /^BK-[0-9A-F]{12}$/;

// Checks the settings once at startup so mistakes show up immediately
// instead of in the middle of a payment.
function checkConfig() {
  const problems = [];
  if (!ADMIN_PASSWORD_HASH) problems.push("ADMIN_PASSWORD_HASH is missing (bcrypt hash of the admin password).");
  if (!PAYMONGO_SECRET_KEY) problems.push("PAYMONGO_SECRET_KEY is missing.");
  if (AES_KEY.length !== 32) problems.push("AES_SECRET_KEY must be exactly 32 characters.");

  if (problems.length) {
    console.error("\nConfiguration problems:\n - " + problems.join("\n - ") + "\n");
    process.exit(1);
  }

  if (DEMO_PASSWORD) {
    console.log(`[info] Demo account is ON (view-only). Username: ${DEMO_USER}`);
    if (IS_PROD) console.warn("[warn] The demo account is on in production. Remove DEMO_PASSWORD from .env.");
  }

  if (!process.env.JWT_SECRET) {
    console.warn("[warn] JWT_SECRET is not set. Using a temporary one (admins are logged out on restart).");
  }
}

// ===== DATABASE =====
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "court_booking_db",
  port: Number(process.env.DB_PORT || 3306),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// ===== APP SETUP =====
const app = express();

app.use(helmet()); // [SECURITY] adds safe HTTP headers

// [SECURITY] Only our own frontend may call this API from a browser (no more "*").
app.use(
  cors({
    origin: FRONTEND_URL,
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// ===== HELPERS =====

// Random booking code, e.g. BK-A1B2C3D4E5F6 (48 random bits, hard to guess)
function makeBookingRef() {
  return `BK-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

// Minutes left until a court is free again (0 if already free)
function getRemainingMinutes(endsAt) {
  if (!endsAt) return 0;
  const diff = new Date(endsAt).getTime() - Date.now();
  return diff <= 0 ? 0 : Math.ceil(diff / 60000);
}

// Seconds left until a court is free again (0 if already free).
// The website uses this to show a live countdown.
function getRemainingSeconds(endsAt) {
  if (!endsAt) return 0;
  const diff = new Date(endsAt).getTime() - Date.now();
  return diff <= 0 ? 0 : Math.ceil(diff / 1000);
}

// PayMongo wants "secret_key:" encoded in base64 as the login
function base64BasicAuth(secretKey) {
  return Buffer.from(`${secretKey}:`).toString("base64");
}

// [SECURITY] AES-256-GCM encryption.
// Every value gets its own random IV and an authentication tag, so the same
// name never produces the same ciphertext and tampering is detected.
// Stored format:  v1:<iv>:<tag>:<ciphertext>   (all hex)
function encryptText(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", AES_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("hex"), tag.toString("hex"), encrypted.toString("hex")].join(":");
}

function decryptText(payload) {
  const [version, ivHex, tagHex, dataHex] = String(payload).split(":");
  if (version !== "v1" || !ivHex || !tagHex || !dataHex) throw new Error("Unknown format");
  const decipher = crypto.createDecipheriv("aes-256-gcm", AES_KEY, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}

// Decrypt without crashing the request if one row is damaged
// A fingerprint of an email, so we can find an account by email without storing it readable
function emailHash(email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean) return null;
  return crypto.createHmac("sha256", AES_KEY).update(`email-lookup:${clean}`).digest("hex");
}

// Sends the password reset link. Without SMTP settings the link is printed in this terminal instead.
let nodemailer = null;
try {
  nodemailer = require("nodemailer");
} catch {
  /* optional: install it with "npm install nodemailer" to send real emails */
}

async function sendResetEmail(to, link) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!nodemailer || !SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    console.log(`[reset-link] Email is not set up, so the reset link is shown here instead:\n  ${link}`);
    return;
  }
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  await transporter.sendMail({
    from: SMTP_FROM || SMTP_USER,
    to,
    subject: "Reset your Court Lights password",
    text: `Use this link to choose a new password (valid for 30 minutes):\n\n${link}\n\nIf you did not ask for this, ignore this email.`,
  });
}

function safeDecryptText(value) {
  try {
    return value ? decryptText(value) : "";
  } catch {
    return "";
  }
}

// Compare two secrets without leaking information through timing
function safeEqual(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// Total price in centavos for a validated booking
function calculateAmount({ bookCovered, bookOpen, lightCovered, lightOpen, hours }) {
  let amount = 0;
  if (bookCovered) amount += (RATES.coveredCourt + (lightCovered ? RATES.coveredLight : 0)) * hours;
  if (bookOpen) amount += (RATES.openCourt + (lightOpen ? RATES.openLight : 0)) * hours;
  return amount;
}

// [SECURITY] Never trust the browser. Check and clean everything it sends.
function validateBookingInput(body = {}) {
  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  if (!NAME_PATTERN.test(name)) {
    return { error: "Enter your name (2-60 characters, letters and numbers only)." };
  }

  // Only a real `true` counts, so strings like "false" cannot sneak in
  const bookCovered = body.bookCovered === true;
  const bookOpen = body.bookOpen === true;
  if (!bookCovered && !bookOpen) return { error: "Select at least one court." };

  const hours = Number(body.durationHours);
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_HOURS) {
    return { error: `Duration must be between 1 and ${MAX_HOURS} hours.` };
  }

  return {
    value: {
      name,
      hours,
      bookCovered,
      bookOpen,
      // Lighting only counts if its court is booked
      lightCovered: bookCovered && body.lightCovered === true,
      lightOpen: bookOpen && body.lightOpen === true,
    },
  };
}

// ===== ADMIN LOGIN (JWT) =====

// Logged-out tokens are remembered here until they expire anyway
const revokedTokens = new Map(); // jti -> expiry (seconds)

// A real-looking hash, so a wrong username takes as long to reject as a wrong password
const DUMMY_HASH = bcrypt.hashSync("not-the-password", 10);

// The demo password is hashed once at startup, so it is checked the same way as the admin's
const DEMO_PASSWORD_HASH = DEMO_PASSWORD ? bcrypt.hashSync(DEMO_PASSWORD, 10) : "";

// Shows "Juan Dela Cruz" as "J*** D*** C***" (used for the demo account)
function maskName(name) {
  return String(name || "")
    .split(" ")
    .filter(Boolean)
    .map((word) => `${word[0]}***`)
    .join(" ");
}

// Only requests with a valid, unexpired, not-logged-out token get through,
// and only if the token's role is one of the allowed roles.
//   "admin" = full access      "demo" = view only
function requireRole(...roles) {
  return (req, res, next) => {
    const [scheme, token] = (req.headers.authorization || "").split(" ");
    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
      if (revokedTokens.has(payload.jti)) throw new Error("Logged out");
    } catch {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Logged in, but this role may not do this action
    if (!roles.includes(payload.role)) {
      const message = payload.role === "demo" ? "The demo account is view-only." : "Forbidden";
      return res.status(403).json({ message });
    }

    req.admin = payload; // (used by the admin routes)
    req.auth = payload; // same thing, for the customer routes
    next();
  };
}

// ===== RATE LIMITS (slow down guessing and spam) =====
const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false });

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8, // 8 wrong attempts per 15 minutes per IP
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Try again in 15 minutes." },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10, // 10 new accounts per hour per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many accounts created. Try again later." },
});

const forgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5, // 5 reset requests per 15 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests. Try again in 15 minutes." },
});

const bookingLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many booking attempts. Please wait a few minutes." },
});

// ===== DATABASE FUNCTIONS =====

// Creates the one customer account from the ACCOUNT_* settings (only if it does not exist yet)
async function seedAccount() {
  if (!ACCOUNT_USERNAME || !ACCOUNT_PASSWORD) return;

  if (!USERNAME_PATTERN.test(ACCOUNT_USERNAME) || ACCOUNT_PASSWORD.length < 8) {
    console.warn("[warn] Account not created: username needs 3-30 letters/numbers and the password at least 8 characters.");
    return;
  }

  const [existing] = await pool.query(`SELECT id FROM users WHERE username = ? LIMIT 1`, [ACCOUNT_USERNAME]);
  if (existing.length > 0) return;

  await pool.execute(
    `INSERT INTO users (username, password_hash, name_encrypted, email_encrypted, email_hash) VALUES (?, ?, ?, ?, ?)`,
    [
      ACCOUNT_USERNAME,
      await bcrypt.hash(ACCOUNT_PASSWORD, 12), // hashed, never stored as plain text
      encryptText(ACCOUNT_NAME || ACCOUNT_USERNAME),
      encryptText(ACCOUNT_EMAIL),
      emailHash(ACCOUNT_EMAIL),
    ]
  );
  console.log(`[info] Customer account "${ACCOUNT_USERNAME}" created.`);
}

// Records who did what. A logging error never breaks the request.
async function logActivity(actor, action, details = "") {
  try {
    await pool.execute(`INSERT INTO activity_log (actor, action, details) VALUES (?, ?, ?)`, [
      String(actor).slice(0, 30), action, String(details).slice(0, 100),
    ]);
  } catch (err) {
    console.error("Activity log failed:", err.message);
  }
}

// Create tables (if needed) and the two courts
async function initDatabase() {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS courts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      court_key VARCHAR(20) NOT NULL UNIQUE,
      court_name VARCHAR(100) NOT NULL,
      occupied TINYINT(1) NOT NULL DEFAULT 0,
      lighting TINYINT(1) NOT NULL DEFAULT 0,
      occupied_by_encrypted TEXT NULL,
      ends_at DATETIME NULL,
      duration_hours INT NOT NULL DEFAULT 0,
      booking_ref VARCHAR(50) NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  // Booking status meanings:
  //   pending_payment - waiting for the customer to pay (court is held for HOLD_MINUTES)
  //   paid            - paid, court is in use
  //   completed       - time is up
  //   cancelled       - customer cancelled before paying
  //   expired         - customer never paid within HOLD_MINUTES
  //   refund_needed   - customer paid but the court was already taken (admin must refund)
  //   reset_refund_needed - the admin reset a court while this paid booking was using it (refund the customer)
  //   refunded        - the admin refunded it and removed the notice
  const statusEnum =
    "ENUM('pending_payment','paid','completed','cancelled','expired','refund_needed','refunded','reset_refund_needed') NOT NULL DEFAULT 'pending_payment'";

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS bookings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      booking_ref VARCHAR(50) NOT NULL UNIQUE,
      name_encrypted TEXT NOT NULL,
      book_covered TINYINT(1) NOT NULL DEFAULT 0,
      book_open TINYINT(1) NOT NULL DEFAULT 0,
      light_covered TINYINT(1) NOT NULL DEFAULT 0,
      light_open TINYINT(1) NOT NULL DEFAULT 0,
      duration_hours INT NOT NULL,
      amount INT NOT NULL,
      status ${statusEnum},
      checkout_session_id VARCHAR(255) NULL,
      payment_reference_number VARCHAR(255) NULL,
      ends_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paid_at DATETIME NULL,
      account_username VARCHAR(30) NULL,
      INDEX idx_status_created (status, created_at),
      INDEX idx_account (account_username)
    )
  `);

  // If the table already existed from the old version, add the new statuses.
  // Safe to run every time.
  await pool.execute(`ALTER TABLE bookings MODIFY status ${statusEnum}`);

  await pool.execute(`INSERT IGNORE INTO courts (court_key, court_name) VALUES ('covered', 'Covered Court')`);
  await pool.execute(`INSERT IGNORE INTO courts (court_key, court_name) VALUES ('open', 'Open Court')`);

  // Customer accounts. The password is a bcrypt HASH, the name and email are AES encrypted.
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(30) NOT NULL UNIQUE,
      password_hash VARCHAR(100) NOT NULL,
      name_encrypted TEXT NOT NULL,
      email_encrypted TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // If the bookings table is from an older version, add the column that links a booking to an account.
  const [accountColumn] = await pool.query(`SHOW COLUMNS FROM bookings LIKE 'account_username'`);
  if (accountColumn.length === 0) {
    await pool.execute(`ALTER TABLE bookings ADD COLUMN account_username VARCHAR(30) NULL, ADD INDEX idx_account (account_username)`);
  }

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS activity_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      actor VARCHAR(30) NOT NULL,
      action VARCHAR(50) NOT NULL,
      details VARCHAR(100) NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Settings kept in the database (the admin's changed password lives here)
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS admin_settings (
      setting_key VARCHAR(50) PRIMARY KEY,
      setting_value TEXT NOT NULL
    )
  `);
  await pool.execute(`ALTER TABLE admin_settings MODIFY setting_value TEXT NOT NULL`); // older tables had a shorter column

  // Accounts can be found by email through a fingerprint (the email itself stays encrypted)
  try {
    await pool.execute(`ALTER TABLE users ADD COLUMN email_hash CHAR(64) NULL UNIQUE`);
  } catch (err) {
    if (err.code !== "ER_DUP_FIELDNAME") throw err; // the column already exists
  }

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(30) NOT NULL,
      token_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      used TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_token (token_hash)
    )
  `);

  // Give older accounts their email fingerprint
  const [missing] = await pool.query(`SELECT id, email_encrypted FROM users WHERE email_hash IS NULL`);
  for (const row of missing) {
    const hash = emailHash(safeDecryptText(row.email_encrypted));
    if (hash) await pool.execute(`UPDATE users SET email_hash = ? WHERE id = ?`, [hash, row.id]);
  }

  await seedAccount();
}

// The admin's current password hash: the changed one from the database, or the one from .env
async function getAdminSettings() {
  const [rows] = await pool.query(`SELECT setting_key, setting_value FROM admin_settings`);
  const saved = Object.fromEntries(rows.map((row) => [row.setting_key, row.setting_value]));
  return {
    username: saved.admin_username || ADMIN_USER,
    title: saved.admin_title || "Administrator",
    email: saved.admin_email_encrypted ? safeDecryptText(saved.admin_email_encrypted) : "",
    hash: saved.admin_password_hash || ADMIN_PASSWORD_HASH,
  };
}

async function getAdminHash() {
  return (await getAdminSettings()).hash;
}

// Free courts whose time is up and mark their bookings completed
async function releaseExpiredCourts() {
  const [expired] = await pool.query(
    `SELECT court_key, booking_ref FROM courts
     WHERE occupied = 1 AND ends_at IS NOT NULL AND ends_at <= NOW()`
  );

  for (const court of expired) {
    await pool.execute(
      `UPDATE courts
       SET occupied = 0, lighting = 0, occupied_by_encrypted = NULL,
           ends_at = NULL, duration_hours = 0, booking_ref = NULL
       WHERE court_key = ?`,
      [court.court_key]
    );

    if (court.booking_ref) {
      await pool.execute(
        `UPDATE bookings SET status = 'completed' WHERE booking_ref = ? AND status = 'paid'`,
        [court.booking_ref]
      );
    }
  }
}

// Unpaid bookings stop holding a court after HOLD_MINUTES
async function expireStaleHolds() {
  await pool.query(
    `UPDATE bookings SET status = 'expired'
     WHERE status = 'pending_payment' AND created_at < (NOW() - INTERVAL ? MINUTE)`,
    [HOLD_MINUTES]
  );
}

// Current status of both courts.
// includeDetails = true is ONLY for the admin (adds the booker's name, etc).
async function getCourtsState({ includeDetails = false } = {}) {
  await releaseExpiredCourts();

  const [rows] = await pool.query(
    `SELECT court_key, occupied, lighting, occupied_by_encrypted, ends_at, duration_hours, booking_ref
     FROM courts`
  );

  const courts = {};
  for (const key of ["covered", "open"]) {
    courts[key] = { occupied: false, lighting: false, endsAt: null, remainingMinutes: 0, remainingSeconds: 0 };
  }

  for (const row of rows) {
    const court = {
      occupied: Boolean(row.occupied),
      lighting: Boolean(row.lighting),
      endsAt: row.ends_at,
      remainingMinutes: getRemainingMinutes(row.ends_at),
      remainingSeconds: getRemainingSeconds(row.ends_at),
    };

    if (includeDetails) {
      court.occupiedBy = safeDecryptText(row.occupied_by_encrypted);
      court.durationHours = Number(row.duration_hours || 0);
      court.bookingRef = row.booking_ref || "";
    }

    courts[row.court_key] = court;
  }

  return courts;
}

// Convert a bookings row for the ADMIN dashboard
function serializeBookingRow(row) {
  return {
    bookingRef: row.booking_ref,
    name: safeDecryptText(row.name_encrypted),
    bookCovered: Boolean(row.book_covered),
    bookOpen: Boolean(row.book_open),
    lightCovered: Boolean(row.light_covered),
    lightOpen: Boolean(row.light_open),
    durationHours: Number(row.duration_hours),
    amount: Number(row.amount),
    status: row.status,
    paymentReferenceNumber: row.payment_reference_number,
    endsAt: row.ends_at,
    createdAt: row.created_at,
    paidAt: row.paid_at,
  };
}

async function getHistory(limit = 100) {
  const [rows] = await pool.query(`SELECT * FROM bookings ORDER BY created_at DESC, id DESC LIMIT ?`, [Number(limit)]);
  return rows.map(serializeBookingRow);
}

// ===== BOOKING LOGIC =====

// Reserve the court(s) for a new booking.
// The courts rows are locked (FOR UPDATE) so two customers clicking at the
// same moment cannot both get the same court.
async function reserveBooking(input, accountUsername = null) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [courtRows] = await conn.query(`SELECT court_key, occupied FROM courts FOR UPDATE`);
    const occupied = Object.fromEntries(courtRows.map((c) => [c.court_key, Boolean(c.occupied)]));

    // Courts that someone else is currently in the middle of paying for
    const [holds] = await conn.query(
      `SELECT book_covered, book_open FROM bookings WHERE status = 'pending_payment'`
    );
    const heldCovered = holds.some((h) => h.book_covered);
    const heldOpen = holds.some((h) => h.book_open);

    if (input.bookCovered && (occupied.covered || heldCovered)) {
      await conn.rollback();
      return { conflict: "The Covered Court is taken or being booked right now." };
    }
    if (input.bookOpen && (occupied.open || heldOpen)) {
      await conn.rollback();
      return { conflict: "The Open Court is taken or being booked right now." };
    }

    const ref = makeBookingRef();
    const amount = calculateAmount(input);

    await conn.execute(
      `INSERT INTO bookings
        (booking_ref, name_encrypted, book_covered, book_open, light_covered, light_open,
         duration_hours, amount, status, created_at, account_username)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', NOW(), ?)`,
      [
        ref,
        encryptText(input.name),
        input.bookCovered ? 1 : 0,
        input.bookOpen ? 1 : 0,
        input.lightCovered ? 1 : 0,
        input.lightOpen ? 1 : 0,
        input.hours,
        amount,
        accountUsername,
      ]
    );

    await conn.commit();
    return { ref, amount };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Called by the webhook after PayMongo confirms the payment.
// Safe to call twice for the same booking (PayMongo may retry).
async function confirmPayment(ref, paidAmount) {
  await releaseExpiredCourts();

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(`SELECT * FROM bookings WHERE booking_ref = ? FOR UPDATE`, [ref]);
    if (rows.length === 0) {
      await conn.commit();
      return;
    }

    const booking = rows[0];

    // Already handled before? Then do nothing (stops replayed webhooks).
    if (!["pending_payment", "expired", "cancelled"].includes(booking.status)) {
      await conn.commit();
      return;
    }

    const [courtRows] = await conn.query(`SELECT court_key, occupied FROM courts FOR UPDATE`);
    const courtTaken = courtRows.some(
      (c) =>
        c.occupied &&
        ((c.court_key === "covered" && booking.book_covered) || (c.court_key === "open" && booking.book_open))
    );
    const amountMismatch = paidAmount !== Number(booking.amount);

    // Money arrived but we cannot give the court: flag it for a manual refund.
    if (courtTaken || amountMismatch) {
      await conn.execute(
        `UPDATE bookings SET status = 'refund_needed', paid_at = NOW() WHERE booking_ref = ?`,
        [ref]
      );
      await conn.commit();
      await logActivity("paymongo", "refund_needed", ref);
      console.warn(`[refund needed] ${ref} (courtTaken=${courtTaken}, amountMismatch=${amountMismatch})`);
      return;
    }

    const endsAt = new Date(Date.now() + Number(booking.duration_hours) * 60 * 60 * 1000);

    await conn.execute(
      `UPDATE bookings SET status = 'paid', paid_at = NOW(), ends_at = ? WHERE booking_ref = ?`,
      [endsAt, ref]
    );

    // Mark each booked court as occupied (this is what the signal light / device reads)
    const occupy = [
      ["covered", booking.book_covered, booking.light_covered],
      ["open", booking.book_open, booking.light_open],
    ];
    for (const [key, booked, lit] of occupy) {
      if (!booked) continue;
      await conn.execute(
        `UPDATE courts
         SET occupied = 1, lighting = ?, occupied_by_encrypted = ?,
             ends_at = ?, duration_hours = ?, booking_ref = ?
         WHERE court_key = ?`,
        [lit ? 1 : 0, booking.name_encrypted, endsAt, booking.duration_hours, ref, key]
      );
    }

    await conn.commit();
    await logActivity("paymongo", "payment_confirmed", ref);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// [SECURITY] Checks that a webhook really came from PayMongo.
// PayMongo signs every webhook: HMAC-SHA256 of "<timestamp>.<raw body>" using
// your webhook secret. The header looks like:  t=...,te=<test sig>,li=<live sig>
function verifyPayMongoSignature(rawBody, header) {
  if (!PAYMONGO_WEBHOOK_SECRET) return ALLOW_UNSIGNED_WEBHOOK; // no secret = reject (fail closed)
  if (!header) return false;

  const parts = {};
  for (const piece of header.split(",")) {
    const i = piece.indexOf("=");
    if (i > 0) parts[piece.slice(0, i).trim()] = piece.slice(i + 1).trim();
  }
  if (!parts.t) return false;

  const expected = crypto
    .createHmac("sha256", PAYMONGO_WEBHOOK_SECRET)
    .update(`${parts.t}.${rawBody.toString("utf8")}`)
    .digest("hex");

  return [parts.te, parts.li].filter(Boolean).some((sig) => safeEqual(sig, expected));
}

// ===== ROUTES =====

// PayMongo webhook.
// It must come BEFORE express.json() because the signature is calculated on the
// raw, untouched request body.
app.post("/api/paymongo/webhook", express.raw({ type: "*/*", limit: "100kb" }), async (req, res) => {
  const rawBody = req.body;

  if (!Buffer.isBuffer(rawBody) || !verifyPayMongoSignature(rawBody, req.get("paymongo-signature"))) {
    console.warn("[webhook] rejected: bad or missing signature");
    return res.sendStatus(401);
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.sendStatus(400);
  }

  const attrs = event?.data?.attributes;

  // We only care about successful payments
  if (attrs?.type !== "checkout_session.payment.paid") return res.sendStatus(200);

  const session = attrs.data;
  const ref = session?.attributes?.reference_number || session?.attributes?.metadata?.bookingRef;
  const paidAmount = session?.attributes?.payments?.[0]?.attributes?.amount;

  if (!ref || !BOOKING_REF_PATTERN.test(ref)) return res.sendStatus(200);

  try {
    await confirmPayment(ref, typeof paidAmount === "number" ? paidAmount : NaN);
    res.sendStatus(200);
  } catch (err) {
    // Answer with an error so PayMongo retries later and the payment is not lost
    console.error("Webhook processing failed:", err);
    res.sendStatus(500);
  }
});

// Everything below accepts JSON (small bodies only) and is rate limited
app.use(express.json({ limit: "10kb" }));
app.use("/api", apiLimiter);

// Health check
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Public: court status + prices. [SECURITY] No names, no payment info.
app.get("/api/public/state", async (req, res) => {
  try {
    const courts = await getCourtsState();
    res.json({
      courts,
      rates: RATES,
      holdMinutes: HOLD_MINUTES,
      signalActive: courts.covered.occupied || courts.open.occupied,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load court status." });
  }
});

// ===== CUSTOMER ACCOUNT =====

// Customer login
app.post("/api/account/login", loginLimiter, async (req, res) => {
  try {
    const { username, password } = req.body || {};

    if (typeof username !== "string" || typeof password !== "string" || password.length > 200) {
      return res.status(400).json({ message: "Enter your username and password." });
    }

    const [rows] = await pool.query(`SELECT username, password_hash FROM users WHERE username = ? LIMIT 1`, [username]);

    // Always run bcrypt, even for an unknown username, so timing reveals nothing
    const passwordOk = await bcrypt.compare(password, rows[0]?.password_hash || DUMMY_HASH);
    if (rows.length === 0 || !passwordOk) {
      await logActivity(username, "login_failed");

      return res.status(401).json({ message: "Invalid username or password." });
    }

    await logActivity(rows[0].username, "customer_login");

    const token = jwt.sign({ role: "user", sub: rows[0].username }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: ADMIN_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    });

    res.json({ token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Login failed." });
  }
});

// Customer logout: the token stops working immediately
app.post("/api/account/logout", requireRole("user"), (req, res) => {
  revokedTokens.set(req.auth.jti, req.auth.exp);
  res.json({ message: "Logged out" });
});

// The logged-in customer's own details (name and email are decrypted here)
// ===== CREATE ACCOUNT, FORGOT PASSWORD, RESET PASSWORD (customers) =====
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.post("/api/account/register", registerLimiter, async (req, res) => {
  try {
    const { name, email, username, password } = req.body || {};

    if ([name, email, username, password].some((v) => typeof v !== "string")) {
      return res.status(400).json({ message: "Fill in all the fields." });
    }
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2 || cleanName.length > 60) return res.status(400).json({ message: "Enter your full name (2 to 60 characters)." });
    if (cleanEmail.length > 100 || !EMAIL_PATTERN.test(cleanEmail)) return res.status(400).json({ message: "Enter a valid email address." });
    if (!USERNAME_PATTERN.test(username)) return res.status(400).json({ message: "The username needs 3 to 30 letters, numbers, dots, dashes or underscores." });
    const problem = passwordProblem(password, username);
    if (problem) return res.status(400).json({ message: problem.replace("The new password", "The password") });

    const [taken] = await pool.query(`SELECT id FROM users WHERE username = ? OR email_hash = ? LIMIT 2`, [username, emailHash(cleanEmail)]);
    if (taken.length > 0) return res.status(409).json({ message: "That username or email is already used." });

    await pool.execute(
      `INSERT INTO users (username, password_hash, name_encrypted, email_encrypted, email_hash) VALUES (?, ?, ?, ?, ?)`,
      [username, await bcrypt.hash(password, 12), encryptText(cleanName), encryptText(cleanEmail), emailHash(cleanEmail)]
    );
    await logActivity(username, "account_created");

    // Log the new customer in straight away
    const token = jwt.sign({ role: "user", sub: username }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: ADMIN_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    });
    res.status(201).json({ token });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "That username or email is already used." });
    console.error(err);
    res.status(500).json({ message: "Could not create the account." });
  }
});

// Always the same answer, so nobody can find out which emails have accounts
app.post("/api/account/forgot", forgotLimiter, async (req, res) => {
  const reply = { message: "If that email has an account, we sent a link to reset the password. It works for 30 minutes." };
  try {
    const { email } = req.body || {};
    if (typeof email !== "string" || email.length > 100) return res.json(reply);

    const [rows] = await pool.query(`SELECT username, email_encrypted FROM users WHERE email_hash = ? LIMIT 1`, [emailHash(email)]);
    if (rows.length > 0) {
      const token = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

      await pool.execute(`UPDATE password_resets SET used = 1 WHERE username = ? AND used = 0`, [rows[0].username]); // older links stop working
      await pool.execute(
        `INSERT INTO password_resets (username, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))`,
        [rows[0].username, tokenHash]
      );
      await logActivity(rows[0].username, "password_reset_requested");
      await sendResetEmail(safeDecryptText(rows[0].email_encrypted), `${FRONTEND_URL}/reset-password?token=${token}`);
    }
  } catch (err) {
    console.error(err);
  }
  res.json(reply);
});

app.post("/api/account/reset", loginLimiter, async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (typeof token !== "string" || typeof newPassword !== "string" || token.length > 100 || newPassword.length > 200) {
      return res.status(400).json({ message: "This reset link is not valid." });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const [rows] = await pool.query(
      `SELECT id, username FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > NOW() AND username <> '@admin' LIMIT 1`,
      [tokenHash]
    );
    if (rows.length === 0) return res.status(400).json({ message: "This reset link is not valid or has expired. Ask for a new one." });

    const problem = passwordProblem(newPassword, rows[0].username);
    if (problem) return res.status(400).json({ message: problem });

    // Use the link only once, even if two requests arrive together
    const [used] = await pool.execute(`UPDATE password_resets SET used = 1 WHERE id = ? AND used = 0`, [rows[0].id]);
    if (used.affectedRows !== 1) return res.status(400).json({ message: "This reset link is not valid or has expired. Ask for a new one." });

    await pool.execute(`UPDATE users SET password_hash = ? WHERE username = ?`, [await bcrypt.hash(newPassword, 12), rows[0].username]);
    await logActivity(rows[0].username, "password_reset");

    res.json({ message: "Password reset. Please log in." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not reset the password." });
  }
});

// Customer edits their full name, email and username (needs the current password)
app.post("/api/account/profile", loginLimiter, requireRole("user"), async (req, res) => {
  let conn;
  try {
    const { name, email, username, currentPassword } = req.body || {};

    if ([name, email, username, currentPassword].some((v) => typeof v !== "string") || !currentPassword || currentPassword.length > 200) {
      return res.status(400).json({ message: "Fill in all the fields." });
    }
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    const [rows] = await pool.query(`SELECT id, username, password_hash FROM users WHERE username = ? LIMIT 1`, [req.auth.sub]);
    if (rows.length === 0) return res.status(404).json({ message: "Account not found." });
    const me = rows[0];

    // A wrong current password is a 400, not a 401, so the website does not log the person out
    if (!(await bcrypt.compare(currentPassword, me.password_hash))) {
      await logActivity(me.username, "profile_edit_failed");
      return res.status(400).json({ message: "Your current password is incorrect." });
    }

    if (cleanName.length < 2 || cleanName.length > 60) return res.status(400).json({ message: "Enter your full name (2 to 60 characters)." });
    if (cleanEmail.length > 100 || !EMAIL_PATTERN.test(cleanEmail)) return res.status(400).json({ message: "Enter a valid email address." });
    if (!USERNAME_PATTERN.test(username)) return res.status(400).json({ message: "The username needs 3 to 30 letters, numbers, dots, dashes or underscores." });

    const [taken] = await pool.query(`SELECT id FROM users WHERE id <> ? AND (username = ? OR email_hash = ?) LIMIT 1`, [me.id, username, emailHash(cleanEmail)]);
    if (taken.length > 0) return res.status(409).json({ message: "That username or email is already used." });

    conn = await pool.getConnection();
    await conn.beginTransaction();
    await conn.execute(`UPDATE users SET username = ?, name_encrypted = ?, email_encrypted = ?, email_hash = ? WHERE id = ?`, [
      username, encryptText(cleanName), encryptText(cleanEmail), emailHash(cleanEmail), me.id,
    ]);
    if (username !== me.username) {
      // The bookings, activity logs, and any waiting reset links follow the new username
      await conn.execute(`UPDATE bookings SET account_username = ? WHERE account_username = ?`, [username, me.username]);
      await conn.execute(`UPDATE activity_log SET actor = ? WHERE actor = ?`, [username, me.username]);
      await conn.execute(`UPDATE password_resets SET used = 1 WHERE username = ?`, [me.username]);
      revokedTokens.set(req.auth.jti, req.auth.exp);
    }
    await conn.commit();

    const profileDetails = [`${cleanName} (@${username})`, cleanEmail];
    if (username !== me.username) profileDetails.push(`was @${me.username}`);
    await logActivity(username, "profile_updated", profileDetails.join(" · "));

    const token = jwt.sign({ role: "user", sub: username }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: ADMIN_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    });
    res.json({ token });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "That username or email is already used." });
    console.error(err);
    res.status(500).json({ message: "Could not update the profile." });
  } finally {
    if (conn) conn.release();
  }
});

// Customer changes their own password (needs the current password)
app.post("/api/account/password", loginLimiter, requireRole("user"), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || !currentPassword || !newPassword || currentPassword.length > 200 || newPassword.length > 200) {
      return res.status(400).json({ message: "Fill in all the fields." });
    }

    const [rows] = await pool.query(`SELECT password_hash FROM users WHERE username = ? LIMIT 1`, [req.auth.sub]);
    if (rows.length === 0) return res.status(404).json({ message: "Account not found." });

    // A wrong current password is a 400, not a 401, so the website does not log the person out
    if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      await logActivity(req.auth.sub, "password_change_failed");
      return res.status(400).json({ message: "Your current password is incorrect." });
    }

    if (newPassword === currentPassword) {
      return res.status(400).json({ message: "The new password must be different from the current one." });
    }
    const problem = passwordProblem(newPassword, req.auth.sub);
    if (problem) return res.status(400).json({ message: problem });

    await pool.execute(`UPDATE users SET password_hash = ? WHERE username = ?`, [await bcrypt.hash(newPassword, 12), req.auth.sub]);
    revokedTokens.set(req.auth.jti, req.auth.exp); // revoke old token and issue a fresh one
    await logActivity(req.auth.sub, "password_changed");

    const token = jwt.sign({ role: "user", sub: req.auth.sub }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: ADMIN_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    });

    res.json({ token, message: "Password changed." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not change the password." });
  }
});


app.get("/api/me", requireRole("user"), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT username, name_encrypted, email_encrypted, created_at FROM users WHERE username = ? LIMIT 1`,
      [req.auth.sub]
    );
    if (rows.length === 0) return res.status(404).json({ message: "Account not found." });

    res.json({
      username: rows[0].username,
      name: safeDecryptText(rows[0].name_encrypted),
      email: safeDecryptText(rows[0].email_encrypted),
      createdAt: rows[0].created_at,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load your profile." });
  }
});

// The logged-in customer's own bookings. [SECURITY] Only rows linked to THIS account are returned.
app.get("/api/me/bookings", requireRole("user"), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT booking_ref, book_covered, book_open, light_covered, light_open,
              duration_hours, amount, status, created_at, ends_at
       FROM bookings WHERE account_username = ? ORDER BY created_at DESC, id DESC LIMIT 50`,
      [req.auth.sub]
    );

    res.json({
      bookings: rows.map((row) => ({
        bookingRef: row.booking_ref,
        bookCovered: Boolean(row.book_covered),
        bookOpen: Boolean(row.book_open),
        lightCovered: Boolean(row.light_covered),
        lightOpen: Boolean(row.light_open),
        durationHours: Number(row.duration_hours),
        amount: Number(row.amount),
        status: row.status,
        createdAt: row.created_at,
        endsAt: row.ends_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load your bookings." });
  }
});

// The logged-in customer's own activity log (including PayMongo payment events for their bookings)
app.get("/api/me/activity", requireRole("user"), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, action, details, created_at
       FROM activity_log
       WHERE actor = ?
          OR (actor = 'paymongo' AND details IN (
                SELECT booking_ref FROM bookings WHERE account_username = ?
              ))
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      [req.auth.sub, req.auth.sub]
    );

    res.json({
      activities: rows.map((row) => ({
        id: row.id,
        action: row.action,
        details: row.details,
        createdAt: row.created_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load your activity log." });
  }
});



// ===== ADMIN =====

// Admin login
app.post("/api/auth/login", loginLimiter, async (req, res) => {
  try {
    const { username, password } = req.body || {};

    if (typeof username !== "string" || typeof password !== "string" || password.length > 200) {
      return res.status(400).json({ message: "Enter your username and password." });
    }

    // Which account is this? The admin account always wins if both names are the same.
    const admin = await getAdminSettings();
    const isAdmin = safeEqual(username, admin.username);
    const isDemo = !isAdmin && Boolean(DEMO_PASSWORD_HASH) && safeEqual(username, DEMO_USER);

    // Always run bcrypt, even for a wrong username, so timing reveals nothing
    const hash = isAdmin ? admin.hash || DUMMY_HASH : isDemo ? DEMO_PASSWORD_HASH : DUMMY_HASH;
    const passwordOk = await bcrypt.compare(password, hash);

    if ((!isAdmin && !isDemo) || !passwordOk) {
      await logActivity(username, "admin_login_failed");

      return res.status(401).json({ message: "Invalid username or password." });
    }

    await logActivity(username, "admin_login");

    const token = jwt.sign({ role: isAdmin ? "admin" : "demo" }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: ADMIN_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    });

    res.json({ token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Login failed." });
  }
});

// Admin logout: the token stops working immediately and the logout is recorded
app.post("/api/auth/logout", requireRole("admin", "demo"), async (req, res) => {
  revokedTokens.set(req.admin.jti, req.admin.exp);
  const actor = req.admin.role === "demo" ? DEMO_USER : (await getAdminSettings()).username;
  await logActivity(actor, "admin_logout");
  res.json({ message: "Logged out" });
});


// Admin changes their own password (needs the current password)
app.post("/api/admin/password", loginLimiter, requireRole("admin"), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || !currentPassword || !newPassword || currentPassword.length > 200 || newPassword.length > 200) {
      return res.status(400).json({ message: "Fill in all the fields." });
    }

    // A wrong current password is a 400, not a 401, so the website does not log the admin out
    const admin = await getAdminSettings();
    if (!(await bcrypt.compare(currentPassword, admin.hash || DUMMY_HASH))) {
      await logActivity(admin.username, "admin_password_change_failed");
      return res.status(400).json({ message: "Your current password is incorrect." });
    }

    if (newPassword === currentPassword) {
      return res.status(400).json({ message: "The new password must be different from the current one." });
    }
    const problem = passwordProblem(newPassword, admin.username);
    if (problem) return res.status(400).json({ message: problem });

    await pool.execute(
      `INSERT INTO admin_settings (setting_key, setting_value) VALUES ('admin_password_hash', ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [await bcrypt.hash(newPassword, 12)]
    );
    revokedTokens.set(req.admin.jti, req.admin.exp);
    await logActivity(admin.username, "admin_password_changed");

    const token = jwt.sign({ role: "admin" }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: ADMIN_TOKEN_TTL,
      jwtid: crypto.randomUUID(),
    });

    res.json({ token, message: "Password changed." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not change the password." });
  }
});


app.get("/api/admin/dashboard", requireRole("admin", "demo"), async (req, res) => {
  try {
    const courts = await getCourtsState({ includeDetails: true });
    const history = await getHistory(100);
    const isDemo = req.admin.role === "demo";

    // [SECURITY] The demo account never sees real customer names
    if (isDemo) {
      for (const court of Object.values(courts)) court.occupiedBy = maskName(court.occupiedBy);
      for (const item of history) item.name = maskName(item.name);
    }

    res.json({
      role: req.admin.role,
      courts,
      history,
      signalActive: courts.covered.occupied || courts.open.occupied,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load the dashboard." });
  }
});

// Admin only (the view-only demo account is refused): free both courts.
// Bookings are NOT deleted any more, so payment records stay for auditing.
// ===== FORGOT / RESET PASSWORD (admin) =====
// The link goes to the email saved in the admin profile. Reset links of the admin are
// saved with the name "@admin", which no customer can have, so the two never mix.
app.post("/api/admin/forgot", forgotLimiter, async (req, res) => {
  const reply = { message: "If that is the admin email, we sent a link to reset the password. It works for 30 minutes." };
  try {
    const { email } = req.body || {};
    if (typeof email !== "string" || email.length > 100) return res.json(reply);

    const [rows] = await pool.query(`SELECT setting_value FROM admin_settings WHERE setting_key = 'admin_email_hash' LIMIT 1`);
    if (rows.length > 0 && safeEqual(rows[0].setting_value, emailHash(email) || "")) {
      const admin = await getAdminSettings();
      const token = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

      await pool.execute(`UPDATE password_resets SET used = 1 WHERE username = '@admin' AND used = 0`); // older links stop working
      await pool.execute(
        `INSERT INTO password_resets (username, token_hash, expires_at) VALUES ('@admin', ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))`,
        [tokenHash]
      );
      await logActivity(admin.username, "admin_reset_requested");
      await sendResetEmail(admin.email, `${FRONTEND_URL}/admin/reset-password?token=${token}`);
    }
  } catch (err) {
    console.error(err);
  }
  res.json(reply);
});

app.post("/api/admin/reset", loginLimiter, async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (typeof token !== "string" || typeof newPassword !== "string" || token.length > 100 || newPassword.length > 200) {
      return res.status(400).json({ message: "This reset link is not valid." });
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const [rows] = await pool.query(
      `SELECT id FROM password_resets WHERE token_hash = ? AND username = '@admin' AND used = 0 AND expires_at > NOW() LIMIT 1`,
      [tokenHash]
    );
    if (rows.length === 0) return res.status(400).json({ message: "This reset link is not valid or has expired. Ask for a new one." });

    const admin = await getAdminSettings();
    const problem = passwordProblem(newPassword, admin.username);
    if (problem) return res.status(400).json({ message: problem });

    // Use the link only once, even if two requests arrive together
    const [used] = await pool.execute(`UPDATE password_resets SET used = 1 WHERE id = ? AND used = 0`, [rows[0].id]);
    if (used.affectedRows !== 1) return res.status(400).json({ message: "This reset link is not valid or has expired. Ask for a new one." });

    await pool.execute(
      `INSERT INTO admin_settings (setting_key, setting_value) VALUES ('admin_password_hash', ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [await bcrypt.hash(newPassword, 12)]
    );
    await logActivity(admin.username, "admin_password_reset");

    res.json({ message: "Password reset. Please log in." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not reset the password." });
  }
});

// The admin's profile page: who is logged in, their email, and when they last logged in
app.get("/api/admin/profile", requireRole("admin", "demo"), async (req, res) => {
  try {
    if (req.admin.role === "demo") {
      return res.json({ username: DEMO_USER, role: "demo", title: "Demo account", email: "", lastLogin: null, passwordChangedAt: null });
    }

    const admin = await getAdminSettings();
    // The newest "admin_login" is this login, so the one before it is the last visit
    const [logins] = await pool.query(`SELECT created_at FROM activity_log WHERE action = 'admin_login' ORDER BY id DESC LIMIT 1 OFFSET 1`);
    const [changes] = await pool.query(`SELECT created_at FROM activity_log WHERE action = 'admin_password_changed' ORDER BY id DESC LIMIT 1`);

    res.json({
      username: admin.username,
      role: "admin",
      title: admin.title,
      email: admin.email,
      lastLogin: logins[0]?.created_at || null,
      passwordChangedAt: changes[0]?.created_at || null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load the profile." });
  }
});

// The admin edits their username, role title and email (needs the current password).
// The "role title" is only the label on the profile: what the admin can do never changes.
app.post("/api/admin/profile", loginLimiter, requireRole("admin"), async (req, res) => {
  try {
    const { username, title, email, currentPassword } = req.body || {};

    if ([username, title, email, currentPassword].some((v) => typeof v !== "string") || !currentPassword || currentPassword.length > 200) {
      return res.status(400).json({ message: "Fill in all the fields." });
    }
    const cleanTitle = title.trim();
    const cleanEmail = email.trim().toLowerCase();

    const admin = await getAdminSettings();
    // A wrong current password is a 400, not a 401, so the website does not log the admin out
    if (!(await bcrypt.compare(currentPassword, admin.hash || DUMMY_HASH))) {
      await logActivity(admin.username, "admin_profile_edit_failed");
      return res.status(400).json({ message: "Your current password is incorrect." });
    }

    if (!USERNAME_PATTERN.test(username)) return res.status(400).json({ message: "The username needs 3 to 30 letters, numbers, dots, dashes or underscores." });
    if (safeEqual(username.toLowerCase(), DEMO_USER.toLowerCase())) return res.status(400).json({ message: "That username is reserved." });
    if (!/^[\p{L}\p{N} .,'&-]{2,40}$/u.test(cleanTitle)) return res.status(400).json({ message: "The role needs 2 to 40 letters or numbers." });
    if (cleanEmail.length > 100 || !EMAIL_PATTERN.test(cleanEmail)) return res.status(400).json({ message: "Enter a valid email address." });

    await pool.execute(
      `INSERT INTO admin_settings (setting_key, setting_value) VALUES ('admin_username', ?), ('admin_title', ?), ('admin_email_encrypted', ?), ('admin_email_hash', ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [username, cleanTitle, encryptText(cleanEmail), emailHash(cleanEmail)]
    );

    if (username !== admin.username) {
      await pool.execute(`UPDATE activity_log SET actor = ? WHERE actor = ?`, [username, admin.username]);
    }

    await logActivity(username, "admin_profile_updated", username !== admin.username ? `was ${admin.username}` : "");

    res.json({ message: "Profile updated." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not update the profile." });
  }
});

// Everything the admin has done (logins, logouts, court resets, cleared refunds, profile/password changes)
// The activity log shown on the admin profile.
//   ?who=all        -> everything customers and the admin did (payments count for the customer)
//   ?who=admin      -> only the admin's own actions (the default)
//   ?who=<username> -> one customer's actions
// The demo account only ever sees its own actions.
app.get("/api/admin/activity", requireRole("admin", "demo"), async (req, res) => {
  try {
    const adminActions = [
      "admin_login",
      "admin_login_failed",
      "admin_logout",
      "admin_password_change_failed",
      "admin_password_changed",
      "admin_reset_requested",
      "admin_password_reset",
      "admin_profile_edit_failed",
      "admin_profile_updated",
      "refund_removed",
      "court_reset",
    ];

    // A payment is saved under "paymongo", so it is matched to the customer who owns the booking
    const select = `SELECT a.id, a.actor, a.action, a.details, a.created_at, b.account_username AS owner
                    FROM activity_log a
                    LEFT JOIN bookings b ON a.actor = 'paymongo' AND b.booking_ref = a.details`;
    const order = `ORDER BY a.created_at DESC, a.id DESC LIMIT 100`;

    const who = typeof req.query.who === "string" ? req.query.who : "admin";
    let rows;

    if (req.admin.role === "demo") {
      [rows] = await pool.query(`${select} WHERE a.actor = ? ${order}`, [DEMO_USER]);
    } else if (who === "all") {
      [rows] = await pool.query(`${select} WHERE a.actor <> ? ${order}`, [DEMO_USER]);
    } else if (who === "admin") {
      [rows] = await pool.query(`${select} WHERE a.action IN (?) AND a.actor <> ? ${order}`, [adminActions, DEMO_USER]);
    } else if (USERNAME_PATTERN.test(who)) {
      [rows] = await pool.query(`${select} WHERE a.actor = ? OR b.account_username = ? ${order}`, [who, who]);
    } else {
      return res.status(400).json({ message: "Unknown activity filter." });
    }

    res.json({
      activities: rows.map((row) => ({
        id: row.id,
        actor: row.actor === "paymongo" ? row.owner || "PayMongo" : row.actor,
        action: row.action,
        details: row.details,
        createdAt: row.created_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load the activity log." });
  }
});

// The customers the admin can pick in the activity log filter
app.get("/api/admin/activity/users", requireRole("admin"), async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT username, name_encrypted FROM users ORDER BY username`);
    res.json({ users: rows.map((row) => ({ username: row.username, name: safeDecryptText(row.name_encrypted) })) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to load the customers." });
  }
});


// The admin refunded a booking in PayMongo, so the notice can be removed
app.post("/api/admin/refunds/clear", requireRole("admin"), async (req, res) => {
  try {
    const ref = String(req.body?.bookingRef || "");
    if (!BOOKING_REF_PATTERN.test(ref)) return res.status(400).json({ message: "Invalid booking reference." });

    const [result] = await pool.execute(`UPDATE bookings SET status = 'refunded' WHERE booking_ref = ? AND status IN ('refund_needed', 'reset_refund_needed')`, [ref]);
    if (result.affectedRows !== 1) return res.status(404).json({ message: "No refund is waiting for that booking." });

    await logActivity((await getAdminSettings()).username, "refund_removed", ref);
    res.json({ message: "Refund notice removed." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not remove the refund notice." });
  }
});

// Reset ONE court. If the booking reserved both courts, split it so ONLY the reset
// court is marked "reset_refund_needed" with its own amount while the other court stays paid.
app.post("/api/admin/courts/:court/reset", requireRole("admin"), async (req, res) => {
  const key = req.params.court;
  if (key !== "covered" && key !== "open") return res.status(400).json({ message: "Unknown court." });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [courtRows] = await conn.query(`SELECT booking_ref FROM courts WHERE court_key = ? FOR UPDATE`, [key]);
    const ref = courtRows[0]?.booking_ref || null;
    let refundFor = null;
    let refundAmount = 0;

    if (ref) {
      const [bookingRows] = await conn.query(`SELECT * FROM bookings WHERE booking_ref = ? AND status = 'paid' FOR UPDATE`, [ref]);
      if (bookingRows.length === 1) {
        const booking = bookingRows[0];
        const hasBothCourts = Boolean(booking.book_covered) && Boolean(booking.book_open);

        if (hasBothCourts) {
          const resetCourtRate = key === "covered" ? RATES.coveredCourt : RATES.openCourt;
          const resetLightRate =
            key === "covered"
              ? booking.light_covered
                ? RATES.coveredLight
                : 0
              : booking.light_open
                ? RATES.openLight
                : 0;
          const resetPartAmount = (resetCourtRate + resetLightRate) * Number(booking.duration_hours);
          const remainingAmount = Math.max(0, Number(booking.amount) - resetPartAmount);

          const newRefundRef = makeBookingRef();
          await conn.execute(
            `INSERT INTO bookings
              (booking_ref, name_encrypted, book_covered, book_open, light_covered, light_open,
               duration_hours, amount, status, checkout_session_id, payment_reference_number,
               ends_at, created_at, paid_at, account_username)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'reset_refund_needed', ?, ?, ?, ?, ?, ?)`,
            [
              newRefundRef,
              booking.name_encrypted,
              key === "covered" ? 1 : 0,
              key === "open" ? 1 : 0,
              key === "covered" ? booking.light_covered : 0,
              key === "open" ? booking.light_open : 0,
              booking.duration_hours,
              resetPartAmount,
              booking.checkout_session_id,
              booking.payment_reference_number || booking.booking_ref,
              booking.ends_at,
              booking.created_at,
              booking.paid_at,
              booking.account_username,
            ]
          );

          await conn.execute(
            `UPDATE bookings
             SET book_covered = ?, book_open = ?, light_covered = ?, light_open = ?, amount = ?
             WHERE id = ?`,
            [
              key === "covered" ? 0 : booking.book_covered,
              key === "open" ? 0 : booking.book_open,
              key === "covered" ? 0 : booking.light_covered,
              key === "open" ? 0 : booking.light_open,
              remainingAmount,
              booking.id,
            ]
          );

          refundFor = newRefundRef;
          refundAmount = resetPartAmount;
        } else {
          await conn.execute(`UPDATE bookings SET status = 'reset_refund_needed' WHERE id = ?`, [booking.id]);
          refundFor = ref;
          refundAmount = Number(booking.amount);
        }
      }
    }

    await conn.execute(
      `UPDATE courts SET occupied = 0, lighting = 0, occupied_by_encrypted = NULL, ends_at = NULL, duration_hours = 0, booking_ref = NULL
       WHERE court_key = ?`,
      [key]
    );

    // Unpaid bookings waiting for this court are cancelled
    const column = key === "covered" ? "book_covered" : "book_open";
    await conn.execute(`UPDATE bookings SET status = 'cancelled' WHERE status = 'pending_payment' AND ${column} = 1`);

    await conn.commit();
    await logActivity((await getAdminSettings()).username, "court_reset", `${key}${refundFor ? ` ${refundFor}` : ""}`);
    res.json({ message: "Court reset.", refundFor, refundAmount });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ message: "Reset failed." });
  } finally {
    conn.release();
  }
});

// Create a booking and a PayMongo (GCash) checkout page
// [SECURITY] Only a logged-in customer can book. The booking is saved to their account.
app.post("/api/bookings/create", bookingLimiter, requireRole("user"), async (req, res) => {
  let ref = null;

  try {
    const checked = validateBookingInput(req.body);
    if (checked.error) return res.status(400).json({ message: checked.error });
    const input = checked.value;

    await releaseExpiredCourts();
    await expireStaleHolds();

    const reservation = await reserveBooking(input, req.auth.sub); // saved to the customer's profile
    if (reservation.conflict) return res.status(409).json({ message: reservation.conflict });

    ref = reservation.ref;

    // Ask PayMongo for a checkout page
    const response = await axios.post(
      "https://api.paymongo.com/v1/checkout_sessions",
      {
        data: {
          attributes: {
            line_items: [
              {
                name: `Court booking ${ref}`, // [SECURITY] no customer name sent to PayMongo
                amount: reservation.amount,
                currency: "PHP",
                quantity: 1,
              },
            ],
            payment_method_types: ["gcash"],
            success_url: `${FRONTEND_URL}/success?bookingRef=${ref}`,
            cancel_url: `${FRONTEND_URL}/cancel?bookingRef=${ref}`,
            reference_number: ref,
            metadata: { bookingRef: ref },
          },
        },
      },
      {
        headers: {
          Authorization: `Basic ${base64BasicAuth(PAYMONGO_SECRET_KEY)}`,
          "Content-Type": "application/json",
        },
        timeout: 15000,
      }
    );

    const data = response.data?.data;
    const checkoutUrl = data?.attributes?.checkout_url;
    if (!checkoutUrl) throw new Error("PayMongo did not return a checkout URL");

    await pool.execute(
      `UPDATE bookings SET checkout_session_id = ?, payment_reference_number = ? WHERE booking_ref = ?`,
      [data.id || null, data.attributes?.reference_number || ref, ref]
    );

    await logActivity(req.auth.sub, "booking_created", ref);

    res.json({ bookingRef: ref, paymentUrl: checkoutUrl });
  } catch (err) {
    console.error("Create booking failed:", err.response?.data || err.message);

    // Release the hold so the court is not stuck waiting for a payment page that never opened
    if (ref) {
      await pool
        .execute(`UPDATE bookings SET status = 'cancelled' WHERE booking_ref = ? AND status = 'pending_payment'`, [ref])
        .catch(() => {});
    }

    res.status(502).json({ message: "Could not open the payment page. Please try again." });
  }
});

// Cancel an UNPAID booking (used by the cancel page after leaving PayMongo)
app.post("/api/bookings/cancel", bookingLimiter, requireRole("user"), async (req, res) => {
  try {
    const ref = req.body?.bookingRef;
    if (typeof ref !== "string" || !BOOKING_REF_PATTERN.test(ref)) {
      return res.status(400).json({ message: "Invalid booking reference." });
    }

    const [rows] = await pool.query(
      `SELECT status FROM bookings WHERE booking_ref = ? AND account_username = ? LIMIT 1`,
      [ref, req.auth.sub]
    );
    if (rows.length === 0) return res.status(404).json({ message: "Booking not found." });

    const { status } = rows[0];

    // Already cancelled or expired: nothing to do
    if (status === "cancelled" || status === "expired") {
      return res.json({ message: "Booking cancelled." });
    }

    // [SECURITY] Only a booking that is still waiting for payment can be cancelled
    if (status !== "pending_payment") {
      return res.status(409).json({ message: "This booking can no longer be cancelled." });
    }

    const [result] = await pool.execute(
      `UPDATE bookings SET status = 'cancelled' WHERE booking_ref = ? AND status = 'pending_payment'`,
      [ref]
    );
    // Log only the request that really cancelled it
    if (result.affectedRows === 1) await logActivity(req.auth.sub, "booking_cancelled", ref);
    res.json({ message: "Booking cancelled." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to cancel the booking." });
  }
});

// Public: status and receipt details of one booking (the success page uses this).
// The booking reference is hard to guess, and the customer's NAME is never included.
app.get("/api/bookings/:ref/status", async (req, res) => {
  try {
    const { ref } = req.params;
    if (!BOOKING_REF_PATTERN.test(ref)) return res.status(400).json({ message: "Invalid booking reference." });

    const [rows] = await pool.query(
      `SELECT status, ends_at, book_covered, book_open, light_covered, light_open, duration_hours, amount
       FROM bookings WHERE booking_ref = ? LIMIT 1`,
      [ref]
    );
    if (rows.length === 0) return res.status(404).json({ message: "Booking not found." });

    const b = rows[0];
    res.json({
      status: b.status,
      endsAt: b.ends_at,
      remainingSeconds: getRemainingSeconds(b.ends_at),
      bookCovered: Boolean(b.book_covered),
      bookOpen: Boolean(b.book_open),
      lightCovered: Boolean(b.light_covered),
      lightOpen: Boolean(b.light_open),
      durationHours: Number(b.duration_hours),
      amount: Number(b.amount),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to check the booking." });
  }
});

// ===== ERROR HANDLING =====

// Unknown API address
app.use("/api", (req, res) => res.status(404).json({ message: "Not found." }));

// Anything unexpected (for example, broken JSON) ends up here.
// The customer sees a short message, the details stay in the server log.
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid request." });
  if (err.type === "entity.too.large") return res.status(413).json({ message: "Request too large." });
  console.error(err);
  res.status(500).json({ message: "Something went wrong." });
});

// ===== START SERVER =====
checkConfig();

initDatabase()
  .then(() => {
    const server = app.listen(PORT, () => console.log(`Server running on ${PORT}`));

    // Housekeeping every 30 seconds, so courts free up (and the lights go off)
    // on time even when nobody has the website open.
    const sweeper = setInterval(async () => {
      try {
        await releaseExpiredCourts();
        await expireStaleHolds();
        const now = Date.now() / 1000;
        for (const [jti, exp] of revokedTokens) if (exp < now) revokedTokens.delete(jti);
      } catch (err) {
        console.error("Cleanup failed:", err.message);
      }
    }, 30 * 1000);

    // Shut down cleanly on Ctrl+C
    const shutdown = () => {
      clearInterval(sweeper);
      server.close(() => pool.end().then(() => process.exit(0)));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  })
  .catch((err) => {
    console.error("Database init failed:", err);
    process.exit(1);
  });