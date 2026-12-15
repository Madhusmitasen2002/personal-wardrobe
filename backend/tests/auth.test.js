const { test, describe } = require('node:test');
const assert = require('node:assert');
const { generateSecret, generateSync, verifySync } = require('otplib');
const requireRole = require('../src/middleware/authorize.middleware');
const createRateLimiter = require('../src/middleware/rateLimit.middleware');

describe('Authorization (RBAC), Rate Limiter & MFA Unit Tests', () => {
  test('requireRole returns 401 when req.user is missing', () => {
    const middleware = requireRole('admin');
    let nextErr = null;
    middleware({}, {}, (err) => {
      nextErr = err;
    });
    assert.strictEqual(nextErr?.statusCode, 401);
  });

  test('requireRole returns 403 when user role is not permitted', () => {
    const middleware = requireRole('admin');
    let nextErr = null;
    middleware({ user: { userId: 'u1', role: 'user' } }, {}, (err) => {
      nextErr = err;
    });
    assert.strictEqual(nextErr?.statusCode, 403);
  });

  test('requireRole calls next() with no error for allowed role', () => {
    const middleware = requireRole('admin');
    let called = false;
    let nextErr = 'not-called';
    middleware({ user: { userId: 'u1', role: 'admin' } }, {}, (err) => {
      called = true;
      nextErr = err;
    });
    assert.strictEqual(called, true);
    assert.strictEqual(nextErr, undefined);
  });

  test('createRateLimiter allows requests within limit and returns 429 afterwards', () => {
    const limiter = createRateLimiter({ windowMs: 60000, max: 2 });
    const req = { ip: '127.0.0.1' };
    const results = [];

    for (let i = 0; i < 3; i++) {
      limiter(req, {}, (err) => results.push(err || null));
    }

    assert.strictEqual(results[0], null);
    assert.strictEqual(results[1], null);
    assert.strictEqual(results[2]?.statusCode, 429);
  });

  test('otplib TOTP verifies valid generated 6-digit code and rejects invalid code', () => {
    const secret = generateSecret();
    const validCode = generateSync({ secret });
    assert.strictEqual(verifySync({ token: validCode, secret }).valid, true);
    assert.strictEqual(verifySync({ token: '000000', secret }).valid, false);
  });
});
