import mongoose from 'mongoose';

const platformSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'platform' },
  maintenanceMode: { type: Boolean, default: false },
  maintenanceMessage: { type: String, default: '', maxlength: 500 },
  registrationEnabled: { type: Boolean, default: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

export default mongoose.models.PlatformSetting || mongoose.model('PlatformSetting', platformSettingSchema);
