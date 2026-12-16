const User = require('./auth.model');

const findByEmail = (email) => {
   return User.findOne({ email });
};

const findByGoogleIdOrEmail = (googleId, email) => {
   return User.findOne({ $or: [{ googleId }, { email }] });
};

const findById = (id) => {
   return User.findById(id);
}

const createUser = (data) => {
   return User.create(data);
};

const updateRefreshToken = (userId, refreshTokenHash) => {
   return User.findByIdAndUpdate(
      userId,
      { refreshTokenHash },
      { new: true }
   )
}

const revokeSessions = (userId) => {
   return User.findByIdAndUpdate(
      userId,
      { refreshTokenHash: null, $inc: { tokenVersion: 1 } },
      { new: true }
   );
};

const saveMfaTempSecret = (userId, mfaTempSecret) => {
   return User.findByIdAndUpdate(
      userId,
      { mfaTempSecret },
      { new: true }
   );
};

const enableMfa = (userId, mfaSecret, mfaBackupCodes) => {
   return User.findByIdAndUpdate(
      userId,
      {
         mfaEnabled: true,
         mfaSecret,
         mfaTempSecret: null,
         mfaBackupCodes,
      },
      { new: true }
   );
};

const disableMfa = (userId) => {
   return User.findByIdAndUpdate(
      userId,
      {
         mfaEnabled: false,
         mfaSecret: null,
         mfaTempSecret: null,
         mfaBackupCodes: [],
      },
      { new: true }
   );
};

module.exports = {
   findByEmail,
   findByGoogleIdOrEmail,
   findById,
   updateRefreshToken,
   revokeSessions,
   saveMfaTempSecret,
   enableMfa,
   disableMfa,
   createUser
};