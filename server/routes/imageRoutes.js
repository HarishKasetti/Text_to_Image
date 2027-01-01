import express from 'express';
import {generateImage,getImageHistory} from '../controllers/imageController.js';
import {authMiddleware} from '../middleware/auth.js';
import {imageRateLimiter} from '../middleware/rateLimiter.js';
const router=express.Router();
router.use(authMiddleware);
router.post('/generate-image',imageRateLimiter,generateImage);
router.get('/history',getImageHistory);
export default router;
