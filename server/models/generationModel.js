import mongoose from 'mongoose';

const generationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  prompt: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ['reserved', 'completed', 'refunded'], default: 'reserved', index: true },
  s3Key: { type: String },
  image: { type: mongoose.Schema.Types.ObjectId, ref: 'Image' },
  failureReason: { type: String }
}, { timestamps: true });

generationSchema.index({ status: 1, createdAt: 1 });
export default mongoose.models.Generation || mongoose.model('Generation', generationSchema);
