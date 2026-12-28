import * as THREE from './vendor/three.module.min.js';
import { SKY_PRESETS } from './terrain.js';

// Single source of truth: Xi'an Bell Tower (WGS84: 34°15'40"N, 108°56'33"E)
export const BELL_LAT = 34.26111;
export const BELL_LON = 108.94250;
// Horizontal scale: 1 world unit = 2.0 real meters (heights remain strictly 1:1 real meters)
export const REAL_METERS_PER_UNIT = 2.0;

const REAL_METERS_PER_DEG_LAT = 111320;
const REAL_METERS_PER_DEG_LON = 111320 * Math.cos((BELL_LAT * Math.PI) / 180);

export function latLonToRealOffsets(lat, lon) {
  return {
    eastM: (lon - BELL_LON) * REAL_METERS_PER_DEG_LON,
    northM: (lat - BELL_LAT) * REAL_METERS_PER_DEG_LAT,
  };
}

export function latLonToWorld(lat, lon) {
  const { eastM, northM } = latLonToRealOffsets(lat, lon);
  return {
    x: eastM / REAL_METERS_PER_UNIT,
    z: -northM / REAL_METERS_PER_UNIT,
    eastM,
    northM,
  };
}

export function worldToXianLatLon(x, z) {
  const eastM = x * REAL_METERS_PER_UNIT;
  const northM = -z * REAL_METERS_PER_UNIT;
  return {
    lat: BELL_LAT + northM / REAL_METERS_PER_DEG_LAT,
    lon: BELL_LON + eastM / REAL_METERS_PER_DEG_LON,
  };
}

export function describeDirectionFromBell(eastM, northM) {
  const distM = Math.hypot(eastM, northM);
  if (distM < 60) return '古城正中心坐标原点';
  const angle = (Math.atan2(eastM, northM) * 180) / Math.PI; // 0 = North, 90 = East
  const dirs = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
  const idx = Math.round(((angle + 360) % 360) / 45) % 8;
  const distStr = distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${Math.round(distM)} m`;
  return `位于钟楼${dirs[idx]}约 ${distStr}`;
}

// Raw verified WGS84 coordinates & 1:1 real heights (meters)
const RAW_XIAN_LANDMARKS = [
  {
    id: 'airport',
    name: '西安咸阳国际机场',
    lat: 34.44722,
    lon: 108.75167,
    realHeightM: 96,
    heightNote: '航站楼高约42米 · 空管塔台96米',
    desc: '咸阳市渭城区底张街道 · 西北最大航空枢纽双跑道',
    color: '#38bdf8',
    birdEye: true,
    triggerRadius: 340,
  },
  {
    id: 'weihe',
    name: '渭河大桥',
    lat: 34.39600,
    lon: 108.94250,
    realHeightM: 88,
    heightNote: '斜拉桥塔高约88米',
    desc: '关中母亲河东西横贯西安北麓',
    color: '#38bdf8',
    birdEye: false,
  },
  {
    id: 'north_station',
    name: '西安北火车站',
    lat: 34.37771,
    lon: 108.93377,
    realHeightM: 43,
    heightNote: '特等高铁站房高约43米',
    desc: '西安市未央区元朔路 · 西北特等高铁枢纽',
    color: '#60a5fa',
    birdEye: true,
    triggerRadius: 230,
  },
  {
    id: 'olympic',
    name: '西安奥体中心',
    lat: 34.37833,
    lon: 109.01806,
    realHeightM: 56,
    heightNote: '“长安花”主场馆高约56米',
    desc: '浐灞国际港务区大型体育中心',
    color: '#22d3ee',
    birdEye: true,
    triggerRadius: 220,
  },
  {
    id: 'changan_tower',
    name: '长安塔（世博园）',
    lat: 34.32444,
    lon: 109.05500,
    realHeightM: 99,
    heightNote: '99米（十三层仿唐玻璃方塔）',
    desc: '浐灞世博园标志性生态观景高塔',
    color: '#22d3ee',
    birdEye: true,
    triggerRadius: 175,
  },
  {
    id: 'daming',
    name: '大明宫含元殿',
    lat: 34.29180,
    lon: 108.95750,
    realHeightM: 36,
    heightNote: '夯土台基15.6米 · 盛唐殿宇约36米',
    desc: '大唐帝国千宫之宫 · 龙首原丹凤门御道',
    color: '#fbbf24',
    birdEye: true,
    triggerRadius: 205,
  },
  {
    id: 'station',
    name: '西安火车站',
    lat: 34.27720,
    lon: 108.95850,
    realHeightM: 24,
    heightNote: '北站房建筑高度约24米',
    desc: '紧邻北城墙外侧的仿唐站房枢纽',
    color: '#60a5fa',
    birdEye: true,
    triggerRadius: 185,
  },
  {
    id: 'wall_n',
    name: '安远门（北门）',
    lat: 34.27757,
    lon: 108.94263,
    realHeightM: 32,
    heightNote: '明城墙高12米 · 城楼总高约32米',
    desc: '西安明城墙正北门箭楼',
    color: '#f59e0b',
    birdEye: true,
    triggerRadius: 155,
  },
  {
    id: 'wall_e',
    name: '长乐门（东门）',
    lat: 34.26080,
    lon: 108.97058,
    realHeightM: 32,
    heightNote: '明城墙高12米 · 城楼总高约32米',
    desc: '西安明城墙正东门箭楼',
    color: '#f59e0b',
    birdEye: false,
  },
  {
    id: 'wall_w',
    name: '安定门（西门）',
    lat: 34.26094,
    lon: 108.91740,
    realHeightM: 32,
    heightNote: '明城墙高12米 · 城楼总高约32米',
    desc: '西安明城墙正西门 · 丝绸之路起点门户',
    color: '#f59e0b',
    birdEye: false,
  },
  {
    id: 'panjiacun',
    name: '大庆路潘家村',
    lat: 34.26650,
    lon: 108.90550,
    realHeightM: 18,
    heightNote: '社区建筑约18米',
    desc: '西安市莲湖区大庆路 · 西城记忆生活片区',
    color: '#fb923c',
    birdEye: false,
    isLifeSpot: true,
  },
  {
    id: 'drum',
    name: '西安鼓楼',
    lat: 34.26167,
    lon: 108.93861,
    realHeightM: 34,
    heightNote: '34米（约11层楼高）',
    desc: '暮鼓晨钟 · 紧邻回民街风味街区',
    color: '#fb923c',
    birdEye: true,
    triggerRadius: 135,
  },
  {
    id: 'bell',
    name: '西安钟楼',
    lat: 34.26111,
    lon: 108.94250,
    realHeightM: 36,
    heightNote: '36米（约12层楼高）',
    desc: '古城坐标原点 · 绿琉璃三滴水攒尖顶',
    color: '#4ade80',
    birdEye: true,
    triggerRadius: 145,
  },
  {
    id: 'dachejiaxiang',
    name: '钟楼大车家巷',
    lat: 34.25341,
    lon: 108.93780,
    realHeightM: 12,
    heightNote: '传统古巷民居约12米',
    desc: '西安市碑林区南大街西侧 · 老西安美食古巷',
    color: '#f472b6',
    birdEye: false,
    isLifeSpot: true,
  },
  {
    id: 'beilin',
    name: '碑林博物馆',
    lat: 34.25500,
    lon: 108.94833,
    realHeightM: 15,
    heightNote: '传统展馆高约15米',
    desc: '明城墙南麓书法碑刻文化圣殿',
    color: '#34d399',
    birdEye: true,
    triggerRadius: 150,
  },
  {
    id: 'wall_s',
    name: '永宁门（南门）',
    lat: 34.25066,
    lon: 108.94199,
    realHeightM: 32,
    heightNote: '明城墙高12米 · 城楼总高约32米',
    desc: '明城墙正南门 · 古今中轴迎宾门',
    color: '#f59e0b',
    birdEye: true,
    triggerRadius: 155,
  },
  {
    id: 'nwu_taoyuan',
    name: '西北大学（桃园校区）',
    lat: 34.24650,
    lon: 108.90250,
    realHeightM: 28,
    heightNote: '教学楼约28米',
    desc: '西安市雁塔区高新四路15号 · 百年学府校区',
    color: '#2dd4bf',
    birdEye: false,
    isLifeSpot: true,
  },
  {
    id: 'xiaoyanta',
    name: '小雁塔（荐福寺）',
    lat: 34.24083,
    lon: 108.93722,
    realHeightM: 43.3,
    heightNote: '43.3米（现存十三层 · 约14层楼高）',
    desc: '唐代密檐式砖塔 · 关中八景“雁塔晨钟”',
    color: '#a3e635',
    birdEye: true,
    triggerRadius: 155,
  },
  {
    id: 'stadium',
    name: '陕西省体育场',
    lat: 34.23250,
    lon: 108.94150,
    realHeightM: 38,
    heightNote: '主场馆看台顶高约38米',
    desc: '长安北路大型体育地标',
    color: '#60a5fa',
    birdEye: false,
  },
  {
    id: 'museum',
    name: '陕西历史博物馆',
    lat: 34.22500,
    lon: 108.95056,
    realHeightM: 23,
    heightNote: '仿唐殿堂式主楼高约23米',
    desc: '中央殿堂、四隅崇楼 · 古都明珠华夏宝库',
    color: '#fbbf24',
    birdEye: true,
    triggerRadius: 170,
  },
  {
    id: 'dayanta',
    name: '大雁塔',
    lat: 34.21972,
    lon: 108.95944,
    realHeightM: 64.5,
    heightNote: '64.5米（七层唐塔 · 约21层楼高）',
    desc: '大慈恩寺唐代方塔 · 玄奘译经之地',
    color: '#facc15',
    birdEye: true,
    triggerRadius: 175,
  },
  {
    id: 'datang_mall',
    name: '大唐不夜城',
    lat: 34.21220,
    lon: 108.95944,
    realHeightM: 22,
    heightNote: '仿唐建筑街区高约22米',
    desc: '盛唐灯火中轴长街 · 夜长安璀璨心脏',
    color: '#f472b6',
    birdEye: true,
    triggerRadius: 185,
  },
  {
    id: 'furong',
    name: '大唐芙蓉园',
    lat: 34.21500,
    lon: 108.96917,
    realHeightM: 39,
    heightNote: '紫云楼高约39米（约13层楼高）',
    desc: '曲江碧波 · 盛唐皇家园林风貌',
    color: '#fb7185',
    birdEye: true,
    triggerRadius: 205,
  },
  {
    id: 'gaoxin',
    name: '高新迈科中心（CBD）',
    lat: 34.21611,
    lon: 108.89056,
    realHeightM: 216,
    heightNote: '216米（高新CBD双子塔地标）',
    desc: '高新区锦业路现代金融与科技天际线',
    color: '#22d3ee',
    birdEye: true,
    triggerRadius: 210,
  },
  {
    id: 'east_station',
    name: '西安东站火车站',
    lat: 34.21556,
    lon: 109.05889,
    realHeightM: 48,
    heightNote: '东部高铁枢纽站房高约48米',
    desc: '西安市灞桥区湾子村 · 东部综合高铁枢纽',
    color: '#60a5fa',
    birdEye: true,
    triggerRadius: 230,
  },
  {
    id: 'tv_tower',
    name: '陕西广播电视塔',
    lat: 34.19750,
    lon: 108.94194,
    realHeightM: 249,
    heightNote: '249米（约83层楼高 · 观光层160米）',
    desc: '长安南路八角攒尖超高地标塔',
    color: '#38bdf8',
    birdEye: true,
    triggerRadius: 190,
  },
  {
    id: 'gaoxin_exp_elem',
    name: '西安市高新区实验小学',
    lat: 34.17248,
    lon: 108.87121,
    realHeightM: 20,
    heightNote: '校园教学楼约20米',
    desc: '郭杜街道艺术大街紫薇田园都市西沣辅道80号',
    color: '#f472b6',
    birdEye: false,
    isLifeSpot: true,
  },
  {
    id: 'boya_elem',
    name: '长安区博雅小学',
    lat: 34.16000,
    lon: 108.89000,
    realHeightM: 20,
    heightNote: '校园教学楼约20米',
    desc: '西安市长安区郭杜街道樱花一路 · 樱花校园',
    color: '#fb7185',
    birdEye: false,
    isLifeSpot: true,
  },
  {
    id: 'nwu_changan',
    name: '西北大学（长安校区）',
    lat: 34.15000,
    lon: 108.88800,
    realHeightM: 36,
    heightNote: '图书馆与教学楼约36米',
    desc: '长安区学府大道1号 · 公诚勤朴',
    color: '#fb923c',
    birdEye: true,
    triggerRadius: 205,
    isLifeSpot: true,
  },
  {
    id: 'xidian',
    name: '西安电子科技大学',
    lat: 34.12200,
    lon: 108.84000,
    realHeightM: 42,
    heightNote: '远望谷与教学楼约42米',
    desc: '长安区西沣路兴隆段266号 · 电子信息摇篮',
    color: '#38bdf8',
    birdEye: true,
    triggerRadius: 215,
    isLifeSpot: true,
  },
  {
    id: 'qinling',
    name: '秦岭 · 终南山',
    lat: 34.04500,
    lon: 108.91000,
    realHeightM: 650,
    heightNote: '秦岭北麓山峰巍峨耸立',
    desc: '八百里秦川南屏 · 中华南北地理分界',
    color: '#a78bfa',
    birdEye: false,
  },
];

// Derive exact 3D world coordinates & relative distance metadata from WGS84
export const XIAN_LANDMARKS = RAW_XIAN_LANDMARKS.map((lm) => {
  const { x, z, eastM, northM } = latLonToWorld(lm.lat, lm.lon);
  return {
    ...lm,
    x,
    z,
    y: lm.realHeightM + 4,
    eastM,
    northM,
    fromBellDesc: describeDirectionFromBell(eastM, northM),
  };
});

export const LANDMARK_BY_ID = Object.fromEntries(XIAN_LANDMARKS.map((lm) => [lm.id, lm]));

// Derived exact Ming City Wall bounds from the four real gates
const WALL_N_Z = LANDMARK_BY_ID.wall_n.z; // ~ -916
const WALL_S_Z = LANDMARK_BY_ID.wall_s.z; // ~ +582
const WALL_W_X = LANDMARK_BY_ID.wall_w.x; // ~ -1155
const WALL_E_X = LANDMARK_BY_ID.wall_e.x; // ~ +1293
const WALL_CX = 0.5 * (WALL_W_X + WALL_E_X);
const WALL_CZ = 0.5 * (WALL_N_Z + WALL_S_Z);
const WALL_W = WALL_E_X - WALL_W_X;
const WALL_D = WALL_S_Z - WALL_N_Z;

export const MING_WALL_BOUNDS = {
  westX: WALL_W_X,
  eastX: WALL_E_X,
  northZ: WALL_N_Z,
  southZ: WALL_S_Z,
};

export const XIAN_MISSIONS = [
  {
    id: 'm_bell',
    targetId: 'bell',
    title: '古城原点 · 寻访西安钟楼',
    stampName: '钟楼晨钟章',
    clue: '向古城最中心飞行，找到绿琉璃金顶、高36米的西安钟楼！',
  },
  {
    id: 'm_drum',
    targetId: 'drum',
    title: '晨钟暮鼓 · 正西访鼓楼',
    stampName: '鼓楼暮鼓章',
    clue: '从钟楼出发往正西飞不到400米，就能看到紧邻回民街的西安鼓楼！',
  },
  {
    id: 'm_wall_s',
    targetId: 'wall_s',
    title: '古都中轴 · 飞越永宁门',
    stampName: '永宁迎宾章',
    clue: '顺着南大街一直向正南飞行，飞过雄伟的明城墙正南门——永宁门！',
  },
  {
    id: 'm_dayanta',
    targetId: 'dayanta',
    title: '盛唐古塔 · 东南寻大雁塔',
    stampName: '雁塔登高章',
    clue: '出南门后向东南方向飞行，找到64.5米高的七层唐代方塔——大雁塔！',
  },
  {
    id: 'm_furong',
    targetId: 'furong',
    title: '曲江碧波 · 向东看芙蓉园',
    stampName: '曲江流饮章',
    clue: '在大雁塔正东偏南不远处，有一片碧波环绕的皇家园林——大唐芙蓉园！',
  },
  {
    id: 'm_tv_tower',
    targetId: 'tv_tower',
    title: '云端巨人 · 寻找电视塔',
    stampName: '云端观光章',
    clue: '向西南回到长安南路中轴线上，寻找高达249米的陕西广播电视塔！',
  },
  {
    id: 'm_boya',
    targetId: 'boya_elem',
    title: '生活足迹 · 郭杜樱花校园',
    stampName: '樱花校园章',
    clue: '继续向西南方向飞向郭杜片区，找到樱花一路上的长安区博雅小学！',
  },
  {
    id: 'm_nwu',
    targetId: 'nwu_changan',
    title: '青春学府 · 西北大学长安校区',
    stampName: '公诚勤朴章',
    clue: '就在博雅小学正南不远，飞临学府大道1号的西北大学长安校区！',
  },
  {
    id: 'm_xidian',
    targetId: 'xidian',
    title: '终南山麓 · 西安电子科技大学',
    stampName: '远望逐梦章',
    clue: '往西南飞向秦岭北麓脚下，探访西沣路上的西安电子科技大学！',
  },
  {
    id: 'm_gaoxin',
    targetId: 'gaoxin',
    title: '现代天际线 · 穿越高新CBD',
    stampName: '丝路云霄章',
    clue: '掉头向东北偏北飞行，穿过216米高的高新迈科中心玻璃摩天楼群！',
  },
  {
    id: 'm_daming',
    targetId: 'daming',
    title: '千宫之宫 · 东北访大明宫',
    stampName: '盛唐气象章',
    clue: '飞越明城墙一路向东北，去看看龙首原上雄伟的大明宫含元殿！',
  },
  {
    id: 'm_airport',
    targetId: 'airport',
    title: '跨过渭河 · 远航咸阳机场',
    stampName: '云霄机长章',
    clue: '一路向西北飞越滚滚渭河，去看看西安咸阳国际机场的双跑道与起降客机！',
  },
];

export const XIAN_SPAWNS = {
  north_axis: {
    label: '安远门北侧入城（飞越钟楼/永宁门/电视塔）',
    pos: [0, 210, WALL_N_Z - 780],
    heading: Math.PI, // Facing South (+Z)
    pitch: -0.05,
  },
  dayanta: {
    label: '大雁塔 · 陕历博 · 大唐芙蓉园通场',
    pos: [LANDMARK_BY_ID.dayanta.x, 195, LANDMARK_BY_ID.dayanta.z - 820],
    heading: Math.PI,
    pitch: -0.04,
  },
  panjiacun: {
    label: '大庆路潘家村 · 西门入城望钟鼓楼',
    pos: [LANDMARK_BY_ID.panjiacun.x - 420, 185, LANDMARK_BY_ID.panjiacun.z - 120],
    heading: -Math.PI * 0.56, // Facing ESE toward West Gate & Bell Tower
    pitch: -0.04,
  },
  university: {
    label: '长安大学城（西大/西电/博雅/实验小学）',
    pos: [LANDMARK_BY_ID.nwu_changan.x, 220, LANDMARK_BY_ID.gaoxin_exp_elem.z - 680],
    heading: Math.PI,
    pitch: -0.03,
  },
  north_station: {
    label: '西安北站 · 渭河上空南下进城',
    pos: [LANDMARK_BY_ID.north_station.x, 260, LANDMARK_BY_ID.north_station.z - 900],
    heading: Math.PI,
    pitch: -0.04,
  },
  airport: {
    label: '咸阳机场跑道起飞（飞往主城）',
    pos: [LANDMARK_BY_ID.airport.x + 250, 240, LANDMARK_BY_ID.airport.z + 650],
    heading: Math.PI * 1.24, // Facing SE toward Bell Tower
    pitch: -0.02,
  },
  east_station: {
    label: '西安东站 · 长安塔 · 奥体中心巡航',
    pos: [LANDMARK_BY_ID.east_station.x, 250, LANDMARK_BY_ID.east_station.z + 750],
    heading: 0, // Facing North (-Z) toward Chang'an Tower & Olympic Center
    pitch: -0.03,
  },
  qinling: {
    label: '秦岭北麓终南山峪口低空巡航',
    pos: [LANDMARK_BY_ID.qinling.x, 520, LANDMARK_BY_ID.qinling.z - 1800],
    heading: Math.PI,
    pitch: -0.02,
  },
};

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
 * Dry plains stay >= +1.8m while water plane sits at -2.5m (zero Z-fighting).
 */
export function sampleXianTerrain(x, z) {
  const weiZ = LANDMARK_BY_ID.weihe.z;
  const weiCenter = weiZ + Math.sin(x * 0.00045) * 240 + Math.cos(x * 0.0012) * 90;
  const distWei = Math.abs(z - weiCenter);
  if (distWei < 260) {
    const t = distWei / 260;
    return { height: -12 * (1 - t * t) + 1.8 * t * t, biome: '渭河水域' };
  }

  // Ba/Chan River flowing past Chang'an Tower & Olympic Center
  const baCenterX = LANDMARK_BY_ID.olympic.x + 350 + (z - LANDMARK_BY_ID.olympic.z) * 0.16 + Math.sin(z * 0.001) * 140;
  if (z < 1200 && Math.abs(x - baCenterX) < 135) {
    const t = Math.abs(x - baCenterX) / 135;
    return { height: -9 * (1 - t * t) + 1.8 * t * t, biome: '浐灞水系' };
  }

  // Tang Paradise & Qujiang Lake
  const furong = LANDMARK_BY_ID.furong;
  const dFurong = Math.hypot(x - furong.x, z - furong.z);
  const dQujiang = Math.hypot(x - (furong.x + 120), z - (furong.z + 650));
  if (dFurong < 260 || dQujiang < 270) {
    return { height: -7, biome: '曲江水域' };
  }

  // Ming City Wall Moat loop
  const inOuterMoat =
    x > WALL_W_X - 72 && x < WALL_E_X + 72 && z > WALL_N_Z - 72 && z < WALL_S_Z + 72;
  const inInnerWall =
    x > WALL_W_X - 18 && x < WALL_E_X + 18 && z > WALL_N_Z - 18 && z < WALL_S_Z + 18;
  if (inOuterMoat && !inInnerWall) {
    return { height: -6, biome: '明城墙护城河' };
  }

  const airport = LANDMARK_BY_ID.airport;
  const inUrbanOrAirport =
    (Math.abs(x) < 6500 && z > -7400 && z < 8400) ||
    Math.hypot(x - airport.x, z - airport.z) < 1900;
  let height = inUrbanOrAirport
    ? 1.8
    : Math.max(2.2, 4.5 + fbm(x * 0.0004, z * 0.0004, 2) * 2.2);

  // Qinling Mountains rising steeply south of Xidian (z > 8600)
  if (z > 8600) {
    const mRamp = Math.min(1, (z - 8600) / 2100);
    const valleyCarve = Math.abs(fbm(x * 0.0005, z * 0.0005, 2));
    const ridgeH = Math.pow(ridged(x * 0.00045, z * 0.00045, 4), 1.35) * 720 * (0.35 + 0.65 * valleyCarve);
    const foothill = (fbm(x * 0.0014, z * 0.0014, 3) * 0.5 + 0.5) * 95;
    height += mRamp * (65 + foothill + ridgeH);
    return { height, biome: height > 390 ? '秦岭雪峰' : '终南山脉' };
  }

  let biome = '关中平原';
  if (Math.hypot(x - airport.x, z - airport.z) < 1700) biome = '咸阳国际机场';
  else if (inInnerWall) biome = '明城墙内 · 古城区';
  else if (z > 4200 && z < 8400 && x < -1200 && x > -5600) biome = '长安大学城 · 郭杜高教区';
  else if (Math.hypot(x - LANDMARK_BY_ID.gaoxin.x, z - LANDMARK_BY_ID.gaoxin.z) < 1300) biome = '高新科技CBD';
  else if (Math.hypot(x - LANDMARK_BY_ID.dayanta.x, z - LANDMARK_BY_ID.dayanta.z) < 1350) biome = '曲江 · 大雁塔片区';
  else if (Math.hypot(x - LANDMARK_BY_ID.east_station.x, z - LANDMARK_BY_ID.east_station.z) < 1100) biome = '灞桥 · 西安东站片区';
  else if (Math.hypot(x - LANDMARK_BY_ID.north_station.x, z - LANDMARK_BY_ID.north_station.z) < 1200) biome = '未央 · 西安北站片区';
  else if (Math.hypot(x - LANDMARK_BY_ID.daming.x, z - LANDMARK_BY_ID.daming.z) < 950) biome = '大明宫遗址区';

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
    this.chunkSize = 1100;
    this.segments = 24;
    this.radiusChunks = 4;

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    });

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
    this.waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(44000, 44000, 1, 1), this.waterMat);
    this.waterPlane.rotation.x = -Math.PI / 2;
    this.waterPlane.position.set(0, -2.5, 0);
    this.root.add(this.waterPlane);

    this.cloudMat = new THREE.MeshStandardMaterial({
      color: SKY_PRESETS.day.cloudColor,
      roughness: 0.95,
      transparent: true,
      opacity: 0.72,
    });
    this.clouds = this._createClouds(44);
    this.stars = this._createStars(1000);
    this.root.add(this.stars);

    // Highlight ring on ground during Bird-Eye Inspection Mode
    this.compassGroup = this._createGroundCompassRing();
    this.compassGroup.visible = false;
    this.root.add(this.compassGroup);

    // Animated airliner taking off & circling Xianyang International Airport
    this.airportPlane = null;
    this.airportOrigin = null;

    this._buildUrbanGroundAndRoads();
    this._buildCityBlocksInstanced();
    this._buildAllLandmarks();
  }

  _createGroundCompassRing() {
    const g = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.0, 64), ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.57, 48),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
    );
    innerRing.rotation.x = -Math.PI / 2;

    // Subtle North-South and East-West ground axis lines
    const nsMat = new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.55, depthWrite: false });
    const ewMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, depthWrite: false });
    const nArm = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.45), nsMat);
    nArm.rotation.x = -Math.PI / 2;
    nArm.position.z = -0.78;
    const sArm = new THREE.Mesh(new THREE.PlaneGeometry(0.025, 0.45), ewMat);
    sArm.rotation.x = -Math.PI / 2;
    sArm.position.z = 0.78;
    const eArm = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.025), ewMat);
    eArm.rotation.x = -Math.PI / 2;
    eArm.position.x = 0.78;
    const wArm = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.025), ewMat);
    wArm.rotation.x = -Math.PI / 2;
    wArm.position.x = -0.78;

    g.add(outerRing, innerRing, nArm, sArm, eArm, wArm);
    return g;
  }

  setCompassFocus(landmark, customRadius = null) {
    if (!landmark) {
      this.compassGroup.visible = false;
      return;
    }
    const radius = customRadius || Math.max(95, (landmark.triggerRadius || 160) * 0.78);
    this.compassGroup.position.set(landmark.x, 3.2, landmark.z);
    this.compassGroup.scale.set(radius, 1, radius);
    this.compassGroup.visible = true;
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
      const r = 4600;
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
        (Math.random() - 0.5) * 13000,
        560 + Math.random() * 540,
        -7000 + Math.random() * 16000,
      );
      this.root.add(group);
      list.push(group);
    }
    return list;
  }

  _buildUrbanGroundAndRoads() {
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

    const nsRoads = [
      LANDMARK_BY_ID.xidian.x,
      LANDMARK_BY_ID.gaoxin.x,
      LANDMARK_BY_ID.panjiacun.x,
      WALL_W_X,
      0, // Chang'an North-South Axis (Bell Tower -> South Gate -> TV Tower)
      LANDMARK_BY_ID.dayanta.x,
      WALL_E_X,
      LANDMARK_BY_ID.olympic.x,
      LANDMARK_BY_ID.east_station.x,
    ];
    nsRoads.forEach((rx) => {
      const isMain = Math.abs(rx) < 5 || Math.abs(rx - LANDMARK_BY_ID.dayanta.x) < 5;
      const len = isMain ? 15200 : 12000;
      const w = isMain ? 32 : 20;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), isMain ? aveGlowMat : roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(rx, 2.35, 300);
      this.root.add(m);
    });

    const ewRoads = [
      LANDMARK_BY_ID.north_station.z,
      LANDMARK_BY_ID.daming.z,
      WALL_N_Z,
      0, // East-West Main Street through Bell Tower
      WALL_S_Z,
      LANDMARK_BY_ID.xiaoyanta.z,
      LANDMARK_BY_ID.dayanta.z,
      LANDMARK_BY_ID.tv_tower.z,
      LANDMARK_BY_ID.nwu_changan.z,
    ];
    ewRoads.forEach((rz) => {
      const isMain = Math.abs(rz) < 5 || Math.abs(rz - LANDMARK_BY_ID.dayanta.z) < 5;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(11800, isMain ? 32 : 20), isMain ? aveGlowMat : roadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(200, 2.65, rz);
      this.root.add(m);
    });
  }

  _buildCityBlocksInstanced() {
    const lowPositions = [];
    const lowScales = [];
    const tangPositions = [];
    const tangScales = [];
    const modernPositions = [];
    const modernScales = [];
    const midPositions = [];
    const midScales = [];
    const treePositions = [];

    const dayantaLm = LANDMARK_BY_ID.dayanta;
    const gaoxinLm = LANDMARK_BY_ID.gaoxin;

    for (let gx = -5200; gx <= 5600; gx += 210) {
      for (let gz = -7000; gz <= 8000; gz += 210) {
        const tooCloseToLandmark = XIAN_LANDMARKS.some(
          (lm) => Math.hypot(gx - lm.x, gz - lm.z) < Math.max(200, (lm.triggerRadius || 160) * 1.15),
        );
        if (tooCloseToLandmark) continue;

        const nearWallH =
          (Math.abs(gz - WALL_N_Z) < 120 || Math.abs(gz - WALL_S_Z) < 120) &&
          gx > WALL_W_X - 120 &&
          gx < WALL_E_X + 120;
        const nearWallV =
          (Math.abs(gx - WALL_W_X) < 120 || Math.abs(gx - WALL_E_X) < 120) &&
          gz > WALL_N_Z - 120 &&
          gz < WALL_S_Z + 120;
        if (nearWallH || nearWallV) continue;

        const jitterX = gx + (hash2(gx, gz) - 0.5) * 70;
        const jitterZ = gz + (hash2(gz, gx) - 0.5) * 70;
        const { height } = sampleXianTerrain(jitterX, jitterZ);
        if (height < 0.8 || height > 25) continue;

        const insideWall =
          jitterX > WALL_W_X + 75 &&
          jitterX < WALL_E_X - 75 &&
          jitterZ > WALL_N_Z + 75 &&
          jitterZ < WALL_S_Z - 75;
        const inQujiang = Math.hypot(jitterX - dayantaLm.x, jitterZ - dayantaLm.z) < 1550;
        const inGaoxin = Math.hypot(jitterX - gaoxinLm.x, jitterZ - gaoxinLm.z) < 1550;
        const r = hash2(jitterX * 0.3, jitterZ * 0.7);

        if (insideWall) {
          // Historic grey-brick low-rise inside Ming City Wall (8-16m)
          const h = 8 + r * 8;
          lowPositions.push([jitterX, height + h * 0.5, jitterZ]);
          lowScales.push([38 + r * 30, h, 38 + (1 - r) * 28]);
        } else if (inQujiang && r > 0.22) {
          // Warm Tang-style sandstone & amber district around Dayanta / Qujiang
          const h = 14 + r * 24;
          tangPositions.push([jitterX, height + h * 0.5, jitterZ]);
          tangScales.push([40 + r * 26, h, 40 + (1 - r) * 24]);
        } else if (inGaoxin && r > 0.25) {
          // Sleek modern glass-toned towers in Gaoxin High-Tech Zone
          const h = 38 + r * 72;
          modernPositions.push([jitterX, height + h * 0.5, jitterZ]);
          modernScales.push([36 + r * 22, h, 36 + (1 - r) * 22]);
        } else if (r > 0.28) {
          const h = 18 + r * 40;
          midPositions.push([jitterX, height + h * 0.5, jitterZ]);
          midScales.push([36 + r * 26, h, 36 + (1 - r) * 26]);
        } else {
          treePositions.push([jitterX, height, jitterZ]);
        }
      }
    }

    // Ring Park Greenbelt trees ("Emerald Necklace" outside Ming City Wall Moat)
    const addParkTreeLine = (x1, z1, x2, z2, step = 62) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const count = Math.floor(len / step);
      for (let i = 0; i <= count; i += 1) {
        const t = i / Math.max(count, 1);
        const tx = x1 + (x2 - x1) * t + (hash2(i, x1) - 0.5) * 14;
        const tz = z1 + (z2 - z1) * t + (hash2(i, z1) - 0.5) * 14;
        treePositions.push([tx, 1.8, tz]);
      }
    };
    const mPad = 88;
    addParkTreeLine(WALL_W_X - mPad, WALL_N_Z - mPad, WALL_E_X + mPad, WALL_N_Z - mPad);
    addParkTreeLine(WALL_W_X - mPad, WALL_S_Z + mPad, WALL_E_X + mPad, WALL_S_Z + mPad);
    addParkTreeLine(WALL_W_X - mPad, WALL_N_Z - mPad, WALL_W_X - mPad, WALL_S_Z + mPad);
    addParkTreeLine(WALL_E_X + mPad, WALL_N_Z - mPad, WALL_E_X + mPad, WALL_S_Z + mPad);

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const lowMat = new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.92 });
    const tangMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xb08968, emissive: 0xf59e0b, emissiveIntensity: 0.0, roughness: 0.8 }),
      0.0,
      0.24,
    );
    const modernMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0x60a5fa, emissive: 0x38bdf8, emissiveIntensity: 0.0, roughness: 0.35, metalness: 0.5 }),
      0.03,
      0.34,
    );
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
    const mountInstanced = (positions, scales, mat) => {
      if (positions.length === 0) return;
      const inst = new THREE.InstancedMesh(boxGeo, mat, positions.length);
      positions.forEach((p, i) => {
        dummy.position.set(...p);
        dummy.scale.set(...scales[i]);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      this.root.add(inst);
    };

    mountInstanced(lowPositions, lowScales, lowMat);
    mountInstanced(tangPositions, tangScales, tangMat);
    mountInstanced(modernPositions, modernScales, modernMat);
    mountInstanced(midPositions, midScales, midMat);

    const crownGeo = new THREE.ConeGeometry(8, 22, 6);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x22683b, roughness: 0.88, flatShading: true });
    for (let i = 0; i < 240; i += 1) {
      const tx = (hash2(i, 11) - 0.5) * 8500;
      const tz = 6200 + hash2(i, 29) * 3200;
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

  /**
   * Build a multi-tier Chinese pagoda with exact 1:1 `totalHeight` (meters).
   */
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

    const spireH = Math.min(totalHeight * 0.10, 7.0);
    const bodyTotalH = totalHeight - spireH;
    const floorH = bodyTotalH / floors;

    let yCursor = 0;
    for (let f = 0; f < floors; f += 1) {
      const taper = 1 - (f / floors) * 0.45;
      const w = baseWidth * taper;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(w, floorH * 0.86, w), bodyMat);
      seg.position.y = yCursor + floorH * 0.43;
      group.add(seg);

      const eave = new THREE.Mesh(new THREE.ConeGeometry(w * 0.90, floorH * 0.36, 4), eaveMat);
      eave.rotation.y = Math.PI / 4;
      eave.position.y = yCursor + floorH * 0.90;
      group.add(eave);

      yCursor += floorH;
    }

    const spire = new THREE.Mesh(new THREE.ConeGeometry(baseWidth * 0.12, spireH, 8), finialMat);
    spire.position.y = yCursor + spireH * 0.5;
    group.add(spire);
    return group;
  }

  /**
   * Build a Chinese pavilion whose total height from ground to roof apex is strictly `totalHeight` (m).
   */
  _buildChinesePavilion(width, depth, totalHeight, roofColor = 0x15803d, wallColor = 0x991b1b) {
    const group = new THREE.Group();
    const baseH = totalHeight * 0.26;
    const hallH = totalHeight * 0.34;
    const roof1H = totalHeight * 0.22;
    const roof2H = totalHeight * 0.24;

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(width * 1.15, baseH, depth * 1.15),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 }),
    );
    base.position.y = baseH * 0.5;
    group.add(base);

    const hall = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.84, hallH, depth * 0.84),
      new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.75 }),
    );
    hall.position.y = baseH + hallH * 0.5;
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
    const roof1 = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.86, roof1H, 4), roofMat);
    roof1.rotation.y = Math.PI / 4;
    roof1.scale.set(1, 1, depth / width);
    roof1.position.y = baseH + hallH + roof1H * 0.45;
    group.add(roof1);

    const roof2 = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.58, roof2H, 4), roofMat);
    roof2.rotation.y = Math.PI / 4;
    roof2.scale.set(1, 1, depth / width);
    roof2.position.y = totalHeight - roof2H * 0.5;
    group.add(roof2);

    return group;
  }

  _buildCampusComplex(lm, specs = {}) {
    const {
      mainColor = 0xe2e8f0,
      accentColor = 0xf59e0b,
      trackColor = 0xdc2626,
      scale = 1.0,
      sakura = false,
    } = specs;

    const group = new THREE.Group();
    group.position.set(lm.x, 1.8, lm.z);

    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(360 * scale, 1.4, 340 * scale),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 }),
    );
    pad.position.y = 0.7;
    group.add(pad);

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
    const mainH = lm.realHeightM;
    [
      [70 * scale, -65 * scale, 120 * scale, mainH, 52 * scale],
      [85 * scale, 65 * scale, 95 * scale, mainH * 0.75, 48 * scale],
      [-70 * scale, -85 * scale, 88 * scale, mainH * 0.68, 40 * scale],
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

  _buildHighSpeedStation(lm, rotY = 0, nameAccent = 0x38bdf8) {
    const group = new THREE.Group();
    group.position.set(lm.x, 1.8, lm.z);
    group.rotation.y = rotY;

    const h = lm.realHeightM;
    const canopyMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: nameAccent, roughness: 0.35 }),
      0.05,
      0.55,
    );
    const hall = new THREE.Mesh(new THREE.BoxGeometry(360, h * 0.78, 130), canopyMat);
    hall.position.y = h * 0.39 + 1.5;

    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(72, 72, 370, 16, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.3 }),
    );
    arch.rotation.z = Math.PI / 2;
    arch.scale.set((h * 0.22) / 72, 1, 1);
    arch.position.y = h * 0.78 + 1.5;

    const railBed = new THREE.Mesh(
      new THREE.BoxGeometry(780, 1.8, 175),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95 }),
    );
    railBed.position.y = 0.9;

    group.add(railBed, hall, arch);
    this.root.add(group);
  }

  _buildXianyangAirport(lm) {
    const airport = new THREE.Group();
    airport.position.set(lm.x, 1.8, lm.z);
    airport.rotation.y = -0.26;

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

      const edgeL = new THREE.Mesh(new THREE.BoxGeometry(2040, 0.8, 3.2), stripeMat);
      edgeL.position.set(0, 2.6, zOff - 28);
      const edgeR = edgeL.clone();
      edgeR.position.set(0, 2.6, zOff + 28);
      airport.add(edgeL, edgeR);

      // Dashed white runway centerline
      const dashGeo = new THREE.BoxGeometry(42, 0.5, 3.0);
      const dashMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      for (let dx = -920; dx <= 920; dx += 110) {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        dash.position.set(dx, 2.75, zOff);
        airport.add(dash);
      }
    });

    // Cute low-poly passenger airliner easter egg taking off & circling the airport!
    const jet = new THREE.Group();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.2 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.8, 36, 10), whiteMat);
    fuselage.rotation.z = Math.PI / 2;
    const wings = new THREE.Mesh(new THREE.BoxGeometry(7, 1.2, 34), whiteMat);
    wings.position.set(2, -0.5, 0);
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(7, 9, 1.2), tailMat);
    tailFin.position.set(-15, 4.5, 0);
    jet.add(fuselage, wings, tailFin);
    jet.position.set(-700, 6, -320);
    airport.add(jet);
    this.airportPlane = jet;

    // T3/T5 Terminal Complex (~42m)
    const termMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, emissive: 0x38bdf8, roughness: 0.28, metalness: 0.5 }),
      0.08,
      0.68,
    );
    const terminalMain = new THREE.Mesh(new THREE.BoxGeometry(460, 42, 160), termMat);
    terminalMain.position.set(0, 22, 0);
    const concourseL = new THREE.Mesh(new THREE.BoxGeometry(360, 28, 70), termMat);
    concourseL.position.set(-340, 15, -40);
    const concourseR = concourseL.clone();
    concourseR.position.set(340, 15, 40);

    // ATC Control Tower (real height ~96m)
    const towerStem = new THREE.Mesh(
      new THREE.CylinderGeometry(9, 13, 78, 12),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9 }),
    );
    towerStem.position.set(-180, 40, 90);
    const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(18, 12, 16, 12), termMat);
    towerCab.position.set(-180, 86, 90);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const atcBeacon = new THREE.Mesh(new THREE.SphereGeometry(4, 8, 8), beaconMat);
    atcBeacon.position.set(-180, 96, 90);
    this.beaconLights.push(beaconMat);

    airport.add(terminalMain, concourseL, concourseR, towerStem, towerCab, atcBeacon);
    this.root.add(airport);
  }

  _buildAllLandmarks() {
    // 1. Ming City Wall (exact 12m real height, derived from real 4 gates)
    const wallGroup = new THREE.Group();
    const wallH = 12;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 });
    const wallLightMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0x78716c, emissive: 0xf59e0b, emissiveIntensity: 0.0 }),
      0.0,
      1.25,
    );

    [
      { pos: [WALL_CX, 1.8 + wallH * 0.5, WALL_N_Z], size: [WALL_W, wallH, 20], strip: [WALL_W, 1.5, 4], sPos: [WALL_CX, 1.8 + wallH + 0.8, WALL_N_Z] },
      { pos: [WALL_CX, 1.8 + wallH * 0.5, WALL_S_Z], size: [WALL_W, wallH, 20], strip: [WALL_W, 1.5, 4], sPos: [WALL_CX, 1.8 + wallH + 0.8, WALL_S_Z] },
      { pos: [WALL_W_X, 1.8 + wallH * 0.5, WALL_CZ], size: [20, wallH, WALL_D], strip: [4, 1.5, WALL_D], sPos: [WALL_W_X, 1.8 + wallH + 0.8, WALL_CZ] },
      { pos: [WALL_E_X, 1.8 + wallH * 0.5, WALL_CZ], size: [20, wallH, WALL_D], strip: [4, 1.5, WALL_D], sPos: [WALL_E_X, 1.8 + wallH + 0.8, WALL_CZ] },
    ].forEach((seg) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...seg.size), wallMat);
      m.position.set(...seg.pos);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(...seg.strip), wallLightMat);
      strip.position.set(...seg.sPos);
      wallGroup.add(m, strip);
    });

    [
      [LANDMARK_BY_ID.wall_n, 0],
      [LANDMARK_BY_ID.wall_s, 0],
      [LANDMARK_BY_ID.wall_w, Math.PI / 2],
      [LANDMARK_BY_ID.wall_e, Math.PI / 2],
    ].forEach(([lm, rotY]) => {
      const gate = this._buildChinesePavilion(52, 30, lm.realHeightM - wallH, 0x475569, 0x7f1d1d);
      gate.position.set(lm.x, 1.8 + wallH, lm.z);
      gate.rotation.y = rotY;
      wallGroup.add(gate);
    });

    // Four iconic Ming City Wall corner watchtowers (角楼) + Emerald Ring Park strip
    const parkMat = new THREE.MeshStandardMaterial({
      color: 0x1e5a34,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const parkW = 46;
    const pPad = 94;
    [
      [WALL_CX, WALL_N_Z - pPad, WALL_W + pPad * 2 + parkW, parkW],
      [WALL_CX, WALL_S_Z + pPad, WALL_W + pPad * 2 + parkW, parkW],
      [WALL_W_X - pPad, WALL_CZ, parkW, WALL_D + pPad * 2],
      [WALL_E_X + pPad, WALL_CZ, parkW, WALL_D + pPad * 2],
    ].forEach(([px, pz, pw, pd]) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), parkMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(px, 2.15, pz);
      wallGroup.add(strip);
    });

    [
      [WALL_W_X, WALL_N_Z],
      [WALL_E_X, WALL_N_Z],
      [WALL_W_X, WALL_S_Z],
      [WALL_E_X, WALL_S_Z],
    ].forEach(([cx, cz]) => {
      const cornerTower = this._buildChinesePavilion(34, 34, 18, 0x475569, 0x7f1d1d);
      cornerTower.position.set(cx, 1.8 + wallH, cz);
      wallGroup.add(cornerTower);
    });
    this.root.add(wallGroup);

    // 2. Bell Tower (0, 0) — exact 36m real height
    const bellLm = LANDMARK_BY_ID.bell;
    const bell = this._buildChinesePavilion(46, 46, bellLm.realHeightM - 3, 0x15803d, 0x991b1b);
    bell.position.set(bellLm.x, 1.8, bellLm.z);
    const bellFinial = new THREE.Mesh(
      new THREE.SphereGeometry(2.8, 12, 12),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b }), 0.25, 1.4),
    );
    bellFinial.position.y = bellLm.realHeightM - 1.5;
    bell.add(bellFinial);
    const roundabout = new THREE.Mesh(
      new THREE.RingGeometry(36, 56, 36),
      new THREE.MeshStandardMaterial({ color: 0x334155, side: THREE.DoubleSide }),
    );
    roundabout.rotation.x = -Math.PI / 2;
    roundabout.position.y = 1.4;
    bell.add(roundabout);
    this.root.add(bell);

    // 3. Drum Tower — exact 34m real height + Muslim Quarter
    const drumLm = LANDMARK_BY_ID.drum;
    const drum = this._buildChinesePavilion(62, 38, drumLm.realHeightM, 0x475569, 0x7f1d1d);
    drum.position.set(drumLm.x, 1.8, drumLm.z);
    this.root.add(drum);

    const lanternMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xf97316 }),
      0.0,
      1.3,
    );
    const muslimRoof = new THREE.Mesh(new THREE.BoxGeometry(75, 6, 175), lanternMat);
    muslimRoof.position.set(drumLm.x, 9, drumLm.z - 135);
    this.root.add(muslimRoof);

    // 4. Dachejiaxiang (12m)
    const dacheLm = LANDMARK_BY_ID.dachejiaxiang;
    const dacheGroup = new THREE.Group();
    dacheGroup.position.set(dacheLm.x, 1.8, dacheLm.z);
    const alleyGlow = new THREE.Mesh(new THREE.BoxGeometry(28, 4, 150), lanternMat);
    alleyGlow.position.y = 5;
    const archGate = this._buildChinesePavilion(28, 14, dacheLm.realHeightM, 0x475569, 0x991b1b);
    archGate.position.set(0, 0, -78);
    dacheGroup.add(alleyGlow, archGate);
    this.root.add(dacheGroup);

    // 5. Daqing Rd Panjiacun (18m)
    const pjLm = LANDMARK_BY_ID.panjiacun;
    const panjia = new THREE.Group();
    panjia.position.set(pjLm.x, 1.8, pjLm.z);
    const pjGate = this._buildChinesePavilion(44, 20, pjLm.realHeightM, 0x78350f, 0x991b1b);
    pjGate.position.set(0, 0, 75);
    const pjMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0x9a3412, emissive: 0xfbbf24 }),
      0.0,
      0.45,
    );
    [
      [-60, -25, 58, 16, 42],
      [60, -25, 58, 16, 42],
      [-60, 30, 56, 18, 40],
      [60, 30, 56, 18, 40],
    ].forEach(([bx, bz, w, h, d]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pjMat);
      m.position.set(bx, h * 0.5, bz);
      panjia.add(m);
    });
    panjia.add(pjGate);
    this.root.add(panjia);

    // 6. Beilin Museum (15m)
    const beilinLm = LANDMARK_BY_ID.beilin;
    const beilin = this._buildChinesePavilion(56, 48, beilinLm.realHeightM, 0x334155, 0x7f1d1d);
    beilin.position.set(beilinLm.x, 1.8, beilinLm.z);
    this.root.add(beilin);

    // 7. Xi'an Railway Station (24m)
    const stLm = LANDMARK_BY_ID.station;
    const station = new THREE.Group();
    station.position.set(stLm.x, 1.8, stLm.z);
    const stBody = this._buildChinesePavilion(180, 60, stLm.realHeightM, 0x334155, 0xd6d3d1);
    const trackPlane = new THREE.Mesh(
      new THREE.BoxGeometry(460, 1.4, 85),
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
    );
    trackPlane.position.set(0, 0.7, -50);
    station.add(stBody, trackPlane);
    this.root.add(station);

    // 8. Xi'an North Station (43m) & Xi'an East Station (48m)
    this._buildHighSpeedStation(LANDMARK_BY_ID.north_station, 0, 0x38bdf8);
    this._buildHighSpeedStation(LANDMARK_BY_ID.east_station, Math.PI / 2, 0x22d3ee);

    // 9. Xianyang International Airport
    this._buildXianyangAirport(LANDMARK_BY_ID.airport);

    // 10. Daming Palace Hanyuan Hall (15.6m rammed-earth platform + hall = 36m)
    const dmLm = LANDMARK_BY_ID.daming;
    const daming = new THREE.Group();
    daming.position.set(dmLm.x, 1.8, dmLm.z);
    const plaza = new THREE.Mesh(
      new THREE.BoxGeometry(380, 1.2, 520),
      new THREE.MeshStandardMaterial({ color: 0xb5a68e, roughness: 0.95 }),
    );
    plaza.position.y = 0.6;
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(175, 15.6, 95),
      new THREE.MeshStandardMaterial({ color: 0xa8987e, roughness: 0.95 }),
    );
    platform.position.set(0, 7.8, -110);
    const hanyuan = this._buildChinesePavilion(125, 62, dmLm.realHeightM - 15.6, 0x78350f, 0x991b1b);
    hanyuan.position.set(0, 15.6, -110);
    const danfeng = this._buildChinesePavilion(120, 32, 26, 0x78350f, 0x991b1b);
    danfeng.position.set(0, 0, 210);
    daming.add(plaza, platform, hanyuan, danfeng);
    this.root.add(daming);

    // 11. Xi'an Olympic Sports Center (56m) & Chang'an Tower (99m)
    const olyLm = LANDMARK_BY_ID.olympic;
    const stadiumShell = new THREE.Mesh(
      new THREE.CylinderGeometry(145, 165, olyLm.realHeightM, 28, 1, true),
      this._registerNightGlow(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x38bdf8, side: THREE.DoubleSide }),
        0.05,
        0.85,
      ),
    );
    stadiumShell.position.set(olyLm.x, 1.8 + olyLm.realHeightM * 0.5, olyLm.z);
    this.root.add(stadiumShell);

    const ctLm = LANDMARK_BY_ID.changan_tower;
    const changanTower = this._buildPagoda(13, 30, ctLm.realHeightM, 0xbae6fd, 0x38bdf8);
    changanTower.position.set(ctLm.x, 1.8, ctLm.z);
    this.root.add(changanTower);

    // 12. Wei River Bridge (88m pylons)
    const weiLm = LANDMARK_BY_ID.weihe;
    const bridgeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(34, 8, 560),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }),
    );
    bridgeDeck.position.set(weiLm.x, 22, weiLm.z);
    const pylon1 = new THREE.Mesh(
      new THREE.ConeGeometry(11, weiLm.realHeightM, 4),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x38bdf8 }), 0.0, 0.7),
    );
    pylon1.position.set(weiLm.x, weiLm.realHeightM * 0.5, weiLm.z - 110);
    const pylon2 = pylon1.clone();
    pylon2.position.set(weiLm.x, weiLm.realHeightM * 0.5, weiLm.z + 110);
    this.root.add(bridgeDeck, pylon1, pylon2);

    // 13. Small Wild Goose Pagoda — exact 43.3m (13 tiers)
    const xytLm = LANDMARK_BY_ID.xiaoyanta;
    const xiaoyanta = this._buildPagoda(13, 22, xytLm.realHeightM, 0x9c8266, 0xfbbf24);
    xiaoyanta.position.set(xytLm.x, 1.8, xytLm.z);
    this.root.add(xiaoyanta);

    // 14. Shaanxi Provincial Stadium (38m)
    const stadLm = LANDMARK_BY_ID.stadium;
    const provStadium = new THREE.Mesh(
      new THREE.CylinderGeometry(108, 120, stadLm.realHeightM, 32, 1, true),
      this._registerNightGlow(
        new THREE.MeshStandardMaterial({ color: 0x64748b, emissive: 0x60a5fa, side: THREE.DoubleSide }),
        0.0,
        0.48,
      ),
    );
    provStadium.position.set(stadLm.x, 1.8 + stadLm.realHeightM * 0.5, stadLm.z);
    this.root.add(provStadium);

    // 15. Shaanxi History Museum (23m)
    const musLm = LANDMARK_BY_ID.museum;
    const museum = this._buildChinesePavilion(110, 96, musLm.realHeightM, 0x475569, 0xf1f5f9);
    museum.position.set(musLm.x, 1.8, musLm.z);
    this.root.add(museum);

    // 16. Giant Wild Goose Pagoda — exact 64.5m (7 tiers)
    const dytLm = LANDMARK_BY_ID.dayanta;
    const dayanta = this._buildPagoda(7, 36, dytLm.realHeightM, 0xc29b70, 0xf59e0b);
    dayanta.position.set(dytLm.x, 1.8, dytLm.z);
    this.root.add(dayanta);

    // 17. Grand Tang Mall (22m halls along pedestrian axis)
    const mallLm = LANDMARK_BY_ID.datang_mall;
    const mallGroup = new THREE.Group();
    mallGroup.position.set(mallLm.x, 1.8, mallLm.z);
    const mallAxisMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.15 }),
      0.15,
      1.65,
    );
    const mallStrip = new THREE.Mesh(new THREE.BoxGeometry(52, 1.8, 560), mallAxisMat);
    mallStrip.position.y = 0.9;
    mallGroup.add(mallStrip);
    for (let zOff = -220; zOff <= 220; zOff += 88) {
      [-64, 64].forEach((xOff) => {
        const hall = this._buildChinesePavilion(46, 42, mallLm.realHeightM, 0x7c2d12, 0x991b1b);
        hall.position.set(xOff, 0, zOff);
        mallGroup.add(hall);
      });
    }
    this.root.add(mallGroup);

    // 18. Tang Paradise — Ziyun Pavilion exact 39m
    const furLm = LANDMARK_BY_ID.furong;
    const furong = new THREE.Group();
    furong.position.set(furLm.x, 1.8, furLm.z);
    const ziyun = this._buildChinesePavilion(68, 52, furLm.realHeightM, 0xb45309, 0x991b1b);
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(22, 5, 340),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xf59e0b }), 0.05, 0.9),
    );
    bridge.position.set(-40, 2.5, 20);
    furong.add(ziyun, bridge);
    this.root.add(furong);

    // 19. Shaanxi Radio & TV Tower — exact 249m real height (obs deck at 160m)
    const tvLm = LANDMARK_BY_ID.tv_tower;
    const tvGroup = new THREE.Group();
    tvGroup.position.set(tvLm.x, 1.8, tvLm.z);
    const tvShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(6.5, 14, 185, 8),
      this._registerNightGlow(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x38bdf8 }), 0.05, 0.85),
    );
    tvShaft.position.y = 92.5;
    const tvPod = this._buildChinesePavilion(38, 38, 24, 0x0284c7, 0xf8fafc);
    tvPod.position.y = 148; // Sightseeing deck ~160m
    const tvSpire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 2.8, 64, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc }),
    );
    tvSpire.position.y = 185 + 32; // Reaches exact 249m!
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(4, 8, 8), beaconMat);
    beacon.position.y = tvLm.realHeightM;
    this.beaconLights.push(beaconMat);
    tvGroup.add(tvShaft, tvPod, tvSpire, beacon);
    this.root.add(tvGroup);

    // 20. Gaoxin CBD (Maike Center 216m + surrounding skyscrapers 150-245m)
    const gxLm = LANDMARK_BY_ID.gaoxin;
    const cbdGroup = new THREE.Group();
    cbdGroup.position.set(gxLm.x, 1.8, gxLm.z);
    const glassMat = this._registerNightGlow(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, roughness: 0.15, metalness: 0.78 }),
      0.08,
      0.62,
    );
    [
      [0, 0, 62, gxLm.realHeightM, 62],
      [140, -120, 52, 235, 52],
      [-140, -110, 48, 192, 48],
      [130, 150, 56, 205, 50],
      [-150, 140, 50, 178, 50],
      [250, 10, 46, 165, 46],
      [-260, -20, 48, 175, 48],
    ].forEach(([dx, dz, w, h, d]) => {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
      tower.position.set(dx, h * 0.5, dz);
      cbdGroup.add(tower);
    });
    this.root.add(cbdGroup);

    // 21. Five educational campuses at exact WGS84 coordinates
    this._buildCampusComplex(LANDMARK_BY_ID.nwu_taoyuan, { mainColor: 0xd6d3d1, accentColor: 0x2dd4bf, scale: 0.8 });
    this._buildCampusComplex(LANDMARK_BY_ID.gaoxin_exp_elem, { mainColor: 0xfecdd3, accentColor: 0xf472b6, scale: 0.75 });
    this._buildCampusComplex(LANDMARK_BY_ID.boya_elem, { mainColor: 0xfef3c7, accentColor: 0xfb7185, scale: 0.75, sakura: true });
    this._buildCampusComplex(LANDMARK_BY_ID.nwu_changan, { mainColor: 0xe2e8f0, accentColor: 0xfb923c, scale: 1.25 });
    this._buildCampusComplex(LANDMARK_BY_ID.xidian, { mainColor: 0xdbeafe, accentColor: 0x38bdf8, scale: 1.35 });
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
      } else if (wz > 8600) {
        if (height < 145) tmp.setRGB(0.18, 0.43, 0.21);
        else if (height < 365) tmp.setRGB(0.32, 0.34, 0.36);
        else tmp.setRGB(0.84, 0.88, 0.94);
      } else if (Math.abs(wx) < 5800 && wz > -7200 && wz < 8400) {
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

    // Animate Xianyang Airport airliner takeoff -> scenic oval -> landing cycle (40s loop)
    if (this.airportPlane) {
      const phase = (elapsedSec % 40) / 40;
      if (phase < 0.28) {
        // Accelerate along runway and lift off
        const t = phase / 0.28;
        const x = -900 + t * 1850;
        const lift = Math.max(0, (t - 0.45) / 0.55);
        this.airportPlane.position.set(x, 6 + lift * lift * 165, -320);
        this.airportPlane.rotation.set(0, 0, lift * 0.22);
      } else if (phase < 0.78) {
        // Smooth circular climb & turn around airport
        const t = (phase - 0.28) / 0.50;
        const theta = -Math.PI * 0.5 + t * Math.PI;
        const cx = 950;
        const cz = 0;
        const r = 320;
        const x = cx + Math.cos(theta) * r;
        const z = cz + Math.sin(theta) * r;
        const alt = 171 + Math.sin(t * Math.PI) * 55;
        this.airportPlane.position.set(x, alt, z);
        this.airportPlane.rotation.set(0.28, -theta - Math.PI * 0.5, 0);
      } else {
        // Approach & touchdown on parallel runway
        const t = (phase - 0.78) / 0.22;
        const x = 950 - t * 1850;
        const desc = Math.max(0, 1 - t * 1.45);
        this.airportPlane.position.set(x, 6 + desc * desc * 165, 320);
        this.airportPlane.rotation.set(0, Math.PI, -desc * 0.14);
      }
    }

    const span = 13000;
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
