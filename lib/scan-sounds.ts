import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";

let ready = false;
let successPlayer: AudioPlayer | null = null;
let errorPlayer: AudioPlayer | null = null;
let initPromise: Promise<void> | null = null;

async function ensureReady(): Promise<void> {
   if (ready) return;
   if (initPromise) return initPromise;

   initPromise = (async () => {
      await setAudioModeAsync({
         playsInSilentMode: true,
         allowsRecording: false,
         interruptionMode: "mixWithOthers",
      });

      successPlayer = createAudioPlayer(require("../assets/sounds/scan-success.wav"));
      errorPlayer = createAudioPlayer(require("../assets/sounds/scan-error.wav"));
      successPlayer.volume = 1;
      errorPlayer.volume = 1;
      ready = true;
   })().catch((err) => {
      initPromise = null;
      console.warn("[scan-sounds] init failed:", err);
   });

   return initPromise;
}

async function replay(player: AudioPlayer | null): Promise<void> {
   if (!player) return;
   try {
      await player.seekTo(0);
      player.play();
   } catch (err) {
      console.warn("[scan-sounds] play failed:", err);
   }
}

export async function preloadScanSounds(): Promise<void> {
   await ensureReady();
}

export async function playScanSuccess(): Promise<void> {
   await ensureReady();
   await replay(successPlayer);
}

export async function playScanError(): Promise<void> {
   await ensureReady();
   await replay(errorPlayer);
}
