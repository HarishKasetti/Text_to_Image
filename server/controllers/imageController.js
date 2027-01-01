import axios from 'axios';
import mongoose from 'mongoose';
import { PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import userModel from '../models/userModel.js';
import Image from '../models/imageModel.js';
import Generation from '../models/generationModel.js';
import s3, { bucketName } from '../config/s3.js';
import { validatePrompt } from '../utils/validatePrompt.js';

const generateImage = async (req, res) => {
  const validation = validatePrompt(req.body?.prompt);
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: 'Authentication required' });
  if (!validation.valid) return res.status(400).json({ message: 'Invalid prompt', error: validation.error });
  if (!process.env.CLIPDROP_API) return res.status(503).json({ message: 'Image service unavailable' });

  // Debit and durable reservation are committed together. A process crash cannot
  // leave a debit without a ledger entry.
  const session = await mongoose.startSession();
  let generation;
  let creditsRemaining;
  try {
    await session.withTransaction(async () => {
      const user = await userModel.findOneAndUpdate(
        { _id: userId, credits: { $gte: 1 } },
        { $inc: { credits: -1 } },
        { new: true, session }
      );
      if (!user) throw Object.assign(new Error('INSUFFICIENT_CREDITS'), { code: 'INSUFFICIENT_CREDITS' });
      creditsRemaining = user.credits;
      [generation] = await Generation.create([{ user: userId, prompt: validation.prompt, status: 'reserved' }], { session });
    });
  } catch (error) {
    if (error.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ message: 'Insufficient credits' });
    console.error('Could not reserve generation credit:', error.message);
    return res.status(500).json({ message: 'Unable to reserve generation credit' });
  } finally {
    await session.endSession();
  }

  const key = `users/${userId}/images/${generation._id}.png`;
  try {
    await Generation.updateOne({ _id: generation._id, status: 'reserved' }, { $set: { s3Key: key } });
    const response = await axios.post(
      'https://clipdrop-api.co/text-to-image/v1',
      { prompt: validation.prompt },
      {
        headers: { 'x-api-key': process.env.CLIPDROP_API, 'Content-Type': 'application/json' },
        responseType: 'arraybuffer',
        timeout: 60_000,
        maxContentLength: 15 * 1024 * 1024,
        maxBodyLength: 15 * 1024 * 1024
      }
    );
    const body = Buffer.from(response.data);
    if (!body.length) throw new Error('Empty provider response');

    await s3.send(new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: body,
      ContentType: 'image/png',
      ServerSideEncryption: 'AES256',
      Metadata: { owner: String(userId), generation: String(generation._id) }
    }));

    const imageUrl = process.env.S3_PUBLIC_BASE_URL
      ? `${process.env.S3_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}`
      : await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucketName, Key: key }), { expiresIn: 3600 });

    const image = await Image.create({
      user: userId,
      prompt: validation.prompt,
      s3Key: key,
      imageUrl: process.env.S3_PUBLIC_BASE_URL ? imageUrl : '',
      generation: generation._id
    });
    await Generation.updateOne(
      { _id: generation._id, status: 'reserved' },
      { $set: { status: 'completed', image: image._id } }
    );
    return res.json({ message: 'Image generated successfully', resultImage: imageUrl, image, creditsRemaining });
  } catch (error) {
    // Refund only if this request still owns the reservation. The reconciliation
    // worker uses the same status transition, making refunds idempotent.
    const refundSession = await mongoose.startSession();
    let keepUploadedImage = false;
    try {
      await refundSession.withTransaction(async () => {
        const existingImage = await Image.findOne({ generation: generation._id }).session(refundSession);
        if (existingImage) {
          keepUploadedImage = true;
          await Generation.updateOne(
            { _id: generation._id, status: 'reserved' },
            { $set: { status: 'completed', image: existingImage._id } },
            { session: refundSession }
          );
          return;
        }
        const refunded = await Generation.findOneAndUpdate(
          { _id: generation._id, status: 'reserved' },
          { $set: { status: 'refunded', failureReason: String(error.message).slice(0, 300) } },
          { new: true, session: refundSession }
        );
        if (refunded) await userModel.updateOne({ _id: userId }, { $inc: { credits: 1 } }, { session: refundSession });
      });
    } catch (refundError) {
      console.error('Generation refund failed; reconciliation will retry:', generation._id, refundError.message);
    } finally {
      await refundSession.endSession();
    }
    if (!keepUploadedImage) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
      } catch (cleanupError) {
        console.error('S3 cleanup failed:', cleanupError.message);
      }
    }
    console.error('Image generation failed:', error.message);
    return res.status(error.code === 'ECONNABORTED' ? 504 : 502).json({
      message: 'Image generation failed; credit refund was attempted'
    });
  }
};

const getImageHistory = async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const [images, total] = await Promise.all([
    Image.find({ user: req.user._id }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Image.countDocuments({ user: req.user._id })
  ]);
  const withUrls = await Promise.all(images.map(async image => ({
    ...image,
    imageUrl: process.env.S3_PUBLIC_BASE_URL
      ? `${process.env.S3_PUBLIC_BASE_URL.replace(/\/$/, '')}/${image.s3Key}`
      : await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucketName, Key: image.s3Key }), { expiresIn: 3600 })
  })));
  return res.json({ success: true, images: withUrls, page, limit, total, pages: Math.ceil(total / limit) });
};

export { generateImage, getImageHistory };
