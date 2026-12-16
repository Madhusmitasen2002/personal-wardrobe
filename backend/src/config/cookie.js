const env = require('./env');

const isProduction = env.nodeEnv === 'production';

const refreshTokenCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

module.exports = {
  refreshTokenCookieOptions,
};