// Canonical module catalog — shared with the web app via
// ChamaManager/shared/moduleRoutes.json (see metro.config.js watchFolders).
import SHARED_MODULE_ROUTES from '../../../shared/moduleRoutes.json';

export const MODULE_ROUTES: Record<string, string[]> = SHARED_MODULE_ROUTES;

export const MODULE_KEYS = Object.keys(MODULE_ROUTES);
