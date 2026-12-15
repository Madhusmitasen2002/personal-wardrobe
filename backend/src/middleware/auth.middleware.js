const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const User = require('../modules/auth/auth.model');

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new ApiError(401, 'Unauthorized'));
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, env.accessTokenSecret);
    if (decoded.purpose === 'mfa_challenge') {
      return next(new ApiError(401, 'MFA verification required'));
    }

    const user = await User.findById(decoded.userId).select('tokenVersion role');

    if (!user) {
      return next(new ApiError(401, 'User not found'));
    }

    if (decoded.tokenVersion !== undefined && decoded.tokenVersion !== user.tokenVersion) {
      return next(new ApiError(401, 'Session expired or revoked'));
    }

    req.user = {
      ...decoded,
      role: user.role,
    };

    next();
  } catch {
    return next(new ApiError(401, 'Invalid token'));
  }
};

module.exports = authMiddleware;