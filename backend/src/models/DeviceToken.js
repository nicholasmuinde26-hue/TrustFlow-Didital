import mongoose from 'mongoose';

// ========================================
// DEVICE TOKEN SCHEMA
// ========================================
//
// Expo push tokens registered by mobile clients. One row per
// (user, token) — a user may have several devices. Tokens are
// removed when Expo reports DeviceNotRegistered.
// ========================================

const deviceTokenSchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },

  token: {
    type: String,
    required: true,
    unique: true,
    index: true
  },

  platform: {
    type: String,
    enum: ['ios', 'android', 'web'],
    default: 'android'
  },

  device_name: {
    type: String,
    default: null
  },

  last_seen_at: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

deviceTokenSchema.index({ user_id: 1, token: 1 }, { unique: true });

export default mongoose.models.DeviceToken || mongoose.model('DeviceToken', deviceTokenSchema);
