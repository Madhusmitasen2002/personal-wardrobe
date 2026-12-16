const router = require('express').Router();
const controller = require('./auth.controller');
const validate = require('../../middleware/validate.middleware');
const { registerSchema, loginSchema } = require('./auth.validation');
const authMiddleware = require('../../middleware/auth.middleware');
const upload = require('../../middleware/upload.middleware');
const requireRole = require('../../middleware/authorize.middleware');
const createRateLimiter = require('../../middleware/rateLimit.middleware');

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts, please try again in 15 minutes',
});

router.post(
  '/register',
  authRateLimiter,
  validate(registerSchema),
  controller.register
);

router.post(
  '/login',
  authRateLimiter,
  validate(loginSchema),
  controller.login
);
router.post('/google', authRateLimiter, controller.googleLogin);
router.post('/refresh', controller.refresh);
router.post('/logout', authMiddleware, controller.logout);

// MFA endpoints
router.post('/mfa/setup', authMiddleware, controller.setupMfa);
router.post('/mfa/verify-setup', authMiddleware, controller.verifyMfaSetup);
router.post('/mfa/verify-login', authRateLimiter, controller.verifyMfaLogin);
router.post('/mfa/disable', authMiddleware, controller.disableMfa);

router.get('/me', authMiddleware, controller.getMe);
router.patch('/profile', authMiddleware, controller.updateProfile);
router.patch('/avatar', authMiddleware, controller.updateAvatar);
router.post('/avatar/photo', authMiddleware, upload.single('photo'), controller.uploadAvatarPhoto);
router.post('/feedback', authMiddleware, controller.recordFeedback);
router.get('/admin/users', authMiddleware, requireRole('admin'), controller.getAllUsers);
module.exports = router;