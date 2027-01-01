import { S3Client } from '@aws-sdk/client-s3';

if (!process.env.AWS_REGION) throw new Error('AWS_REGION is required');
if (!process.env.S3_BUCKET_NAME) throw new Error('S3_BUCKET_NAME is required');

// Prefer the AWS default credential chain (IAM role/task credentials in
// production). Explicit keys remain supported for local development.
const credentials = process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
  ? { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY }
  : undefined;

const s3 = new S3Client({ region: process.env.AWS_REGION, ...(credentials ? { credentials } : {}) });
export const bucketName = process.env.S3_BUCKET_NAME;
export default s3;
