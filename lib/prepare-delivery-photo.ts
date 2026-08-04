import * as ImageManipulator from 'expo-image-manipulator';

/** Max width tuned for proof readability on 2G/3G uploads (~150–350 KB typical). */
const MAX_WIDTH = 1024;
const JPEG_QUALITY = 0.5;

export interface PrepareDeliveryPhotoOptions {
  maxWidth?: number;
  quality?: number;
}

/** Resize and compress delivery proof photos before local storage / upload. */
export async function prepareDeliveryPhoto(
  uri: string,
  options: PrepareDeliveryPhotoOptions = {},
): Promise<string> {
  const maxWidth = options.maxWidth ?? MAX_WIDTH;
  const quality = options.quality ?? JPEG_QUALITY;

  const result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: maxWidth } }],
    { compress: quality, format: ImageManipulator.SaveFormat.JPEG },
  );
  return result.uri;
}

/** Extra pass before upload on slow networks (smaller payload, same aspect ratio). */
export async function prepareDeliveryPhotoForUpload(uri: string): Promise<string> {
  return prepareDeliveryPhoto(uri, { maxWidth: 960, quality: 0.48 });
}
