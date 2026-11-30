import PlatformSetting from '../models/PlatformSetting.js';

const DEFAULTS = { maintenanceMode: false, maintenanceMessage: '', registrationEnabled: true };
let cache = { ...DEFAULTS, at: 0 };
const TTL_MS = 15_000;

export async function getPlatformSettings({ fresh = false } = {}) {
  if (!fresh && Date.now() - cache.at < TTL_MS) return cache;
  const doc = await PlatformSetting.findOne({ key: 'platform' }).lean();
  cache = {
    maintenanceMode: Boolean(doc?.maintenanceMode),
    maintenanceMessage: doc?.maintenanceMessage || '',
    registrationEnabled: doc?.registrationEnabled !== false,
    at: Date.now(),
  };
  return cache;
}

export async function updatePlatformSettings(updates, userId) {
  const doc = await PlatformSetting.findOneAndUpdate(
    { key: 'platform' },
    { $set: { ...updates, updatedBy: userId } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
  cache = { ...cache, at: 0 }; // force refresh on next read
  await getPlatformSettings({ fresh: true });
  return doc;
}

// Blocks member traffic while maintenance mode is on. Admin routes and auth
// stay reachable so the Super Admin can still get in and turn it off.
const EXEMPT_PREFIXES = ['/api/v1/admin', '/api/v1/auth', '/api/v1/health'];
export async function maintenanceGuard(req, res, next) {
  try {
    if (EXEMPT_PREFIXES.some((p) => req.path.startsWith(p))) return next();
    const settings = await getPlatformSettings();
    if (!settings.maintenanceMode) return next();
    return res.status(503).json({
      success: false,
      code: 'MAINTENANCE_MODE',
      message: settings.maintenanceMessage || 'ChamaManager is under scheduled maintenance. Please check back soon.',
    });
  } catch {
    return next(); // never let settings lookup take the API down
  }
}

export async function requireRegistrationOpen(req, res, next) {
  try {
    const settings = await getPlatformSettings();
    if (settings.registrationEnabled) return next();
    return res.status(403).json({
      success: false,
      code: 'REGISTRATION_DISABLED',
      message: 'New registrations are temporarily closed. Please contact support.',
    });
  } catch {
    return next();
  }
}
