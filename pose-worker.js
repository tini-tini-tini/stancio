/* Stancio · worker de détection de pose (MediaPipe Pose Landmarker).
   Worker « classique » : le chargeur WebAssembly de MediaPipe utilise importScripts,
   qui n'est pas disponible dans les workers de type module. */
var exports = {};
var module = { exports: exports };
var PL = null, FR = null, landmarker = null, delegate = '';

self.onmessage = async function (ev) {
  var m = ev.data;
  if (m.type === 'init') {
    try {
      if (!PL) {
        importScripts(m.cdn + '/vision_bundle.cjs');
        PL = exports.PoseLandmarker; FR = exports.FilesetResolver;
      }
      var fs = await FR.forVisionTasks(m.cdn + '/wasm');
      if (landmarker) { try { landmarker.close(); } catch (e) {} landmarker = null; }
      var last = null;
      for (var i = 0; i < m.delegates.length; i++) {
        try {
          landmarker = await PL.createFromOptions(fs, {
            baseOptions: { modelAssetPath: m.modelUrl, delegate: m.delegates[i] },
            runningMode: 'VIDEO', numPoses: m.numPoses,
            minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5
          });
          delegate = m.delegates[i]; break;
        } catch (e) { last = e; }
      }
      if (!landmarker) throw last || new Error('init');
      self.postMessage({ type: 'ready', delegate: delegate });
    } catch (e) {
      self.postMessage({ type: 'error', msg: String((e && e.message) || e) });
    }
  } else if (m.type === 'frame') {
    var t0 = performance.now(), r = null;
    try { if (landmarker) r = landmarker.detectForVideo(m.bitmap, m.ts); } catch (e) {}
    try { m.bitmap.close(); } catch (e) {}
    self.postMessage({ type: 'result', id: m.id, lm: r ? r.landmarks : [], wl: r ? r.worldLandmarks : [], ms: performance.now() - t0 });
  } else if (m.type === 'opts') {
    try { landmarker && landmarker.setOptions({ numPoses: m.numPoses }); } catch (e) {}
  }
};
