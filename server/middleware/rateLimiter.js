import {rateLimit} from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import Redis from 'ioredis';
let redis;
const client=()=>{if(!process.env.REDIS_URL){if(process.env.NODE_ENV==='production')throw new Error('REDIS_URL is required in production');return null;}return redis||(redis=new Redis(process.env.REDIS_URL,{maxRetriesPerRequest:1,lazyConnect:true}));};
const make=(prefix,limit)=>{const r=client();return rateLimit({windowMs:60000,limit,standardHeaders:'draft-8',legacyHeaders:false,message:{success:false,message:'Too many requests. Please retry shortly.'},keyGenerator:req=>req.user?._id?.toString()||req.ip,...(r?{store:new RedisStore({sendCommand:(...args)=>r.call(...args),prefix:`picturize:${prefix}:`})}:{})});};
export const imageRateLimiter=make('image',8);
export const paymentRateLimiter=make('payment',10);
