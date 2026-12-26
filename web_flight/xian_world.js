import * as THREE from './vendor/three.module.min.js';
import { SKY_PRESETS } from './terrain.js';

// Origin (0, 0) corresponds to Xi'an Bell Tower: 34.2610 N, 108.9423 E
const BELL_LAT = 34.2610;
const BELL_LON = 108.9423;
const REAL_METERS_PER_UNIT = 2.6;
const UNITS_PER_DEG_LAT = 111320 / REAL_METERS_PER_UNIT;
const UNITS_PER_DEG_LON = (111320 * Math.cos((BELL_LAT * Math.PI) / 180)) / REAL_METERS_PER_UNIT;

export function latLonToWorld(lat, lon) {
  return {
    x: (lon - BELL_LON) * UNITS_PER_DEG_LON,
    z: -(lat - BELL_LAT) * UNITS_PER_DEG_LAT,
  };
}

export function worldToXianLatLon(x, z) {
  const lat = BELL_LAT - z / UNITS_PER_DEG_LAT;
  const lon = BELL_LON + x / UNITS_PER_DEG_LON;
  return { lat, lon };
}

export const XIAN_SPAWNS = {
  north_axis: {
    label: '北门纵览中轴（望城墙/钟楼/秦岭）',
    pos: [0, 260, -2150],
    heading: Math.PI, // Facing South (+Z)
    pitch: -0.05,
  },
  airport: {
    label: '咸阳机场跑道起飞（飞往主城）',
    pos: [-6745, 220, -7300],
    heading: Math.PI * 1.18, // Facing SE toward Bell Tower
    pitch: -0.02,
  },
  north_station: {
    label: '西安北站 · 渭河上空南下进城',
    pos: [-280, 290, -5400],
    heading: Math.PI,
    pitch: -0.04,
  },
  panjiacun: {
    label: '大庆路潘家村 · 西北大学桃园/大车家巷',
    pos: [-1650, 195, -550],
    heading: -Math.PI * 0.62, // Facing ESE across West Wall & Bell Tower
    pitch: -0.04,
  },
  dayanta: {
    label: '大雁塔 · 大唐不夜城 · 芙蓉园通场',
    pos: [790, 185, 1150],
    heading: Math.PI,
    pitch: -0.04,
  },
  university: {
    label: '长安大学城（西大/西电/博雅/实验小学）',
    pos: [-2350, 240, 3200],
    heading: Math.PI,
    pitch: -0.03,
  },
  east_station: {
    label: '西安东站 · 浐灞奥体中心巡航',
    pos: [3800, 250, 1200],
    heading: -Math.PI * 0.15, // Facing NNW toward Olympic Center & City
    pitch: -0.03,
  },
  qinling: {
    label: '秦岭北麓终南山峪口低空巡航',
    pos: [-1200, 520, 6250],
    heading: Math.PI,
    pitch: -0.02,
  },
};

export const XIAN_LANDMARKS = [
  { id: 'airport', name: '西安咸阳国际机场', desc: '咸阳市渭城区底张街道 · 西北最大航空枢纽双跑道', x: -6745, y: 80, z: -7972, color: '#38bdf8' },
  { id: 'weihe', name: '渭河大桥', desc: '关中母亲河东西横贯西安北麓', x: 0, y: 28, z: -6050, color: '#38bdf8' },
  { id: 'north_station', name: '西安北火车站', desc: '西安市未央区元朔路 · 西北特等高铁枢纽', x: -301, y: 55, z: -4997, color: '#60a5fa' },
  { id: 'olympic', name: '西安奥体中心', desc: '浐灞之滨“长安花”体育场与长安塔', x: 2650, y: 80, z: -2450, color: '#22d3ee' },
  { id: 'daming', name: '大明宫含元殿', desc: '大唐帝国千宫之宫 · 丹凤门御道', x: 420, y: 58, z: -1520, color: '#fbbf24' },
  { id: 'station', name: '西安火车站', desc: '紧邻北城墙外侧的仿唐站房枢纽', x: 390, y: 44, z: -960, color: '#60a5fa' },
  { id: 'wall_n', name: '安远门（北门）', desc: '西安明城墙正北门箭楼', x: 0, y: 40, z: -650, color: '#f59e0b' },
  { id: 'panjiacun', name: '大庆路潘家村', desc: '西安市莲湖区大庆路 · 西城记忆生活片区', x: -1430, y: 42, z: -340, color: '#fb923c' },
  { id: 'drum', name: '鼓楼 · 回民街', desc: '暮鼓晨钟 · 西安烟火风味核心街区', x: -220, y: 54, z: -85, color: '#fb923c' },
  { id: 'bell', name: '西安钟楼', desc: '古城中心地标 · 绿琉璃三滴水攒尖顶', x: 0, y: 62, z: 0, color: '#4ade80' },
  { id: 'dachejiaxiang', name: '钟楼大车家巷', desc: '西安市碑林区南大街西侧 · 老西安美食古巷', x: -110, y: 36, z: 325, color: '#f472b6' },
  { id: 'beilin', name: '碑林博物馆', desc: '明城墙南麓文化圣殿', x: 350, y: 36, z: 520, color: '#34d399' },
  { id: 'wall_s', name: '永宁门（南门）', desc: '明城墙正南门 · 古今中轴交汇处', x: 0, y: 40, z: 650, color: '#f59e0b' },
  { id: 'nwu_taoyuan', name: '西北大学（桃园校区）', desc: '西安市雁塔区高新四路15号 · 百年学府老校区', x: -1568, y: 48, z: 813, color: '#2dd4bf' },
  { id: 'xiaoyanta', name: '小雁塔（荐福寺）', desc: '十五层密檐式唐代砖塔 · 关中八景之一', x: -210, y: 74, z: 1120, color: '#a3e635' },
  { id: 'stadium', name: '陕西省体育场', desc: '朱雀门外大型体育地标', x: -180, y: 48, z: 1450, color: '#60a5fa' },
  { id: 'east_station', name: '西安东站火车站', desc: '西安市灞桥区湾子村 · 东部综合高铁枢纽', x: 4126, y: 60, z: 1944, color: '#60a5fa' },
  { id: 'museum', name: '陕西历史博物馆', desc: '中央殿堂、四隅崇楼盛唐建筑风貌', x: 410, y: 46, z: 1580, color: '#fbbf24' },
  { id: 'dayanta', name: '大雁塔', desc: '大慈恩寺七层唐塔 · 玄奘译经之地', x: 790, y: 98, z: 1820, color: '#facc15' },
  { id: 'datang_mall', name: '大唐不夜城', desc: '盛唐灯火中轴长街 · 夜长安璀璨心脏', x: 790, y: 46, z: 2380, color: '#f472b6' },
  { id: 'furong', name: '大唐芙蓉园', desc: '曲江碧波 · 紫云楼唐风皇家园林', x: 1450, y: 66, z: 2220, color: '#fb7185' },
  { id: 'gaoxin', name: '高新 CBD 楼群', desc: '西部现代金融与科技天际线', x: -1850, y: 220, z: 2050, color: '#22d3ee' },
  { id: 'tv_tower', name: '陕西广播电视塔', desc: '长安南路八角攒尖地标高塔', x: 15, y: 245, z: 2450, color: '#38bdf8' },
  { id: 'gaoxin_exp_elem', name: '西安市高新区实验小学', desc: '郭杜街道艺术大街紫薇田园都市西沣辅道80号', x: -2516, y: 44, z: 3789, color: '#f472b6' },
  { id: 'boya_elem', name: '长安区博雅小学', desc: '西安市长安区郭杜街道樱花一路 · 樱花校园', x: -2098, y: 44, z: 4410, color: '#fb7185' },
  { id: 'nwu_changan', name: '西北大学（长安校区）', desc: '长安区学府大道1号 · 公诚勤朴', x: -2205, y: 58, z: 4881, color: '#fb923c' },
  { id: 'xidian', name: '西安电子科技大学', desc: '长安区西沣路兴隆段266号 · 电子信息摇篮', x: -3620, y: 64, z: 5951, color: '#38bdf8' },
  { id: 'qinling', name: '秦岭 · 终南山', desc: '八百里秦川南屏 · 中华南北地理分界', x: -1500, y: 460, z: 8100, color: '#a78bfa' },
];

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function fbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * (noise2D(x * freq, z * freq) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

function ridged(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    const n = 1 - Math.abs(noise2D(x * freq, z * freq) * 2 - 1);
    sum += amp * (n * n);
    norm += amp;
    amp *= 0.5;
    freq *= 2.12;
  }
  return sum / norm;
}

/**
 * Sample Xi'an terrain height (meters) & zone label.
 * Strict vertical separation from water plane (`y = -2.5`):
 * - All dry plains stay >= +1.8m so ground NEVER Z-fights with water!
 * - Carved water channels dive cleanly down to -6m .. -12m.
 */
export function sampleXianTerrain(x, z) {
  // Wei River channel meandering East-West around z = -6050
  const weiCenter = -6050 + Math.sin(x * 0.00055) * 220 + Math.cos(x * 0.0014) * 85;
  const distWei = Math.abs(z - weiCenter);
  if (distWei < 260) {
    const t = distWei / 260;
    return { height: -12 * (1 - t * t) + 1.8 * t * t, biome: '渭河水域' };
  }

  // Ba/Chan River flowing from SE to NE on the east side
  const baCenterX = 2950 - (z + 2400) * 0.14 + Math.sin(z * 0.0011) * 140;
  if (z < 1200 && Math.abs(x - baCenterX) < 130) {
    const t = Math.abs(x - baCenterX) / 130;
    return { height: -9 * (1 - t * t) + 1.8 * t * t, biome: '浐灞水系' };
  }

  // Qujiang Lake & Tang Paradise pools
  const dFurong = Math.hypot(x - 1450, z - 2220);
  const dQujiang = Math.hypot(x - 1520, z - 2950);
  if (dFurong < 250 || dQujiang < 260) {
    return { height: -7, biome: '曲江水域' };
  }

  // Ming City Wall Moat loop
  const inOuterMoat = Math.abs(x) < 965 && Math.abs(z) < 715;
  const inInnerWall = Math.abs(x) < 915 && Math.abs(z) < 665;
  if (inOuterMoat && !inInnerWall) {
    return { height: -6, biome: '明城墙护城河' };
  }

  // Urban & Guanzhong Plain: strictly >= +1.8m to guarantee zero water Z-fighting
  const inMainUrbanOrAirport =
    (Math.abs(x) < 4600 && z > -5500 && z < 6350) ||
    (Math.hypot(x + 6745, z + 7972) < 1500);
  let height = inMainUrbanOrAirport
    ? 1.8
    : Math.max(2.2, 4.5 + fbm(x * 0.00045, z * 0.00045, 2) * 2.2);

  // Qinling Mountains rising south of Xidian / Chang'an University Town (z > 6450)
  if (z > 6450) {
    const mRamp = Math.min(1, (z - 6450) / 1700);
    const valleyCarve = Math.abs(fbm(x * 0.0006, z * 0.0006, 2));
    const ridgeH = Math.pow(ridged(x * 0.0005, z * 0.0005, 4), 1.35) * 700 * (0.35 + 0.65 * valleyCarve);
    const foothill = (fbm(x * 0.0016, z * 0.0016, 3) * 0.5 + 0.5) * 95;
    height += mRamp * (65 + foothill + ridgeH);
    return { height, biome: height > 390 ? '秦岭雪峰' : '终南山脉' };
  }

  let biome = '关中平原';
  if (Math.hypot(x + 6745, z + 7972) < 1400) biome = '咸阳国际机场';
  else if (Math.abs(x) < 920 && Math.abs(z) < 670) biome = '明城墙内 · 古城区';
  else if (z > 3500 && z < 6400 && x < -1200 && x > -4300) biome = '长安大学城 · 郭杜高教区';
  else if (x < -1200 && x > -2600 && z > 600 && z < 3100) biome = '高新科技CBD';
  else if (x > 250 && x < 2000 && z > 1350 && z < 3100) biome = '曲江 · 大雁塔片区';
  else if (x > 3300 && Math.abs(z - 1944) < 850) biome = '灞桥 · 西安东站片区';
  else if (z < -4300 && z > -5700 && Math.abs(x) < 1200) biome = '未央 · 西安北站片区';
  else if (z < -800 && z > -2100) biome = '大明宫遗址区';

  return { height, biome };
}

export class XianWorld {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.nightMaterials = [];
    this.beaconLights = [];
    this.chunks = new Map();
    this.chunkSize = 1000;
    this.segments = 24;
    this.radiusChunks = 4; // 9x9 km streaming window around aircraft

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    });

    // Water plane sits cleanly at y = -2.5 (4.3m below plain y = +1.8) -> zero Z-fighting
    this.waterMat = new THREE.MeshStandardMaterial({
      color: SKY_PRESETS.day.oceanColor,
      emissive: SKY_PRESETS.day.oceanEmissive,
      roughness: 0.28,
      metalness: 0.35,
      transparent: true,
      opacity: 0.90,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
    });
    this.waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(34000, 34000, 1, 1), this.waterMat);
    this.waterPlane.rotation.x = -Math.PI / 2;
    this.waterPlane.position.set(0, -2.5, 0);
    this.root.add(this.waterPlane);

    this.cloudMat = new THREE.MeshStandardMaterial({
      color: SKY_PRESETS.day.cloudColor,
      roughness: 0.95,
      transparent: true,
      opacity: 0.72,
    });
    this.clouds = this._createClouds(42);
    this.stars = this._createStars(1000);
    this.root.add(this.stars);

    this._buildUrbanGroundAndRoads();
    this._buildCityBlocksInstanced();
    this._buildAllLandmarks();
  }

  _registerNightGlow(mat, dayIntensity = 0.0, nightIntensity = 1.15) {
    this.nightMaterials.push({ mat, dayIntensity, nightIntensity });
    return mat;
  }

  _createStars(count) {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.88 + 0.12);
      const r = 4200;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 6.0, transparent: true, opacity: 0.0, fog: false });
    return new THREE.Points(geo, mat);
  }

  _createClouds(count) {
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const list = [];
    for (let i = 0; i < count; i += 1) {
      const group = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p += 1) {
        const m = new THREE.Mesh(puffGeo, this.cloudMat);
        const s = 48 + ((i * 17 + p * 11) % 38);
        m.scale.set(s * 1.5, s * 0.5, s * 1.2);
        m.position.set((p - 1) * s * 0.9, ((p % 2) - 0.5) * 12, ((p * 3) % 2) * 16);
        group.add(m);
      }
      group.position.set(
        (Math.random() - 0.5) * 11000,
        520 + Math.random() * 540,
        -6000 + Math.random() * 14000,
      );
      this.root.add(group);
      list.push(group);
    }
    return list;
  }

  _buildUrbanGroundAndRoads() {
    // Raised cleanly above plain (y = 1.8) with distinct heights (2.4 & 2.7) + polygonOffset
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x2a3142,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const aveGlowMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({
        color: 0x3b4254,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.0,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      0.0,
      0.42,
    );

    const nsRoads = [-3620, -2500, -1850, -1430, -920, -450, 0, 450, 790, 1450, 2600, 4100];
    nsRoads.forEach((rx) => {
      const isMain = rx === 0 || rx === 790 || rx === -3620;
      const len = rx === 0 ? 11400 : 8800;
      const zCenter = rx === 0 ? -200 : 600;
      const w = isMain ? 34 : 22;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), isMain ? aveGlowMat : roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(rx, 2.35, zCenter);
      this.root.add(m);
    });

    const ewRoads = [-5000, -2400, -1550, -700, -340, 0, 700, 1450, 2150, 3789, 4410, 4881, 5951];
    ewRoads.forEach((rz) => {
      const isMain = rz === 0 || rz === -340 || rz === 4881;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8600, isMain ? 34 : 22), isMain ? aveGlowMat : roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 2.65, rz);
      this.root.add(m);
    });
  }

  _buildCityBlocksInstanced() {
    const lowPositions = [];
    const lowScales = [];
    const midPositions = [];
    const midScales = [];
    const treePositions = [];

    for (let gx = -3800; gx <= 4300; gx += 185) {
      for (let gz = -5200; gz <= 6000; gz += 185) {
        if (Math.abs(gx) < 280 && Math.abs(gz) < 380) continue; // Bell, Drum, Dachejiaxiang
        if (Math.abs(gx - 790) < 340 && gz > 1550 && gz < 2900) continue; // Dayanta & Tang Mall
        if (Math.hypot(gx - 1450, gz - 2220) < 420) continue; // Furong
        if (Math.hypot(gx - 1520, gz - 2950) < 380) continue; // Qujiang
        if (Math.abs(gx - 420) < 380 && gz > -1950 && gz < -1150) continue; // Daming Palace
        if (Math.abs(gx - 390) < 300 && Math.abs(gz + 960) < 220) continue; // Xi'an Station
        if (Math.abs(gx + 301) < 460 && Math.abs(gz + 4997) < 340) continue; // North Station
        if (Math.abs(gx - 4126) < 450 && Math.abs(gz - 1944) < 380) continue; // East Station
        if (Math.abs(gx + 1430) < 260 && Math.abs(gz + 340) < 240) continue; // Panjiacun
        if (Math.abs(gx + 1568) < 240 && Math.abs(gz - 813) < 240) continue; // NWU Taoyuan
        if (Math.abs(gx + 210) < 220 && Math.abs(gz - 1120) < 220) continue; // Xiaoyanta
        if (Math.abs(gx + 180) < 240 && Math.abs(gz - 1450) < 240) continue; // Stadium
        if (Math.abs(gx - 410) < 220 && Math.abs(gz - 1580) < 220) continue; // Museum
        if (Math.abs(gx - 15) < 160 && Math.abs(gz - 2450) < 160) continue; // TV Tower
        if (Math.abs(gx - 2650) < 450 && Math.abs(gz + 2450) < 450) continue; // Olympic Center
        if (Math.abs(gx + 2205) < 420 && Math.abs(gz - 4881) < 380) continue; // NWU Changan
        if (Math.abs(gx + 3620) < 460 && Math.abs(gz - 5951) < 380) continue; // Xidian
        if (Math.abs(gx + 2098) < 220 && Math.abs(gz - 4410) < 220) continue; // Boya Elem
        if (Math.abs(gx + 2516) < 240 && Math.abs(gz - 3789) < 240) continue; // Gaoxin Exp Elem
        if (Math.abs(gx) > 870 && Math.abs(gx) < 1010 && Math.abs(gz) < 760) continue; // City Wall + Moat
        if (Math.abs(gz) > 610 && Math.abs(gz) < 760 && Math.abs(gx) < 1010) continue;
        if (gx < -1250 && gx > -2450 && gz > 1200 && gz < 2900) continue; // Gaoxin CBD

        const jitterX = gx + (hash2(gx, gz) - 0.5) * 65;
        const jitterZ = gz + (hash2(gz, gx) - 0.5) * 65;
        const { height } = sampleXianTerrain(jitterX, jitterZ);
        if (height < 0.5 || height > 25) continue;

        const insideWall = Math.abs(jitterX) < 840 && Math.abs(jitterZ) < 590;
        const r = hash2(jitterX * 0.3, jitterZ * 0.7);

        if (insideWall) {
          const h = 9 + r * 11;
          lowPositions.push([jitterX, height + h * 0.5, jitterZ]);
          lowScales.push([38 + r * 32, h, 38 + (1 - r) * 28]);
        } else if (r > 0.25) {
          const h = 22 + r * 54;
          midPositions.push([jitterX, height + h * 0.5, jitterZ]);
          midScales.push([36 + r * 26, h, 36 + (1 - r) * 26]);
        } else {
          treePositions.push([jitterX, height, jitterZ]);
        }
      }
    }

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const lowMat = new THREE.MeshStandardMaterial({ color: 0x646c78, roughness: 0.9 });
    const midMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        emissive: 0xfde68a,
        emissiveIntensity: 0.0,
        roughness: 0.72,
      }),
      0.0,
      0.16,
    );

    const dummy = new THREE.Object3D();
    if (lowPositions.length > 0) {
      const lowInst = new THREE.InstancedMesh(boxGeo, lowMat, lowPositions.length);
      lowPositions.forEach((p, i) => {
        dummy.position.set(...p);
        dummy.scale.set(...lowScales[i]);
        dummy.updateMatrix();
        lowInst.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(lowInst);
    }

    if (midPositions.length > 0) {
      const midInst = new THREE.InstancedMesh(boxGeo, midMat, midPositions.length);
      midPositions.forEach((p, i) => {
        dummy.position.set(...p);
        dummy.scale.set(...midScales[i]);
        dummy.updateMatrix();
        midInst.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(midInst);
    }

    const crownGeo = new THREE.ConeGeometry(8, 22, 6);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x22683b, roughness: 0.88, flatShading: true });
    for (let i = 0; i < 220; i += 1) {
      const tx = (hash2(i, 11) - 0.5) * 6500;
      const tz = 4800 + hash2(i, 29) * 2400;
      const { height } = sampleXianTerrain(tx, tz);
      if (height >= 1 && height < 140) treePositions.push([tx, height, tz]);
    }
    if (treePositions.length > 0) {
      const treeInst = new THREE.InstancedMesh(crownGeo, crownMat, treePositions.length);
      treePositions.forEach(([tx, ty, tz], i) => {
        const s = 0.7 + hash2(tx, tz) * 0.75;
        dummy.position.set(tx, ty + 10 * s, tz);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        treeInst.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(treeInst);
    }
  }

  _buildPagoda(floors, baseWidth, totalHeight, brickColor = 0xb48a64, glowColor = 0xf59e0b) {
    const group = new THREE.Group();
    const bodyMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({
        color: brickColor,
        emissive: glowColor,
        emissiveIntensity: 0.0,
        roughness: 0.78,
      }),
      0.0,
      0.55,
    );
    const eaveMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
    const finialMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.25 }),
      0.2,
      1.1,
    );

    const floorH = totalHeight / floors;
    let yCursor = 0;
    for (let f = 0; f < floors; f += 1) {
      const taper = 1 - (f / floors) * 0.45;
      const w = baseWidth * taper;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(w, floorH * 0.85, w), bodyMat);
      seg.position.y = yCursor + floorH * 0.425;
      group.add(seg);

      const eave = new THREE.Mesh(new THREE.ConeGeometry(w * 0.92, floorH * 0.38, 4), eaveMat);
      eave.rotation.y = Math.PI / 4;
      eave.position.y = yCursor + floorH * 0.92;
      group.add(eave);

      yCursor += floorH;
    }

    const spire = new THREE.Mesh(new THREE.ConeGeometry(baseWidth * 0.14, floorH * 1.4, 8), finialMat);
    spire.position.y = yCursor + floorH * 0.65;
    group.add(spire);
    return group;
  }

  _buildChinesePavilion(width, depth, height, roofColor = 0x15803d, wallColor = 0x991b1b) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(width * 1.15, height * 0.28, depth * 1.15),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 }),
    );
    base.position.y = height * 0.14;
    group.add(base);

    const hall = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.84, height * 0.38, depth * 0.84),
      new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.75 }),
    );
    hall.position.y = height * 0.47;
    group.add(hall);

    const roofMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({
        color: roofColor,
        emissive: 0xfbbf24,
        emissiveIntensity: 0.0,
        roughness: 0.42,
        metalness: 0.2,
      }),
      0.0,
      0.7,
    );
    const roof1 = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.88, height * 0.28, 4), roofMat);
    roof1.rotation.y = Math.PI / 4;
    roof1.scale.set(1, 1, depth / width);
    roof1.position.y = height * 0.78;
    group.add(roof1);

    const roof2 = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.62, height * 0.26, 4), roofMat);
    roof2.rotation.y = Math.PI / 4;
    roof2.scale.set(1, 1, depth / width);
    roof2.position.y = height * 0.96;
    group.add(roof2);

    return group;
  }

  _buildCampusComplex(x, z, specs = {}) {
    const {
      mainColor = 0xe2e8f0,
      accentColor = 0xf59e0b,
      trackColor = 0xdc2626,
      scale = 1.0,
      sakura = false,
    } = specs;

    const group = new THREE.Group();
    group.position.set(x, 1.8, z);

    // Campus courtyard base raised cleanly above plain
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(360 * scale, 1.4, 340 * scale),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 }),
    );
    pad.position.y = 0.7;
    group.add(pad);

    // Running track & green pitch (strictly layered at y = 1.6 and 1.9 above pad)
    const pitch = new THREE.Mesh(
      new THREE.CircleGeometry(46 * scale, 28),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.9 }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(-75 * scale, 1.6, 55 * scale);

    const track = new THREE.Mesh(
      new THREE.RingGeometry(46 * scale, 64 * scale, 28),
      new THREE.MeshStandardMaterial({ color: trackColor, roughness: 0.85 }),
    );
    track.rotation.x = -Math.PI / 2;
    track.position.set(-75 * scale, 1.9, 55 * scale);
    group.add(pitch, track);

    const buildingMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: mainColor, emissive: accentColor }),
      0.0,
      0.38,
    );
    [
      [70 * scale, -65 * scale, 120 * scale, 36 * scale, 52 * scale],
      [85 * scale, 65 * scale, 95 * scale, 28 * scale, 48 * scale],
      [-70 * scale, -85 * scale, 88 * scale, 26 * scale, 40 * scale],
    ].forEach(([bx, bz, w, h, d]) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), buildingMat);
      b.position.set(bx, 1.4 + h * 0.5, bz);
      group.add(b);
    });

    if (sakura) {
      const sakuraMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.85 });
      for (let i = -3; i <= 3; i += 1) {
        const tree = new THREE.Mesh(new THREE.SphereGeometry(9, 8, 8), sakuraMat);
        tree.position.set(i * 42, 11, -145 * scale);
        group.add(tree);
      }
    }

    this.root.add(group);
  }

  _buildHighSpeedStation(x, z, rotY = 0, nameAccent = 0x38bdf8) {
    const group = new THREE.Group();
    group.position.set(x, 1.8, z);
    group.rotation.y = rotY;

    const canopyMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: nameAccent, roughness: 0.35 }),
      0.05,
      0.55,
    );
    const hall = new THREE.Mesh(new THREE.BoxGeometry(360, 42, 130), canopyMat);
    hall.position.y = 22;

    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(72, 72, 370, 16, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.3 }),
    );
    arch.rotation.z = Math.PI / 2;
    arch.scale.set(0.32, 1, 1);
    arch.position.y = 42;

    const railBed = new THREE.Mesh(
      new THREE.BoxGeometry(780, 1.8, 175),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95 }),
    );
    railBed.position.y = 0.9;

    group.add(railBed, hall, arch);
    this.root.add(group);
  }

  _buildXianyangAirport() {
    const airport = new THREE.Group();
    airport.position.set(-6745, 1.8, -7972);
    airport.rotation.y = -0.26; // Realistic NW-SE runway alignment

    // Ground apron slab raised cleanly above plain
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(2200, 1.6, 1150),
      new THREE.MeshStandardMaterial({ color: 0x263042, roughness: 0.95 }),
    );
    apron.position.y = 0.8;
    airport.add(apron);

    const runwayMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
    const stripeMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x38bdf8 }),
      0.1,
      0.95,
    );

    [-320, 320].forEach((zOff) => {
      const rw = new THREE.Mesh(new THREE.BoxGeometry(2050, 1.2, 58), runwayMat);
      rw.position.set(0, 2.0, zOff);
      airport.add(rw);

      // Runway edge beacon strips
      const edgeL = new THREE.Mesh(new THREE.BoxGeometry(2040, 0.8, 3.2), stripeMat);
      edgeL.position.set(0, 2.6, zOff - 28);
      const edgeR = edgeL.clone();
      edgeR.position.set(0, 2.6, zOff + 28);
      airport.add(edgeL, edgeR);
    });

    // T3/T5 Terminal Complex
    const termMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, emissive: 0x38bdf8, roughness: 0.28, metalness: 0.5 }),
      0.08,
      0.68,
    );
    const terminalMain = new THREE.Mesh(new THREE.BoxGeometry(460, 38, 160), termMat);
    terminalMain.position.set(0, 21, 0);
    const concourseL = new THREE.Mesh(new THREE.BoxGeometry(360, 26, 70), termMat);
    concourseL.position.set(-340, 15, -40);
    const concourseR = concourseL.clone();
    concourseR.position.set(340, 15, 40);

    // ATC Control Tower with blinking beacon
    const towerStem = new THREE.Mesh(
      new THREE.CylinderGeometry(11, 15, 92, 12),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9 }),
    );
    towerStem.position.set(-180, 48, 90);
    const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(20, 14, 18, 12), termMat);
    towerCab.position.set(-180, 96, 90);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const atcBeacon = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 8), beaconMat);
    atcBeacon.position.set(-180, 110, 90);
    this.beaconLights.push(beaconMat);

    airport.add(terminalMain, concourseL, concourseR, towerStem, towerCab, atcBeacon);
    this.root.add(airport);
  }

  _buildAllLandmarks() {
    // 1. Ming City Wall (1800 x 1300m) + 4 Gate Towers
    const wallGroup = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 });
    const wallLightMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0x78716c, emissive: 0xf59e0b, emissiveIntensity: 0.0 }),
      0.0,
      1.25,
    );

    [
      { pos: [0, 15.8, -650], size: [1800, 28, 32], strip: [1800, 3, 6], sPos: [0, 31, -650] },
      { pos: [0, 15.8, 650], size: [1800, 28, 32], strip: [1800, 3, 6], sPos: [0, 31, 650] },
      { pos: [-900, 15.8, 0], size: [32, 28, 1300], strip: [6, 3, 1300], sPos: [-900, 31, 0] },
      { pos: [900, 15.8, 0], size: [32, 28, 1300], strip: [6, 3, 1300], sPos: [900, 31, 0] },
    ].forEach((seg) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...seg.size), wallMat);
      m.position.set(...seg.pos);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(...seg.strip), wallLightMat);
      strip.position.set(...seg.sPos);
      wallGroup.add(m, strip);
    });

    [
      [0, 26, -650, 0],
      [0, 26, 650, 0],
      [-900, 26, 0, Math.PI / 2],
      [900, 26, 0, Math.PI / 2],
    ].forEach(([gx, gy, gz, rotY]) => {
      const gate = this._buildChinesePavilion(70, 42, 48, 0x475569, 0x7f1d1d);
      gate.position.set(gx, gy, gz);
      gate.rotation.y = rotY;
      wallGroup.add(gate);
    });
    this.root.add(wallGroup);

    // 2. Bell Tower (0, 0)
    const bell = this._buildChinesePavilion(66, 66, 72, 0x15803d, 0x991b1b);
    bell.position.y = 1.8;
    const bellFinial = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 12, 12),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b }), 0.25, 1.4),
    );
    bellFinial.position.y = 78;
    bell.add(bellFinial);
    const roundabout = new THREE.Mesh(
      new THREE.RingGeometry(48, 76, 36),
      new THREE.MeshStandardMaterial({ color: 0x334155, side: THREE.DoubleSide }),
    );
    roundabout.rotation.x = -Math.PI / 2;
    roundabout.position.y = 1.5;
    bell.add(roundabout);
    this.root.add(bell);

    // 3. Drum Tower (-220, -85) + Muslim Quarter
    const drum = this._buildChinesePavilion(88, 52, 60, 0x475569, 0x7f1d1d);
    drum.position.set(-220, 1.8, -85);
    this.root.add(drum);

    const lanternMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xf97316 }),
      0.0,
      1.3,
    );
    const muslimRoof = new THREE.Mesh(new THREE.BoxGeometry(105, 6, 200), lanternMat);
    muslimRoof.position.set(-220, 11, -240);
    this.root.add(muslimRoof);

    // 4. Dachejiaxiang (South-West of Bell Tower inside wall: -110, 325)
    const dacheGroup = new THREE.Group();
    dacheGroup.position.set(-110, 1.8, 325);
    const alleyGlow = new THREE.Mesh(new THREE.BoxGeometry(34, 4, 175), lanternMat);
    alleyGlow.position.y = 6;
    const archGate = this._buildChinesePavilion(36, 18, 22, 0x475569, 0x991b1b);
    archGate.position.set(0, 0, -90);
    dacheGroup.add(alleyGlow, archGate);
    this.root.add(dacheGroup);

    // 5. Daqing Rd Panjiacun (-1430, -340)
    const panjia = new THREE.Group();
    panjia.position.set(-1430, 1.8, -340);
    const pjGate = this._buildChinesePavilion(52, 24, 30, 0x78350f, 0x991b1b);
    pjGate.position.set(0, 0, 85);
    const pjMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0x9a3412, emissive: 0xfbbf24 }),
      0.0,
      0.45,
    );
    [
      [-70, -30, 68, 22, 48],
      [70, -30, 68, 22, 48],
      [-70, 35, 64, 24, 44],
      [70, 35, 64, 24, 44],
    ].forEach(([bx, bz, w, h, d]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pjMat);
      m.position.set(bx, h * 0.5, bz);
      panjia.add(m);
    });
    panjia.add(pjGate);
    this.root.add(panjia);

    // 6. Beilin Museum
    const beilin = this._buildChinesePavilion(65, 55, 28, 0x334155, 0x7f1d1d);
    beilin.position.set(350, 1.8, 520);
    this.root.add(beilin);

    // 7. Xi'an Railway Station (North outside wall)
    const station = new THREE.Group();
    station.position.set(390, 1.8, -960);
    const stBody = this._buildChinesePavilion(190, 65, 42, 0x334155, 0xd6d3d1);
    const trackPlane = new THREE.Mesh(
      new THREE.BoxGeometry(520, 1.4, 95),
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
    );
    trackPlane.position.set(0, 0.7, -55);
    station.add(stBody, trackPlane);
    this.root.add(station);

    // 8. Xi'an North Station (-301, -4997) & Xi'an East Station (4126, 1944)
    this._buildHighSpeedStation(-301, -4997, 0, 0x38bdf8);
    this._buildHighSpeedStation(4126, 1944, Math.PI / 2, 0x22d3ee);

    // 9. Xi'an Xianyang International Airport (-6745, -7972)
    this._buildXianyangAirport();

    // 10. Daming Palace (Hanyuan Hall + Danfeng Gate)
    const daming = new THREE.Group();
    daming.position.set(420, 1.8, -1520);
    const plaza = new THREE.Mesh(
      new THREE.BoxGeometry(400, 1.2, 580),
      new THREE.MeshStandardMaterial({ color: 0xb5a68e, roughness: 0.95 }),
    );
    plaza.position.y = 0.6;
    const hanyuan = this._buildChinesePavilion(150, 76, 64, 0x78350f, 0x991b1b);
    hanyuan.position.set(0, 0, -140);
    const danfeng = this._buildChinesePavilion(135, 36, 42, 0x78350f, 0x991b1b);
    danfeng.position.set(0, 0, 240);
    daming.add(plaza, hanyuan, danfeng);
    this.root.add(daming);

    // 11. Xi'an Olympic Sports Center
    const olympic = new THREE.Group();
    olympic.position.set(2650, 1.8, -2450);
    const stadiumShell = new THREE.Mesh(
      new THREE.CylinderGeometry(145, 165, 58, 28, 1, true),
      this._registerNightGlow(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x38bdf8, side: THREE.DoubleSide }),
        0.05,
        0.85,
      ),
    );
    stadiumShell.position.y = 29;
    const changanTower = this._buildPagoda(13, 30, 120, 0xbae6fd, 0x38bdf8);
    changanTower.position.set(-280, 0, 240);
    olympic.add(stadiumShell, changanTower);
    this.root.add(olympic);

    // 12. Wei River Bridge
    const bridgeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(36, 8, 560),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }),
    );
    bridgeDeck.position.set(0, 22, -6050);
    const pylon1 = new THREE.Mesh(
      new THREE.ConeGeometry(12, 92, 4),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x38bdf8 }), 0.0, 0.7),
    );
    pylon1.position.set(0, 62, -6160);
    const pylon2 = pylon1.clone();
    pylon2.position.set(0, 62, -5940);
    this.root.add(bridgeDeck, pylon1, pylon2);

    // 13. Small Wild Goose Pagoda & Shaanxi Stadium
    const xiaoyanta = this._buildPagoda(15, 28, 92, 0x9c8266, 0xfbbf24);
    xiaoyanta.position.set(-210, 1.8, 1120);
    this.root.add(xiaoyanta);

    const provStadium = new THREE.Mesh(
      new THREE.TorusGeometry(110, 28, 12, 36),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0x64748b, emissive: 0x60a5fa }), 0.0, 0.5),
    );
    provStadium.rotation.x = Math.PI / 2;
    provStadium.position.set(-180, 18, 1450);
    this.root.add(provStadium);

    // 14. Shaanxi History Museum
    const museum = this._buildChinesePavilion(125, 110, 40, 0x475569, 0xf1f5f9);
    museum.position.set(410, 1.8, 1580);
    this.root.add(museum);

    // 15. Giant Wild Goose Pagoda + Grand Tang Mall + Tang Paradise
    const dayanta = this._buildPagoda(7, 46, 118, 0xc29b70, 0xf59e0b);
    dayanta.position.set(790, 1.8, 1820);
    this.root.add(dayanta);

    const mallGroup = new THREE.Group();
    mallGroup.position.set(790, 1.8, 2380);
    const mallAxisMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.15 }),
      0.15,
      1.65,
    );
    const mallStrip = new THREE.Mesh(new THREE.BoxGeometry(58, 1.8, 660), mallAxisMat);
    mallStrip.position.y = 0.9;
    mallGroup.add(mallStrip);
    for (let zOff = -260; zOff <= 260; zOff += 90) {
      [-70, 70].forEach((xOff) => {
        const hall = this._buildChinesePavilion(52, 46, 30, 0x7c2d12, 0x991b1b);
        hall.position.set(xOff, 0, zOff);
        mallGroup.add(hall);
      });
    }
    this.root.add(mallGroup);

    const furong = new THREE.Group();
    furong.position.set(1450, 1.8, 2220);
    const ziyun = this._buildChinesePavilion(84, 62, 68, 0xb45309, 0x991b1b);
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(24, 6, 360),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xf59e0b }), 0.05, 0.9),
    );
    bridge.position.set(-40, 3, 20);
    furong.add(ziyun, bridge);
    this.root.add(furong);

    // 16. Shaanxi TV Tower (15, 2450)
    const tvGroup = new THREE.Group();
    tvGroup.position.set(15, 1.8, 2450);
    const tvShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 15, 225, 8),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x38bdf8 }), 0.05, 0.85),
    );
    tvShaft.position.y = 112.5;
    const tvPod = this._buildChinesePavilion(42, 42, 26, 0x0284c7, 0xf8fafc);
    tvPod.position.y = 148;
    const tvSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 3, 62, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    tvSpire.position.y = 250;
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(4.5, 8, 8), beaconMat);
    beacon.position.y = 282;
    this.beaconLights.push(beaconMat);
    tvGroup.add(tvShaft, tvPod, tvSpire, beacon);
    this.root.add(tvGroup);

    // 17. Gaoxin CBD Glass Skyscrapers
    const cbdGroup = new THREE.Group();
    const glassMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, roughness: 0.15, metalness: 0.78 }),
      0.08,
      0.62,
    );
    [
      [-1850, 2050, 72, 290, 72],
      [-1670, 1850, 56, 220, 56],
      [-2020, 1820, 52, 205, 52],
      [-1700, 2280, 62, 245, 54],
      [-2050, 2280, 58, 195, 58],
      [-1540, 1580, 48, 170, 48],
      [-2140, 1620, 50, 185, 50],
      [-1880, 2520, 54, 210, 54],
    ].forEach(([tx, tz, w, h, d]) => {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
      tower.position.set(tx, 1.8 + h * 0.5, tz);
      cbdGroup.add(tower);
    });
    this.root.add(cbdGroup);

    // 18. Four new educational campuses requested by user:
    // NWU Taoyuan Campus (-1568, 813)
    this._buildCampusComplex(-1568, 813, { mainColor: 0xd6d3d1, accentColor: 0x2dd4bf, scale: 0.8 });
    // Gaoxin Experimental Primary School (-2516, 3789)
    this._buildCampusComplex(-2516, 3789, { mainColor: 0xfecdd3, accentColor: 0xf472b6, scale: 0.75 });
    // Chang'an Boya Primary School (-2098, 4410) with Sakura Avenue
    this._buildCampusComplex(-2098, 4410, { mainColor: 0xfef3c7, accentColor: 0xfb7185, scale: 0.75, sakura: true });
    // NWU Chang'an Campus (-2205, 4881)
    this._buildCampusComplex(-2205, 4881, { mainColor: 0xe2e8f0, accentColor: 0xfb923c, scale: 1.25 });
    // Xidian University South Campus (-3620, 5951)
    this._buildCampusComplex(-3620, 5951, { mainColor: 0xdbeafe, accentColor: 0x38bdf8, scale: 1.35 });
  }

  applySkyPreset(presetKey) {
    const p = SKY_PRESETS[presetKey] || SKY_PRESETS.day;
    this.waterMat.color.setHex(p.oceanColor);
    this.waterMat.emissive.setHex(p.oceanEmissive);
    this.cloudMat.color.setHex(p.cloudColor);
    this.stars.material.opacity = presetKey === 'night' ? 0.92 : presetKey === 'sunset' ? 0.3 : 0.0;

    const factor = presetKey === 'night' ? 1.0 : presetKey === 'sunset' ? 0.55 : 0.0;
    for (const item of this.nightMaterials) {
      item.mat.emissiveIntensity =
        item.dayIntensity + (item.nightIntensity - item.dayIntensity) * factor;
    }
    return p;
  }

  _buildChunk(cx, cz) {
    const size = this.chunkSize;
    const segs = this.segments;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const tmp = new THREE.Color();
    const ox = cx * size;
    const oz = cz * size;

    for (let i = 0; i < posAttr.count; i += 1) {
      const wx = ox + posAttr.getX(i);
      const wz = oz + posAttr.getZ(i);
      const { height } = sampleXianTerrain(wx, wz);
      posAttr.setY(i, height);

      if (height < 0.0) {
        tmp.setRGB(0.24, 0.34, 0.38);
      } else if (wz > 6450) {
        if (height < 145) tmp.setRGB(0.18, 0.43, 0.21);
        else if (height < 365) tmp.setRGB(0.32, 0.34, 0.36);
        else tmp.setRGB(0.84, 0.88, 0.94);
      } else if (Math.abs(wx) < 4200 && wz > -5400 && wz < 6300) {
        tmp.setRGB(0.19, 0.25, 0.21);
      } else {
        const n = hash2(Math.floor(wx / 240), Math.floor(wz / 240));
        tmp.setRGB(0.20 + n * 0.08, 0.44 + n * 0.10, 0.18);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.terrainMat);
    mesh.position.set(ox, 0, oz);
    this.root.add(mesh);
    return { mesh, geo };
  }

  update(aircraftPos, elapsedSec = 0) {
    this.stars.position.copy(aircraftPos);

    const blink = Math.sin(elapsedSec * 4.5) > 0.2 ? 1.0 : 0.2;
    for (const mat of this.beaconLights) {
      mat.color.setRGB(blink, 0.15 * blink, 0.15 * blink);
    }

    const span = 11000;
    const half = span * 0.5;
    for (const cloud of this.clouds) {
      if (cloud.position.x - aircraftPos.x > half) cloud.position.x -= span;
      else if (cloud.position.x - aircraftPos.x < -half) cloud.position.x += span;
      if (cloud.position.z - aircraftPos.z > half) cloud.position.z -= span;
      else if (cloud.position.z - aircraftPos.z < -half) cloud.position.z += span;
    }

    const curCx = Math.round(aircraftPos.x / this.chunkSize);
    const curCz = Math.round(aircraftPos.z / this.chunkSize);
    const needed = new Set();

    for (let dx = -this.radiusChunks; dx <= this.radiusChunks; dx += 1) {
      for (let dz = -this.radiusChunks; dz <= this.radiusChunks; dz += 1) {
        const key = `${curCx + dx},${curCz + dz}`;
        needed.add(key);
        if (!this.chunks.has(key)) {
          this.chunks.set(key, this._buildChunk(curCx + dx, curCz + dz));
        }
      }
    }

    for (const [key, entry] of this.chunks.entries()) {
      if (!needed.has(key)) {
        this.root.remove(entry.mesh);
        entry.geo.dispose();
        this.chunks.delete(key);
      }
    }
  }

  setVisible(visible) {
    this.root.visible = visible;
  }
}
