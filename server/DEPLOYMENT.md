# Production infrastructure setup

## Amazon S3 image storage

Create a private S3 bucket in the same region configured by `AWS_REGION` (example: `ap-south-1`). Keep Block Public Access enabled and enable default server-side encryption. The application stores image objects under `users/<userId>/images/<generationId>.png`; MongoDB stores the prompt, owner, object key, and generation metadata.

Grant the backend IAM role (preferred) or IAM user only the permissions it needs on this bucket:

- `s3:PutObject`
- `s3:GetObject`
- `s3:DeleteObject`

Set `AWS_REGION` and `S3_BUCKET_NAME`. In AWS-hosted environments, attach the permissions to the compute role and omit static access-key variables. For local development, set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. If using CloudFront with Origin Access Control, set `S3_PUBLIC_BASE_URL` to the CloudFront distribution origin. Otherwise the API returns short-lived (one-hour) presigned S3 URLs; do not make the bucket public.

## Image history

Authenticated clients call `GET /api/image/history?page=1&limit=20`. The endpoint scopes every query to the authenticated user and caps page size at 50. The History page is available at `/history`. Private S3 URLs are regenerated on each history request and expire after one hour.

## Distributed rate limiting

Set `REDIS_URL` to a shared Redis/Valkey endpoint. Image generation is limited to 8 requests per authenticated user per 60-second window; payment endpoints are limited to 10 per authenticated user per window. The Redis store shares counters across backend instances. Production startup/configuration must provide Redis; local development can use the in-memory fallback. Protect Redis with TLS, authentication, and network restrictions.

## Razorpay webhook

1. In the Razorpay Dashboard, create a webhook pointing to `https://<api-domain>/api/payment/webhook`.
2. Subscribe to the `payment.captured` event.
3. Copy the webhook secret into `RAZORPAY_WEBHOOK_SECRET`. This is separate from `RAZORPAY_KEY_SECRET`.
4. Keep the endpoint publicly reachable over HTTPS. Do not put JWT authentication in front of it; Razorpay authenticates requests with the HMAC signature over the raw request body.
5. The backend verifies `x-razorpay-signature` using the raw body, validates the captured payment against the stored order amount/currency, and credits the account inside a MongoDB transaction. The payment status transition makes retries idempotent. The frontend signature-verification endpoint remains as an additional confirmation path.

## Crash-safe generation credit reservation

Credit debit and a `Generation(status=reserved)` ledger record are committed in one MongoDB transaction. A successful generation links its image record and marks the ledger completed. Failures transition the reservation to refunded and return the credit. A reconciliation worker runs once per minute and refunds reservations older than 15 minutes; if an image record exists, it marks the reservation completed instead. The worker also removes a stale uploaded object when no image record exists.

MongoDB must support transactions (Atlas or a replica set). The reconciliation window is intentionally longer than the 60-second Clipdrop timeout. Monitor reconciliation errors and the number/age of reserved generations.

## Required environment

See `.env.example`. Never commit real credentials. Configure the Razorpay webhook secret, Redis endpoint, S3 bucket, MongoDB replica-set URI, JWT secret, and Clipdrop API key in the deployment platform's secret manager.
