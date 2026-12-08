const pool = require('../db');
const { getAllSettings } = require('../utils/systemSettingsService');
const { optionalAuthenticateUser } = require('./auth');

const ALWAYS_ALLOWED_PREFIXES = [
    '/api/system/public-config',
    '/api/admin',
    '/api/users/login',
    '/users/login',
    '/api/users/logout',
    '/users/logout',
    '/api/users/me',
    '/users/me'
];

function isMaintenanceExemptPath(reqPath) {
    const normalized = String(reqPath || '').split('?')[0];
    if (normalized === '/' || normalized === '/api/users/test' || normalized === '/users/test') {
        return true;
    }
    return ALWAYS_ALLOWED_PREFIXES.some(
        (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
    );
}

/**
 * Backend Maintenance Mode enforcement middleware.
 * - When `maintenance_mode` is FALSE: passes straight through with zero overhead (cached).
 * - When `maintenance_mode` is TRUE:
 *   - Exempts admin routes, login/logout/me, and public-config.
 *   - Allows authenticated Administrator (MISTO) users full access.
 *   - Blocks all other requests (students, staff, unauthenticated) with HTTP 503.
 */
function createMaintenanceMiddleware(db = pool) {
    return async function maintenanceGuard(req, res, next) {
        try {
            if (req.method === 'OPTIONS' || isMaintenanceExemptPath(req.originalUrl || req.path)) {
                return next();
            }

            const settings = await getAllSettings(db);
            if (!settings.maintenance_mode) {
                return next();
            }

            // Preserve Administrator (MISTO) access during maintenance
            const user = req.user || (await optionalAuthenticateUser(req, { db }));
            const roleName = String(user?.role_name || user?.role || '').toLowerCase();
            if (roleName === 'admin' || Number(user?.role_id) === 1) {
                return next();
            }

            return res.status(503).json({
                code: 'MAINTENANCE_MODE',
                maintenanceMode: true,
                message:
                    settings.maintenance_message ||
                    'The system is currently undergoing scheduled maintenance. Please try again later.'
            });
        } catch (_) {
            // Never accidentally lock out the entire app on a transient DB error
            return next();
        }
    };
}

module.exports = {
    isMaintenanceExemptPath,
    createMaintenanceMiddleware
};
