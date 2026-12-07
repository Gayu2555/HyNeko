// Object storage (S3 / MinIO) via env untuk st-core.
// Env: AWS_ENDPOINT, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY,
//      AWS_DEFAULT_REGION, AWS_BUCKET, AWS_USE_PATH_STYLE_ENDPOINT
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

/** @type {S3Client | null} */
let client = null;
let bucket = '';
let ready = false;

/**
 * Inisialisasi object storage. No-op bila env kosong.
 * @returns {Promise<boolean>}
 */
export async function initObjectStore() {
    const endpoint = process.env.AWS_ENDPOINT || process.env.S3_ENDPOINT || process.env.MINIO_ENDPOINT;
    if (!endpoint) return false;

    try {
        client = new S3Client({
            endpoint,
            region: process.env.AWS_DEFAULT_REGION || 'us-east-1',
            forcePathStyle: String(process.env.AWS_USE_PATH_STYLE_ENDPOINT || 'true').toLowerCase() === 'true',
            credentials: {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
            },
        });
        bucket = process.env.AWS_BUCKET || 'yume-chat';
        ready = true;
        console.log(`[objstore] MinIO/S3 ready: ${endpoint}/${bucket}`);
        return true;
    } catch (error) {
        console.error('[objstore] init gagal:', error.message);
        ready = false;
        return false;
    }
}

/**
 * @returns {boolean} True bila siap.
 */
export function isObjectStoreReady() {
    return ready;
}

/**
 * Simpan objek.
 * @param {string} key
 * @param {Buffer} body
 * @param {string} [contentType]
 * @returns {Promise<void>}
 */
export async function putObject(key, body, contentType = 'application/octet-stream') {
    if (!ready) return;
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}

/**
 * Ambil objek.
 * @param {string} key
 * @returns {Promise<Buffer|null>}
 */
export async function getObject(key) {
    if (!ready) return null;
    try {
        const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        const chunks = [];
        for await (const c of res.Body) chunks.push(c);
        return Buffer.concat(chunks);
    } catch (error) {
        if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) return null;
        throw error;
    }
}

/**
 * Hapus objek.
 * @param {string} key
 * @returns {Promise<void>}
 */
export async function deleteObject(key) {
    if (!ready) return;
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}