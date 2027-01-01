import axios from 'axios';
import userModel from '../models/userModel.js';

const MAX_PROMPT_LENGTH = 1000;
const CLIPDROP_TIMEOUT_MS = 60_000;

const generateImage = async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const userId = req.user?._id;

    if (!userId) {
        return res.status(401).json({
            message: 'Authentication required',
            error: 'A valid authenticated user is required'
        });
    }

    if (!prompt) {
        return res.status(400).json({
            message: 'Prompt is required',
            error: 'Please provide a prompt for image generation'
        });
    }

    if (prompt.length > MAX_PROMPT_LENGTH) {
        return res.status(400).json({
            message: 'Prompt is too long',
            error: `Prompt must not exceed ${MAX_PROMPT_LENGTH} characters`
        });
    }

    const clipdropApiKey = process.env.CLIPDROP_API;
    if (!clipdropApiKey) {
        console.error('CLIPDROP_API environment variable is not set');
        return res.status(503).json({
            message: 'Image generation service is temporarily unavailable'
        });
    }

    // Atomically reserve one credit. The condition prevents concurrent requests
    // from taking the balance below zero.
    const updatedUser = await userModel.findOneAndUpdate(
        { _id: userId, credits: { $gte: 1 } },
        { $inc: { credits: -1 } },
        { new: true }
    ).exec();

    if (!updatedUser) {
        return res.status(402).json({
            message: 'Insufficient credits',
            error: 'You need at least 1 credit to generate an image'
        });
    }

    try {
        const response = await axios.post(
            'https://clipdrop-api.co/text-to-image/v1',
            { prompt },
            {
                headers: {
                    'x-api-key': clipdropApiKey,
                    'Content-Type': 'application/json'
                },
                responseType: 'arraybuffer',
                timeout: CLIPDROP_TIMEOUT_MS,
                maxContentLength: 15 * 1024 * 1024,
                maxBodyLength: 15 * 1024 * 1024
            }
        );

        if (!response.data || response.data.byteLength === 0) {
            throw new Error('Image provider returned an empty response');
        }

        const imageBase64 = Buffer.from(response.data).toString('base64');
        const resultImage = `data:image/png;base64,${imageBase64}`;

        return res.status(200).json({
            message: 'Image generated successfully',
            resultImage,
            creditsRemaining: updatedUser.credits
        });
    } catch (error) {
        // Refund the reserved credit when the provider request fails.
        // This update is atomic and does not overwrite concurrent credit changes.
        try {
            await userModel.updateOne(
                { _id: userId },
                { $inc: { credits: 1 } }
            );
        } catch (refundError) {
            console.error('CRITICAL: Failed to refund reserved image credit', {
                userId: String(userId),
                error: refundError.message
            });
        }

        console.error('Image generation failed:', {
            status: error.response?.status,
            message: error.message
        });

        if (error.response?.status === 400) {
            return res.status(400).json({
                message: 'Invalid image-generation request',
                error: 'The image provider rejected the prompt'
            });
        }

        if (error.response?.status === 401) {
            return res.status(503).json({
                message: 'Image generation service is temporarily unavailable'
            });
        }

        if (error.code === 'ECONNABORTED') {
            return res.status(504).json({
                message: 'Image generation timed out. Your credit has been refunded.'
            });
        }

        return res.status(502).json({
            message: 'Failed to generate image. Your credit has been refunded.'
        });
    }
};

export { generateImage };
