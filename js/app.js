import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { t, getLang, setLang, applyI18n } from "./i18n.js";
import { savePhoto, loadPhotos, clearPhotos } from "./store.js";
import { Music } from "./music.js";
import { HandTracker } from "./hands.js";

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- config
const THEMES = {
  classic: {
    foliage: ["#0f5c2e", "#1f7a3a", "#2f9e4f", "#5fcf7a"],
    garland: ["#ffd56b", "#fff2c2"],
    ornaments: ["#ff4d5e", "#ffd56b", "#7ec8ff", "#ffffff", "#ff9f43"],
    core: "#fff4d6",
    mid: ["#ffcf70", "#ff7eb3"],
    outer: ["#6c8cff", "#9b6bff", "#55d6ff"],
    star: "#ffd56b",
    accent: "#ffd56b",
  },
  frost: {
    foliage: ["#3f7fd8", "#5fb3ff", "#9fd8ff", "#dff4ff"],
    garland: ["#ffffff", "#cfe9ff"],
    ornaments: ["#ffffff", "#9fd8ff", "#c6b3ff", "#7ee0ff"],
    core: "#ffffff",
    mid: ["#a8d8ff", "#c9b8ff"],
    outer: ["#3f6bff", "#7a5cff", "#3fd0ff"],
    star: "#e8f6ff",
    accent: "#bfe3ff",
  },
  blossom: {
    foliage: ["#d94f8a", "#ff5f9e", "#ff8fb8", "#ffc2d9"],
    garland: ["#ffe08a", "#fff0c9"],
    ornaments: ["#ffffff", "#ffd56b", "#ff4d7a", "#c39bff"],
    core: "#fff0f6",
    mid: ["#ffb3d1", "#ffd08a"],
    outer: ["#b06bff", "#ff6bb5", "#6b9bff"],
    star: "#ffe08a",
    accent: "#ffb3d1",
  },
};

const TREE = { base: -5, height: 11, radius: 4.3 };
const GALAXY_TILT = 0.42;
const small = matchMedia("(pointer: coarse)").matches || innerWidth < 720;
const COUNT = small ? 7000 : 16000;
const MAX_REC_SECONDS = 60;

const state = {
  mode: "tree",
  mix: 0,
  beat: 0,
  theme: THEMES[localStorage.getItem("sm-theme")] ? localStorage.getItem("sm-theme") : "classic",
  focused: null,
  lastHandAt: 0,
  // What the recording shows in its corner while the camera is on.
  recHand: ["skeleton", "video", "none"].includes(localStorage.getItem("sm-rec-hand")) ? localStorage.getItem("sm-rec-hand") : "skeleton",
};

// ---------------------------------------------------------------- renderer
const canvas = $("scene");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  $("loader").querySelector("p").textContent = t("noWebgl");
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#05060d");
const photoScene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300);
camera.position.set(0, 2.6, small ? 28 : 22.5);

const controls = new OrbitControls(camera, canvas);
// Aim slightly above the tree's centre so the star clears the title on screen.
controls.target.set(0, 1.9, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 6;
controls.maxDistance = 48;
controls.maxPolarAngle = Math.PI * 0.86;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.55;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.5, 0.1);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- helpers
const rand = Math.random;
const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
const smooth = (x) => x * x * (3 - 2 * x);
const color = new THREE.Color();

function dotTexture(inner = "rgba(255,255,255,1)", size = 64) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- particles
const kind = new Uint8Array(COUNT);
const pick = new Float32Array(COUNT);
const gRad = new Float32Array(COUNT);
const ornIdx = new Uint8Array(COUNT);

const aTree = new Float32Array(COUNT * 3);
const aGalaxy = new Float32Array(COUNT * 3);
const aColorA = new Float32Array(COUNT * 3);
const aColorB = new Float32Array(COUNT * 3);
const aSize = new Float32Array(COUNT);
const aRand = new Float32Array(COUNT);

const ornaments = Array.from({ length: 48 }, () => {
  const u = 0.04 + rand() * 0.86;
  const a = rand() * Math.PI * 2;
  const r = TREE.radius * (1 - u) * 0.98;
  return [Math.cos(a) * r, TREE.base + u * TREE.height, Math.sin(a) * r];
});

for (let i = 0; i < COUNT; i++) {
  const r = rand();
  let x, y, z;
  pick[i] = rand();
  aRand[i] = rand();
  if (r < 0.64) {
    // Foliage: denser at the wide bottom, in soft tiers like branches.
    kind[i] = 0;
    const u = 1 - Math.sqrt(rand());
    const tier = (u * 6.5) % 1;
    const rr = TREE.radius * (1 - u) * (0.78 + 0.3 * tier) * Math.pow(rand(), 0.35);
    const a = rand() * Math.PI * 2;
    x = Math.cos(a) * rr;
    z = Math.sin(a) * rr;
    y = TREE.base + u * TREE.height - tier * 0.35;
    aSize[i] = 0.55 + rand() * 0.7;
  } else if (r < 0.82) {
    // Two golden garlands spiralling up.
    kind[i] = 1;
    const s = rand();
    const strand = i % 2;
    const a = s * Math.PI * 2 * 5.5 + strand * Math.PI;
    const rr = TREE.radius * (1 - s) * 1.04 + 0.08;
    x = Math.cos(a) * rr + gauss() * 0.05;
    z = Math.sin(a) * rr + gauss() * 0.05;
    y = TREE.base + s * TREE.height + gauss() * 0.05;
    aSize[i] = 0.9 + rand() * 0.8;
  } else if (r < 0.92) {
    // Baubles: small bright clusters.
    kind[i] = 2;
    const o = Math.floor(rand() * ornaments.length);
    ornIdx[i] = o;
    const [ox, oy, oz] = ornaments[o];
    x = ox + gauss() * 0.13;
    y = oy + gauss() * 0.13;
    z = oz + gauss() * 0.13;
    aSize[i] = 1.2 + rand() * 1.1;
  } else {
    // A glowing ring of light on the floor.
    kind[i] = 3;
    const a = rand() * Math.PI * 2;
    const rr = 1 + Math.pow(rand(), 0.6) * 6.5;
    x = Math.cos(a) * rr;
    z = Math.sin(a) * rr;
    y = TREE.base - 0.25 + gauss() * 0.05;
    aSize[i] = 0.4 + rand() * 0.6;
  }
  aTree.set([x, y, z], i * 3);

  // Galaxy: a three-armed spiral disc plus a sparse halo (stored flat, tilted in the shader).
  if (rand() < 0.16) {
    const rr = 7 + rand() * 18;
    const a = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    aGalaxy.set([Math.cos(a) * Math.sin(phi) * rr, Math.cos(phi) * rr * 0.45, Math.sin(a) * Math.sin(phi) * rr], i * 3);
    gRad[i] = 2;
  } else {
    const d = Math.pow(rand(), 0.8);
    const rr = 0.25 + d * 14.5;
    const arm = i % 3;
    const a = (arm / 3) * Math.PI * 2 + rr * 0.42 + gauss() * 0.32 * (1.1 - d * 0.5);
    aGalaxy.set(
      [Math.cos(a) * rr + gauss() * 0.4 * d, gauss() * 0.55 * (1.2 - d), Math.sin(a) * rr + gauss() * 0.4 * d],
      i * 3
    );
    gRad[i] = d;
  }
}

function applyTheme(name) {
  const th = THEMES[name];
  state.theme = name;
  localStorage.setItem("sm-theme", name);
  const set = (arr, i, hex, k = 1) => {
    color.set(hex).multiplyScalar(k);
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  };
  const tmp = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const p = pick[i];
    const p2 = (p * 7.31) % 1;
    // Tree colour
    if (kind[i] === 0) {
      if (p < 0.06) set(aColorA, i, th.garland[0], 1.1);
      else if (p < 0.09) set(aColorA, i, "#ffffff", 0.9);
      else set(aColorA, i, th.foliage[Math.floor(p2 * th.foliage.length)], 0.75 + p2 * 0.4);
    } else if (kind[i] === 1) set(aColorA, i, th.garland[p < 0.72 ? 0 : 1], 1.15);
    else if (kind[i] === 2) set(aColorA, i, th.ornaments[ornIdx[i] % th.ornaments.length], 1.2);
    else set(aColorA, i, th.garland[0], 0.45);

    // Galaxy colour by distance from the core
    const d = gRad[i];
    if (d === 2) set(aColorB, i, th.outer[Math.floor(p2 * th.outer.length)], 0.5 + p * 0.4);
    else if (d < 0.1) set(aColorB, i, th.core, 1.3);
    else if (d < 0.45) {
      color.set(th.core).lerp(tmp.set(th.mid[Math.floor(p2 * th.mid.length)]), (d - 0.1) / 0.35);
      aColorB.set([color.r, color.g, color.b], i * 3);
    } else {
      color.set(th.mid[Math.floor(p2 * th.mid.length)]).lerp(tmp.set(th.outer[Math.floor(p * th.outer.length)]), Math.min(1, (d - 0.45) / 0.45));
      aColorB.set([color.r, color.g, color.b], i * 3);
    }
  }
  if (particles) {
    particles.geometry.attributes.aColorA.needsUpdate = true;
    particles.geometry.attributes.aColorB.needsUpdate = true;
    star.material.color.set(th.star).multiplyScalar(0.7);
    starGlow.material.color.set(th.star);
  }
  document.documentElement.style.setProperty("--accent", th.accent);
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.theme === name));
}

const geo = new THREE.BufferGeometry();
geo.setAttribute("position", new THREE.BufferAttribute(aTree, 3));
geo.setAttribute("aTree", new THREE.BufferAttribute(aTree, 3));
geo.setAttribute("aGalaxy", new THREE.BufferAttribute(aGalaxy, 3));
geo.setAttribute("aColorA", new THREE.BufferAttribute(aColorA, 3));
geo.setAttribute("aColorB", new THREE.BufferAttribute(aColorB, 3));
geo.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
geo.setAttribute("aRand", new THREE.BufferAttribute(aRand, 1));
geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);

const uniforms = {
  uMix: { value: 0 },
  uTime: { value: 0 },
  uBeat: { value: 0 },
  uScale: { value: 1 },
  uDim: { value: 1 },
  uTilt: { value: GALAXY_TILT },
};

const particleMaterial = new THREE.ShaderMaterial({
  uniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    attribute vec3 aTree;
    attribute vec3 aGalaxy;
    attribute vec3 aColorA;
    attribute vec3 aColorB;
    attribute float aSize;
    attribute float aRand;
    uniform float uMix, uTime, uBeat, uScale, uTilt;
    varying vec3 vColor;
    varying float vAlpha;
    mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
    void main() {
      vec3 g = aGalaxy;
      float rr = length(g.xz);
      g.xz = rot(uTime * 0.22 / (1.0 + rr * 0.22)) * g.xz;
      g.yz = rot(uTilt) * g.yz;

      float d = clamp(uMix * 1.6 - aRand * 0.6, 0.0, 1.0);
      float m = d * d * (3.0 - 2.0 * d);
      vec3 p = mix(aTree, g, m);
      float wave = sin(m * 3.14159);
      p.xz = rot(wave * (0.8 + aRand * 1.6)) * p.xz;
      p.y += wave * (aRand - 0.5) * 5.0;
      p += 0.035 * vec3(sin(uTime * 1.3 + aRand * 40.0), cos(uTime * 1.1 + aRand * 30.0), sin(uTime * 0.9 + aRand * 20.0));

      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float tw = 0.6 + 0.4 * sin(uTime * (1.2 + aRand * 3.0) + aRand * 60.0);
      gl_PointSize = aSize * uScale * (0.85 + 0.3 * tw) * (1.0 + uBeat * 0.7 * aRand) / -mv.z;
      gl_Position = projectionMatrix * mv;
      vColor = mix(aColorA, aColorB, m);
      vAlpha = tw;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uDim;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      float r = length(gl_PointCoord - 0.5);
      if (r > 0.5) discard;
      float a = pow(smoothstep(0.5, 0.0, r), 1.7);
      gl_FragColor = vec4(vColor * (0.55 + 0.9 * a), a * vAlpha * uDim);
    }
  `,
});
const particles = new THREE.Points(geo, particleMaterial);
scene.add(particles);

// ---------------------------------------------------------------- star topper
const starShape = new THREE.Shape();
for (let i = 0; i < 10; i++) {
  const r = i % 2 === 0 ? 0.62 : 0.26;
  const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
  i === 0 ? starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
}
const star = new THREE.Mesh(
  new THREE.ExtrudeGeometry(starShape, { depth: 0.14, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(THEMES[state.theme].star).multiplyScalar(0.7) })
);
star.geometry.center();
scene.add(star);
const starGlow = new THREE.Sprite(
  new THREE.SpriteMaterial({ map: dotTexture(), color: THEMES[state.theme].star, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.38 })
);
starGlow.scale.setScalar(2);
scene.add(starGlow);
const STAR_TREE = new THREE.Vector3(0, TREE.base + TREE.height + 0.45, 0);
const STAR_GALAXY = new THREE.Vector3(0, 0, 0);

// ---------------------------------------------------------------- snow & distant stars
const SNOW = small ? 700 : 1500;
const snowPos = new Float32Array(SNOW * 3);
const snowSpeed = new Float32Array(SNOW);
for (let i = 0; i < SNOW; i++) {
  snowPos.set([(rand() - 0.5) * 60, -14 + rand() * 34, (rand() - 0.5) * 60], i * 3);
  snowSpeed[i] = 0.4 + rand() * 0.9;
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(
  snowGeo,
  new THREE.PointsMaterial({ size: 0.16, map: dotTexture(), transparent: true, opacity: 0.75, depthWrite: false, color: "#dfe8ff" })
);
scene.add(snow);

const FAR = 2400;
const farPos = new Float32Array(FAR * 3);
for (let i = 0; i < FAR; i++) {
  const v = new THREE.Vector3().randomDirection().multiplyScalar(90 + rand() * 60);
  farPos.set([v.x, v.y, v.z], i * 3);
}
const farGeo = new THREE.BufferGeometry();
farGeo.setAttribute("position", new THREE.BufferAttribute(farPos, 3));
scene.add(new THREE.Points(farGeo, new THREE.PointsMaterial({ size: 0.55, map: dotTexture(), transparent: true, opacity: 0.6, depthWrite: false })));

// ---------------------------------------------------------------- photos
const photos = [];
const raycaster = new THREE.Raycaster();

function polaroid(source, caption) {
  const sw = source.width;
  const sh = source.height;
  const maxSide = 640;
  const k = maxSide / Math.max(sw, sh);
  const iw = Math.round(sw * k);
  const ih = Math.round(sh * k);
  const pad = Math.round(Math.max(iw, ih) * 0.055);
  const bottom = Math.round(Math.max(iw, ih) * 0.17);
  const c = document.createElement("canvas");
  c.width = iw + pad * 2;
  c.height = ih + pad + bottom;
  const g = c.getContext("2d");
  g.fillStyle = "#f6f1e6";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(source, pad, pad, iw, ih);
  g.fillStyle = "rgba(0,0,0,0.06)";
  g.fillRect(pad, pad, iw, 2);
  if (caption) {
    g.fillStyle = "#5a5148";
    g.font = `italic ${Math.round(bottom * 0.34)}px "Cormorant Garamond", serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(caption, c.width / 2, ih + pad + bottom / 2);
  }
  return c;
}

class Photo {
  constructor(source, { caption = "", id = null, demo = false } = {}) {
    this.id = id;
    this.demo = demo;
    const card = polaroid(source, caption);
    this.aspect = card.width / card.height;
    const tex = new THREE.CanvasTexture(card);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.aspect, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false })
    );
    this.mesh.userData.photo = this;
    this.treePos = new THREE.Vector3();
    this.gal = { r: 0, a: 0, y: 0 };
    this.focus = 0;
    this.phase = rand() * Math.PI * 2;
    photoScene.add(this.mesh);
  }
  dispose() {
    photoScene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.map.dispose();
    this.mesh.material.dispose();
  }
}

function layoutPhotos() {
  const n = photos.length;
  photos.forEach((p, k) => {
    const u = 0.1 + 0.72 * (1 - (k + 0.5) / n);
    const a = k * 2.39996 + 0.5;
    const r = TREE.radius * (1 - u) + 0.55;
    p.treePos.set(Math.cos(a) * r, TREE.base + u * TREE.height, Math.sin(a) * r);
    const s = (k * 0.618034 + 0.31) % 1;
    p.gal = { r: 4.5 + s * 8, a: k * 2.39996, y: (((k * 0.414) % 1) - 0.5) * 4.5 };
  });
  $("photoCount").textContent = t("photoCount", { n: photos.filter((p) => !p.demo).length || photos.length });
}

const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
function galaxyPos(p, time, out) {
  const a = p.gal.a + (time * 0.22) / (1 + p.gal.r * 0.22);
  out.set(Math.cos(a) * p.gal.r, p.gal.y, Math.sin(a) * p.gal.r);
  // same tilt as the particle shader (rotation about x)
  const c = Math.cos(GALAXY_TILT);
  const s = Math.sin(GALAXY_TILT);
  const y = out.y * c - out.z * s;
  const z = out.y * s + out.z * c;
  out.y = y;
  out.z = z;
  return out;
}

function updatePhotos(time, dt, m) {
  const fwd = camera.getWorldDirection(new THREE.Vector3());
  const focusDist = 6;
  const visH = 2 * focusDist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // Sit a little below centre so the enlarged photo clears the title.
  const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const focusPos = camera.position.clone().addScaledVector(fwd, focusDist).addScaledVector(camUp, -visH * 0.06);
  photos.forEach((p) => {
    const target = state.focused === p ? 1 : 0;
    p.focus += (target - p.focus) * Math.min(1, dt * 5);
    galaxyPos(p, time, tmpV);
    const pos = p.treePos.clone().lerp(tmpV, m);
    pos.y += Math.sin(time * 1.2 + p.phase) * 0.06;
    pos.lerp(focusPos, smooth(p.focus));
    p.mesh.position.copy(pos);
    const baseH = THREE.MathUtils.lerp(1.15, 1.75, m);
    const focusH = Math.min(visH * 0.62, (visH * 0.8 * camera.aspect) / p.aspect);
    p.mesh.scale.setScalar(THREE.MathUtils.lerp(baseH, focusH, smooth(p.focus)));
    p.mesh.quaternion.copy(camera.quaternion);
    tmpQ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(time * 0.8 + p.phase) * 0.06 * (1 - p.focus));
    p.mesh.quaternion.multiply(tmpQ);
    const on = p.focus > 0.02;
    p.mesh.renderOrder = on ? 10 : 0;
    p.mesh.material.depthTest = !on;
  });
}

function focusPhoto(p) {
  state.focused = p;
  $("vignette").classList.toggle("on", !!p);
  controls.autoRotate = !p;
}

function focusRandom() {
  if (!photos.length) return;
  const pool = photos.filter((p) => p !== state.focused);
  focusPhoto(pool[Math.floor(rand() * pool.length)] || photos[0]);
}

function demoCard(i) {
  const palettes = [
    ["#1b2a6b", "#d46a8c"], ["#0e3b43", "#f2c14e"], ["#2b1055", "#7597de"], ["#3a1c32", "#f6a96b"],
    ["#09203f", "#537895"], ["#42275a", "#e1a7c3"], ["#102a2a", "#9be15d"], ["#1f1c2c", "#928dab"],
  ];
  const [top, bottom] = palettes[i % palettes.length];
  const c = document.createElement("canvas");
  c.width = i % 3 === 1 ? 480 : 640;
  c.height = i % 3 === 1 ? 640 : 480;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);
  for (let s = 0; s < 70; s++) {
    g.fillStyle = `rgba(255,255,255,${0.3 + rand() * 0.7})`;
    g.beginPath();
    g.arc(rand() * c.width, rand() * c.height * 0.6, rand() * 1.6 + 0.3, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "rgba(255,248,225,0.95)";
  g.beginPath();
  g.arc(c.width * (0.2 + 0.6 * ((i * 0.37) % 1)), c.height * 0.24, c.height * 0.07, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.92)";
  g.beginPath();
  g.moveTo(0, c.height);
  for (let x = 0; x <= c.width; x += 8) g.lineTo(x, c.height * 0.78 + Math.sin(x / 70 + i) * 18);
  g.lineTo(c.width, c.height);
  g.fill();
  g.fillStyle = "rgba(20,40,30,0.85)";
  [0.22, 0.5, 0.78].forEach((fx, k) => {
    const x = c.width * fx;
    const h = c.height * (0.2 + 0.06 * ((k + i) % 3));
    const base = c.height * 0.8;
    g.beginPath();
    g.moveTo(x, base - h);
    g.lineTo(x - h * 0.32, base);
    g.lineTo(x + h * 0.32, base);
    g.fill();
  });
  return c;
}

function showDemo() {
  for (let i = 0; i < 8; i++) photos.push(new Photo(demoCard(i), { caption: t("demoCaption"), demo: true }));
  layoutPhotos();
}

function removeDemo() {
  for (let i = photos.length - 1; i >= 0; i--) {
    if (photos[i].demo) {
      if (state.focused === photos[i]) focusPhoto(null);
      photos[i].dispose();
      photos.splice(i, 1);
    }
  }
}

async function toBitmap(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    await img.decode();
    URL.revokeObjectURL(url);
    return img;
  }
}

async function shrink(bitmap, max = 1280) {
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bitmap.width * k);
  c.height = Math.round(bitmap.height * k);
  c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
  return { canvas: c, blob };
}

const dateCaption = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};

async function addFiles(files) {
  const list = [...files].filter((f) => f.type.startsWith("image/"));
  if (!list.length) return;
  removeDemo();
  let added = 0;
  for (const file of list) {
    try {
      const bmp = await toBitmap(file);
      const { canvas: small, blob } = await shrink(bmp);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const caption = dateCaption(file.lastModified || Date.now());
      photos.push(new Photo(small, { caption, id }));
      await savePhoto({ id, blob, caption, added: Date.now() + added });
      added++;
    } catch (e) {
      console.warn("Skipped a file", file.name, e);
    }
  }
  layoutPhotos();
  toast(t("added", { n: added }));
}

async function restorePhotos() {
  const rows = await loadPhotos();
  if (!rows.length) return showDemo();
  for (const row of rows) {
    try {
      photos.push(new Photo(await toBitmap(row.blob), { caption: row.caption, id: row.id }));
    } catch (e) {
      console.warn("Could not restore a photo", e);
    }
  }
  if (!photos.length) return showDemo();
  layoutPhotos();
}

// ---------------------------------------------------------------- modes & camera
function setMode(mode) {
  state.mode = mode;
  $("btnTree").classList.toggle("active", mode === "tree");
  $("btnGalaxy").classList.toggle("active", mode === "galaxy");
}
const toggleMode = () => setMode(state.mode === "tree" ? "galaxy" : "tree");

const sph = new THREE.Spherical();
function orbitBy(dTheta, dPhi) {
  const off = camera.position.clone().sub(controls.target);
  sph.setFromVector3(off);
  sph.theta += dTheta;
  sph.phi = THREE.MathUtils.clamp(sph.phi + dPhi, 0.35, Math.PI * 0.86);
  off.setFromSpherical(sph);
  camera.position.copy(controls.target).add(off);
}

// ---------------------------------------------------------------- pointer
let down = null;
canvas.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
canvas.addEventListener("pointerup", (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  if (moved < 6 && performance.now() - down.t < 400) handleClick(e.clientX, e.clientY);
  down = null;
});
canvas.addEventListener("dblclick", (e) => {
  if (!photoAt(e.clientX, e.clientY)) toggleMode();
});

function photoAt(x, y) {
  raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  const hit = raycaster.intersectObjects(photos.map((p) => p.mesh))[0];
  return hit ? hit.object.userData.photo : null;
}

function handleClick(x, y) {
  const p = photoAt(x, y);
  if (p) focusPhoto(state.focused === p ? null : p);
  else if (state.focused) focusPhoto(null);
}

// ---------------------------------------------------------------- music
const music = new Music();
function refreshMusicUi() {
  $("btnPlay").textContent = music.playing ? t("pause") : t("play");
  $("btnPlay").classList.toggle("active", music.playing);
  $("trackName").textContent = music.mode === "file" ? music.trackName : t("builtinTrack");
}

// ---------------------------------------------------------------- hands
const cursor = $("handCursor");
const hs = { gesture: "none", count: 0, stable: "none", lastX: null, lastY: null, pinching: false, cursor: null };
let tracker = null;

function onHands(hands) {
  if (!hands.length) {
    hs.cursor = null;
    cursor.classList.remove("on", "pinch");
    hs.lastX = null;
    hs.gesture = "none";
    hs.count = 0;
    if (hs.pinching) {
      hs.pinching = false;
      focusPhoto(null);
    }
    $("camStatus").textContent = t("camNone");
    return;
  }
  state.lastHandAt = performance.now();
  const pinchHand = hands.find((h) => h.gesture === "pinch");
  const h = pinchHand || hands[0];
  const cx = (pinchHand ? h.pinchX : h.x) * innerWidth;
  const cy = (pinchHand ? h.pinchY : h.y) * innerHeight;
  cursor.style.left = `${cx}px`;
  cursor.style.top = `${cy}px`;
  cursor.classList.add("on");
  cursor.classList.toggle("pinch", !!pinchHand);
  hs.cursor = { x: cx, y: cy, pinch: !!pinchHand };

  if (h.gesture === hs.gesture) hs.count++;
  else {
    hs.gesture = h.gesture;
    hs.count = 1;
  }
  if (hs.count === 4 && hs.stable !== h.gesture) {
    hs.stable = h.gesture;
    if (h.gesture === "fist") setMode("tree");
    if (h.gesture === "open") setMode("galaxy");
    if (h.gesture === "pinch" && !hs.pinching) {
      hs.pinching = true;
      grabAt(cx, cy);
    }
  }
  if (hs.pinching && h.gesture !== "pinch" && hs.count >= 4) {
    hs.pinching = false;
    focusPhoto(null);
  }
  if (hs.lastX !== null && !hs.pinching) {
    const dx = h.x - hs.lastX;
    const dy = h.y - hs.lastY;
    if (Math.abs(dx) > 0.003) orbitBy(-dx * 4.2, 0);
    if (Math.abs(dy) > 0.004) orbitBy(0, -dy * 1.6);
  }
  hs.lastX = h.x;
  hs.lastY = h.y;
  const names = { fist: t("gestureFist"), open: t("gestureOpen"), pinch: t("gesturePinch"), none: t("gestureNone") };
  $("camStatus").textContent = t("camHands", { n: hands.length, g: names[h.gesture] });
}

function grabAt(x, y) {
  let best = null;
  let bestD = Infinity;
  photos.forEach((p) => {
    tmpV.copy(p.mesh.position).project(camera);
    if (tmpV.z > 1) return;
    const sx = (tmpV.x * 0.5 + 0.5) * innerWidth;
    const sy = (-tmpV.y * 0.5 + 0.5) * innerHeight;
    const d = Math.hypot(sx - x, sy - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  });
  if (best) focusPhoto(best);
}

async function toggleCamera() {
  const btn = $("btnCam");
  if (tracker?.running) {
    tracker.stop();
    tracker = null;
    $("cam").hidden = true;
    cursor.classList.remove("on");
    btn.textContent = t("camOn");
    btn.classList.remove("active");
    $("camStatus").textContent = "";
    return;
  }
  btn.disabled = true;
  $("camStatus").textContent = t("camLoading");
  try {
    tracker = new HandTracker($("camVideo"), $("camOverlay"), onHands);
    $("cam").hidden = false;
    await tracker.start();
    btn.textContent = t("camOff");
    btn.classList.add("active");
    $("camStatus").textContent = t("camReady");
  } catch (e) {
    console.error(e);
    tracker?.stop();
    tracker = null;
    $("cam").hidden = true;
    $("camStatus").textContent = t("camError", { e: e.message || e.name });
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------- recording
const rec = { recorder: null, chunks: [], start: 0, canvas: null, ctx: null, timer: null };

function drawRecordFrame() {
  const { canvas: rc, ctx } = rec;
  ctx.drawImage(renderer.domElement, 0, 0, rc.width, rc.height);
  const titleEl = $("title");
  const subEl = $("subtitle");
  const h = rc.height;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const size = Math.round(Math.min(h * 0.1, rc.width * 0.08));
  ctx.font = `${size}px "Great Vibes", cursive`;
  const grad = ctx.createLinearGradient(0, h * 0.04, 0, h * 0.04 + size);
  grad.addColorStop(0, "#fff8e1");
  grad.addColorStop(0.55, getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#ffd56b");
  grad.addColorStop(1, "#c98a2b");
  ctx.shadowColor = "rgba(255,213,107,0.45)";
  ctx.shadowBlur = size * 0.25;
  ctx.fillStyle = grad;
  ctx.fillText(titleEl.textContent, rc.width / 2, h * 0.04);
  ctx.shadowBlur = 0;
  ctx.font = `italic ${Math.round(size * 0.22)}px "Cormorant Garamond", serif`;
  ctx.fillStyle = "rgba(243,239,230,0.7)";
  ctx.fillText(subEl.textContent, rc.width / 2, h * 0.04 + size * 1.12);
  if (tracker?.running && state.recHand !== "none") drawHandInset(ctx, rc);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Camera inset (top-left, like the page) plus the on-screen hand cursor.
function drawHandInset(ctx, rc) {
  const video = $("camVideo");
  const overlay = $("camOverlay");
  const w = Math.round(rc.width * 0.17);
  const h = Math.round((w * (overlay.height || 3)) / (overlay.width || 4));
  const m = Math.round(rc.width * 0.015);
  const r = Math.round(w * 0.07);
  ctx.save();
  roundRect(ctx, m, m, w, h, r);
  ctx.clip();
  if (state.recHand === "video" && video.readyState >= 2) {
    ctx.translate(m + w, m);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    ctx.fillStyle = "rgba(8,10,20,0.78)";
    ctx.fillRect(m, m, w, h);
  }
  ctx.drawImage(overlay, m, m, w, h);
  ctx.restore();
  ctx.save();
  roundRect(ctx, m, m, w, h, r);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = Math.max(1, rc.width / 960);
  ctx.stroke();
  ctx.restore();

  if (hs.cursor) {
    const k = rc.width / innerWidth;
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#ffd56b";
    const rad = (hs.cursor.pinch ? 9 : 13) * k;
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 16 * k;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2 * k;
    ctx.beginPath();
    ctx.arc(hs.cursor.x * k, hs.cursor.y * k, rad, 0, Math.PI * 2);
    if (hs.cursor.pinch) {
      ctx.fillStyle = accent;
      ctx.fill();
    }
    ctx.stroke();
    ctx.restore();
  }
}

function setRecHand(mode) {
  state.recHand = mode;
  localStorage.setItem("sm-rec-hand", mode);
  document.querySelectorAll("#recHand .chip").forEach((c) => c.classList.toggle("active", c.dataset.hand === mode));
}

function pickMime() {
  const options = [
    ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9,opus", "webm"],
    ["video/webm;codecs=vp8,opus", "webm"],
    ["video/webm", "webm"],
  ];
  return options.find(([m]) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
}

async function toggleRecording() {
  const btn = $("btnRec");
  if (rec.recorder) {
    rec.recorder.stop();
    return;
  }
  const mime = pickMime();
  if (!mime || !HTMLCanvasElement.prototype.captureStream) return toast(t("recUnsupported"));
  if (!music.playing) {
    await music.playBuiltin();
    refreshMusicUi();
  }
  const src = renderer.domElement;
  const scale = Math.min(1, 1920 / src.width);
  rec.canvas = document.createElement("canvas");
  rec.canvas.width = Math.round((src.width * scale) / 2) * 2;
  rec.canvas.height = Math.round((src.height * scale) / 2) * 2;
  rec.ctx = rec.canvas.getContext("2d");
  const stream = new MediaStream([
    ...rec.canvas.captureStream(30).getVideoTracks(),
    ...music.recordDest.stream.getAudioTracks(),
  ]);
  rec.chunks = [];
  rec.recorder = new MediaRecorder(stream, { mimeType: mime[0], videoBitsPerSecond: 10_000_000 });
  rec.recorder.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  rec.recorder.onstop = () => {
    clearInterval(rec.timer);
    const blob = new Blob(rec.chunks, { type: mime[0].split(";")[0] });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `starlit-memories-${dateCaption(Date.now()).replaceAll(".", "")}.${mime[1]}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    rec.recorder = null;
    btn.classList.remove("on");
    $("recLabel").textContent = t("recStart");
    toast(t("recSaved"));
  };
  rec.recorder.start(250);
  rec.start = performance.now();
  btn.classList.add("on");
  const tick = () => {
    const s = Math.floor((performance.now() - rec.start) / 1000);
    $("recLabel").textContent = t("recStop", { t: `0:${String(s).padStart(2, "0")}` });
    if (s >= MAX_REC_SECONDS && rec.recorder?.state === "recording") rec.recorder.stop();
  };
  tick();
  rec.timer = setInterval(tick, 250);
}

// ---------------------------------------------------------------- UI wiring
let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function setupTitle() {
  const title = $("title");
  const sub = $("subtitle");
  title.textContent = localStorage.getItem("sm-title") || "Merry Christmas";
  sub.textContent = localStorage.getItem("sm-subtitle") || t("subtitle");
  [
    [title, "sm-title"],
    [sub, "sm-subtitle"],
  ].forEach(([el, key]) => {
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        el.blur();
      }
      e.stopPropagation();
    });
    el.addEventListener("input", () => localStorage.setItem(key, el.textContent.trim()));
    el.addEventListener("blur", () => {
      if (!el.textContent.trim()) {
        localStorage.removeItem(key);
        el.textContent = key === "sm-title" ? "Merry Christmas" : t("subtitle");
      }
    });
  });
}

function refreshLangUi() {
  applyI18n();
  $("btnLang").textContent = getLang() === "zh" ? "EN" : "中";
  if (!localStorage.getItem("sm-subtitle")) $("subtitle").textContent = t("subtitle");
  refreshMusicUi();
  layoutPhotos();
  $("btnCam").textContent = tracker?.running ? t("camOff") : t("camOn");
  if (!rec.recorder) $("recLabel").textContent = t("recStart");
  if (photos.some((p) => p.demo)) {
    const wasFocused = state.focused?.demo;
    removeDemo();
    showDemo();
    if (wasFocused) focusRandom();
  }
}

function wireUi() {
  $("btnLang").onclick = () => {
    setLang(getLang() === "zh" ? "en" : "zh");
    refreshLangUi();
  };
  $("btnPanel").onclick = () => $("panel").classList.toggle("closed");
  $("btnHide").onclick = () => document.body.classList.toggle("ui-hidden");
  $("btnFull").onclick = toggleFullscreen;
  $("btnTree").onclick = () => setMode("tree");
  $("btnGalaxy").onclick = () => setMode("galaxy");
  document.querySelectorAll(".chip").forEach((c) => (c.onclick = () => applyTheme(c.dataset.theme)));
  $("inputPhotos").onchange = async (e) => {
    await addFiles(e.target.files);
    e.target.value = "";
  };
  $("btnRandom").onclick = focusRandom;
  $("btnBack").onclick = () => focusPhoto(null);
  $("btnClear").onclick = async () => {
    await clearPhotos();
    focusPhoto(null);
    photos.splice(0).forEach((p) => p.dispose());
    showDemo();
    toast(t("cleared"));
  };
  $("btnPlay").onclick = async () => {
    await music.toggle();
    refreshMusicUi();
  };
  $("inputMusic").onchange = async (e) => {
    const f = e.target.files[0];
    if (f) {
      await music.playFile(f);
      refreshMusicUi();
    }
    e.target.value = "";
  };
  $("btnCam").onclick = toggleCamera;
  $("btnRec").onclick = toggleRecording;
  document.querySelectorAll("#recHand .chip").forEach((c) => (c.onclick = () => setRecHand(c.dataset.hand)));
  setRecHand(state.recHand);

  addEventListener("keydown", (e) => {
    if (document.activeElement?.isContentEditable) return;
    if (e.code === "Space") {
      e.preventDefault();
      toggleMode();
    } else if (e.key === "h" || e.key === "H") document.body.classList.toggle("ui-hidden");
    else if (e.key === "f" || e.key === "F") toggleFullscreen();
    else if (e.key === "Escape") focusPhoto(null);
  });

  // Drag & drop photos anywhere.
  addEventListener("dragover", (e) => e.preventDefault());
  addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  });

  if (small) $("panel").classList.add("closed");
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  const bufferH = h * renderer.getPixelRatio();
  uniforms.uScale.value = (0.07 * bufferH) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}
addEventListener("resize", resize);

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let firstFrame = true;
const snowAttr = snowGeo.attributes.position;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  const target = state.mode === "galaxy" ? 1 : 0;
  const step = dt / 2.4;
  state.mix += THREE.MathUtils.clamp(target - state.mix, -step, step);
  const m = smooth(state.mix);

  state.beat += (music.level() - state.beat) * Math.min(1, dt * 12);
  uniforms.uMix.value = state.mix;
  uniforms.uTime.value = time;
  uniforms.uBeat.value = state.beat;
  uniforms.uDim.value += ((state.focused ? 0.35 : 1) - uniforms.uDim.value) * Math.min(1, dt * 4);
  bloom.strength = 0.8 + state.beat * 0.55;

  star.position.lerpVectors(STAR_TREE, STAR_GALAXY, m);
  star.rotation.y = time * 0.8;
  star.scale.setScalar(1 + m * 0.6 + state.beat * 0.25);
  starGlow.position.copy(star.position);
  starGlow.scale.setScalar(2 + m * 3.5 + state.beat * 1.2 + Math.sin(time * 2) * 0.15);

  for (let i = 0; i < SNOW; i++) {
    let y = snowAttr.array[i * 3 + 1] - snowSpeed[i] * dt * 1.4;
    if (y < -14) y = 20;
    snowAttr.array[i * 3 + 1] = y;
    snowAttr.array[i * 3] += Math.sin(time * 0.6 + i) * dt * 0.15;
  }
  snowAttr.needsUpdate = true;

  updatePhotos(time, dt, m);

  // Pause auto-rotate while a hand is steering, resume shortly after.
  if (!state.focused) controls.autoRotate = performance.now() - state.lastHandAt > 2500;
  controls.autoRotateSpeed = state.mode === "galaxy" ? 0.35 : 0.55;
  controls.update();

  composer.render();
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(photoScene, camera);
  renderer.autoClear = true;

  if (rec.recorder) drawRecordFrame();

  if (firstFrame) {
    firstFrame = false;
    $("loader").classList.add("done");
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
// Optional link parameters: ?mode=galaxy  ?theme=frost  ?clean (hide the UI)
const params = new URLSearchParams(location.search);
if (THEMES[params.get("theme")]) state.theme = params.get("theme");
applyI18n();
setupTitle();
wireUi();
applyTheme(state.theme);
setMode(params.get("mode") === "galaxy" ? "galaxy" : "tree");
if (state.mode === "galaxy") state.mix = 1;
if (params.has("clean")) {
  document.body.classList.add("ui-hidden");
  $("panel").classList.add("closed");
}
resize();
refreshLangUi();
await document.fonts.ready.catch(() => {});
await restorePhotos();
frame();
