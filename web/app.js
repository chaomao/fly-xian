import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';

// Canonical OpenXR 26-joint skeletal connections (matching tracker/geometry.py)
const OPENXR_CONNECTIONS = [
  [1, 2], [2, 3], [3, 4], [4, 5],
  [1, 6], [6, 7], [7, 8], [8, 9], [9, 10],
  [1, 11], [11, 12], [12, 13], [13, 14], [14, 15],
  [1, 16], [16, 17], [17, 18], [18, 19], [19, 20],
  [1, 21], [21, 22], [22, 23], [23, 24], [24, 25],
  [7, 12], [12, 17], [17, 22],
];

// MediaPipe 21-landmark connections for 2D PIP overlay
const MP_HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const FINGERTIP_INDICES = new Set([5, 10, 15, 20, 25]);

// ---- Three.js Scene Setup ----
const viewport = document.getElementById('viewport');
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x060b18, 0.35);

const camera = new THREE.PerspectiveCamera(
  52,
  window.innerWidth / window.innerHeight,
  0.03,
  20,
);
const DEFAULT_CAM_POS = new THREE.Vector3(0, 0.14, 0.56);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.0, -0.34);
camera.position.copy(DEFAULT_CAM_POS);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.copy(DEFAULT_CAM_TARGET);
controls.update();

// Lighting
scene.add(new THREE.AmbientLight(0x88b4ff, 0.75));
const keyLight = new THREE.DirectionalLight(0xa5f3fc, 1.4);
keyLight.position.set(1.2, 1.8, 1.4);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.8);
rimLight.position.set(-1.4, 0.6, -1.2);
scene.add(rimLight);

// Depth-calibrated floor grid & reference planes
const worldGroup = new THREE.Group();
scene.add(worldGroup);

const gridHelper = new THREE.GridHelper(2.8, 28, 0x1d4ed8, 0x0f2547);
gridHelper.position.set(0, -0.26, -0.35);
worldGroup.add(gridHelper);

const depthRingGeo = new THREE.RingGeometry(0.18, 0.184, 48);
depthRingGeo.rotateX(-Math.PI / 2);
[-0.1, -0.3, -0.5, -0.7].forEach((zPos, i) => {
  const mat = new THREE.MeshBasicMaterial({
    color: i === 1 ? 0x22d3ee : 0x1e3a5f,
    transparent: true,
    opacity: i === 1 ? 0.45 : 0.25,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(depthRingGeo, mat);
  ring.position.set(0, -0.258, zPos);
  worldGroup.add(ring);
});

// ---- Interactive 3D Workspace Objects ----
const INITIAL_OBJECTS = [
  { name: '全息方块', kind: 'box', color: 0x22d3ee, pos: [-0.18, 0.02, -0.30] },
  { name: '能量核心', kind: 'sphere', color: 0x38bdf8, pos: [0.0, 0.04, -0.38] },
  { name: '棱镜晶体', kind: 'octa', color: 0x2dd4bf, pos: [0.18, 0.02, -0.30] },
  { name: '悬浮光环', kind: 'torus', color: 0xa78bfa, pos: [0.0, -0.10, -0.24] },
];

const interactables = INITIAL_OBJECTS.map((spec) => {
  let geo;
  if (spec.kind === 'box') geo = new THREE.BoxGeometry(0.068, 0.068, 0.068);
  else if (spec.kind === 'sphere') geo = new THREE.IcosahedronGeometry(0.044, 2);
  else if (spec.kind === 'octa') geo = new THREE.OctahedronGeometry(0.048, 0);
  else geo = new THREE.TorusGeometry(0.042, 0.013, 16, 40);

  const mat = new THREE.MeshStandardMaterial({
    color: spec.color,
    emissive: spec.color,
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.35,
    transparent: true,
    opacity: 0.9,
  });
  const mesh = new THREE.Mesh(geo, mat);
  const wire = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.5 }),
  );
  mesh.add(wire);
  mesh.position.set(...spec.pos);
  worldGroup.add(mesh);

  return {
    mesh,
    mat,
    baseColor: new THREE.Color(spec.color),
    homePos: new THREE.Vector3(...spec.pos),
    grabbedBy: null,
    grabOffset: new THREE.Vector3(),
  };
});

function resetInteractables() {
  for (const item of interactables) {
    item.grabbedBy = null;
    item.mesh.position.copy(item.homePos);
    item.mesh.rotation.set(0, 0, 0);
    item.mat.emissive.copy(item.baseColor);
    item.mat.emissiveIntensity = 0.25;
  }
}

// ---- Holographic 26-Joint Hand Rigs ----
function createHandRig(colorHex) {
  const group = new THREE.Group();
  group.visible = false;
  worldGroup.add(group);

  const jointGeo = new THREE.SphereGeometry(1, 16, 16);
  const jointMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.75,
    roughness: 0.2,
    metalness: 0.1,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: colorHex,
    emissiveIntensity: 1.35,
    roughness: 0.15,
  });

  const jointMeshes = [];
  const axesHelpers = [];
  for (let i = 0; i < 26; i += 1) {
    const isTip = FINGERTIP_INDICES.has(i);
    const isPalm = i === 0 || i === 1;
    const radius = isPalm ? 0.0095 : isTip ? 0.0085 : 0.007;
    const m = new THREE.Mesh(jointGeo, isTip ? tipMat : jointMat);
    m.scale.setScalar(radius);
    group.add(m);

    const axes = new THREE.AxesHelper(0.022);
    axes.visible = false;
    m.add(axes);
    axesHelpers.push(axes);
    jointMeshes.push(m);
  }

  const boneGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 1, 10);
  const boneMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.78,
    roughness: 0.25,
  });

  const boneMeshes = OPENXR_CONNECTIONS.map(() => {
    const mesh = new THREE.Mesh(boneGeo, boneMat);
    group.add(mesh);
    return mesh;
  });

  // Pinch indicator halo between thumb tip (5) and index tip (10)
  const pinchRing = new THREE.Mesh(
    new THREE.RingGeometry(0.012, 0.016, 32),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    }),
  );
  group.add(pinchRing);

  return {
    group,
    jointMeshes,
    axesHelpers,
    boneMeshes,
    jointMat,
    boneMat,
    pinchRing,
    baseColor: new THREE.Color(colorHex),
    activeGrab: null,
  };
}

const handRigs = {
  Left: createHandRig(0x38bdf8),
  Right: createHandRig(0x2dd4bf),
};

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _pinchCenter = new THREE.Vector3();

let showJointAxes = false;

function updateHandRig(label, handData) {
  const rig = handRigs[label];
  if (!rig) return;

  if (!handData) {
    rig.group.visible = false;
    if (rig.activeGrab) {
      rig.activeGrab.grabbedBy = null;
      rig.activeGrab = null;
    }
    return;
  }

  rig.group.visible = true;
  const joints = handData.joints;
  const quats = handData.orientations;

  for (let i = 0; i < 26; i += 1) {
    const [x, y, z] = joints[i];
    const [qx, qy, qz, qw] = quats[i];
    const mesh = rig.jointMeshes[i];
    mesh.position.set(x, y, z);
    mesh.quaternion.set(qx, qy, qz, qw);
    rig.axesHelpers[i].visible = showJointAxes;
  }

  for (let b = 0; b < OPENXR_CONNECTIONS.length; b += 1) {
    const [iA, iB] = OPENXR_CONNECTIONS[b];
    _vA.set(...joints[iA]);
    _vB.set(...joints[iB]);
    const len = _vA.distanceTo(_vB);
    const bone = rig.boneMeshes[b];
    if (len < 1e-4) {
      bone.visible = false;
      continue;
    }
    bone.visible = true;
    _mid.addVectors(_vA, _vB).multiplyScalar(0.5);
    _dir.subVectors(_vB, _vA).normalize();
    _quat.setFromUnitVectors(_up, _dir);
    bone.position.copy(_mid);
    bone.quaternion.copy(_quat);
    bone.scale.set(1, len, 1);
  }

  // Pinch indicator + object grab interaction
  const thumbTip = joints[5];
  const indexTip = joints[10];
  _pinchCenter.set(
    0.5 * (thumbTip[0] + indexTip[0]),
    0.5 * (thumbTip[1] + indexTip[1]),
    0.5 * (thumbTip[2] + indexTip[2]),
  );
  const indexPinch = handData.pinch?.index ?? 0;

  rig.pinchRing.position.copy(_pinchCenter);
  rig.pinchRing.quaternion.copy(camera.quaternion);
  const ringScale = 1.35 - 0.65 * indexPinch;
  rig.pinchRing.scale.setScalar(ringScale);
  rig.pinchRing.material.opacity = indexPinch > 0.25 ? 0.25 + 0.75 * indexPinch : 0.0;

  const pinchColor = rig.baseColor.clone().lerp(new THREE.Color(0xf59e0b), indexPinch);
  rig.jointMat.emissive.copy(pinchColor);
  rig.boneMat.emissive.copy(pinchColor);

  // Hysteresis pinch grab: engage >= 0.62, release < 0.42
  if (rig.activeGrab) {
    if (indexPinch < 0.42) {
      rig.activeGrab.grabbedBy = null;
      rig.activeGrab.mat.emissive.copy(rig.activeGrab.baseColor);
      rig.activeGrab.mat.emissiveIntensity = 0.25;
      rig.activeGrab = null;
    } else {
      rig.activeGrab.mesh.position.copy(_pinchCenter).add(rig.activeGrab.grabOffset);
      rig.activeGrab.mat.emissive.setHex(0xf59e0b);
      rig.activeGrab.mat.emissiveIntensity = 0.75;
    }
  } else if (indexPinch >= 0.62) {
    let best = null;
    let bestDist = 0.095;
    for (const item of interactables) {
      if (item.grabbedBy && item.grabbedBy !== label) continue;
      const d = item.mesh.position.distanceTo(_pinchCenter);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    if (best) {
      best.grabbedBy = label;
      best.grabOffset.subVectors(best.mesh.position, _pinchCenter);
      rig.activeGrab = best;
    }
  }
}

// ---- 2D PIP Canvas Rendering ----
const pipCanvas = document.getElementById('pip-canvas');
const pipCtx = pipCanvas.getContext('2d');
let latestPreviewBitmap = null;
let latestHands2D = [];

const pipStage = document.querySelector('.pip-stage');

function drawPipFrame() {
  if (latestPreviewBitmap) {
    if (
      pipCanvas.width !== latestPreviewBitmap.width ||
      pipCanvas.height !== latestPreviewBitmap.height
    ) {
      pipCanvas.width = latestPreviewBitmap.width;
      pipCanvas.height = latestPreviewBitmap.height;
      pipStage.style.aspectRatio = `${latestPreviewBitmap.width} / ${latestPreviewBitmap.height}`;
    }
  }
  const w = pipCanvas.width;
  const h = pipCanvas.height;
  pipCtx.clearRect(0, 0, w, h);

  if (latestPreviewBitmap) {
    pipCtx.drawImage(latestPreviewBitmap, 0, 0, w, h);
  } else {
    pipCtx.fillStyle = '#070d1c';
    pipCtx.fillRect(0, 0, w, h);
    pipCtx.fillStyle = '#64748b';
    pipCtx.font = '12px system-ui, sans-serif';
    pipCtx.textAlign = 'center';
    pipCtx.fillText('等待摄像头画面...', w / 2, h / 2);
  }

  for (const hand of latestHands2D) {
    const pts = hand.landmarks_2d;
    if (!pts || pts.length !== 21) continue;
    const isLeft = hand.handedness === 'Left';
    const stroke = isLeft ? '#38bdf8' : '#2dd4bf';

    pipCtx.lineWidth = 1.8;
    pipCtx.strokeStyle = stroke;
    pipCtx.beginPath();
    for (const [a, b] of MP_HAND_CONNECTIONS) {
      pipCtx.moveTo(pts[a][0] * w, pts[a][1] * h);
      pipCtx.lineTo(pts[b][0] * w, pts[b][1] * h);
    }
    pipCtx.stroke();

    // Draw pinch line between thumb tip (4) and index tip (8)
    const pinchVal = hand.pinch?.index ?? 0;
    if (pinchVal > 0.2) {
      pipCtx.lineWidth = 2.2;
      pipCtx.strokeStyle = pinchVal > 0.62 ? '#f59e0b' : 'rgba(245,158,11,0.55)';
      pipCtx.beginPath();
      pipCtx.moveTo(pts[4][0] * w, pts[4][1] * h);
      pipCtx.lineTo(pts[8][0] * w, pts[8][1] * h);
      pipCtx.stroke();
    }

    for (let i = 0; i < 21; i += 1) {
      pipCtx.beginPath();
      pipCtx.arc(pts[i][0] * w, pts[i][1] * h, i === 4 || i === 8 ? 3.5 : 2.3, 0, Math.PI * 2);
      pipCtx.fillStyle = i === 4 || i === 8 ? '#fbbf24' : '#f8fafc';
      pipCtx.fill();
    }
  }
}

// ---- UI Elements & Telemetry ----
const connDot = document.getElementById('conn-dot');
const statusText = document.getElementById('status-text');
const metricFps = document.getElementById('metric-fps');
const metricHands = document.getElementById('metric-hands');
const telemetryEmpty = document.getElementById('telemetry-empty');
const telemetryHands = document.getElementById('telemetry-hands');

const optDepthFit = document.getElementById('opt-depth-fit');
const optFilter = document.getElementById('opt-filter');
const optHead = document.getElementById('opt-head');
const optAxes = document.getElementById('opt-axes');
const optPreview = document.getElementById('opt-preview');
const optFov = document.getElementById('opt-fov');
const fovValue = document.getElementById('fov-value');
const optCamera = document.getElementById('opt-camera');
const pipCard = document.getElementById('pip-card');
const pipModeTag = document.getElementById('pip-mode-tag');

const handTelemetryCache = new Map();

function ensureHandCard(handedness) {
  let entry = handTelemetryCache.get(handedness);
  if (entry) return entry;

  const card = document.createElement('div');
  card.className = 'hand-card';
  const title = handedness === 'Left' ? '左手 (Left)' : '右手 (Right)';

  card.innerHTML = `
    <div class="hand-card-head">
      <span>${title}</span>
      <span class="badge" data-role="mode">2D-3D拟合</span>
    </div>
    <div class="hand-stats">
      <span>估算距镜头: <strong data-role="depth">--</strong></span>
      <span>重投影误差: <strong data-role="err">--</strong></span>
    </div>
    <div class="pinch-bars">
      ${['index', 'middle', 'ring', 'pinky']
        .map((finger, idx) => {
          const labels = ['食指', '中指', '无名', '小指'];
          return `
            <div class="pinch-row">
              <span>${labels[idx]}</span>
              <div class="bar-track"><div class="bar-fill" data-bar="${finger}" style="width:0%"></div></div>
              <span data-pct="${finger}">0%</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  const bars = {};
  const pcts = {};
  for (const finger of ['index', 'middle', 'ring', 'pinky']) {
    bars[finger] = card.querySelector(`[data-bar="${finger}"]`);
    pcts[finger] = card.querySelector(`[data-pct="${finger}"]`);
  }

  entry = {
    card,
    modeEl: card.querySelector('[data-role="mode"]'),
    depthEl: card.querySelector('[data-role="depth"]'),
    errEl: card.querySelector('[data-role="err"]'),
    bars,
    pcts,
  };
  handTelemetryCache.set(handedness, entry);
  return entry;
}

function renderTelemetry(hands) {
  if (!hands || hands.length === 0) {
    telemetryEmpty.style.display = 'block';
    if (telemetryHands.childElementCount > 0) {
      telemetryHands.replaceChildren();
    }
    return;
  }
  telemetryEmpty.style.display = 'none';

  const activeCards = [];
  for (const h of hands) {
    const entry = ensureHandCard(h.handedness);
    entry.modeEl.className = h.used_fallback ? 'badge fallback' : 'badge';
    entry.modeEl.textContent = h.used_fallback ? '掌宽回退' : '2D-3D拟合';
    entry.depthEl.textContent = `${h.depth_m.toFixed(2)} m`;
    entry.errEl.textContent = h.reproj_error.toFixed(3);

    for (const finger of ['index', 'middle', 'ring', 'pinky']) {
      const pct = Math.round((h.pinch?.[finger] ?? 0) * 100);
      entry.bars[finger].style.width = `${pct}%`;
      entry.pcts[finger].textContent = `${pct}%`;
    }
    activeCards.push(entry.card);
  }

  const needsReorder =
    telemetryHands.childElementCount !== activeCards.length ||
    activeCards.some((c, idx) => telemetryHands.children[idx] !== c);
  if (needsReorder) {
    telemetryHands.replaceChildren(...activeCards);
  }
}

// ---- WebSocket Connection ----
const urlParams = new URLSearchParams(window.location.search);
const wsPort = urlParams.get('wsPort') || '8765';
let ws = null;
let latestHeadQuat = new THREE.Quaternion();
let headTrackingActive = false;

function sendConfig() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(
    JSON.stringify({
      type: 'set_config',
      enable_depth_fit: optDepthFit.checked,
      enable_filter: optFilter.checked,
      enable_head_tracking: optHead.checked,
      enable_preview: optPreview.checked,
      fov_x_deg: Number(optFov.value),
    }),
  );
}

function connectWebSocket() {
  ws = new WebSocket(`ws://127.0.0.1:${wsPort}`);
  ws.binaryType = 'arraybuffer';

  ws.addEventListener('open', () => {
    connDot.className = 'pulse-dot online';
    statusText.textContent = 'WebSocket 已连接，等待视频帧...';
    sendConfig();
  });

  ws.addEventListener('close', () => {
    connDot.className = 'pulse-dot error';
    statusText.textContent = '追踪服务连接已断开，正在重连...';
    updateHandRig('Left', null);
    updateHandRig('Right', null);
    setTimeout(connectWebSocket, 1500);
  });

  ws.addEventListener('message', async (event) => {
    if (event.data instanceof ArrayBuffer) {
      const blob = new Blob([event.data], { type: 'image/jpeg' });
      const bmp = await createImageBitmap(blob);
      if (latestPreviewBitmap) latestPreviewBitmap.close();
      latestPreviewBitmap = bmp;
      drawPipFrame();
      return;
    }

    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    if (payload.type !== 'tracking') return;

    const status = payload.status || {};
    connDot.className = status.camera_ok ? 'pulse-dot online' : 'pulse-dot';
    statusText.textContent = status.message || '运行中';
    pipModeTag.textContent = status.demo_mode ? '演示模式' : '镜像';
    metricFps.textContent = `${(status.fps ?? 0).toFixed(1)} FPS`;
    metricHands.textContent = String(payload.hands?.length ?? 0);

    const byLabel = { Left: null, Right: null };
    for (const h of payload.hands || []) {
      byLabel[h.handedness] = h;
    }
    updateHandRig('Left', byLabel.Left);
    updateHandRig('Right', byLabel.Right);

    latestHands2D = payload.hands || [];
    if (optPreview.checked) drawPipFrame();

    headTrackingActive = Boolean(payload.head?.active);
    if (headTrackingActive && payload.head?.quaternion) {
      const [qx, qy, qz, qw] = payload.head.quaternion;
      latestHeadQuat.set(qx, qy, qz, qw);
    } else {
      latestHeadQuat.identity();
    }

    renderTelemetry(payload.hands || []);
  });
}

// ---- Event Listeners ----
[optDepthFit, optFilter, optHead].forEach((el) => {
  el.addEventListener('change', sendConfig);
});

optPreview.addEventListener('change', () => {
  pipCard.classList.toggle('hidden', !optPreview.checked);
  sendConfig();
});

optAxes.addEventListener('change', () => {
  showJointAxes = optAxes.checked;
});

optFov.addEventListener('input', () => {
  fovValue.textContent = `${optFov.value}°`;
  sendConfig();
});

optCamera.addEventListener('change', () => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'switch_camera', index: Number(optCamera.value) }));
  }
});

document.getElementById('btn-reset-filters').addEventListener('click', () => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'reset_filters' }));
  }
});

document.getElementById('btn-reset-objects').addEventListener('click', resetInteractables);

document.getElementById('btn-reset-camera').addEventListener('click', () => {
  camera.position.copy(DEFAULT_CAM_POS);
  controls.target.copy(DEFAULT_CAM_TARGET);
  controls.update();
});

const panelBody = document.getElementById('panel-body');
const btnTogglePanel = document.getElementById('btn-toggle-panel');
btnTogglePanel.addEventListener('click', () => {
  const collapsed = panelBody.classList.toggle('collapsed');
  btnTogglePanel.textContent = collapsed ? '展开' : '收起';
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---- Render Loop ----
const clock = new THREE.Clock();
const smoothedHeadQuat = new THREE.Quaternion();

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  const elapsed = clock.elapsedTime;

  controls.update();

  // Apply rotation-only head tracking onto the camera view orientation (zero translation)
  smoothedHeadQuat.slerp(headTrackingActive ? latestHeadQuat : new THREE.Quaternion(), Math.min(1, dt * 10));
  if (headTrackingActive) {
    camera.quaternion.multiply(smoothedHeadQuat);
  }

  // Gentle idle animation on ungrabbed 3D objects
  interactables.forEach((item, idx) => {
    if (!item.grabbedBy) {
      item.mesh.rotation.y += dt * (0.45 + idx * 0.12);
      item.mesh.rotation.x = Math.sin(elapsed * 0.9 + idx) * 0.18;
    }
  });

  renderer.render(scene, camera);
}

connectWebSocket();
animate();
