import express from 'express';

import { protect } from '../../middleware/auth.middleware.js';
import { requireAdmin } from '../../middleware/admin.middleware.js';
import { requireAdminPermission } from '../../middleware/admin.middleware.js';
import {
  listAlerts,
  getAlert,
  updateAlert,
  createAlert,
  listSars,
  getSar,
  createSar,
  updateSar,
  listBreaches,
  createBreach,
  updateBreach,
} from './compliance.controller.js';

// Mounted at /api/v1/admin/compliance — platform compliance console.
// Transaction monitoring + SARs are a finance function; the ODPC breach
// register is a security/data-protection function.
const router = express.Router();

router.use(protect, requireAdmin);

// AML alerts + SARs
router.get('/alerts', requireAdminPermission('finance'), listAlerts);
router.post('/alerts', requireAdminPermission('finance'), createAlert);
router.get('/alerts/:id', requireAdminPermission('finance'), getAlert);
router.patch('/alerts/:id', requireAdminPermission('finance'), updateAlert);

router.get('/sars', requireAdminPermission('finance'), listSars);
router.post('/sars', requireAdminPermission('finance'), createSar);
router.get('/sars/:id', requireAdminPermission('finance'), getSar);
router.patch('/sars/:id', requireAdminPermission('finance'), updateSar);

// ODPC data-breach register
router.get('/breaches', requireAdminPermission('security'), listBreaches);
router.post('/breaches', requireAdminPermission('security'), createBreach);
router.patch('/breaches/:id', requireAdminPermission('security'), updateBreach);

export default router;
