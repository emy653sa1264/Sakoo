/** Client-side checks for a club video (board 07 «بررسی خودکار کیفیت»). Server limits: MP4/WebM/MOV, 100 MB. */

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov';
export const MIN_SECONDS = 15;
export const MAX_SECONDS = 60;
export const MIN_SHORT_SIDE = 720;

export interface VideoInfo {
  duration: number;
  width: number;
  height: number;
}

/** Reads duration and resolution from the file's metadata, or null when the browser can't (e.g. some MOV files). */
export function probeVideo(file: File, timeoutMs = 4000): Promise<VideoInfo | null> {
  if (typeof URL.createObjectURL !== 'function' || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    let settled = false;
    const done = (r: VideoInfo | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      v.removeAttribute('src');
      resolve(r);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    v.onloadedmetadata = () =>
      done(Number.isFinite(v.duration) && v.videoWidth ? { duration: v.duration, width: v.videoWidth, height: v.videoHeight } : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

export type CheckState = 'ok' | 'warn';

/** Quality label from the short side: 1080p, 720p, 480p… */
export const qualityLabel = (info: VideoInfo) => `${Math.min(info.width, info.height)}p`;

export const qualityState = (info: VideoInfo): CheckState => (Math.min(info.width, info.height) >= MIN_SHORT_SIDE ? 'ok' : 'warn');

export const durationState = (info: VideoInfo): CheckState =>
  info.duration >= MIN_SECONDS && info.duration <= MAX_SECONDS ? 'ok' : 'warn';
