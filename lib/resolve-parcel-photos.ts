import { dedupePhotoUrls } from './photo-dedupe';
import { getEventPhotoUrls, type TrackingEventLike } from './tracking-events';

interface ParcelPhotoSource {
  photos?: string[];
  events?: TrackingEventLike[];
}

/** Merge local proof photos with API parcel + event photos (cross-device safe). */
export function resolveParcelPhotos(localPhotos: string[], parcel: ParcelPhotoSource): string[] {
  const fromParcel = parcel.photos ?? [];
  const fromEvents = (parcel.events ?? []).flatMap((event) => getEventPhotoUrls(event));
  return dedupePhotoUrls([...localPhotos, ...fromParcel, ...fromEvents]);
}
