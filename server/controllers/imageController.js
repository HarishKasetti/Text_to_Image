import axios from 'axios';
import crypto from 'crypto';
import {PutObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import userModel from '../models/userModel.js';
import Image from '../models/imageModel.js';
import s3,{bucketName} from '../config/s3.js';
import {validatePrompt} from '../utils/validatePrompt.js';

const generateImage=async(req,res)=>{
 const v=validatePrompt(req.body?.prompt),userId=req.user?._id;
 if(!userId)return res.status(401).json({message:'Authentication required'});
 if(!v.valid)return res.status(400).json({message:'Invalid prompt',error:v.error});
 if(!process.env.CLIPDROP_API)return res.status(503).json({message:'Image service unavailable'});
 const user=await userModel.findOneAndUpdate({_id:userId,credits:{$gte:1}},{$inc:{credits:-1}},{new:true});
 if(!user)return res.status(402).json({message:'Insufficient credits'});
 let key;
 try{
  const response=await axios.post('https://clipdrop-api.co/text-to-image/v1',{prompt:v.prompt},{headers:{'x-api-key':process.env.CLIPDROP_API,'Content-Type':'application/json'},responseType:'arraybuffer',timeout:60000,maxContentLength:15*1024*1024,maxBodyLength:15*1024*1024});
  const body=Buffer.from(response.data);if(!body.length)throw new Error('Empty provider response');
  const id=crypto.randomUUID();key=`users/${userId}/images/${id}.png`;
  await s3.send(new PutObjectCommand({Bucket:bucketName,Key:key,Body:body,ContentType:'image/png',ServerSideEncryption:'AES256',Metadata:{owner:String(userId)}}));
  const imageUrl=process.env.S3_PUBLIC_BASE_URL?`${process.env.S3_PUBLIC_BASE_URL.replace(/\/$/,'')}/${key}`:`https://${bucketName}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
  const image=await Image.create({_id:id,user:userId,prompt:v.prompt,s3Key:key,imageUrl});
  return res.json({message:'Image generated successfully',resultImage:imageUrl,image,creditsRemaining:user.credits});
 }catch(error){
  if(key)try{await s3.send(new DeleteObjectCommand({Bucket:bucketName,Key:key}));}catch(e){console.error('S3 cleanup failed',e.message);}
  try{await userModel.updateOne({_id:userId},{$inc:{credits:1}});}catch(e){console.error('CRITICAL credit refund failed',String(userId),e.message);}
  console.error('Image generation failed',error.message);
  return res.status(error.code==='ECONNABORTED'?504:502).json({message:'Image generation failed; credit refund was attempted'});
 }
};
const getImageHistory=async(req,res)=>{
 const page=Math.max(1,parseInt(req.query.page,10)||1),limit=Math.min(50,Math.max(1,parseInt(req.query.limit,10)||20));
 const [images,total]=await Promise.all([Image.find({user:req.user._id}).sort({createdAt:-1}).skip((page-1)*limit).limit(limit).lean(),Image.countDocuments({user:req.user._id})]);
 return res.json({success:true,images,page,limit,total,pages:Math.ceil(total/limit)});
};
export {generateImage,getImageHistory};
