import { File } from 'expo-file-system';

/** Delete a local proof photo file to free device storage. Safe no-op for remote URLs. */
export async function deleteLocalPhotoFile(uri: string | null | undefined): Promise<void> {
  if (!uri?.startsWith('file://')) return;

  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch (err) {
    console.warn('[delete-local-photo] Failed to delete:', uri, err);
  }
}

export async function deleteLocalPhotoFiles(uris: Array<string | null | undefined>): Promise<void> {
  for (const uri of uris) {
    await deleteLocalPhotoFile(uri);
  }
}
