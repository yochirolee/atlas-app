import { useCallback, useEffect, useState } from 'react';
import {
  formatBytes,
  sumPendingPhotos,
  sumPendingUploadBytes,
  type StopUploadPlan,
} from '../lib/delivery-upload-estimate';
import {
  estimatePendingStopsUpload,
  getSyncProgress,
  subscribeSyncComplete,
  subscribeSyncProgress,
  type SyncProgressEvent,
} from '../services/delivery-sync';

export interface DeliverySyncProgressState {
  progress: SyncProgressEvent | null;
  plans: StopUploadPlan[];
  totalPendingBytes: number;
  totalPendingPhotos: number;
  statusLine: string | null;
  photosLine: string | null;
  refreshPlans: () => Promise<void>;
}

export function useDeliverySyncProgress(): DeliverySyncProgressState {
  const [progress, setProgress] = useState<SyncProgressEvent | null>(getSyncProgress());
  const [plans, setPlans] = useState<StopUploadPlan[]>([]);

  const refreshPlans = useCallback(async () => {
    const next = await estimatePendingStopsUpload();
    setPlans(next);
  }, []);

  useEffect(() => {
    void refreshPlans();
    const unsubProgress = subscribeSyncProgress(setProgress);
    const unsubComplete = subscribeSyncComplete(() => {
      void refreshPlans();
    });
    return () => {
      unsubProgress();
      unsubComplete();
    };
  }, [refreshPlans]);

  const totalPendingBytes = sumPendingUploadBytes(plans);
  const totalPendingPhotos = sumPendingPhotos(plans);
  const statusPendingCount = plans.filter((plan) => plan.status.pending).length;

  let statusLine: string | null = null;
  let photosLine: string | null = null;

  if (progress?.phase === 'status') {
    statusLine = 'Enviando estado al servidor…';
  } else if (statusPendingCount > 0) {
    statusLine = `${statusPendingCount} entrega(s) · estado pendiente`;
  } else if (plans.some((plan) => plan.statusComplete)) {
    statusLine = 'Estado sincronizado';
  }

  if (progress?.phase === 'photo' && progress.photoCount && progress.photoCount > 0) {
    const index = (progress.photoIndex ?? 0) + 1;
    photosLine = `Subiendo foto ${index}/${progress.photoCount} · ${formatBytes(progress.photoBytesTotal - progress.photoBytesSent)} restantes`;
  } else if (progress?.phase === 'metadata') {
    photosLine = 'Registrando foto en servidor…';
  } else if (totalPendingPhotos > 0) {
    photosLine = `${totalPendingPhotos} foto(s) · ${formatBytes(totalPendingBytes)} restantes`;
  }

  if (!statusLine && !photosLine) {
    return {
      progress,
      plans,
      totalPendingBytes,
      totalPendingPhotos,
      statusLine: null,
      photosLine: null,
      refreshPlans,
    };
  }

  return {
    progress,
    plans,
    totalPendingBytes,
    totalPendingPhotos,
    statusLine,
    photosLine,
    refreshPlans,
  };
}
