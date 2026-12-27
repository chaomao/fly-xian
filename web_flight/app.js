import * as THREE from './vendor/three.module.min.js';
import { InfiniteWorld, SKY_PRESETS, sampleTerrain } from './terrain.js';
import {
  MING_WALL_BOUNDS,
  REAL_METERS_PER_UNIT,
  XIAN_LANDMARKS,
  XIAN_SPAWNS,
  XianWorld,
  describeDirectionFromBell,
  sampleXianTerrain,
  worldToXianLatLon,
} from './xian_world.js';
import { JetAudioEngine } from './audio.js';

const MP_HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

// ---- Three.js Scene & Lighting ----
const viewport = document.getElementById('sky-viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY_PRESETS.day.skyHex);
scene.fog = new THREE.FogExp2(SKY_PRESETS.day.fogHex, 0.00014);

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.28,
  11000,
);
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
viewport.appendChild(renderer.domElement);

const ambientLight = new THREE.AmbientLight(SKY_PRESETS.day.ambientColor, SKY_PRESETS.day.ambientIntensity);
scene.add(ambientLight);

const sunLight = new THREE.DirectionalLight(SKY_PRESETS.day.sunColor, SKY_PRESETS.day.sunIntensity);
sunLight.position.copy(SKY_PRESETS.day.sunDir).multiplyScalar(1800);
scene.add(sunLight);

const sunDisc = new THREE.Mesh(
  new THREE.SphereGeometry(95, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }),
);
scene.add(sunDisc);

const xianWorld = new XianWorld(scene);
const wildWorld = new InfiniteWorld(scene);
const audio = new JetAudioEngine();

let currentMapMode = 'xian';
let currentSkyMode = 'day';
let currentSpawnKey = 'north_axis';

// ---- Fighter Cockpit Canopy Frame ----
const cockpitGroup = new THREE.Group();
camera.add(cockpitGroup);
scene.add(camera);

function buildCockpitCanopy() {
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.45,
    metalness: 0.7,
  });
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.014, 10, 48, Math.PI * 1.15),
    frameMat,
  );
  arch.position.set(0, -0.05, -0.58);
  arch.rotation.z = -Math.PI * 0.075;
  cockpitGroup.add(arch);

  const strutGeo = new THREE.CylinderGeometry(0.011, 0.014, 0.9, 8);
  [-1, 1].forEach((side) => {
    const strut = new THREE.Mesh(strutGeo, frameMat);
    strut.position.set(side * 0.56, -0.18, -0.35);
    strut.rotation.z = side * 0.36;
    strut.rotation.x = 0.65;
    cockpitGroup.add(strut);
  });
}
buildCockpitCanopy();

// ---- High-speed Airflow Streaks ----
const STREAK_COUNT = 140;
const streakPos = new Float32Array(STREAK_COUNT * 3);
for (let i = 0; i < STREAK_COUNT; i += 1) {
  const angle = Math.random() * Math.PI * 2;
  const r = 1.6 + Math.random() * 6.5;
  streakPos[i * 3] = Math.cos(angle) * r;
  streakPos[i * 3 + 1] = Math.sin(angle) * r;
  streakPos[i * 3 + 2] = -Math.random() * 45;
}
const streakGeo = new THREE.BufferGeometry();
streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
const streakMat = new THREE.PointsMaterial({
  color: 0xe0f2fe,
  size: 0.11,
  transparent: true,
  opacity: 0.0,
});
const speedParticles = new THREE.Points(streakGeo, streakMat);
camera.add(speedParticles);

function applySky(key) {
  currentSkyMode = key;
  const p = xianWorld.applySkyPreset(key);
  wildWorld.applySkyPreset(key);
  scene.background.setHex(p.skyHex);
  scene.fog.color.setHex(p.fogHex);
  sunLight.color.setHex(p.sunColor);
  sunLight.intensity = p.sunIntensity;
  ambientLight.color.setHex(p.ambientColor);
  ambientLight.intensity = p.ambientIntensity;
  sunLight.position.copy(p.sunDir).multiplyScalar(1800);
  sunDisc.material.color.setHex(p.sunColor);
}

// ---- Flight Physics (Kid-Friendly Slow Scenic Cruise + Gesture Boost) ----
let cruiseSpeedMps = 68;   // Default 245 km/h for unhurried sightseeing
let maxBoostMps = 215;     // ~774 km/h afterburner surge
const BOOST_ACCEL = 80;
const DECAY_RATE = 26;

const flight = {
  pos: new THREE.Vector3(0, 210, -1700),
  heading: Math.PI,
  pitch: -0.05,
  roll: 0,
  speed: cruiseSpeedMps,
  afterburner: 0,
};

// ---- 30-Second Bird-Eye Landmark Inspection State Machine ----
const BIRDEYE_DURATION_S = 30.0;
const BIRDEYE_RING_CIRCUMFERENCE = 2 * Math.PI * 38; // matches r="38" in SVG
const BIRDEYE_COOLDOWN_S = 35.0;

const birdEye = {
  state: 'flight', // 'flight' | 'entering' | 'hovering' | 'exiting'
  landmark: null,
  timer: BIRDEYE_DURATION_S,
  paused: false,
  transitionT: 0,
  startPos: new THREE.Vector3(),
  startQuat: new THREE.Quaternion(),
  targetPos: new THREE.Vector3(),
  targetQuat: new THREE.Quaternion(),
  exitPos: new THREE.Vector3(),
  exitQuat: new THREE.Quaternion(),
  // Head-controlled look-around + left-mouse drag orbit/tilt while hovering
  entryHeading: 0,
  lookYaw: 0,
  lookPitch: 0,
  dragYaw: 0,
  dragPitch: 0,
  dragZoom: 1.0,
  isDragging: false,
  lastPointerX: 0,
  lastPointerY: 0,
  gestureExitHold: 0,
  cooldowns: new Map(), // landmarkId -> monotonic expiry sec
};

const _tmpMat4 = new THREE.Matrix4();
const _tmpLookTarget = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _birdCamPos = new THREE.Vector3();
const _birdCamQuat = new THREE.Quaternion();
const _headOffsetQuat = new THREE.Quaternion();
const _headOffsetEuler = new THREE.Euler(0, 0, 0, 'YXZ');

function getBirdEyeAltitude(lm) {
  // High panoramic bird-eye altitude so at least half of Xi'an is visible at once
  return Math.max(1150, lm.realHeightM * 2.5 + 950);
}

function getBirdEyeCompassRadius(lm) {
  return getBirdEyeAltitude(lm) * 0.46;
}

function computeBirdEyePose(lm, baseHeading, dragYaw, dragPitch, dragZoom, lookYaw, lookPitch, outPos, outQuat) {
  // Keep the aircraft's current flight heading + allow 360° mouse drag orbit + head look-around
  const hoverAlt = getBirdEyeAltitude(lm) * dragZoom;
  const backPull = hoverAlt * 0.42;

  const angle = baseHeading + dragYaw + lookYaw * 0.45;
  const rx = backPull * Math.sin(angle);
  const rz = backPull * Math.cos(angle);

  outPos.set(lm.x + rx, 1.8 + hoverAlt, lm.z + rz);
  _tmpLookTarget.set(lm.x, 1.8 + lm.realHeightM * 0.35, lm.z);
  _tmpMat4.lookAt(outPos, _tmpLookTarget, _worldUp);
  outQuat.setFromRotationMatrix(_tmpMat4);

  // Combine mouse drag pitch tilt + head-turn look-around
  _headOffsetEuler.set(dragPitch + lookPitch * 0.42, -lookYaw * 0.35, 0, 'YXZ');
  _headOffsetQuat.setFromEuler(_headOffsetEuler);
  outQuat.multiply(_headOffsetQuat);
}

function triggerManualBirdEye() {
  if (birdEye.state === 'entering' || birdEye.state === 'hovering') {
    exitBirdEye(clock.elapsedTime);
    return;
  }
  if (birdEye.state === 'exiting') return;

  if (currentMapMode === 'xian') {
    // Prefer focusing on a nearby landmark if within 450 world units (~900m)
    let nearest = null;
    let bestDist = Infinity;
    for (const lm of XIAN_LANDMARKS) {
      const d = Math.hypot(flight.pos.x - lm.x, flight.pos.z - lm.z);
      if (d < bestDist) {
        bestDist = d;
        nearest = lm;
      }
    }
    if (nearest && bestDist <= 450) {
      enterBirdEye(nearest);
      return;
    }

    const sampled = sampleXianTerrain(flight.pos.x, flight.pos.z);
    const eastM = flight.pos.x * REAL_METERS_PER_UNIT;
    const northM = -flight.pos.z * REAL_METERS_PER_UNIT;
    const nearDistKm = nearest ? ((bestDist * REAL_METERS_PER_UNIT) / 1000).toFixed(1) : '--';
    enterBirdEye({
      id: '__manual_spot__',
      name: `当前位置鸟瞰 · ${sampled.biome}`,
      x: flight.pos.x,
      z: flight.pos.z,
      realHeightM: 40,
      heightNote: `当前飞行海拔约 ${Math.round(flight.pos.y)} 米`,
      fromBellDesc: describeDirectionFromBell(eastM, northM),
      desc: nearest ? `最近地标：${nearest.name}（约 ${nearDistKm} km）` : '自由俯瞰周边地形',
      triggerRadius: 180,
      isManual: true,
    });
  } else {
    enterBirdEye({
      id: '__manual_wild__',
      name: '当前位置鸟瞰',
      x: flight.pos.x,
      z: flight.pos.z,
      realHeightM: 40,
      heightNote: `当前飞行海拔约 ${Math.round(flight.pos.y)} 米`,
      fromBellDesc: '奇幻自由空域',
      desc: '俯瞰下方山海草原地貌',
      triggerRadius: 180,
      isManual: true,
    });
  }
}

function enterBirdEye(lm) {
  birdEye.state = 'entering';
  birdEye.landmark = lm;
  birdEye.timer = BIRDEYE_DURATION_S;
  birdEye.paused = false;
  birdEye.transitionT = 0;
  birdEye.entryHeading = flight.heading;
  birdEye.lookYaw = 0;
  birdEye.lookPitch = 0;
  birdEye.dragYaw = 0;
  birdEye.dragPitch = 0;
  birdEye.dragZoom = 1.0;
  birdEye.isDragging = false;
  birdEye.gestureExitHold = 0;

  birdEye.startPos.copy(camera.position);
  birdEye.startQuat.copy(camera.quaternion);
  computeBirdEyePose(lm, birdEye.entryHeading, 0, 0, 1.0, 0, 0, birdEye.targetPos, birdEye.targetQuat);

  if (currentMapMode === 'xian') {
    xianWorld.setCompassFocus(lm, getBirdEyeCompassRadius(lm));
  }
  viewport.classList.add('birdeye-draggable');
  scene.fog.density = 0.00007;
  flyoverBanner.classList.add('hidden');
  birdeyeName.textContent = lm.name;
  birdeyeHeight.textContent = lm.isManual ? lm.heightNote : `真实高度：${lm.heightNote}`;
  birdeyeFromBell.textContent = lm.fromBellDesc;
  birdeyeDesc.textContent = `${lm.desc} · 鼠标左键拖动或转头可自由调整方向`;
  btnBirdeyePause.textContent = '暂停倒计时';
  btnBirdeyeNow.textContent = '退出鸟瞰 (B)';
  updateBirdEyeRingUI();
  birdeyePanel.classList.remove('hidden');
}

function exitBirdEye(nowElapsed) {
  if (birdEye.state === 'flight' || birdEye.state === 'exiting') return;
  const lm = birdEye.landmark;
  if (lm && !lm.isManual) {
    birdEye.cooldowns.set(lm.id, nowElapsed + BIRDEYE_COOLDOWN_S);
  }
  birdEye.state = 'exiting';
  birdEye.isDragging = false;
  viewport.classList.remove('birdeye-draggable', 'birdeye-dragging');
  birdEye.transitionT = 0;
  birdEye.startPos.copy(camera.position);
  birdEye.startQuat.copy(camera.quaternion);

  // Place aircraft safely above landmark height continuing on its original heading
  const safeAlt = Math.max(flight.pos.y, (lm ? lm.realHeightM + 95 : 180));
  flight.pos.y = safeAlt;
  flight.pitch = Math.max(-0.08, Math.min(0.12, flight.pitch));
  flight.roll = 0;

  euler.set(flight.pitch, flight.heading, 0, 'YXZ');
  birdEye.exitPos.copy(flight.pos);
  birdEye.exitQuat.setFromEuler(euler);

  xianWorld.setCompassFocus(null);
  scene.fog.density = currentMapMode === 'xian' ? 0.00014 : 0.00056;
  birdeyePanel.classList.add('hidden');
  btnBirdeyeNow.textContent = '鸟瞰视角 (B)';
}

function forceCancelBirdEye() {
  birdEye.state = 'flight';
  birdEye.landmark = null;
  birdEye.paused = false;
  birdEye.isDragging = false;
  viewport.classList.remove('birdeye-draggable', 'birdeye-dragging');
  birdEye.cooldowns.clear();
  xianWorld.setCompassFocus(null);
  birdeyePanel.classList.add('hidden');
  if (typeof btnBirdeyeNow !== 'undefined' && btnBirdeyeNow) {
    btnBirdeyeNow.textContent = '鸟瞰视角 (B)';
  }
  cockpitGroup.visible = optCockpit.checked;
}

function updateBirdEyeRingUI() {
  const sec = Math.max(0, Math.ceil(birdEye.timer));
  birdeyeSec.textContent = String(sec);
  const progress = Math.max(0, Math.min(1, birdEye.timer / BIRDEYE_DURATION_S));
  birdeyeRingFg.style.strokeDashoffset = String(BIRDEYE_RING_CIRCUMFERENCE * (1 - progress));
  birdeyeRingFg.style.stroke = sec <= 5 ? '#f59e0b' : '#22d3ee';
}

function applyMapMode(mode) {
  currentMapMode = mode;
  forceCancelBirdEye();
  xianWorld.setVisible(mode === 'xian');
  wildWorld.setVisible(mode === 'wild');
  scene.fog.density = mode === 'xian' ? 0.00014 : 0.00056;
  spawnSelect.classList.toggle('hidden', mode !== 'xian');
  minimapCard.classList.toggle('hidden', mode !== 'xian');
  resetFlight();
}

function resetFlight() {
  forceCancelBirdEye();
  if (currentMapMode === 'xian') {
    const sp = XIAN_SPAWNS[currentSpawnKey] || XIAN_SPAWNS.north_axis;
    flight.pos.set(...sp.pos);
    flight.heading = sp.heading;
    flight.pitch = sp.pitch;
  } else {
    flight.pos.set(0, 260, 0);
    flight.heading = 0;
    flight.pitch = -0.02;
  }
  flight.roll = 0;
  flight.speed = cruiseSpeedMps;
  flight.afterburner = 0;
}

// ---- Remote Tracking & Keyboard State ----
const tracking = {
  headDetected: false,
  steerYaw: 0,
  steerPitch: 0,
  nose2d: null,
  gestureBoost: false,
  pipHands: [],
};

const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyC') sendCalibrate();
  if (e.code === 'KeyB') triggerManualBirdEye();
  if (e.code === 'Space' && (birdEye.state === 'entering' || birdEye.state === 'hovering')) {
    e.preventDefault();
    exitBirdEye(clock.elapsedTime);
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// ---- Left-Mouse Drag & Wheel Controls for Bird-Eye Mode ----
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (birdEye.state !== 'hovering' && birdEye.state !== 'entering') return;
  birdEye.isDragging = true;
  birdEye.lastPointerX = e.clientX;
  birdEye.lastPointerY = e.clientY;
  viewport.classList.add('birdeye-dragging');
  try {
    renderer.domElement.setPointerCapture(e.pointerId);
  } catch {
    // Ignore if synthetic event
  }
});

window.addEventListener('pointermove', (e) => {
  if (!birdEye.isDragging) return;
  if (birdEye.state !== 'hovering' && birdEye.state !== 'entering') {
    birdEye.isDragging = false;
    viewport.classList.remove('birdeye-dragging');
    return;
  }
  const dx = e.clientX - birdEye.lastPointerX;
  const dy = e.clientY - birdEye.lastPointerY;
  birdEye.lastPointerX = e.clientX;
  birdEye.lastPointerY = e.clientY;

  birdEye.dragYaw -= dx * 0.0065;
  birdEye.dragPitch = Math.max(-0.45, Math.min(0.62, birdEye.dragPitch + dy * 0.005));
});

function endBirdEyeDrag(e) {
  if (!birdEye.isDragging) return;
  birdEye.isDragging = false;
  viewport.classList.remove('birdeye-dragging');
  try {
    if (e && e.pointerId !== undefined) {
      renderer.domElement.releasePointerCapture(e.pointerId);
    }
  } catch {
    // Ignore
  }
}

window.addEventListener('pointerup', endBirdEyeDrag);
window.addEventListener('pointercancel', endBirdEyeDrag);

renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    if (birdEye.state !== 'hovering') return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.08 : 0.92;
    birdEye.dragZoom = Math.max(0.42, Math.min(1.85, birdEye.dragZoom * factor));
  },
  { passive: false },
);

// ---- HUD Canvas (Artificial Horizon, Compass, Landmarks & Bird-Eye N/S/E/W) ----
const hudCanvas = document.getElementById('hud-canvas');
const hudCtx = hudCanvas.getContext('2d');
const _projVec = new THREE.Vector3();
const _toLm = new THREE.Vector3();
const _camFwd = new THREE.Vector3();

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  hudCanvas.width = Math.floor(window.innerWidth * dpr);
  hudCanvas.height = Math.floor(window.innerHeight * dpr);
  hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function drawBirdEyeCardinalOverlay(w, h) {
  const lm = birdEye.landmark;
  if (!lm) return;

  // Match ground compass ring radius so N/S/E/W markers stay large and clear at high altitude
  const radius = getBirdEyeCompassRadius(lm);
  const centerY = 1.8 + Math.min(lm.realHeightM * 0.3, 18);

  // Project true 3D geographic N / S / E / W points around the observed landmark
  const cardinals = [
    { label: '北 N', x: lm.x, y: centerY, z: lm.z - radius, color: '#f87171', bg: 'rgba(127, 29, 29, 0.88)' },
    { label: '南 S', x: lm.x, y: centerY, z: lm.z + radius, color: '#38bdf8', bg: 'rgba(12, 74, 110, 0.85)' },
    { label: '西 W', x: lm.x - radius, y: centerY, z: lm.z, color: '#34d399', bg: 'rgba(6, 78, 59, 0.85)' },
    { label: '东 E', x: lm.x + radius, y: centerY, z: lm.z, color: '#fbbf24', bg: 'rgba(120, 53, 15, 0.85)' },
  ];

  // Center point projection
  const centerProj = _projVec.set(lm.x, centerY, lm.z).project(camera);
  const cVisible = centerProj.z <= 1;
  const cx = (centerProj.x * 0.5 + 0.5) * w;
  const cy = (-centerProj.y * 0.5 + 0.5) * h;

  hudCtx.save();
  for (const dir of cardinals) {
    _projVec.set(dir.x, dir.y, dir.z).project(camera);
    if (_projVec.z > 1) continue;
    let sx = (_projVec.x * 0.5 + 0.5) * w;
    let sy = (-_projVec.y * 0.5 + 0.5) * h;

    // Clamp gently inside visible viewport margins so kids always see all 4 directions
    sx = Math.max(54, Math.min(w - 54, sx));
    sy = Math.max(96, Math.min(h - 90, sy));

    if (cVisible) {
      hudCtx.strokeStyle = dir.color;
      hudCtx.globalAlpha = 0.6;
      hudCtx.lineWidth = 2.0;
      hudCtx.setLineDash([7, 5]);
      hudCtx.beginPath();
      hudCtx.moveTo(cx, cy);
      hudCtx.lineTo(sx, sy);
      hudCtx.stroke();
      hudCtx.setLineDash([]);
      hudCtx.globalAlpha = 1.0;
    }

    // Large, crisp screen-space pill badge for 东/南/西/北 (constant readable size at any altitude)
    const bw = 74;
    const bh = 34;
    hudCtx.fillStyle = dir.bg;
    hudCtx.strokeStyle = dir.color;
    hudCtx.lineWidth = 2.2;
    hudCtx.beginPath();
    hudCtx.roundRect(sx - bw / 2, sy - bh / 2, bw, bh, 17);
    hudCtx.fill();
    hudCtx.stroke();

    hudCtx.fillStyle = '#ffffff';
    hudCtx.font = '700 15.5px system-ui, "PingFang SC", sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.textBaseline = 'middle';
    hudCtx.fillText(dir.label, sx, sy + 1);
  }
  hudCtx.restore();
}

function drawLandmarkBeacons(w, h) {
  if (currentMapMode !== 'xian' || !optBeacons.checked) return;

  camera.getWorldDirection(_camFwd);
  const candidates = [];

  for (const lm of XIAN_LANDMARKS) {
    if (birdEye.landmark && lm.id === birdEye.landmark.id && birdEye.state !== 'flight') continue;
    _toLm.set(lm.x - camera.position.x, lm.y - camera.position.y, lm.z - camera.position.z);
    const distWorld = _toLm.length();
    if (distWorld > 12500 || distWorld < 55) continue;

    if (_toLm.dot(_camFwd) <= 0) continue;

    _projVec.set(lm.x, lm.y + 18, lm.z).project(camera);
    if (_projVec.z > 1) continue;

    const sx = (_projVec.x * 0.5 + 0.5) * w;
    const sy = (-_projVec.y * 0.5 + 0.5) * h;
    if (sx < 60 || sx > w - 60 || sy < 78 || sy > h - 90) continue;

    candidates.push({ lm, distRealM: distWorld * REAL_METERS_PER_UNIT, sx, sy });
  }

  candidates.sort((a, b) => a.distRealM - b.distRealM);
  const placed = [];

  for (const c of candidates) {
    const tooClose = placed.some((p) => Math.abs(p.sx - c.sx) < 132 && Math.abs(p.sy - c.sy) < 38);
    if (tooClose) continue;
    placed.push(c);
    if (placed.length >= 11) break;

    const distStr = c.distRealM >= 1000
      ? `${(c.distRealM / 1000).toFixed(1)} km`
      : `${Math.round(c.distRealM)} m`;
    const heightTag = c.lm.birdEye ? ` · 高${Math.round(c.lm.realHeightM)}m` : '';
    const labelText = `${c.lm.name}${heightTag} · ${distStr}`;

    hudCtx.save();
    hudCtx.strokeStyle = c.lm.color;
    hudCtx.fillStyle = c.lm.color;
    hudCtx.lineWidth = 1.8;

    hudCtx.beginPath();
    hudCtx.moveTo(c.sx, c.sy - 7);
    hudCtx.lineTo(c.sx + 7, c.sy);
    hudCtx.lineTo(c.sx, c.sy + 7);
    hudCtx.lineTo(c.sx - 7, c.sy);
    hudCtx.closePath();
    hudCtx.stroke();

    hudCtx.font = '700 15px system-ui, "PingFang SC", sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.textBaseline = 'middle';
    const textW = hudCtx.measureText(labelText).width;
    const padX = 8;
    const boxY = c.sy - 23;

    // Subtle dark pill behind landmark text so enlarged labels are ultra crisp
    hudCtx.fillStyle = 'rgba(6, 12, 24, 0.72)';
    hudCtx.beginPath();
    hudCtx.roundRect(c.sx - textW / 2 - padX, boxY - 12, textW + padX * 2, 24, 7);
    hudCtx.fill();

    hudCtx.fillStyle = c.lm.color;
    hudCtx.fillText(labelText, c.sx, boxY);
    hudCtx.restore();
  }
}

function drawHud(aglMeters, terrainWarn) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const cx = w * 0.5;
  const cy = h * 0.5;
  hudCtx.clearRect(0, 0, w, h);

  drawLandmarkBeacons(w, h);

  if (birdEye.state === 'entering' || birdEye.state === 'hovering') {
    drawBirdEyeCardinalOverlay(w, h);
    return;
  }

  const hudColor = terrainWarn ? 'rgba(248, 113, 113, 0.92)' : 'rgba(74, 222, 128, 0.85)';
  hudCtx.strokeStyle = hudColor;
  hudCtx.fillStyle = hudColor;
  hudCtx.lineWidth = 1.6;
  hudCtx.font = '600 12px ui-monospace, Consolas, monospace';

  hudCtx.beginPath();
  hudCtx.moveTo(cx - 22, cy);
  hudCtx.lineTo(cx - 9, cy);
  hudCtx.lineTo(cx - 4, cy + 6);
  hudCtx.lineTo(cx, cy);
  hudCtx.lineTo(cx + 4, cy + 6);
  hudCtx.lineTo(cx + 9, cy);
  hudCtx.lineTo(cx + 22, cy);
  hudCtx.stroke();

  hudCtx.save();
  hudCtx.translate(cx, cy);
  hudCtx.rotate(flight.roll);
  const pxPerRad = 290;
  const pitchOffset = flight.pitch * pxPerRad;

  hudCtx.beginPath();
  hudCtx.rect(-190, -145, 380, 290);
  hudCtx.clip();

  hudCtx.beginPath();
  hudCtx.moveTo(-125, pitchOffset);
  hudCtx.lineTo(-28, pitchOffset);
  hudCtx.moveTo(28, pitchOffset);
  hudCtx.lineTo(125, pitchOffset);
  hudCtx.stroke();

  for (let deg = -40; deg <= 40; deg += 10) {
    if (deg === 0) continue;
    const y = pitchOffset - (deg * Math.PI / 180) * pxPerRad;
    hudCtx.beginPath();
    if (deg < 0) hudCtx.setLineDash([5, 4]);
    else hudCtx.setLineDash([]);
    hudCtx.moveTo(-68, y);
    hudCtx.lineTo(-30, y);
    hudCtx.moveTo(30, y);
    hudCtx.lineTo(68, y);
    hudCtx.stroke();
    hudCtx.setLineDash([]);
    hudCtx.textAlign = 'right';
    hudCtx.fillText(`${deg}°`, -74, y + 4);
  }
  hudCtx.restore();

  const headingDeg = (((-flight.heading * 180) / Math.PI) % 360 + 360) % 360;
  hudCtx.save();
  hudCtx.beginPath();
  hudCtx.rect(cx - 140, 72, 280, 32);
  hudCtx.clip();
  const pxPerDeg = 4.5;
  for (let d = -40; d <= 40; d += 5) {
    const tickDeg = Math.round((headingDeg + d) / 5) * 5;
    const x = cx + (tickDeg - headingDeg) * pxPerDeg;
    const isMajor = tickDeg % 15 === 0;
    hudCtx.beginPath();
    hudCtx.moveTo(x, 86);
    hudCtx.lineTo(x, isMajor ? 95 : 91);
    hudCtx.stroke();
    if (isMajor) {
      const norm = ((tickDeg % 360) + 360) % 360;
      hudCtx.textAlign = 'center';
      hudCtx.fillText(String(norm).padStart(3, '0'), x, 83);
    }
  }
  hudCtx.restore();
  hudCtx.textAlign = 'center';
  hudCtx.fillText(`HDG ${String(Math.round(headingDeg)).padStart(3, '0')}°`, cx, 114);

  const kmh = Math.round(flight.speed * 3.6);
  hudCtx.strokeRect(cx - 265, cy - 22, 74, 34);
  hudCtx.textAlign = 'right';
  hudCtx.fillText(`${kmh}`, cx - 199, cy - 5);
  hudCtx.font = '500 10px system-ui, sans-serif';
  hudCtx.fillText('KM/H', cx - 199, cy + 8);

  hudCtx.font = '600 12px ui-monospace, Consolas, monospace';
  hudCtx.strokeRect(cx + 191, cy - 22, 78, 34);
  hudCtx.textAlign = 'left';
  hudCtx.fillText(`${Math.round(flight.pos.y)}m`, cx + 198, cy - 5);
  hudCtx.font = '500 10px system-ui, sans-serif';
  hudCtx.fillText(`距地 ${Math.round(aglMeters)}m`, cx + 198, cy + 8);

  if (terrainWarn) {
    hudCtx.font = '700 20px system-ui, sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.fillStyle = '#f87171';
    hudCtx.fillText('▲ PULL UP · 请抬头拉升 ▲', cx, cy + 115);
  }
}

// ---- Left-Side Xi'an Minimap (Bell Tower Centered + Ming Wall + Directional Fighter Jet Icon) ----
const minimapCard = document.getElementById('minimap-card');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas.getContext('2d');
const minimapScaleLabel = document.getElementById('minimap-scale');
const minimapHeadingLabel = document.getElementById('minimap-heading');

const HEADING_NAMES_8 = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

const MINIMAP_KEY_IDS = new Set([
  'dayanta',
  'xiaoyanta',
  'tv_tower',
  'daming',
  'north_station',
  'east_station',
  'nwu_changan',
  'xidian',
  'airport',
  'gaoxin',
]);

function drawMinimap(elapsed) {
  if (currentMapMode !== 'xian') return;

  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const cx = w * 0.5;
  const cy = h * 0.5;
  minimapCtx.clearRect(0, 0, w, h);

  const planeX = flight.pos.x;
  const planeZ = flight.pos.z;
  const maxCoord = Math.max(Math.abs(planeX), Math.abs(planeZ));
  const halfSpan = Math.max(3200, maxCoord * 1.18);
  const scale = (w * 0.44) / halfSpan;

  const toMx = (wx) => cx + wx * scale;
  const toMy = (wz) => cy + wz * scale;

  const headingDeg = (((-flight.heading * 180) / Math.PI) % 360 + 360) % 360;
  const dirName = HEADING_NAMES_8[Math.round(headingDeg / 45) % 8];
  minimapHeadingLabel.textContent = `朝${dirName}飞 ${String(Math.round(headingDeg)).padStart(3, '0')}°`;

  const radiusKm = ((halfSpan * REAL_METERS_PER_UNIT) / 1000).toFixed(1);
  minimapScaleLabel.textContent = `半径 ${radiusKm} km`;

  // Background radar grid & N/S/E/W crosshairs centered on Bell Tower
  minimapCtx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  minimapCtx.lineWidth = 1;
  minimapCtx.beginPath();
  minimapCtx.moveTo(cx, 14);
  minimapCtx.lineTo(cx, h - 14);
  minimapCtx.moveTo(14, cy);
  minimapCtx.lineTo(w - 14, cy);
  minimapCtx.stroke();

  minimapCtx.beginPath();
  minimapCtx.arc(cx, cy, w * 0.24, 0, Math.PI * 2);
  minimapCtx.arc(cx, cy, w * 0.43, 0, Math.PI * 2);
  minimapCtx.stroke();

  // Ming City Wall rectangle (exact bounds around Bell Tower)
  const wx1 = toMx(MING_WALL_BOUNDS.westX);
  const wx2 = toMx(MING_WALL_BOUNDS.eastX);
  const wy1 = toMy(MING_WALL_BOUNDS.northZ);
  const wy2 = toMy(MING_WALL_BOUNDS.southZ);

  minimapCtx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  minimapCtx.strokeStyle = '#fbbf24';
  minimapCtx.lineWidth = 2.2;
  minimapCtx.fillRect(wx1, wy1, wx2 - wx1, wy2 - wy1);
  minimapCtx.strokeRect(wx1, wy1, wx2 - wx1, wy2 - wy1);

  // Key surrounding landmarks
  for (const lm of XIAN_LANDMARKS) {
    if (!MINIMAP_KEY_IDS.has(lm.id)) continue;
    const lx = toMx(lm.x);
    const ly = toMy(lm.z);
    if (lx < 12 || lx > w - 12 || ly < 16 || ly > h - 12) continue;
    minimapCtx.fillStyle = lm.color;
    minimapCtx.beginPath();
    minimapCtx.arc(lx, ly, 2.5, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // Bell Tower center marker
  minimapCtx.fillStyle = '#4ade80';
  minimapCtx.beginPath();
  minimapCtx.arc(cx, cy, 3.6, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.fillStyle = '#dcfce7';
  minimapCtx.font = '700 10.5px system-ui, "PingFang SC", sans-serif';
  minimapCtx.textAlign = 'center';
  minimapCtx.fillText('钟楼', cx, cy + 12);

  // N/S/W/E indicators on minimap edges
  minimapCtx.fillStyle = '#f87171';
  minimapCtx.font = '700 11px system-ui, sans-serif';
  minimapCtx.textAlign = 'center';
  minimapCtx.fillText('北', cx, 10);
  minimapCtx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  minimapCtx.fillText('南', cx, h - 8);
  minimapCtx.fillText('西', 10, cy + 3);
  minimapCtx.fillText('东', w - 10, cy + 3);

  // Directional Fighter Jet Icon + Forward View Cone + Dashed Course Line
  const px = Math.max(12, Math.min(w - 12, toMx(planeX)));
  const py = Math.max(12, Math.min(h - 12, toMy(planeZ)));
  const pulse = 0.5 + 0.5 * Math.sin(elapsed * 6.5);

  // On 2D canvas (+Y down, -Y up): heading=0 faces North (-Y), headingDeg rotates clockwise
  const rotRad = (headingDeg * Math.PI) / 180;

  minimapCtx.save();
  minimapCtx.translate(px, py);
  minimapCtx.rotate(rotRad);

  // Translucent forward vision/flight cone pointing along nose (-Y)
  const coneGrad = minimapCtx.createRadialGradient(0, 0, 2, 0, 0, 44);
  coneGrad.addColorStop(0, 'rgba(248, 113, 113, 0.42)');
  coneGrad.addColorStop(1, 'rgba(248, 113, 113, 0.0)');
  minimapCtx.fillStyle = coneGrad;
  minimapCtx.beginPath();
  minimapCtx.moveTo(0, 0);
  minimapCtx.arc(0, 0, 44, -Math.PI * 0.5 - 0.36, -Math.PI * 0.5 + 0.36);
  minimapCtx.closePath();
  minimapCtx.fill();

  // Dashed forward course line
  minimapCtx.strokeStyle = 'rgba(252, 165, 165, 0.85)';
  minimapCtx.lineWidth = 1.5;
  minimapCtx.setLineDash([4, 3]);
  minimapCtx.beginPath();
  minimapCtx.moveTo(0, -10);
  minimapCtx.lineTo(0, -38);
  minimapCtx.stroke();
  minimapCtx.setLineDash([]);

  // Soft pulsing radar halo around jet
  minimapCtx.strokeStyle = `rgba(248, 113, 113, ${(0.8 - pulse * 0.55).toFixed(2)})`;
  minimapCtx.lineWidth = 1.6;
  minimapCtx.beginPath();
  minimapCtx.arc(0, 0, 9 + pulse * 6, 0, Math.PI * 2);
  minimapCtx.stroke();

  // Crisp fighter jet silhouette (nose at y = -11, swept delta wings, twin tail)
  minimapCtx.fillStyle = '#ef4444';
  minimapCtx.strokeStyle = '#ffffff';
  minimapCtx.lineWidth = 1.2;
  minimapCtx.shadowColor = '#ef4444';
  minimapCtx.shadowBlur = 8;
  minimapCtx.beginPath();
  minimapCtx.moveTo(0, -11);   // Nose tip
  minimapCtx.lineTo(2.5, -3);  // Forward fuselage right
  minimapCtx.lineTo(9.5, 4);   // Right wingtip
  minimapCtx.lineTo(8.5, 6.5);
  minimapCtx.lineTo(2.2, 4.5);
  minimapCtx.lineTo(4.5, 9.5); // Right tail
  minimapCtx.lineTo(0, 7.5);   // Tail notch
  minimapCtx.lineTo(-4.5, 9.5);// Left tail
  minimapCtx.lineTo(-2.2, 4.5);
  minimapCtx.lineTo(-8.5, 6.5);
  minimapCtx.lineTo(-9.5, 4);  // Left wingtip
  minimapCtx.lineTo(-2.5, -3); // Forward fuselage left
  minimapCtx.closePath();
  minimapCtx.fill();
  minimapCtx.stroke();
  minimapCtx.restore();
}

// ---- Bottom-Right Live Webcam PIP Overlay ----
const camCanvas = document.getElementById('cam-canvas');
const camCtx = camCanvas.getContext('2d');
const camPipBody = document.getElementById('cam-pip-body');
const camStatePill = document.getElementById('cam-state-pill');
let latestBitmap = null;

function drawCameraPip() {
  if (latestBitmap) {
    if (camCanvas.width !== latestBitmap.width || camCanvas.height !== latestBitmap.height) {
      camCanvas.width = latestBitmap.width;
      camCanvas.height = latestBitmap.height;
      camPipBody.style.aspectRatio = `${latestBitmap.width} / ${latestBitmap.height}`;
    }
  }
  const w = camCanvas.width;
  const h = camCanvas.height;
  camCtx.clearRect(0, 0, w, h);

  if (latestBitmap) {
    camCtx.drawImage(latestBitmap, 0, 0, w, h);
  } else {
    camCtx.fillStyle = '#040916';
    camCtx.fillRect(0, 0, w, h);
    camCtx.fillStyle = '#64748b';
    camCtx.font = '12px system-ui, sans-serif';
    camCtx.textAlign = 'center';
    camCtx.fillText('正在连接摄像头画面...', w / 2, h / 2);
  }

  if (tracking.headDetected) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    camCtx.strokeStyle = 'rgba(34, 211, 238, 0.5)';
    camCtx.lineWidth = 1.2;
    camCtx.beginPath();
    camCtx.arc(cx, cy, 18, 0, Math.PI * 2);
    camCtx.stroke();

    if (tracking.nose2d) {
      camCtx.fillStyle = '#22d3ee';
      camCtx.beginPath();
      camCtx.arc(tracking.nose2d[0] * w, tracking.nose2d[1] * h, 4, 0, Math.PI * 2);
      camCtx.fill();
    }

    if (Math.abs(tracking.steerYaw) > 0.01 || Math.abs(tracking.steerPitch) > 0.01) {
      camCtx.strokeStyle = '#4ade80';
      camCtx.lineWidth = 2.2;
      camCtx.beginPath();
      camCtx.moveTo(cx, cy);
      camCtx.lineTo(cx + tracking.steerYaw * 36, cy - tracking.steerPitch * 28);
      camCtx.stroke();
    }
  }

  for (const hand of tracking.pipHands) {
    const pts = hand.landmarks_2d;
    if (!pts || pts.length !== 21) continue;
    const active = hand.throttle_active;
    camCtx.strokeStyle = active ? '#fbbf24' : 'rgba(148, 163, 184, 0.75)';
    camCtx.lineWidth = active ? 2.2 : 1.4;
    camCtx.beginPath();
    for (const [a, b] of MP_HAND_CONNECTIONS) {
      camCtx.moveTo(pts[a][0] * w, pts[a][1] * h);
      camCtx.lineTo(pts[b][0] * w, pts[b][1] * h);
    }
    camCtx.stroke();

    camCtx.fillStyle = active ? '#fde68a' : '#e2e8f0';
    for (let i = 0; i < 21; i += 1) {
      camCtx.beginPath();
      camCtx.arc(pts[i][0] * w, pts[i][1] * h, active ? 2.6 : 1.8, 0, Math.PI * 2);
      camCtx.fill();
    }
  }
}

// ---- UI Controls & WebSocket ----
const connDot = document.getElementById('conn-dot');
const statusText = document.getElementById('status-text');
const biomeBadge = document.getElementById('biome-badge');
const throttleBadge = document.getElementById('throttle-badge');
const throttleBar = document.getElementById('throttle-bar');
const speedReadout = document.getElementById('speed-readout');
const coordReadout = document.getElementById('coord-readout');

const flyoverBanner = document.getElementById('flyover-banner');
const flyoverName = document.getElementById('flyover-name');
const flyoverDesc = document.getElementById('flyover-desc');

const birdeyePanel = document.getElementById('birdeye-panel');
const birdeyeRingFg = document.getElementById('birdeye-ring-fg');
const birdeyeSec = document.getElementById('birdeye-sec');
const birdeyeName = document.getElementById('birdeye-name');
const birdeyeHeight = document.getElementById('birdeye-height');
const birdeyeFromBell = document.getElementById('birdeye-from-bell');
const birdeyeDesc = document.getElementById('birdeye-desc');
const btnBirdeyePause = document.getElementById('btn-birdeye-pause');
const btnBirdeyeExit = document.getElementById('btn-birdeye-exit');
const btnBirdeyeNow = document.getElementById('btn-birdeye-now');

const optCruiseSpeed = document.getElementById('opt-cruise-speed');
const valCruiseSpeed = document.getElementById('val-cruise-speed');
const optSensitivity = document.getElementById('opt-sensitivity');
const valSensitivity = document.getElementById('val-sensitivity');
const optDeadzone = document.getElementById('opt-deadzone');
const valDeadzone = document.getElementById('val-deadzone');
const optBirdEye = document.getElementById('opt-birdeye');
const optBeacons = document.getElementById('opt-beacons');
const optInvertPitch = document.getElementById('opt-invert-pitch');
const optTerrainGuard = document.getElementById('opt-terrain-guard');
const optCockpit = document.getElementById('opt-cockpit');
const optCamera = document.getElementById('opt-camera');
const spawnSelect = document.getElementById('spawn-select');
const settingsCard = document.getElementById('settings-card');

const urlParams = new URLSearchParams(window.location.search);
const wsPort = urlParams.get('wsPort') || '8766';
let ws = null;

function sendCalibrate() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'calibrate' }));
  }
}

function sendConfig() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(
    JSON.stringify({
      type: 'set_config',
      sensitivity: Number(optSensitivity.value),
      deadzone_deg: Number(optDeadzone.value),
      invert_pitch: optInvertPitch.checked,
    }),
  );
}

function connectWebSocket() {
  ws = new WebSocket(`ws://127.0.0.1:${wsPort}`);
  ws.binaryType = 'arraybuffer';

  ws.addEventListener('open', () => {
    connDot.className = 'status-dot online';
    statusText.textContent = '已连接 · 转头控制方向，张开手掌即可加速';
    sendConfig();
  });

  ws.addEventListener('close', () => {
    connDot.className = 'status-dot error';
    statusText.textContent = '追踪服务已断开，正在重连...';
    tracking.headDetected = false;
    tracking.gestureBoost = false;
    setTimeout(connectWebSocket, 1500);
  });

  ws.addEventListener('message', async (event) => {
    if (event.data instanceof ArrayBuffer) {
      const bmp = await createImageBitmap(new Blob([event.data], { type: 'image/jpeg' }));
      if (latestBitmap) latestBitmap.close();
      latestBitmap = bmp;
      drawCameraPip();
      return;
    }

    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.type !== 'flight_tracking') return;

    const status = msg.status || {};
    connDot.className = status.camera_ok ? 'status-dot online' : 'status-dot';
    if (!status.camera_ok && status.message) {
      statusText.textContent = status.message;
    } else if (status.demo_mode) {
      statusText.textContent = `演示模式运行中 · ${status.fps} FPS`;
    } else {
      statusText.textContent = msg.head?.detected
        ? `头控飞行中 · ${status.fps} FPS（按 C 可重新校准中心坐姿）`
        : `未检测到人脸，请正对摄像头 · ${status.fps} FPS`;
    }

    tracking.headDetected = Boolean(msg.head?.detected);
    tracking.steerYaw = msg.head?.steer_yaw ?? 0;
    tracking.steerPitch = msg.head?.steer_pitch ?? 0;
    tracking.nose2d = msg.head?.nose_2d ?? null;
    tracking.gestureBoost = Boolean(msg.throttle?.gesture_active);
    tracking.pipHands = msg.pip_hands || [];

    if (birdEye.state === 'hovering' || birdEye.state === 'entering') {
      camStatePill.textContent = '鸟瞰转头观察';
      camStatePill.className = 'cam-pill boost';
    } else if (tracking.gestureBoost) {
      camStatePill.textContent = '手势加力中';
      camStatePill.className = 'cam-pill boost';
    } else if (tracking.headDetected) {
      camStatePill.textContent = status.demo_mode ? '演示追踪' : '头控追踪中';
      camStatePill.className = 'cam-pill';
    } else {
      camStatePill.textContent = '搜索人脸';
      camStatePill.className = 'cam-pill';
    }

    drawCameraPip();
  });
}

document.querySelectorAll('[data-sky]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-sky]').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    applySky(btn.dataset.sky);
  });
});

document.querySelectorAll('[data-map]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-map]').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    applyMapMode(btn.dataset.map);
  });
});

spawnSelect.addEventListener('change', () => {
  currentSpawnKey = spawnSelect.value;
  resetFlight();
});

btnBirdeyePause.addEventListener('click', () => {
  birdEye.paused = !birdEye.paused;
  btnBirdeyePause.textContent = birdEye.paused ? '继续倒计时' : '暂停倒计时';
});

btnBirdeyeExit.addEventListener('click', () => {
  exitBirdEye(clock.elapsedTime);
});
btnBirdeyeNow.addEventListener('click', triggerManualBirdEye);

document.getElementById('btn-calibrate').addEventListener('click', sendCalibrate);
document.getElementById('btn-toggle-settings').addEventListener('click', () => {
  settingsCard.classList.toggle('hidden');
});
document.getElementById('btn-close-settings').addEventListener('click', () => {
  settingsCard.classList.add('hidden');
});
document.getElementById('btn-reset-flight').addEventListener('click', resetFlight);

const btnAudio = document.getElementById('btn-audio');
btnAudio.addEventListener('click', () => {
  const on = audio.toggle();
  btnAudio.textContent = on ? '音效：开' : '音效：关';
});

optCruiseSpeed.addEventListener('input', () => {
  const kmh = Number(optCruiseSpeed.value);
  valCruiseSpeed.textContent = `${kmh} km/h`;
  cruiseSpeedMps = kmh / 3.6;
  maxBoostMps = Math.max(cruiseSpeedMps + 135, cruiseSpeedMps * 2.5);
});

optSensitivity.addEventListener('input', () => {
  valSensitivity.textContent = `${Number(optSensitivity.value).toFixed(1)}×`;
  sendConfig();
});
optDeadzone.addEventListener('input', () => {
  valDeadzone.textContent = `${Number(optDeadzone.value).toFixed(1)}°`;
  sendConfig();
});
optInvertPitch.addEventListener('change', sendConfig);
optCockpit.addEventListener('change', () => {
  if (birdEye.state === 'flight') {
    cockpitGroup.visible = optCockpit.checked;
  }
});
optCamera.addEventListener('change', () => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'switch_camera', index: Number(optCamera.value) }));
  }
});

applySky(currentSkyMode);
applyMapMode(currentMapMode);

// ---- Main Flight & Bird-Eye Loop ----
const clock = new THREE.Clock();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const forwardVec = new THREE.Vector3();

function updateFlyoverBanner() {
  if (currentMapMode !== 'xian' || birdEye.state !== 'flight') {
    flyoverBanner.classList.add('hidden');
    return;
  }
  let nearest = null;
  let bestDist = 360;
  for (const lm of XIAN_LANDMARKS) {
    const d = Math.hypot(flight.pos.x - lm.x, flight.pos.z - lm.z);
    if (d < bestDist) {
      bestDist = d;
      nearest = lm;
    }
  }
  if (nearest) {
    flyoverName.textContent = `${nearest.name}（高约${Math.round(nearest.realHeightM)}m）`;
    flyoverDesc.textContent = nearest.desc;
    flyoverBanner.classList.remove('hidden');
  } else {
    flyoverBanner.classList.add('hidden');
  }
}

function smoothstep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  let yawInput = tracking.headDetected ? tracking.steerYaw : 0;
  let pitchInput = tracking.headDetected ? tracking.steerPitch : 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) yawInput -= 0.75;
  if (keys.has('ArrowRight') || keys.has('KeyD')) yawInput += 0.75;
  if (keys.has('ArrowUp')) pitchInput += 0.7;
  if (keys.has('ArrowDown')) pitchInput -= 0.7;
  yawInput = Math.max(-1, Math.min(1, yawInput));
  pitchInput = Math.max(-1, Math.min(1, pitchInput));

  const boostInput = tracking.gestureBoost || keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyW');

  let agl = 120;
  let terrainWarn = false;
  let speedNorm = 0;

  if (birdEye.state === 'flight') {
    cockpitGroup.visible = optCockpit.checked;

    const targetRoll = -yawInput * 0.65;
    flight.roll += (targetRoll - flight.roll) * Math.min(1, dt * 5.0);
    flight.heading -= yawInput * 0.68 * dt;

    if (Math.abs(pitchInput) > 0.01) {
      flight.pitch += pitchInput * 0.68 * dt;
    } else {
      flight.pitch += (0 - flight.pitch) * Math.min(1, dt * 0.72);
    }
    flight.pitch = Math.max(-0.90, Math.min(0.90, flight.pitch));

    if (boostInput) {
      flight.afterburner = Math.min(1, flight.afterburner + dt * 3.0);
      flight.speed = Math.min(maxBoostMps, flight.speed + BOOST_ACCEL * dt);
    } else {
      flight.afterburner = Math.max(0, flight.afterburner - dt * 2.0);
      if (flight.speed > cruiseSpeedMps) {
        flight.speed = Math.max(cruiseSpeedMps, flight.speed - DECAY_RATE * dt);
      } else {
        flight.speed += (cruiseSpeedMps - flight.speed) * Math.min(1, dt * 2.2);
      }
    }

    euler.set(flight.pitch, flight.heading, flight.roll, 'YXZ');
    forwardVec.set(0, 0, -1).applyEuler(euler).normalize();
    flight.pos.addScaledVector(forwardVec, flight.speed * dt);
    flight.pos.y = Math.min(2600, flight.pos.y);

    const sampled = currentMapMode === 'xian'
      ? sampleXianTerrain(flight.pos.x, flight.pos.z)
      : sampleTerrain(flight.pos.x, flight.pos.z);
    const surfaceY = Math.max(0, sampled.height);
    agl = flight.pos.y - surfaceY;
    terrainWarn = agl < 40;

    if (optTerrainGuard.checked && agl < 22) {
      flight.pos.y = surfaceY + 22;
      if (flight.pitch < 0.08) flight.pitch = 0.08;
    } else if (agl < 7) {
      flight.pos.y = surfaceY + 7;
      if (flight.pitch < 0.05) flight.pitch = 0.05;
    }

    speedNorm = Math.max(0, (flight.speed - cruiseSpeedMps) / Math.max(maxBoostMps - cruiseSpeedMps, 1));
    const targetFov = 65 + speedNorm * 15;
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6.0);
    camera.updateProjectionMatrix();

    const shakeAmp = speedNorm * 0.010;
    camera.position.copy(flight.pos);
    if (shakeAmp > 0.001) {
      camera.position.x += Math.sin(elapsed * 43) * shakeAmp;
      camera.position.y += Math.cos(elapsed * 51) * shakeAmp;
    }
    camera.quaternion.setFromEuler(euler);

    const altitudeLabel = flight.pos.y > 620 ? '高空云海' : sampled.biome;
    biomeBadge.textContent = `空域：${altitudeLabel}`;

    // Check trigger for Bird-Eye Inspection Mode on famous Xi'an landmarks
    if (currentMapMode === 'xian' && optBirdEye.checked && agl < 540) {
      for (const lm of XIAN_LANDMARKS) {
        if (!lm.birdEye) continue;
        const exp = birdEye.cooldowns.get(lm.id) || 0;
        if (elapsed < exp) continue;
        const horizDist = Math.hypot(flight.pos.x - lm.x, flight.pos.z - lm.z);
        if (horizDist <= (lm.triggerRadius || 160)) {
          enterBirdEye(lm);
          break;
        }
      }
    }
  } else if (birdEye.state === 'entering') {
    cockpitGroup.visible = false;
    flight.speed += (3.0 - flight.speed) * Math.min(1, dt * 4.5);
    birdEye.transitionT += dt / 1.1;
    const s = smoothstep01(birdEye.transitionT);
    camera.position.lerpVectors(birdEye.startPos, birdEye.targetPos, s);
    camera.quaternion.slerpQuaternions(birdEye.startQuat, birdEye.targetQuat, s);
    camera.fov += (60 - camera.fov) * Math.min(1, dt * 5.0);
    camera.updateProjectionMatrix();

    if (birdEye.transitionT >= 1.0) {
      birdEye.state = 'hovering';
    }
    biomeBadge.textContent = `鸟瞰观察：${birdEye.landmark.name}`;
  } else if (birdEye.state === 'hovering') {
    cockpitGroup.visible = false;
    flight.speed += (2.0 - flight.speed) * Math.min(1, dt * 4.0);

    // Smooth head-controlled bird-eye look-around
    const targetLookYaw = yawInput * 1.0;
    const targetLookPitch = pitchInput * 1.0;
    birdEye.lookYaw += (targetLookYaw - birdEye.lookYaw) * Math.min(1, dt * 5.5);
    birdEye.lookPitch += (targetLookPitch - birdEye.lookPitch) * Math.min(1, dt * 5.5);

    computeBirdEyePose(
      birdEye.landmark,
      birdEye.entryHeading,
      birdEye.dragYaw,
      birdEye.dragPitch,
      birdEye.dragZoom,
      birdEye.lookYaw,
      birdEye.lookPitch,
      _birdCamPos,
      _birdCamQuat,
    );
    camera.position.lerp(_birdCamPos, Math.min(1, dt * 7.0));
    camera.quaternion.slerp(_birdCamQuat, Math.min(1, dt * 7.0));

    // Allow holding open-palm gesture for 0.9s to exit bird-eye early hands-free
    if (tracking.gestureBoost) {
      birdEye.gestureExitHold += dt;
      if (birdEye.gestureExitHold >= 0.9) {
        exitBirdEye(elapsed);
      }
    } else {
      birdEye.gestureExitHold = Math.max(0, birdEye.gestureExitHold - dt * 2.0);
    }

    if (!birdEye.paused && birdEye.state === 'hovering') {
      birdEye.timer -= dt;
      updateBirdEyeRingUI();
      if (birdEye.timer <= 0) {
        exitBirdEye(elapsed);
      }
    }
    biomeBadge.textContent = `鸟瞰观察：${birdEye.landmark?.name || ''}`;
  } else if (birdEye.state === 'exiting') {
    birdEye.transitionT += dt / 1.0;
    const s = smoothstep01(birdEye.transitionT);
    camera.position.lerpVectors(birdEye.startPos, birdEye.exitPos, s);
    camera.quaternion.slerpQuaternions(birdEye.startQuat, birdEye.exitQuat, s);
    camera.fov += (65 - camera.fov) * Math.min(1, dt * 5.0);
    camera.updateProjectionMatrix();
    flight.speed += (cruiseSpeedMps - flight.speed) * Math.min(1, dt * 2.2);

    if (birdEye.transitionT >= 1.0) {
      birdEye.state = 'flight';
      birdEye.landmark = null;
      cockpitGroup.visible = optCockpit.checked;
    }
  }

  streakMat.opacity = birdEye.state === 'flight' && speedNorm > 0.12 ? 0.14 + speedNorm * 0.58 : 0.0;
  if (streakMat.opacity > 0) {
    const posArr = streakGeo.attributes.position.array;
    const streakVel = (20 + speedNorm * 58) * dt;
    for (let i = 0; i < STREAK_COUNT; i += 1) {
      posArr[i * 3 + 2] += streakVel;
      if (posArr[i * 3 + 2] > 1) posArr[i * 3 + 2] = -45;
    }
    streakGeo.attributes.position.needsUpdate = true;
  }

  sunDisc.position.copy(camera.position).addScaledVector(sunLight.position, 1.8);

  if (currentMapMode === 'xian') {
    xianWorld.update(camera.position, elapsed);
  } else {
    wildWorld.update(camera.position);
  }

  const kmh = Math.round(flight.speed * 3.6);
  speedReadout.textContent = birdEye.state === 'hovering' ? '悬停观察' : `${kmh} km/h`;
  if (currentMapMode === 'xian') {
    const { lat, lon } = worldToXianLatLon(camera.position.x, camera.position.z);
    coordReadout.textContent = `${lat.toFixed(3)}°N ${lon.toFixed(3)}°E`;
  } else {
    coordReadout.textContent = `Mach ${(flight.speed / 340.3).toFixed(2)}`;
  }

  throttleBar.style.width = birdEye.state === 'hovering' ? '8%' : `${Math.round(30 + speedNorm * 70)}%`;
  if (birdEye.state === 'hovering' || birdEye.state === 'entering') {
    throttleBadge.textContent = '鸟瞰悬停中';
    throttleBadge.className = 'throttle-state boost';
  } else {
    throttleBadge.textContent = boostInput ? '加力冲刺中!' : speedNorm > 0.05 ? '回落至巡航' : '观光定速巡航';
    throttleBadge.className = boostInput ? 'throttle-state boost' : 'throttle-state';
  }

  updateFlyoverBanner();
  audio.update(birdEye.state === 'flight' ? speedNorm : 0, terrainWarn);
  drawHud(Math.max(0, agl), terrainWarn);
  drawMinimap(elapsed);
  renderer.render(scene, camera);
}

connectWebSocket();
animate();
