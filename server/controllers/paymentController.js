import crypto from 'crypto';
import Razorpay from 'razorpay';
import mongoose from 'mongoose';
import userModel from '../models/userModel.js';
import Payment from '../models/paymentModel.js';
const plans={starter:{name:'Starter',credits:50,amount:19900},pro:{name:'Pro',credits:150,amount:49900},agency:{name:'Agency',credits:400,amount:99900}};
const getRazorpay=()=>{const {RAZORPAY_KEY_ID,RAZORPAY_KEY_SECRET}=process.env;if(!RAZORPAY_KEY_ID||!RAZORPAY_KEY_SECRET)throw new Error('Razorpay is not configured');return new Razorpay({key_id:RAZORPAY_KEY_ID,key_secret:RAZORPAY_KEY_SECRET});};
const creditCapturedPayment=async({orderId,paymentId,webhookEventId})=>{
 const session=await mongoose.startSession();
 try{await session.withTransaction(async()=>{
  const record=await Payment.findOne({orderId}).session(session);if(!record)throw new Error('Payment order not found');
  if(record.status==='credited'){if(record.paymentId!==paymentId)throw new Error('Order already credited by a different payment');return;}
  const claimed=await Payment.findOneAndUpdate({_id:record._id,status:'created'},{$set:{status:'credited',paymentId,verifiedAt:new Date(),...(webhookEventId?{webhookEventId}:{})}},{new:true,session});
  if(!claimed)return;
  const user=await userModel.findByIdAndUpdate(record.user,{$inc:{credits:record.credits}},{new:true,session});
  if(!user)throw new Error('Payment user not found');
 });}finally{await session.endSession();}
};
const createOrder=async(req,res)=>{
 try{const plan=plans[req.body?.planId];if(!plan)return res.status(400).json({success:false,message:'Invalid plan selected'});
  const order=await getRazorpay().orders.create({amount:plan.amount,currency:'INR',receipt:`pic_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,notes:{userId:String(req.user._id),planId:req.body.planId,credits:String(plan.credits)}});
  await Payment.create({user:req.user._id,orderId:order.id,planId:req.body.planId,amount:plan.amount,currency:'INR',credits:plan.credits,status:'created'});
  return res.status(201).json({success:true,order,key:process.env.RAZORPAY_KEY_ID,plan:{id:req.body.planId,name:plan.name,credits:plan.credits}});
 }catch(e){console.error('Create order failed:',e.message);return res.status(500).json({success:false,message:'Unable to create payment order'});}
};
const verifyPayment=async(req,res)=>{
 const {orderId,paymentId,signature}=req.body||{};if(!orderId||!paymentId||!signature)return res.status(400).json({success:false,message:'Missing payment verification details'});
 try{
  const record=await Payment.findOne({orderId,user:req.user._id});if(!record)return res.status(404).json({success:false,message:'Payment order not found'});
  const expected=crypto.createHmac('sha256',process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  const a=Buffer.from(expected,'hex'),b=/^[a-f0-9]{64}$/i.test(signature)?Buffer.from(signature,'hex'):Buffer.alloc(0);
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return res.status(400).json({success:false,message:'Invalid payment signature'});
  const [order,payment]=await Promise.all([getRazorpay().orders.fetch(orderId),getRazorpay().payments.fetch(paymentId)]);
  if(order.id!==record.orderId||order.amount!==record.amount||order.currency!==record.currency||order.notes?.userId!==String(req.user._id)||payment.order_id!==orderId||payment.amount!==record.amount||payment.currency!==record.currency||payment.status!=='captured')return res.status(400).json({success:false,message:'Payment details do not match or payment is not captured'});
  await creditCapturedPayment({orderId,paymentId});
  const user=await userModel.findById(req.user._id).select('credits');
  return res.json({success:true,message:'Payment verified',credits:user.credits});
 }catch(e){console.error('Payment verification failed:',e.message);return res.status(500).json({success:false,message:'Unable to verify payment. Contact support if payment was deducted.'});}
};
const handleRazorpayWebhook=async(req,res)=>{
 const secret=process.env.RAZORPAY_WEBHOOK_SECRET,signature=req.get('x-razorpay-signature'),eventId=req.get('x-razorpay-event-id');
 if(!secret||!signature||!Buffer.isBuffer(req.rawBody))return res.status(400).json({success:false,message:'Invalid webhook configuration or request'});
 const expected=crypto.createHmac('sha256',secret).update(req.rawBody).digest('hex'),a=Buffer.from(expected,'hex'),b=/^[a-f0-9]{64}$/i.test(signature)?Buffer.from(signature,'hex'):Buffer.alloc(0);
 if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return res.status(400).json({success:false,message:'Invalid webhook signature'});
 try{const event=JSON.parse(req.rawBody.toString('utf8'));
  if(event.event==='payment.captured'){
   const p=event.payload?.payment?.entity;
   if(!p?.order_id||!p?.id||p.status!=='captured')return res.status(400).json({success:false,message:'Invalid captured payment payload'});
   const record=await Payment.findOne({orderId:p.order_id});
   if(!record||record.amount!==p.amount||record.currency!==p.currency)return res.status(400).json({success:false,message:'Payment does not match an order'});
   await creditCapturedPayment({orderId:p.order_id,paymentId:p.id,webhookEventId:eventId});
  }
  return res.status(200).json({success:true,received:true});
 }catch(e){console.error('Webhook processing failed:',e.message);return res.status(500).json({success:false,message:'Webhook processing failed'});}
};
export {createOrder,verifyPayment,handleRazorpayWebhook};
