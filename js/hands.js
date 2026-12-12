// Hand tracking with MediaPipe Hand Landmarker, running entirely in the browser.
// Emits a simplified, mirrored view of each hand: position, openness and gesture.
// The library, its WebAssembly and the model are served from this site, so it also works where
// Google's and other CDNs are blocked (mainland China).

const VISION = new URL("../vendor/mediapipe", import.meta.url).href;
const MODEL = new URL("../models/hand_landmarker.task", import.meta.url).href;

const TIPS = [8, 12, 16, 20];
const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);

export class HandTracker {
  constructor(video, overlay, onFrame) {
    this.video = video;
    this.overlay = overlay;
    this.octx = overlay.getContext("2d");
    this.onFrame = onFrame;
    this.running = false;
    this.lastTime = -1;
  }

  async start() {
    const { FilesetResolver, HandLandmarker } = await import(`${VISION}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
    try {
      this.landmarker = await HandLandmarker.createFromOptions(files, options("GPU"));
    } catch {
      this.landmarker = await HandLandmarker.createFromOptions(files, options("CPU"));
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.overlay.width = this.video.videoWidth || 640;
    this.overlay.height = this.video.videoHeight || 480;
    this.running = true;
    this.loop();
  }

  stop() {
    this.running = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
    this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }

  loop = () => {
    if (!this.running) return;
    if (this.video.readyState >= 2 && this.video.currentTime !== this.lastTime) {
      this.lastTime = this.video.currentTime;
      const res = this.landmarker.detectForVideo(this.video, performance.now());
      const hands = (res.landmarks || []).map((lm) => this.describe(lm));
      this.draw(res.landmarks || [], hands);
      this.onFrame(hands);
    }
    requestAnimationFrame(this.loop);
  };

  describe(lm) {
    const palm = dist(lm[0], lm[9]) || 1e-3;
    const openness = TIPS.reduce((s, i) => s + dist(lm[i], lm[0]), 0) / TIPS.length / palm;
    const pinch = dist(lm[4], lm[8]) / palm;
    const ids = [0, 5, 9, 13, 17];
    const cx = ids.reduce((s, i) => s + lm[i].x, 0) / ids.length;
    const cy = ids.reduce((s, i) => s + lm[i].y, 0) / ids.length;
    let gesture = "none";
    if (pinch < 0.32 && openness > 1.15) gesture = "pinch";
    else if (openness < 1.25) gesture = "fist";
    else if (openness > 1.7) gesture = "open";
    // Mirror x so moving your hand right moves things right on screen.
    return { x: 1 - cx, y: cy, openness, pinch, gesture, pinchX: 1 - (lm[4].x + lm[8].x) / 2, pinchY: (lm[4].y + lm[8].y) / 2 };
  }

  draw(all, hands) {
    const { octx: c, overlay: o } = this;
    c.clearRect(0, 0, o.width, o.height);
    all.forEach((lm, h) => {
      const color = hands[h].gesture === "pinch" ? "#ff8fb8" : hands[h].gesture === "fist" ? "#7ec8ff" : "#ffd56b";
      c.strokeStyle = color;
      c.fillStyle = color;
      c.lineWidth = 2;
      const px = (p) => [(1 - p.x) * o.width, p.y * o.height];
      CONNECTIONS.forEach(([a, b]) => {
        c.beginPath();
        c.moveTo(...px(lm[a]));
        c.lineTo(...px(lm[b]));
        c.stroke();
      });
      lm.forEach((p) => {
        c.beginPath();
        c.arc(...px(p), 2.5, 0, Math.PI * 2);
        c.fill();
      });
    });
  }
}
