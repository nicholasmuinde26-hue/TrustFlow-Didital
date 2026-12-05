import express from 'express';
import {
  getUnreadNotifications,
  getActionRequiredNotifications,
  getHighPriorityNotifications,
  getNotificationsByCategory,
  getNotificationCounts,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  markNotificationsReadByRoute,
  markNotificationAsArchived,
  unarchiveNotification,
  getAllNotifications,
  deleteNotification,
  markActionCompleted,
  getNotificationById,
  getChamaNotificationStatistics,
  getNotificationPreferences,
  updateDefaultChannelPreferences,
  updateCategoryPreferences,
  updateQuietHours,
  updateDoNotDisturb,
  updateMobileSettings,
  updateEmailSettings,
  updateSMSSettings,
  resetPreferencesToDefaults,
  enablePushNotifications,
  disablePushNotifications,
  registerDevice,
  unregisterDevice,
  getConfirmationTemplate,
  getToastTemplate,
  initializeNotificationSystem,
  sendToastNotification,
  validateConfirmationDialog
} from '../../controllers/notification.controller.js';

import {
  protect
} from '../../middleware/auth.middleware.js';

import {
  requireChamaMember
} from '../../middleware/chama.middleware.js';

// ========================================
// ROUTER
// ========================================

const router = express.Router();

// ========================================
// NOTIFICATION CENTER ENDPOINTS
// ========================================

/**
 * GET /api/v1/notifications/unread
 * Get unread notifications for current user
 */
router.get('/unread', protect, getUnreadNotifications);

/**
 * GET /api/v1/notifications/all
 * Every notification for this member — read and unread, minus archived.
 * Registered before /:notificationId so "all" isn't parsed as an id.
 */
router.get('/all', protect, getAllNotifications);

/**
 * GET /api/v1/notifications/action-required
 * Get action-required notifications
 */
router.get('/action-required', protect, getActionRequiredNotifications);

/**
 * GET /api/v1/notifications/high-priority
 * Get high-priority notifications
 */
router.get('/high-priority', protect, getHighPriorityNotifications);

/**
 * GET /api/v1/notifications/category/:category
 * Get notifications by category
 */
router.get('/category/:category', protect, getNotificationsByCategory);

/**
 * GET /api/v1/notifications/counts
 * Get notification counts by state
 */
router.get('/counts', protect, getNotificationCounts);

/**
 * POST /api/v1/notifications/toast
 * Send toast notification
 */
router.post('/toast', protect, sendToastNotification);

/**
 * POST /api/v1/notifications/confirmation/:templateType/validate
 * Validate confirmation dialog
 */
router.post('/confirmation/:templateType/validate', protect, validateConfirmationDialog);

/**
 * PATCH /api/v1/notifications/read-by-route
 * Clear the badge for a page the user just opened
 */
router.patch('/read-by-route', protect, markNotificationsReadByRoute);

/**
 * PATCH /api/v1/notifications/:notificationId/read
 * Mark notification as read
 */
router.patch('/:notificationId/read', protect, markNotificationAsRead);

/**
 * PATCH /api/v1/notifications/:notificationId/archive
 * Mark notification as archived
 */
router.patch('/:notificationId/archive', protect, markNotificationAsArchived);

/**
 * PATCH /api/v1/notifications/:notificationId/unarchive
 * Restore an archived notification to the inbox
 */
router.patch('/:notificationId/unarchive', protect, unarchiveNotification);

/**
 * DELETE /api/v1/notifications/:notificationId
 * Permanently remove a notification for this member
 */
router.delete('/:notificationId', protect, deleteNotification);

/**
 * PATCH /api/v1/notifications/:notificationId/action
 * Mark action as completed
 */
router.patch('/:notificationId/action', protect, markActionCompleted);

/**
 * PATCH /api/v1/notifications/read-all
 * Mark all notifications as read
 */
router.patch('/read-all', protect, markAllNotificationsAsRead);

// ========================================
// NOTIFICATION PREFERENCES ENDPOINTS
// ========================================

/**
 * GET /api/v1/notifications/preferences
 * Get notification preferences for current user
 */
router.get('/preferences', protect, getNotificationPreferences);

/**
 * PATCH /api/v1/notifications/preferences/channels
 * Update default channel preferences
 */
router.patch('/preferences/channels', protect, updateDefaultChannelPreferences);

/**
 * PATCH /api/v1/notifications/preferences/category/:category
 * Update category preferences
 */
router.patch('/preferences/category/:category', protect, updateCategoryPreferences);

/**
 * PATCH /api/v1/notifications/preferences/quiet-hours
 * Update quiet hours settings
 */
router.patch('/preferences/quiet-hours', protect, updateQuietHours);

/**
 * PATCH /api/v1/notifications/preferences/do-not-disturb
 * Update do not disturb mode
 */
router.patch('/preferences/do-not-disturb', protect, updateDoNotDisturb);

/**
 * PATCH /api/v1/notifications/preferences/mobile
 * Update mobile settings
 */
router.patch('/preferences/mobile', protect, updateMobileSettings);

/**
 * PATCH /api/v1/notifications/preferences/email
 * Update email settings
 */
router.patch('/preferences/email', protect, updateEmailSettings);

/**
 * PATCH /api/v1/notifications/preferences/sms
 * Update SMS settings
 */
router.patch('/preferences/sms', protect, updateSMSSettings);

/**
 * POST /api/v1/notifications/preferences/reset
 * Reset preferences to defaults
 */
router.post('/preferences/reset', protect, resetPreferencesToDefaults);

/**
 * POST /api/v1/notifications/devices
 * Register an Expo push token (mobile app)
 */
router.post('/devices', protect, registerDevice);

/**
 * DELETE /api/v1/notifications/devices/:token
 * Unregister a push token
 */
router.delete('/devices/:token', protect, unregisterDevice);

/**
 * POST /api/v1/notifications/preferences/push/enable
 * Enable push notifications
 */
router.post('/preferences/push/enable', protect, enablePushNotifications);

/**
 * POST /api/v1/notifications/preferences/push/disable
 * Disable push notifications
 */
router.post('/preferences/push/disable', protect, disablePushNotifications);

/**
 * GET /api/v1/notifications/:notificationId
 * Get notification by ID
 *
 * Deliberately registered after every literal GET route above (especially
 * /preferences) — a dynamic single-segment route matches ANY single
 * segment, so if it came first "GET /preferences" would be parsed as
 * notificationId = "preferences", fail Notification.findOne's ObjectId
 * cast, and 500 instead of reaching getNotificationPreferences.
 */
router.get('/:notificationId', protect, getNotificationById);

// ========================================
// ADMIN ENDPOINTS
// ========================================

/**
 * GET /api/v1/notifications/chamas/:chamaId/statistics
 * Get notification statistics for chama (admin)
 */
router.get('/chamas/:chamaId/statistics', protect, requireChamaMember, getChamaNotificationStatistics);

// ========================================
// TEMPLATE ENDPOINTS
// ========================================

/**
 * GET /api/v1/notifications/templates/confirmation/:templateType
 * Get confirmation dialog template
 */
router.get('/templates/confirmation/:templateType', protect, getConfirmationTemplate);

/**
 * GET /api/v1/notifications/templates/toast/:toastType
 * Get toast template
 */
router.get('/templates/toast/:toastType', protect, getToastTemplate);

// ========================================
// SYSTEM ENDPOINTS
// ========================================

/**
 * POST /api/v1/notifications/initialize
 * Initialize notification event listeners
 */
router.post('/initialize', protect, initializeNotificationSystem);

// ========================================
// EXPORT ROUTER
// ========================================

export default router;