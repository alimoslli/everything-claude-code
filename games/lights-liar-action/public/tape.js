/**
 * The replay. One watching phone films each scene: one clip of everybody and
 * one per close-up, so an argument can jump straight to a face. Clips live in
 * this page's memory only. Nothing is uploaded, and closing the page wipes them.
 */
let stream = null;
let rec = null;
export const clips = [];
const MAX_CLIPS = 14;

const TYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const type = () => TYPES.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';

export const canFilm = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
export const isFilming = () => !!stream && stream.getVideoTracks().some((t) => t.readyState === 'live');

/** Picture only: it is a silent film, and nobody has to allow the microphone. */
export async function open() {
  if (isFilming()) return true;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 } },
  });
  return true;
}
export function close() {
  stop();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}
export function attach(video) {
  if (stream && video.srcObject !== stream) {
    video.srcObject = stream;
    video.play().catch(() => {});
  }
}

/** Finish the current clip, if any. */
export function stop() {
  if (rec && rec.state !== 'inactive') rec.stop();
  rec = null;
}
/** Start a clip for `face` (null for everybody) in the reel for this scene. */
export function roll(id, face, onReady) {
  stop();
  if (!isFilming()) return;
  let reel = clips.find((c) => c.id === id);
  if (!reel) {
    reel = { id, all: null, faces: {}, title: '', cast: [] };
    clips.push(reel);
    while (clips.length > MAX_CLIPS) wipe(clips.shift());
  }
  const parts = [];
  const mime = type();
  let r;
  try {
    r = new MediaRecorder(stream, { ...(mime && { mimeType: mime }), videoBitsPerSecond: 1_800_000 });
  } catch { return; }
  r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  r.onstop = () => {
    if (!parts.length) return;
    const blob = new Blob(parts, { type: (r.mimeType || mime || 'video/mp4').split(';')[0] });
    const clip = { blob, url: URL.createObjectURL(blob) };
    if (face === null) reel.all = clip;
    else reel.faces[face] = clip;
    onReady();
  };
  r.start();
  rec = r;
}
function wipe(reel) {
  for (const c of [reel.all, ...Object.values(reel.faces)]) if (c) URL.revokeObjectURL(c.url);
}
export const reelFor = (id) => clips.find((c) => c.id === id && (c.all || Object.keys(c.faces).length));

/** Save or send a clip with whatever the phone offers. */
export async function share(clip, name) {
  const ext = clip.blob.type.includes('mp4') ? 'mp4' : 'webm';
  const file = new File([clip.blob], `${name}.${ext}`, { type: clip.blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch { /* closed the share sheet */ }
    return;
  }
  const a = document.createElement('a');
  a.href = clip.url;
  a.download = file.name;
  a.click();
}
