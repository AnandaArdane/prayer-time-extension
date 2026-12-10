import {
	S3Client,
	HeadBucketCommand,
	CreateBucketCommand,
	PutObjectCommand,
	GetObjectCommand,
	DeleteObjectCommand
} from '@aws-sdk/client-s3';
import { env } from '$env/dynamic/private';

const s3Client = new S3Client({
	endpoint: env.CLOUD_AWS_S3_ENDPOINT || 'http://localhost:9000',
	region: env.CLOUD_AWS_REGION || 'us-east-1',
	credentials: {
		accessKeyId: env.CLOUD_AWS_ACCESSKEY || 'minioadmin',
		secretAccessKey: env.CLOUD_AWS_SECRETKEY || 'minioadmin'
	},
	forcePathStyle: env.CLOUD_AWS_PATH_STYLE_ACCESS !== 'false'
});

export const BUCKET_CONTENT = env.CLOUD_AWS_S3_BUCKET_CONTENT || 'prayer-time-content';
export const BUCKET_STUDY_SESSION = env.CLOUD_AWS_S3_BUCKET_STUDY_SESSION || 'prayer-time-study-session';

export async function initBuckets(): Promise<void> {
	for (const bucket of [BUCKET_CONTENT, BUCKET_STUDY_SESSION]) {
		try {
			await s3Client.send(new HeadBucketCommand({ Bucket: bucket }));
			console.log(`Bucket already exists: ${bucket}`);
		} catch (error: any) {
			console.log(`Bucket ${bucket} not found, creating...`);
			try {
				await s3Client.send(new CreateBucketCommand({ Bucket: bucket }));
				console.log(`Bucket created: ${bucket}`);
			} catch (err: any) {
				// R2 and some S3-compatible services may throw this even when headBucket fails
				if (err.name === 'BucketAlreadyExists' || err.name === 'BucketAlreadyOwnedByYou') {
					console.log(`Bucket already exists: ${bucket}`);
				} else {
					console.error(`Failed to create bucket ${bucket}:`, err);
				}
			}
		}
	}
}

export async function storeFile(
	bucket: string,
	key: string,
	body: Buffer | Uint8Array,
	filename: string,
	contentType: string
): Promise<void> {
	const putCmd = new PutObjectCommand({
		Bucket: bucket,
		Key: key,
		Body: body,
		ContentType: contentType,
		Metadata: {
			filename: filename
		}
	});

	try {
		await s3Client.send(putCmd);
	} catch (err: any) {
		// If bucket doesn't exist, try creating it automatically
		if (err.name === 'NoSuchBucket' || err.$metadata?.httpStatusCode === 404) {
			console.log(`Bucket ${bucket} does not exist, attempting to create it...`);
			try {
				await s3Client.send(new CreateBucketCommand({ Bucket: bucket }));
				console.log(`Bucket ${bucket} created successfully. Retrying upload...`);
				await s3Client.send(putCmd);
				return;
			} catch (createErr: any) {
				console.error(`Failed to auto-create bucket ${bucket}:`, createErr);
				throw err; // rethrow original NoSuchBucket error
			}
		}
		throw err;
	}
}

export async function deleteFile(bucket: string, key: string): Promise<void> {
	try {
		await s3Client.send(
			new DeleteObjectCommand({
				Bucket: bucket,
				Key: key
			})
		);
	} catch (error) {
		console.error(`Error deleting object ${key} in bucket ${bucket}:`, error);
	}
}

export async function getFileStream(bucket: string, key: string) {
	const response = await s3Client.send(
		new GetObjectCommand({
			Bucket: bucket,
			Key: key
		})
	);
	return response.Body; // This is a stream
}

export async function deleteFiles(bucket: string, keys: string[]): Promise<void> {
	await Promise.all(keys.map((key) => deleteFile(bucket, key)));
}

export async function getFileObject(bucket: string, key: string) {
	const response = await s3Client.send(
		new GetObjectCommand({
			Bucket: bucket,
			Key: key
		})
	);
	return { body: response.Body, contentType: response.ContentType };
}
