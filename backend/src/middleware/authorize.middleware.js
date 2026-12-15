const ApiError = require('../utils/ApiError');

// Takes allowed roles like ('admin') and returns an Express middleware function
const requireRole = (...allowedRoles) => {
    return (req, res, next) => {
        // 1. If (!req.user) -> return next(new ApiError(401, 'Unauthorized'));
        if (!req.user) {
            return next(new ApiError(401, 'Unauthorized'));
        }

        // 2. If (!allowedRoles.includes(req.user.role)) -> return next(new ApiError(403, 'Forbidden: insufficient permissions'));
        if (!allowedRoles.includes(req.user.role)) {
            return next(new ApiError(403, 'Forbidden: insufficient permissions'));
        }
        // 3. Call next();
        return next();
    };
};

module.exports = requireRole;