import axios from 'axios';
import { prepareDeliveryPhotoForUpload } from '../lib/prepare-delivery-photo';
import { deleteLocalPhotoFile } from '../lib/delete-local-photo';
import {
  CLOUDINARY_FORM_OVERHEAD_BYTES,
  getLocalPhotoBytes,
} from '../lib/delivery-upload-estimate';

const CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const API_KEY = process.env.EXPO_PUBLIC_CLOUDINARY_API_KEY;
const API_SECRET = process.env.EXPO_PUBLIC_CLOUDINARY_API_SECRET;

export interface CloudinaryUploadOptions {
  timeoutMs?: number;
  skipOptimize?: boolean;
}

export interface CloudinaryUploadResult {
  url: string;
  bytesSent: number;
}

/**
 * Upload an image to Cloudinary using signed upload (resilient).
 * Images are compressed before upload unless already optimized.
 */
export async function uploadToCloudinary(
  uri: string,
  identifier?: string,
  options: CloudinaryUploadOptions = {},
): Promise<CloudinaryUploadResult> {
  if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
    throw new Error('Cloudinary credentials missing in .env');
  }

  const uploadUri = options.skipOptimize ? uri : await prepareDeliveryPhotoForUpload(uri);
  const timeoutMs = options.timeoutMs ?? 90_000;
  const timestamp = Math.round(new Date().getTime() / 1000);
  const folder = 'delivery_proofs';
  const fileName = identifier ? `proof_${identifier}_${timestamp}` : `proof_${timestamp}`;

  let signature = '';
  try {
    const Crypto = require('expo-crypto');
    const signatureString = `folder=${folder}&public_id=${fileName}&timestamp=${timestamp}${API_SECRET}`;
    signature = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA1,
      signatureString,
    );
  } catch (e) {
    console.error('[cloudinary] Signature generation failed. If you are in Expo Go, make sure expo-crypto is ready.', e);
    throw new Error('Crypto module not available for signed upload.');
  }

  const formData = new FormData();
  // @ts-ignore — React Native FormData file shape
  formData.append('file', {
    uri: uploadUri,
    type: 'image/jpeg',
    name: `${fileName}.jpg`,
  });
  formData.append('api_key', API_KEY);
  formData.append('timestamp', timestamp.toString());
  formData.append('signature', signature);
  formData.append('folder', folder);
  formData.append('public_id', fileName);

  try {
    const response = await axios.post(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: timeoutMs,
      },
    );
    const secureUrl = response.data.secure_url as string;
    const bytesSent = getLocalPhotoBytes(uploadUri) + CLOUDINARY_FORM_OVERHEAD_BYTES;

    if (uploadUri !== uri && uploadUri.startsWith('file://')) {
      await deleteLocalPhotoFile(uploadUri);
    }

    return { url: secureUrl, bytesSent };
  } catch (err: unknown) {
    const axiosErr = err as { response?: { data?: unknown } };
    if (axiosErr.response) {
      console.error('[cloudinary] Response error:', axiosErr.response.data);
    }
    throw err;
  }
}

/**
 * Extract public_id from a Cloudinary secure_url.
 */
export function getCloudinaryPublicId(url: string): string {
  try {
    const parts = url.split('/image/upload/');
    if (parts.length < 2) {
      const filename = url.substring(url.lastIndexOf('/') + 1);
      const dotIdx = filename.lastIndexOf('.');
      return dotIdx !== -1 ? filename.substring(0, dotIdx) : filename;
    }
    const path = parts[1];
    const cleanPath = path.replace(/^v\d+\//, '');
    const lastDotIndex = cleanPath.lastIndexOf('.');
    if (lastDotIndex !== -1) {
      return cleanPath.substring(0, lastDotIndex);
    }
    return cleanPath;
  } catch (e) {
    console.error('[cloudinary] Failed to parse public_id from URL:', url, e);
    return '';
  }
}
