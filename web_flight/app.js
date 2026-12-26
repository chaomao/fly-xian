import * as THREE from './vendor/three.module.min.js';
import { InfiniteWorld, SKY_PRESETS, sampleTerrain } from './terrain.js';
import {
  XIAN_LANDMARKS,
  XIAN_SPAWNS,
  XianWorld,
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
scene.fog = new THREE.FogExp2(SKY_PRESETS.day.fogHex, 0.00024);

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.28,
  9000,
);
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
viewport.appendChild(renderer.domElement);

const ambientLight = new THREE.AmbientLight(SKY_PRESETS.day.ambientColor, SKY_PRESETS.day.ambientIntensity);
scene.add(ambientLight);

const sunLight = new THREE.DirectionalLight(SKY_PRESETS.day.sunColor, SKY_PRESETS.day.sunIntensity);
sunLight.position.copy(SKY_PRESETS.day.sunDir).multiplyScalar(1500);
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

  const cowl = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.14, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x090f1d, roughness: 0.8 }),
  );
  cowl.position.set(0, -0.38, -0.56);
  cowl.rotation.x = -0.12;
  cockpitGroup.add(cowl);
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
  sunLight.position.copy(p.sunDir).multiplyScalar(1500);
  sunDisc.material.color.setHex(p.sunColor);
}

// ---- Flight Physics (Leisurely Scenic Cruise + Gesture Boost) ----
let cruiseSpeedMps = 85;   // Default 306 km/h for comfortable scenic sightseeing
let maxBoostMps = 230;     // ~828 km/h afterburner surge
const BOOST_ACCEL = 82;
const DECAY_RATE = 28;

const flight = {
  pos: new THREE.Vector3(0, 260, -2550),
  heading: Math.PI,
  pitch: -0.05,
  roll: 0,
  speed: cruiseSpeedMps,
  afterburner: 0,
};

function applyMapMode(mode) {
  currentMapMode = mode;
  xianWorld.setVisible(mode === 'xian');
  wildWorld.setVisible(mode === 'wild');
  scene.fog.density = mode === 'xian' ? 0.00016 : 0.00056;
  spawnSelect.classList.toggle('hidden', mode !== 'xian');
  resetFlight();
}

function resetFlight() {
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
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// ---- HUD Canvas (Artificial Horizon, Compass, Xi'an Landmark Beacons) ----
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

function drawLandmarkBeacons(w, h) {
  if (currentMapMode !== 'xian' || !optBeacons.checked) return;

  camera.getWorldDirection(_camFwd);
  const candidates = [];

  for (const lm of XIAN_LANDMARKS) {
    _toLm.set(lm.x - flight.pos.x, lm.y - flight.pos.y, lm.z - flight.pos.z);
    const dist = _toLm.length();
    if (dist > 11500 || dist < 60) continue;

    // Must be in front of camera
    if (_toLm.dot(_camFwd) <= 0) continue;

    _projVec.set(lm.x, lm.y + 24, lm.z).project(camera);
    if (_projVec.z > 1) continue;

    const sx = (_projVec.x * 0.5 + 0.5) * w;
    const sy = (-_projVec.y * 0.5 + 0.5) * h;
    if (sx < 60 || sx > w - 60 || sy < 78 || sy > h - 90) continue;

    candidates.push({ lm, dist, sx, sy });
  }

  // Sort nearest first and avoid overlapping text boxes
  candidates.sort((a, b) => a.dist - b.dist);
  const placed = [];

  for (const c of candidates) {
    const tooClose = placed.some((p) => Math.abs(p.sx - c.sx) < 96 && Math.abs(p.sy - c.sy) < 30);
    if (tooClose) continue;
    placed.push(c);
    if (placed.length >= 12) break;

    const distStr = c.dist >= 1000 ? `${(c.dist / 1000).toFixed(1)} km` : `${Math.round(c.dist)} m`;
    hudCtx.save();
    hudCtx.strokeStyle = c.lm.color;
    hudCtx.fillStyle = c.lm.color;
    hudCtx.lineWidth = 1.4;

    // Diamond beacon icon
    hudCtx.beginPath();
    hudCtx.moveTo(c.sx, c.sy - 6);
    hudCtx.lineTo(c.sx + 6, c.sy);
    hudCtx.lineTo(c.sx, c.sy + 6);
    hudCtx.lineTo(c.sx - 6, c.sy);
    hudCtx.closePath();
    hudCtx.stroke();

    hudCtx.font = '600 11.5px system-ui, "PingFang SC", sans-serif';
    hudCtx.textAlign = 'center';
    hudCtx.shadowColor = 'rgba(0,0,0,0.85)';
    hudCtx.shadowBlur = 4;
    hudCtx.fillText(`${c.lm.name} · ${distStr}`, c.sx, c.sy - 11);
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

  const hudColor = terrainWarn ? 'rgba(248, 113, 113, 0.92)' : 'rgba(74, 222, 128, 0.85)';
  hudCtx.strokeStyle = hudColor;
  hudCtx.fillStyle = hudColor;
  hudCtx.lineWidth = 1.6;
  hudCtx.font = '600 12px ui-monospace, Consolas, monospace';

  // Center aircraft boresight
  hudCtx.beginPath();
  hudCtx.moveTo(cx - 22, cy);
  hudCtx.lineTo(cx - 9, cy);
  hudCtx.lineTo(cx - 4, cy + 6);
  hudCtx.lineTo(cx, cy);
  hudCtx.lineTo(cx + 4, cy + 6);
  hudCtx.lineTo(cx + 9, cy);
  hudCtx.lineTo(cx + 22, cy);
  hudCtx.stroke();

  // Artificial horizon & pitch ladder aligned with 3D world horizon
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

  // Top Heading Compass Tape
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

  // Left Airspeed Box
  const kmh = Math.round(flight.speed * 3.6);
  hudCtx.strokeRect(cx - 265, cy - 22, 74, 34);
  hudCtx.textAlign = 'right';
  hudCtx.fillText(`${kmh}`, cx - 199, cy - 5);
  hudCtx.font = '500 10px system-ui, sans-serif';
  hudCtx.fillText('KM/H', cx - 199, cy + 8);

  // Right Altitude Box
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

const optCruiseSpeed = document.getElementById('opt-cruise-speed');
const valCruiseSpeed = document.getElementById('val-cruise-speed');
const optSensitivity = document.getElementById('opt-sensitivity');
const valSensitivity = document.getElementById('val-sensitivity');
const optDeadzone = document.getElementById('opt-deadzone');
const valDeadzone = document.getElementById('val-deadzone');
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

    if (tracking.gestureBoost) {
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
  maxBoostMps = Math.max(cruiseSpeedMps + 135, cruiseSpeedMps * 2.4);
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
  cockpitGroup.visible = optCockpit.checked;
});
optCamera.addEventListener('change', () => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'switch_camera', index: Number(optCamera.value) }));
  }
});

applySky(currentSkyMode);
applyMapMode(currentMapMode);

// ---- Main Flight Loop ----
const clock = new THREE.Clock();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const forwardVec = new THREE.Vector3();

function updateFlyoverBanner() {
  if (currentMapMode !== 'xian') {
    flyoverBanner.classList.add('hidden');
    return;
  }
  let nearest = null;
  let bestDist = 420;
  for (const lm of XIAN_LANDMARKS) {
    const d = Math.hypot(flight.pos.x - lm.x, flight.pos.z - lm.z);
    if (d < bestDist) {
      bestDist = d;
      nearest = lm;
    }
  }
  if (nearest) {
    flyoverName.textContent = nearest.name;
    flyoverDesc.textContent = nearest.desc;
    flyoverBanner.classList.remove('hidden');
  } else {
    flyoverBanner.classList.add('hidden');
  }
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

  const targetRoll = -yawInput * 0.65;
  flight.roll += (targetRoll - flight.roll) * Math.min(1, dt * 5.0);
  flight.heading -= yawInput * 0.68 * dt;

  if (Math.abs(pitchInput) > 0.01) {
    flight.pitch += pitchInput * 0.68 * dt;
  } else {
    flight.pitch += (0 - flight.pitch) * Math.min(1, dt * 0.72);
  }
  flight.pitch = Math.max(-0.90, Math.min(0.90, flight.pitch));

  const boostInput = tracking.gestureBoost || keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyW');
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
  const agl = flight.pos.y - surfaceY;
  const terrainWarn = agl < 40;

  if (optTerrainGuard.checked && agl < 22) {
    flight.pos.y = surfaceY + 22;
    if (flight.pitch < 0.08) flight.pitch = 0.08;
  } else if (agl < 7) {
    flight.pos.y = surfaceY + 7;
    if (flight.pitch < 0.05) flight.pitch = 0.05;
  }

  const speedNorm = Math.max(0, (flight.speed - cruiseSpeedMps) / Math.max(maxBoostMps - cruiseSpeedMps, 1));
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

  streakMat.opacity = speedNorm > 0.12 ? 0.14 + speedNorm * 0.58 : 0.0;
  if (streakMat.opacity > 0) {
    const posArr = streakGeo.attributes.position.array;
    const streakVel = (20 + speedNorm * 58) * dt;
    for (let i = 0; i < STREAK_COUNT; i += 1) {
      posArr[i * 3 + 2] += streakVel;
      if (posArr[i * 3 + 2] > 1) posArr[i * 3 + 2] = -45;
    }
    streakGeo.attributes.position.needsUpdate = true;
  }

  sunDisc.position.copy(flight.pos).addScaledVector(sunLight.position, 1.8);

  if (currentMapMode === 'xian') {
    xianWorld.update(flight.pos, elapsed);
  } else {
    wildWorld.update(flight.pos);
  }

  const kmh = Math.round(flight.speed * 3.6);
  speedReadout.textContent = `${kmh} km/h`;
  if (currentMapMode === 'xian') {
    const { lat, lon } = worldToXianLatLon(flight.pos.x, flight.pos.z);
    coordReadout.textContent = `${lat.toFixed(3)}°N ${lon.toFixed(3)}°E`;
  } else {
    coordReadout.textContent = `Mach ${(flight.speed / 340.3).toFixed(2)}`;
  }

  throttleBar.style.width = `${Math.round(30 + speedNorm * 70)}%`;
  throttleBadge.textContent = boostInput ? '加力冲刺中!' : speedNorm > 0.05 ? '回落至巡航' : '观光定速巡航';
  throttleBadge.className = boostInput ? 'throttle-state boost' : 'throttle-state';

  const altitudeLabel = flight.pos.y > 620 ? '高空云海' : sampled.biome;
  biomeBadge.textContent = `空域：${altitudeLabel}`;

  updateFlyoverBanner();
  audio.update(speedNorm, terrainWarn);
  drawHud(Math.max(0, agl), terrainWarn);
  renderer.render(scene, camera);
}

connectWebSocket();
animate();
