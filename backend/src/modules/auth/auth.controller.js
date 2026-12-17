const asyncHandler = require('../../middleware/async.middleware');
const ApiResponse = require('../../utils/ApiResponse');
const ApiError = require('../../utils/ApiError');
const service = require('./auth.service');
const { refreshTokenCookieOptions } = require('../../config/cookie');
const User = require('./auth.model');
const cloudinary = require('../../config/cloudinary');
const streamifier = require('streamifier');
const { invalidateUserStylistCache } = require('../outfit/stylist.service');

const register = asyncHandler(async (req, res) => {
  const result = await service.register(req.body);
  res.cookie('refreshToken', result.refreshToken, refreshTokenCookieOptions);
  return res.status(201).json(
    new ApiResponse(
      201,
      {
        user: result.user,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      },
      'Registered successfully'
    )
  );
});

const login = asyncHandler(async (req, res) => {
  const result = await service.login(req.body);

  if (result.mfaRequired) {
    return res.status(200).json(
      new ApiResponse(
        200,
        { mfaRequired: true, mfaToken: result.mfaToken },
        'MFA verification required'
      )
    );
  }

  res.cookie('refreshToken', result.refreshToken, refreshTokenCookieOptions);
  return res.status(200).json(
    new ApiResponse(
      200,
      { user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken },
      'Login successful'
    )
  );
});
const refresh = asyncHandler(async (req, res) => {
  // Prefer httpOnly cookie; fall back to request body for privacy browsers (Brave) & mobile WebView APKs
  const incomingRefreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!incomingRefreshToken) {
    throw new ApiError(401, 'Refresh token missing');
  }

  const { accessToken, refreshToken } = await service.refreshAccessToken(incomingRefreshToken);
  res.cookie('refreshToken', refreshToken, refreshTokenCookieOptions);

  return res.status(200).json(
    new ApiResponse(200, { accessToken, refreshToken }, 'Access token refreshed successfully')
  );
});

const logout = asyncHandler(async (req, res) => {
  await service.logout(req.user.userId);
  const { maxAge: _maxAge, ...clearCookieOptions } = refreshTokenCookieOptions;
  res.clearCookie('refreshToken', clearCookieOptions);

  return res.status(200).json(new ApiResponse(200, {}, 'Logout successful'));
});

const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.userId).select(
    '-password -refreshTokenHash -mfaSecret -mfaTempSecret -mfaBackupCodes'
  );
  if (!user) {
    return res.status(404).json(new ApiResponse(404, null, 'User not found'));
  }
  return res.status(200).json(new ApiResponse(200, user, 'Profile fetched'));
});

const updateProfile = asyncHandler(async (req, res) => {
  const {
    displayName,
    avatar,
    stylePreferences,
    fitPreference,
    bodyShape,
    colorSeason,
    culturalConstraints,
  } = req.body;

  const updates = {};
  if (displayName) updates.displayName = displayName.trim();
  if (avatar) updates.avatar = avatar;
  if (stylePreferences) updates.stylePreferences = stylePreferences;
  if (fitPreference) updates.fitPreference = fitPreference;
  if (bodyShape) updates.bodyShape = bodyShape;
  if (colorSeason) updates.colorSeason = colorSeason;
  if (culturalConstraints) updates.culturalConstraints = culturalConstraints;

  const user = await User.findByIdAndUpdate(
    req.user.userId,
    { $set: updates },
    { new: true }
  ).select('-password -refreshTokenHash -mfaSecret -mfaTempSecret -mfaBackupCodes');

  invalidateUserStylistCache(req.user.userId);
  return res.status(200).json(new ApiResponse(200, user, 'Profile updated successfully'));
});

const updateAvatar = asyncHandler(async (req, res) => {
  const { avatar } = req.body;
  const user = await User.findByIdAndUpdate(
    req.user.userId,
    { avatar },
    { new: true }
  ).select('-password -refreshTokenHash -mfaSecret -mfaTempSecret -mfaBackupCodes');

  return res.status(200).json(new ApiResponse(200, user, 'Avatar updated'));
});

const uploadAvatarPhoto = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json(new ApiResponse(400, null, 'No file uploaded'));
  }

  const uploadPromise = new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'avatars' },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    streamifier.createReadStream(req.file.buffer).pipe(stream);
  });

  const uploadResult = await uploadPromise;
  const user = await User.findByIdAndUpdate(
    req.user.userId,
    {
      'avatar.type': 'photo',
      'avatar.photoUrl': uploadResult.secure_url,
      'avatar.avatarUrl': uploadResult.secure_url,
    },
    { new: true }
  ).select('-password -refreshTokenHash -mfaSecret -mfaTempSecret -mfaBackupCodes');

  return res
    .status(200)
    .json(new ApiResponse(200, user, 'Avatar photo uploaded successfully'));
});

const recordFeedback = asyncHandler(async (req, res) => {
  const { outfitId, outfitName, feedbackType, items } = req.body;
  if (!feedbackType) {
    throw new ApiError(400, 'feedbackType is required (liked, disliked, too_formal, too_casual, too_hot, too_cold)');
  }

  const feedbackEntry = {
    outfitId: outfitId || null,
    outfitName: outfitName || 'Custom Look',
    feedbackType,
    items: Array.isArray(items) ? items : [],
    createdAt: new Date(),
  };

  const user = await User.findByIdAndUpdate(
    req.user.userId,
    {
      $push: {
        outfitFeedback: {
          $each: [feedbackEntry],
          $slice: -50, // Keep last 50 feedback events
        },
      },
    },
    { new: true }
  ).select('-password -refreshTokenHash -mfaSecret -mfaTempSecret -mfaBackupCodes');

  invalidateUserStylistCache(req.user.userId);
  return res
    .status(200)
    .json(new ApiResponse(200, user, 'Feedback logged to preference profile'));
});

const getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find().select(
    '-password -refreshTokenHash -mfaSecret -mfaTempSecret -mfaBackupCodes'
  );
  return res.status(200).json(new ApiResponse(200, users, 'All users fetched'));
});

const setupMfa = asyncHandler(async (req, res) => {
  const result = await service.setupMfa(req.user.userId);
  return res.status(200).json(new ApiResponse(200, result, 'MFA setup initiated'));
});

const verifyMfaSetup = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const result = await service.verifyMfaSetup(req.user.userId, code);
  return res.status(200).json(new ApiResponse(200, result, 'MFA enabled successfully'));
});

const verifyMfaLogin = asyncHandler(async (req, res) => {
  const { mfaToken, code, backupCode } = req.body;
  const result = await service.verifyMfaLogin({ mfaToken, code, backupCode });
  res.cookie('refreshToken', result.refreshToken, refreshTokenCookieOptions);
  return res.status(200).json(
    new ApiResponse(
      200,
      { user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken },
      'MFA login successful'
    )
  );
});

const disableMfa = asyncHandler(async (req, res) => {
  const { password, code } = req.body;
  const result = await service.disableMfa(req.user.userId, { password, code });
  return res.status(200).json(new ApiResponse(200, result, 'MFA disabled successfully'));
});

const googleLogin = asyncHandler(async (req, res) => {
  const idToken = req.body.idToken || req.body.credential;
  const result = await service.loginWithGoogle(idToken);

  if (result.mfaRequired) {
    return res.status(200).json(
      new ApiResponse(
        200,
        { mfaRequired: true, mfaToken: result.mfaToken },
        'MFA verification required'
      )
    );
  }

  res.cookie('refreshToken', result.refreshToken, refreshTokenCookieOptions);
  return res.status(200).json(
    new ApiResponse(
      200,
      { user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken },
      'Google login successful'
    )
  );
});

module.exports = {
  register,
  login,
  googleLogin,
  refresh,
  logout,
  getMe,
  updateProfile,
  updateAvatar,
  uploadAvatarPhoto,
  recordFeedback,
  getAllUsers,
  setupMfa,
  verifyMfaSetup,
  verifyMfaLogin,
  disableMfa,
};