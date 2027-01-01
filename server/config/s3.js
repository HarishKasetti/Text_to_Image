import { S3Client } from '@aws-sdk/client-s3';
const required=['AWS_REGION','AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','S3_BUCKET_NAME'];
for (const key of required) if (!process.env[key]) throw new Error(`${key} is required`);
const s3=new S3Client({region:process.env.AWS_REGION,credentials:{accessKeyId:process.env.AWS_ACCESS_KEY_ID,secretAccessKey:process.env.AWS_SECRET_ACCESS_KEY}});
export const bucketName=process.env.S3_BUCKET_NAME;
export default s3;
