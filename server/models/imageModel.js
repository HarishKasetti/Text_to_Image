import mongoose from 'mongoose';
const schema=new mongoose.Schema({user:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},prompt:{type:String,required:true,maxlength:1000},s3Key:{type:String,required:true,unique:true},generation:{type:mongoose.Schema.Types.ObjectId,ref:'Generation',index:true},imageUrl:{type:String,required:true}},{timestamps:true});
schema.index({user:1,createdAt:-1});
export default mongoose.models.Image||mongoose.model('Image',schema);
