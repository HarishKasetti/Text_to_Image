import mongoose from 'mongoose';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import Generation from '../models/generationModel.js';
import Image from '../models/imageModel.js';
import userModel from '../models/userModel.js';
import s3, { bucketName } from '../config/s3.js';

// Reservations older than this are considered abandoned. Clipdrop requests time out after 60s.
const STALE_AFTER_MS = 15 * 60 * 1000;

export const reconcileStaleGenerations = async () => {
  const cutoff = new Date(Date.now() - STALE_AFTER_MS);
  const stale = await Generation.find({ status: 'reserved', createdAt: { $lt: cutoff } }).limit(100).lean();

  for (const item of stale) {
    const session = await mongoose.startSession();
    let shouldDeleteObject = false;
    try {
      await session.withTransaction(async () => {
        const generation = await Generation.findOne({ _id: item._id, status: 'reserved' }).session(session);
        if (!generation) return;
        const existingImage = await Image.findOne({ generation: generation._id }).session(session);
        if (existingImage) {
          generation.status = 'completed';
          generation.image = existingImage._id;
          await generation.save({ session });
          return;
        }
        generation.status = 'refunded';
        generation.failureReason = 'Reservation expired and was reconciled';
        await generation.save({ session });
        await userModel.updateOne({ _id: generation.user }, { $inc: { credits: 1 } }, { session });
        shouldDeleteObject = Boolean(generation.s3Key);
      });
      if (shouldDeleteObject && item.s3Key) {
        await s3.send(new DeleteObjectCommand({ Bucket: bucketName, Key: item.s3Key }));
      }
    } catch (error) {
      console.error('Generation reconciliation failed:', String(item._id), error.message);
    } finally {
      await session.endSession();
    }
  }
};

export const startGenerationReconciliation = () => {
  const run = () => reconcileStaleGenerations().catch(error => console.error('Generation reconciliation error:', error.message));
  run();
  const timer = setInterval(run, 60_000);
  timer.unref?.();
  return timer;
};
