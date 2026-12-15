const ApiError = require('../utils/ApiError');

/**
 * Simple in-memory sliding-window rate limiter to protect login and MFA endpoints
 * from brute-force guessing attacks.
 */
const createRateLimiter = ({ windowMs = 15 * 60 * 1000, max = 20, message = 'Too many attempts, please try again later' } = {}) => {
  const attempts = new Map();

  return (req, res, next) => {
    const key = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter((ts) => now - ts < windowMs);

    if (recent.length >= max) {
      return next(new ApiError(429, message));
    }

    recent.push(now);
    attempts.set(key, recent);
    next();
  };
};

module.exports = createRateLimiter;
