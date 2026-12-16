const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { generateSecret, generateURI, verifySync } = require('otplib');
const QRCode = require('qrcode');
const { OAuth2Client } = require('google-auth-library');

const crypto = require('crypto');

const hashToken = (token) => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

const env = require('../../config/env');

const ApiError = require('../../utils/ApiError');

const repository = require('./auth.repository');

const {
  generateAccessToken,
  generateRefreshToken,
  generateMfaToken,
} = require('./auth.tokens');

const sanitizeUser = (userDoc) => {
  const safeUser = userDoc.toObject ? userDoc.toObject() : { ...userDoc };
  delete safeUser.password;
  delete safeUser.refreshTokenHash;
  delete safeUser.mfaSecret;
  delete safeUser.mfaTempSecret;
  delete safeUser.mfaBackupCodes;
  return safeUser;
};

const verifyTotpCode = (secret, code) => {
  if (!secret || !code) return false;
  try {
    const result = verifySync({ token: String(code).trim(), secret });
    return Boolean(result?.valid);
  } catch {
    return false;
  }
};

const register = async (data) => {

  const existingUser =
    await repository.findByEmail(
      data.email
    );

  if (existingUser) {

    throw new ApiError(
      409,
      'User already exists'
    );

  }

  const hashedPassword =
    await bcrypt.hash(
      data.password,
      env.bcryptSaltRounds
    );

  const userDoc =
    await repository.createUser({

      ...data,
      password: hashedPassword

    });

  const user = sanitizeUser(userDoc);

  const accessToken = generateAccessToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
    role: user.role,
  });

  const refreshToken = generateRefreshToken({
    userId: user._id,
    tokenVersion: user.tokenVersion, // tokenVersion does NOT count how many refreshes happened. 
    // On a normal /refresh, tokenVersion stays 0! It ONLY increases (0 → 1) on Logout or Theft Detection, 
    // so any 15-minute accessToken still carrying tokenVersion: 0 immediately fails (0 !== 1).
  });

  const refreshTokenHash = hashToken(refreshToken);
  await repository.updateRefreshToken(user._id, refreshTokenHash);

  return {
    user,
    accessToken,
    refreshToken
  };

};

const login = async (data) => {

  const user =
    await repository.findByEmail(
      data.email
    );

  if (!user) {

    throw new ApiError(
      401,
      'Invalid credentials'
    );

  }

  if (!user.password) {
    throw new ApiError(401, 'This account uses Sign in with Google');
  }

  const isPasswordValid =
    await bcrypt.compare(
      data.password,
      user.password
    );

  if (!isPasswordValid) {

    throw new ApiError(
      401,
      'Invalid credentials'
    );

  }

  // Two-stage MFA check: if MFA is enabled, pause before issuing real tokens
  if (user.mfaEnabled && user.mfaSecret) {
    const mfaToken = generateMfaToken({
      userId: user._id,
      purpose: 'mfa_challenge',
    });

    return {
      mfaRequired: true,
      mfaToken,
    };
  }

  const accessToken = generateAccessToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
    role: user.role,
  });

  const refreshToken = generateRefreshToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
  });

  const refreshTokenHash = hashToken(refreshToken);
  await repository.updateRefreshToken(user._id, refreshTokenHash);

  const safeUser = sanitizeUser(user);

  return {

    user: safeUser,

    accessToken,

    refreshToken

  };

};
const refreshAccessToken = async (incomingRefreshToken) => {
  // Step 1: Check if a token was even sent
  if (!incomingRefreshToken) {
    throw new ApiError(401, 'Refresh token required');
  }

  // Step 2: Verify the JWT signature & expiry
  let decoded;
  try {
    decoded = jwt.verify(incomingRefreshToken, env.refreshTokenSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }

  // Step 3: Find the user
  const user = await repository.findById(decoded.userId);
  if (!user) {
    throw new ApiError(401, 'User Not Found');
  }

  // Step 4: Hash incomingRefreshToken and check for reuse or version mismatch
  const incomingHash = hashToken(incomingRefreshToken);
  if (
    !user.refreshTokenHash ||
    user.refreshTokenHash !== incomingHash ||
    (decoded.tokenVersion !== undefined && decoded.tokenVersion !== user.tokenVersion)
  ) {
    await repository.revokeSessions(user._id);
    throw new ApiError(401, 'Refresh token reuse detected');
  }

  // Step 5: Generate new accessToken and new refreshToken (just like login!)
  const accessToken = generateAccessToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
    role: user.role,
  });

  const refreshToken = generateRefreshToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
  });

  // Step 6: Hash the new refreshToken and save
  const refreshTokenHash = hashToken(refreshToken);
  await repository.updateRefreshToken(user._id, refreshTokenHash);

  // Step 7: Return { accessToken, refreshToken }
  return { accessToken, refreshToken };
};



const logout = async (userId) => {
  await repository.revokeSessions(userId);
  return { message: 'logout successful' };
};
const setupMfa = async (userId) => {
  const user = await repository.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  if (user.mfaEnabled) {
    throw new ApiError(400, 'MFA is already enabled');
  }

  const secret = generateSecret();
  await repository.saveMfaTempSecret(userId, secret);

  const otpauthUrl = generateURI({
    issuer: 'PersonalWardrobe',
    label: user.email,
    secret,
  });
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

  return { qrCodeDataUrl, manualSecret: secret };
};

const verifyMfaSetup = async (userId, code) => {
  const user = await repository.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  if (!user.mfaTempSecret) {
    throw new ApiError(400, 'Please run MFA setup first');
  }

  if (!verifyTotpCode(user.mfaTempSecret, code)) {
    throw new ApiError(400, 'Invalid authenticator code');
  }

  const plainCodes = Array.from({ length: 8 }, () =>
    crypto.randomBytes(4).toString('hex').toUpperCase()
  );
  const hashedBackupCodes = plainCodes.map((c) => ({
    codeHash: hashToken(c),
    used: false,
  }));

  await repository.enableMfa(userId, user.mfaTempSecret, hashedBackupCodes);

  return { mfaEnabled: true, backupCodes: plainCodes };
};

const verifyMfaLogin = async ({ mfaToken, code, backupCode }) => {
  if (!mfaToken) {
    throw new ApiError(401, 'MFA token is required');
  }

  let decoded;
  try {
    decoded = jwt.verify(mfaToken, env.accessTokenSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired MFA token');
  }

  if (decoded.purpose !== 'mfa_challenge') {
    throw new ApiError(401, 'Invalid MFA token purpose');
  }

  const user = await repository.findById(decoded.userId);
  if (!user || !user.mfaEnabled || !user.mfaSecret) {
    throw new ApiError(401, 'MFA is not active for this account');
  }

  let verified = false;

  if (code) {
    verified = verifyTotpCode(user.mfaSecret, code);
  } else if (backupCode) {
    const incomingCodeHash = hashToken(String(backupCode).trim().toUpperCase());
    const match = user.mfaBackupCodes.find(
      (entry) => !entry.used && entry.codeHash === incomingCodeHash
    );
    if (match) {
      match.used = true;
      await user.save();
      verified = true;
    }
  }

  if (!verified) {
    throw new ApiError(401, 'Invalid MFA verification code');
  }

  const accessToken = generateAccessToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
    role: user.role,
  });

  const refreshToken = generateRefreshToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
  });

  const refreshTokenHash = hashToken(refreshToken);
  await repository.updateRefreshToken(user._id, refreshTokenHash);

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
};

const disableMfa = async (userId, { password, code }) => {
  if (!password || !code) {
    throw new ApiError(400, 'Password and authenticator code are required');
  }

  const user = await repository.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  if (!user.mfaEnabled || !user.mfaSecret) {
    throw new ApiError(400, 'MFA is not enabled');
  }

  if (!user.password) {
    throw new ApiError(400, 'Password is not set for this account');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) {
    throw new ApiError(401, 'Invalid password');
  }

  if (!verifyTotpCode(user.mfaSecret, code)) {
    throw new ApiError(401, 'Invalid authenticator code');
  }

  await repository.disableMfa(userId);
  return { mfaEnabled: false };
};

const loginWithGoogle = async (idToken) => {
  if (!env.googleClientId) {
    throw new ApiError(503, 'Google Sign-In is not configured on the server');
  }
  if (!idToken) {
    throw new ApiError(400, 'Google ID token is required');
  }

  let payload;
  try {
    const client = new OAuth2Client(env.googleClientId);
    const ticket = await client.verifyIdToken({
      idToken,
      audience: env.googleClientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw new ApiError(401, 'Invalid Google credential');
  }

  if (!payload || !payload.email || !payload.email_verified) {
    throw new ApiError(401, 'Google email is not verified');
  }

  const email = payload.email.toLowerCase().trim();
  const googleId = payload.sub;
  let user = await repository.findByGoogleIdOrEmail(googleId, email);

  if (!user) {
    user = await repository.createUser({
      displayName: payload.name || email.split('@')[0],
      email,
      googleId,
      authProvider: 'google',
      avatar: {
        type: payload.picture ? 'photo' : 'preset',
        photoUrl: payload.picture || '',
        avatarUrl: payload.picture || '',
      },
    });
  } else if (!user.googleId) {
    user.googleId = googleId;
    user.authProvider = user.password ? 'both' : 'google';
    await user.save();
  }

  if (user.mfaEnabled && user.mfaSecret) {
    const mfaToken = generateMfaToken({
      userId: user._id,
      purpose: 'mfa_challenge',
    });
    return {
      mfaRequired: true,
      mfaToken,
    };
  }

  const accessToken = generateAccessToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
    role: user.role,
  });

  const refreshToken = generateRefreshToken({
    userId: user._id,
    tokenVersion: user.tokenVersion,
  });

  const refreshTokenHash = hashToken(refreshToken);
  await repository.updateRefreshToken(user._id, refreshTokenHash);

  return {
    user: sanitizeUser(user),
    accessToken,
    refreshToken,
  };
};

module.exports = {
  register,
  login,
  loginWithGoogle,
  refreshAccessToken,
  logout,
  setupMfa,
  verifyMfaSetup,
  verifyMfaLogin,
  disableMfa,
};