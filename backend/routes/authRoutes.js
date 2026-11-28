const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const AdminAccount = require('../models/AdminAccount');
const { signToken, requireAuth } = require('../middleware/auth');
const { isMailerConfigured, sendOtpEmail } = require('../utils/mailer');

// Sliding-window rate limiter for login and OTP brute-force protection
const rateBuckets = new Map();
const MAX_LOGIN_ATTEMPTS = 10;
const MAX_OTP_REQUESTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between resends
const MAX_OTP_WRONG_ATTEMPTS = 5;

const getClientIp = (req) => {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
};

const checkRateLimit = (bucketKey, maxCount) => {
  const now = Date.now();
  const entry = rateBuckets.get(bucketKey);
  if (entry && now - entry.windowStart < WINDOW_MS && entry.count >= maxCount) {
    return Math.ceil((WINDOW_MS - (now - entry.windowStart)) / 1000);
  }
  return 0;
};

const recordFailedAttempt = (bucketKey) => {
  const now = Date.now();
  const entry = rateBuckets.get(bucketKey);
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    rateBuckets.set(bucketKey, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
};

const clearRateLimit = (bucketKey) => rateBuckets.delete(bucketKey);

const hashPassword = (password, salt = crypto.randomBytes(16).toString('hex')) => {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { hash: derived, salt };
};

const verifyPassword = (password, storedHash, storedSalt) => {
  if (!storedHash || !storedSalt) return false;
  const derived = crypto.scryptSync(String(password), storedSalt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
};

const hashOtp = (otp) =>
  crypto.createHash('sha256').update(String(otp).trim()).digest('hex');

const verifyOtpHash = (otp, storedHash) => {
  if (!storedHash || !otp) return false;
  const incomingBuf = Buffer.from(hashOtp(otp), 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (incomingBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(incomingBuf, storedBuf);
};

const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

// Seed initial AdminAccount in MongoDB from env vars if none exists yet
const ensureAdminAccount = async () => {
  let account = await AdminAccount.findOne();
  if (account) return account;

  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const envUser = process.env.ADMIN_USERNAME;
  const envPass = process.env.ADMIN_PASSWORD;

  if (isProd && (!envUser || !envPass)) {
    const err = new Error('Authentication service is not configured.');
    err.statusCode = 503;
    throw err;
  }

  const initialUsername = (envUser || 'admin').trim().toLowerCase();
  const initialPassword = envPass || 'unitymobile123';
  const initialEmail = (process.env.ADMIN_EMAIL || process.env.BREVO_SENDER_EMAIL || '').trim().toLowerCase();
  const { hash, salt } = hashPassword(initialPassword);

  account = await AdminAccount.create({
    username: initialUsername,
    email: isValidEmail(initialEmail) ? initialEmail : '',
    passwordHash: hash,
    passwordSalt: salt,
    tokenVersion: 1,
  });

  return account;
};

const buildSessionResponse = (account, message) => {
  const token = signToken({
    id: String(account._id),
    username: account.username,
    role: 'admin',
    tv: account.tokenVersion || 1,
  });
  return {
    success: true,
    token,
    user: {
      username: account.username,
      email: account.email || '',
      role: 'admin',
    },
    mailerConfigured: isMailerConfigured(),
    message,
  };
};

// @desc    Sign in to Unity Mobile Management (supports username OR email)
// @route   POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const ip = getClientIp(req);
    const loginKey = `login:${ip}`;
    const retryAfter = checkRateLimit(loginKey, MAX_LOGIN_ATTEMPTS);

    if (retryAfter > 0) {
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        message: 'Too many failed sign-in attempts. Please try again later.',
      });
    }

    const { username = '', password = '' } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please enter both username/email and password.',
      });
    }

    const account = await ensureAdminAccount();
    const identifier = username.trim().toLowerCase();
    const idMatch = identifier === account.username || (Boolean(account.email) && identifier === account.email);
    const passMatch = verifyPassword(password, account.passwordHash, account.passwordSalt);

    if (!idMatch || !passMatch) {
      recordFailedAttempt(loginKey);
      return res.status(401).json({
        success: false,
        message: 'Invalid username/email or password.',
      });
    }

    clearRateLimit(loginKey);
    return res.status(200).json(buildSessionResponse(account, 'Signed in successfully.'));
  } catch (error) {
    if (error.statusCode === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    next(error);
  }
});

// @desc    Verify active session token
// @route   GET /api/auth/verify
router.get('/verify', requireAuth, async (req, res, next) => {
  try {
    const account = await ensureAdminAccount();
    if (req.user.tv && account.tokenVersion && req.user.tv !== account.tokenVersion) {
      return res.status(401).json({
        success: false,
        message: 'Session expired after credential update. Please sign in again.',
      });
    }

    return res.status(200).json({
      success: true,
      user: {
        username: account.username,
        email: account.email || '',
        role: 'admin',
      },
      mailerConfigured: isMailerConfigured(),
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Update username and/or recovery email (logged in)
// @route   PUT /api/auth/account
router.put('/account', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword = '', username = '', email = '' } = req.body || {};
    const account = await ensureAdminAccount();

    if (!currentPassword || !verifyPassword(currentPassword, account.passwordHash, account.passwordSalt)) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    const cleanUsername = String(username || '').trim().toLowerCase();
    if (!cleanUsername || cleanUsername.length < 3 || !/^[a-z0-9._-]+$/.test(cleanUsername)) {
      return res.status(400).json({
        success: false,
        message: 'Username must be at least 3 characters (letters, numbers, ., _, - only).',
      });
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid recovery email address.',
      });
    }

    account.username = cleanUsername;
    account.email = cleanEmail;
    account.tokenVersion = (account.tokenVersion || 1) + 1;
    await account.save();

    return res.status(200).json(buildSessionResponse(account, 'Account username and email updated.'));
  } catch (error) {
    next(error);
  }
});

// @desc    Send OTP to logged-in admin's registered recovery email for password change
// @route   POST /api/auth/send-change-otp
router.post('/send-change-otp', requireAuth, async (req, res, next) => {
  try {
    const account = await ensureAdminAccount();
    if (!account.email) {
      return res.status(400).json({
        success: false,
        message: 'Please save a recovery email address in Username & Email first.',
      });
    }

    if (!isMailerConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Brevo email service is not configured on the server (set BREVO_API_KEY & BREVO_SENDER_EMAIL).',
      });
    }

    if (account.lastOtpSentAt && Date.now() - new Date(account.lastOtpSentAt).getTime() < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - new Date(account.lastOtpSentAt).getTime())) / 1000);
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSec}s before requesting another OTP.`,
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    account.resetOtpHash = hashOtp(otp);
    account.resetOtpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MS);
    account.resetOtpAttempts = 0;
    account.lastOtpSentAt = new Date();
    await account.save();

    await sendOtpEmail({
      to: account.email,
      otp,
      purpose: 'Password Change',
      username: account.username,
    });

    return res.status(200).json({
      success: true,
      message: `6-digit OTP sent to ${account.email}.`,
    });
  } catch (error) {
    if (error.statusCode === 503 || error.statusCode === 502) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  }
});

// @desc    Change password (logged in — supports currentPassword or Email OTP)
// @route   POST /api/auth/change-password
router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword = '', otp = '', newPassword = '' } = req.body || {};
    const account = await ensureAdminAccount();

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.',
      });
    }

    if (otp && String(otp).trim()) {
      if (!account.resetOtpHash || !account.resetOtpExpiresAt || new Date() > new Date(account.resetOtpExpiresAt)) {
        return res.status(400).json({
          success: false,
          message: 'OTP is missing or expired. Please request a new code.',
        });
      }
      if ((account.resetOtpAttempts || 0) >= MAX_OTP_WRONG_ATTEMPTS) {
        return res.status(429).json({
          success: false,
          message: 'Too many invalid OTP attempts. Please request a new code.',
        });
      }
      if (!verifyOtpHash(otp, account.resetOtpHash)) {
        account.resetOtpAttempts = (account.resetOtpAttempts || 0) + 1;
        await account.save();
        return res.status(400).json({
          success: false,
          message: 'Invalid OTP code.',
        });
      }
    } else if (!currentPassword || !verifyPassword(currentPassword, account.passwordHash, account.passwordSalt)) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    const { hash, salt } = hashPassword(newPassword);
    account.passwordHash = hash;
    account.passwordSalt = salt;
    account.tokenVersion = (account.tokenVersion || 1) + 1;
    account.resetOtpHash = '';
    account.resetOtpExpiresAt = null;
    account.resetOtpAttempts = 0;
    await account.save();

    return res.status(200).json(buildSessionResponse(account, 'Password changed successfully.'));
  } catch (error) {
    next(error);
  }
});

// @desc    Request Forgot Password OTP sent via Brevo to registered email (public)
// @route   POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res, next) => {
  try {
    const ip = getClientIp(req);
    const otpKey = `otp:${ip}`;
    const retryAfter = checkRateLimit(otpKey, MAX_OTP_REQUESTS);

    if (retryAfter > 0) {
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        message: 'Too many OTP requests. Please try again later.',
      });
    }

    const { email = '' } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    if (!isMailerConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Email OTP service is not configured on the server.',
      });
    }

    recordFailedAttempt(otpKey);
    const account = await ensureAdminAccount();

    if (!account.email || account.email !== cleanEmail) {
      return res.status(200).json({
        success: true,
        message: 'If this email matches the registered shop admin account, a 6-digit OTP has been sent.',
      });
    }

    if (account.lastOtpSentAt && Date.now() - new Date(account.lastOtpSentAt).getTime() < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - new Date(account.lastOtpSentAt).getTime())) / 1000);
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSec}s before requesting another OTP.`,
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    account.resetOtpHash = hashOtp(otp);
    account.resetOtpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MS);
    account.resetOtpAttempts = 0;
    account.lastOtpSentAt = new Date();
    await account.save();

    await sendOtpEmail({
      to: account.email,
      otp,
      purpose: 'Password Reset',
      username: account.username,
    });

    return res.status(200).json({
      success: true,
      message: 'If this email matches the registered shop admin account, a 6-digit OTP has been sent.',
    });
  } catch (error) {
    if (error.statusCode === 503 || error.statusCode === 502) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  }
});

// @desc    Verify OTP & Reset Password (public)
// @route   POST /api/auth/reset-password
router.post('/reset-password', async (req, res, next) => {
  try {
    const { email = '', otp = '', newPassword = '' } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!isValidEmail(cleanEmail) || !String(otp || '').trim()) {
      return res.status(400).json({
        success: false,
        message: 'Valid email and 6-digit OTP code are required.',
      });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.',
      });
    }

    const account = await ensureAdminAccount();
    if (!account.email || account.email !== cleanEmail) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email or OTP code.',
      });
    }

    if (!account.resetOtpHash || !account.resetOtpExpiresAt || new Date() > new Date(account.resetOtpExpiresAt)) {
      return res.status(400).json({
        success: false,
        message: 'OTP has expired or was not requested. Please send a new code.',
      });
    }

    if ((account.resetOtpAttempts || 0) >= MAX_OTP_WRONG_ATTEMPTS) {
      return res.status(429).json({
        success: false,
        message: 'Too many invalid OTP attempts. Please request a new code.',
      });
    }

    if (!verifyOtpHash(otp, account.resetOtpHash)) {
      account.resetOtpAttempts = (account.resetOtpAttempts || 0) + 1;
      await account.save();
      return res.status(400).json({
        success: false,
        message: 'Invalid OTP code.',
      });
    }

    const { hash, salt } = hashPassword(newPassword);
    account.passwordHash = hash;
    account.passwordSalt = salt;
    account.tokenVersion = (account.tokenVersion || 1) + 1;
    account.resetOtpHash = '';
    account.resetOtpExpiresAt = null;
    account.resetOtpAttempts = 0;
    await account.save();

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully. You can now sign in with your new password.',
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
