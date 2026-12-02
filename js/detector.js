/* Détecteur de pose : dans un Web Worker si possible (l'affichage reste fluide),
   sinon sur le fil principal. Même interface dans les deux cas. */
const MP_Q = new URLSearchParams(location.search).get('mp');
export const MP_VERSION = /^[\d.]+(-rc\.\d+)?$/.test(MP_Q || '') ? MP_Q : '0.10.21';
export const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
export const modelUrl = k => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${k}/float16/latest/pose_landmarker_${k}.task`;

const isSafari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

export class Detector {
  constructor() { this.kind = ''; this.delegate = ''; this.where = ''; this.numPoses = 1; this.busy = false; this.worker = null; this.main = null; this.ms = 0; }

  /* where: 'auto' | 'worker' | 'main' */
  async init(kind, numPoses, where = 'auto') {
    this.kind = kind; this.numPoses = numPoses;
    const wantWorker = where === 'worker' || (where === 'auto' && !isSafari && 'OffscreenCanvas' in self && 'createImageBitmap' in self);
    if (wantWorker) {
      try { await this._initWorker(); this.where = 'worker'; return this; }
      catch (e) { console.warn('Worker indisponible, repli sur le fil principal', e); this._killWorker(); }
    }
    await this._initMain(); this.where = 'main'; return this;
  }

  _initWorker() {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        this.worker = new Worker(new URL('../pose-worker.js', import.meta.url));
        this.worker.onmessage = e => this._onMsg(e.data);
        this.worker.onerror = e => { this._pendingInit?.reject(e); };
      }
      const to = setTimeout(() => reject(new Error('timeout worker')), 45000);
      this._pendingInit = { resolve: d => { clearTimeout(to); this.delegate = d; resolve(); }, reject: e => { clearTimeout(to); reject(e); } };
      this.worker.postMessage({ type: 'init', cdn: CDN, modelUrl: modelUrl(this.kind), numPoses: this.numPoses, delegates: ['GPU', 'CPU'] });
    });
  }
  _killWorker() { try { this.worker?.terminate(); } catch {} this.worker = null; }
  _onMsg(m) {
    if (m.type === 'ready') { this._pendingInit?.resolve(m.delegate); this._pendingInit = null; }
    else if (m.type === 'error') { this._pendingInit?.reject(new Error(m.msg)); this._pendingInit = null; }
    else if (m.type === 'result') { this.busy = false; this.ms = m.ms; this._cb?.({ landmarks: m.lm, worldLandmarks: m.wl }); }
  }

  async _initMain() {
    const { PoseLandmarker, FilesetResolver } = await import(`${CDN}/vision_bundle.mjs`);
    this.fs ??= await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    try { this.main?.close(); } catch {}
    this.main = null;
    for (const d of ['GPU', 'CPU']) {
      try {
        this.main = await PoseLandmarker.createFromOptions(this.fs, {
          baseOptions: { modelAssetPath: modelUrl(this.kind), delegate: d }, runningMode: 'VIDEO', numPoses: this.numPoses,
          minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });
        this.delegate = d; break;
      } catch (e) { if (d === 'CPU') throw e; }
    }
  }

  setNumPoses(n) {
    this.numPoses = n;
    if (this.where === 'worker') this.worker.postMessage({ type: 'opts', numPoses: n });
    else try { this.main?.setOptions({ numPoses: n }); } catch {}
  }

  /* Envoie une image ; le résultat arrive dans onResult. Ignore l'image si une détection est en cours. */
  async push(video, ts, onResult) {
    if (this.busy) return false;
    this.busy = true; this._cb = onResult;
    if (this.where === 'worker') {
      try {
        const w = video.videoWidth || video.width, h = video.videoHeight || video.height, s = Math.min(1, 512 / Math.max(w, h));
        const bmp = await createImageBitmap(video, { resizeWidth: Math.round(w * s), resizeHeight: Math.round(h * s), resizeQuality: 'low' });
        this.worker.postMessage({ type: 'frame', bitmap: bmp, ts }, [bmp]);
      } catch (e) { this.busy = false; }
    } else {
      const t0 = performance.now(); let r = null;
      try { r = this.main.detectForVideo(video, ts); } catch (e) {}
      this.ms = performance.now() - t0; this.busy = false;
      onResult(r || { landmarks: [], worldLandmarks: [] });
    }
    return true;
  }
}
