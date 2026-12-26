import * as THREE from './vendor/three.module.min.js';

// Fast deterministic 2D gradient/value noise for seamless chunk streaming
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, z) {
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
    sum += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function ridgedFbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1);
    sum += amp * (n * n);
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum / norm;
}

/**
 * Sample deterministic terrain height (meters) & biome label at world `(x, z)`.
 * Sea level is `y = 0`. Start near `(0, 0)` spawns over scenic coastline/plains
 * with ocean to the front-left and alpine ridges ahead!
 */
export function sampleTerrain(x, z) {
  // Bias the initial runway/coastline region so all 4 landscapes are visible quickly
  const continent = fbm((x + 600) * 0.00042, (z - 400) * 0.00042, 3);
  const detail = fbm(x * 0.0022, z * 0.0022, 3);
  const ridge = ridgedFbm((x - 150) * 0.00085, (z + 900) * 0.00085, 4);

  let height = 0;
  let biome = '海面上空';

  if (continent < -0.06) {
    // Ocean floor + occasional lush tropical/rocky islands
    const islandMask = Math.max(0, continent + 0.25) / 0.19;
    const islPeak = ridgedFbm(x * 0.0032, z * 0.0032, 3);
    height = -28 + islandMask * (islPeak > 0.62 ? (islPeak - 0.62) * 260 : 12);
    biome = height > 3 ? '海岛群礁' : '辽阔海面';
  } else if (continent < 0.28) {
    // Rolling emerald grasslands & gentle hills
    const t = (continent + 0.06) / 0.34;
    const rolling = (detail * 0.5 + 0.5) * 48 + t * 55;
    height = Math.max(-2, rolling + (ridge - 0.35) * 30 * t);
    biome = height < 4 ? '海岸浅滩' : '苍翠草原';
  } else {
    // Towering alpine mountain ridges & deep canyons
    const mFactor = Math.min(1, (continent - 0.28) / 0.42);
    const canyonCarve = Math.abs(fbm(x * 0.0009, z * 0.0009, 2));
    const mountain = Math.pow(ridge, 1.35) * (160 + mFactor * 480) * (0.45 + 0.55 * canyonCarve);
    height = 75 + detail * 35 + mountain;
    biome = height > 320 ? '雪山峻岭' : '高山峡谷';
  }

  return { height, biome };
}

function colorForPoint(height, biome, r, g, b, outColor) {
  if (height <= 1.2) {
    // Sandy shore / seabed
    outColor.setRGB(0.76, 0.72, 0.52);
  } else if (height < 14 && biome === '海岸浅滩') {
    outColor.setRGB(0.68, 0.74, 0.46);
  } else if (height < 135) {
    // Lush grassland shifting from bright meadow to rich forest green
    const t = Math.min(1, Math.max(0, (height - 4) / 130));
    outColor.setRGB(
      0.16 + 0.08 * (1 - t),
      0.48 - 0.10 * t,
      0.19 + 0.04 * t,
    );
  } else if (height < 290) {
    // Rocky highland cliff faces
    const t = (height - 135) / 155;
    outColor.setRGB(
      0.34 + 0.14 * t,
      0.33 + 0.13 * t,
      0.32 + 0.14 * t,
    );
  } else {
    // Snow-capped alpine peaks
    const s = Math.min(1, (height - 290) / 90);
    outColor.setRGB(
      0.55 + 0.40 * s,
      0.57 + 0.39 * s,
      0.62 + 0.36 * s,
    );
  }
}

export const SKY_PRESETS = {
  day: {
    skyHex: 0x7bc6ff,
    fogHex: 0x9bd6ff,
    sunColor: 0xfff7e6,
    sunIntensity: 1.85,
    ambientColor: 0x9bd0ff,
    ambientIntensity: 0.95,
    sunDir: new THREE.Vector3(0.55, 0.72, 0.42),
    oceanColor: 0x0b5b8c,
    oceanEmissive: 0x04233b,
    cloudColor: 0xf8fbff,
  },
  sunset: {
    skyHex: 0xf97316,
    fogHex: 0xe07a5f,
    sunColor: 0xffb347,
    sunIntensity: 2.1,
    ambientColor: 0xc084fc,
    ambientIntensity: 0.78,
    sunDir: new THREE.Vector3(0.6, 0.22, -0.76),
    oceanColor: 0x163859,
    oceanEmissive: 0x2c1428,
    cloudColor: 0xffd7ba,
  },
  night: {
    skyHex: 0x070d1f,
    fogHex: 0x0c1733,
    sunColor: 0xbfdbfe,
    sunIntensity: 0.95,
    ambientColor: 0x3b82f6,
    ambientIntensity: 0.55,
    sunDir: new THREE.Vector3(-0.4, 0.65, 0.6),
    oceanColor: 0x061b33,
    oceanEmissive: 0x020b17,
    cloudColor: 0x475569,
  },
};

export class InfiniteWorld {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.chunkSize = 420;
    this.segments = 28;
    this.radiusChunks = 3; // 7x7 chunks (~2.9 km across)
    this.chunks = new Map();

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true,
    });

    this.treeTrunkGeo = new THREE.CylinderGeometry(0.9, 1.3, 6, 5);
    this.treeCrownGeo = new THREE.ConeGeometry(4.5, 13, 6);
    this.treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.9 });
    this.treeCrownMat = new THREE.MeshStandardMaterial({ color: 0x1d5e33, roughness: 0.85, flatShading: true });

    // Dynamic shimmering ocean plane following aircraft XZ
    this.oceanMat = new THREE.MeshStandardMaterial({
      color: SKY_PRESETS.day.oceanColor,
      emissive: SKY_PRESETS.day.oceanEmissive,
      roughness: 0.16,
      metalness: 0.68,
      transparent: true,
      opacity: 0.88,
    });
    this.oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1), this.oceanMat);
    this.oceanMesh.rotation.x = -Math.PI / 2;
    this.oceanMesh.position.y = 0;
    this.root.add(this.oceanMesh);

    // Volumetric-feel puffy cloud clusters
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: SKY_PRESETS.day.cloudColor,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.72,
    });
    this.clouds = this._createClouds(44);

    // Starfield visible at night / high altitude
    this.stars = this._createStars(900);
    this.root.add(this.stars);
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  _createStars(count) {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.88 + 0.12);
      const r = 2400;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 4.5, transparent: true, opacity: 0.0, fog: false });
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
        const s = 26 + ((i * 13 + p * 7) % 28);
        m.scale.set(s * 1.45, s * 0.55, s * 1.15);
        m.position.set((p - 1) * s * 0.9, ((p % 2) - 0.5) * 9, ((p * 3) % 2) * 14);
        group.add(m);
      }
      group.position.set(
        (Math.random() - 0.5) * 3200,
        250 + Math.random() * 520,
        (Math.random() - 0.5) * 3200,
      );
      this.root.add(group);
      list.push(group);
    }
    return list;
  }

  applySkyPreset(presetKey) {
    const p = SKY_PRESETS[presetKey] || SKY_PRESETS.day;
    this.oceanMat.color.setHex(p.oceanColor);
    this.oceanMat.emissive.setHex(p.oceanEmissive);
    this.cloudMat.color.setHex(p.cloudColor);
    this.stars.material.opacity = presetKey === 'night' ? 0.9 : presetKey === 'sunset' ? 0.25 : 0.0;
    return p;
  }

  _buildChunk(cx, cz) {
    const size = this.chunkSize;
    const segs = this.segments;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const tmpColor = new THREE.Color();
    const originX = cx * size;
    const originZ = cz * size;

    const treePositions = [];

    for (let i = 0; i < posAttr.count; i += 1) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = originX + lx;
      const wz = originZ + lz;
      const { height, biome } = sampleTerrain(wx, wz);
      posAttr.setY(i, height);

      colorForPoint(height, biome, 0, 0, 0, tmpColor);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      // Place occasional low-poly evergreen trees on plains/low hills
      if (height > 12 && height < 120 && (i % 7 === 0) && hash2(wx * 0.13, wz * 0.17) > 0.52) {
        treePositions.push([lx, height, lz]);
      }
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const group = new THREE.Group();
    group.position.set(originX, 0, originZ);
    const mesh = new THREE.Mesh(geo, this.terrainMat);
    group.add(mesh);

    let trunks = null;
    let crowns = null;
    if (treePositions.length > 0) {
      trunks = new THREE.InstancedMesh(this.treeTrunkGeo, this.treeTrunkMat, treePositions.length);
      crowns = new THREE.InstancedMesh(this.treeCrownGeo, this.treeCrownMat, treePositions.length);
      const dummy = new THREE.Object3D();
      treePositions.forEach(([tx, ty, tz], idx) => {
        const s = 0.85 + hash2(tx, tz) * 0.7;
        dummy.scale.set(s, s, s);
        dummy.position.set(tx, ty + 3 * s, tz);
        dummy.updateMatrix();
        trunks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tx, ty + 11 * s, tz);
        dummy.updateMatrix();
        crowns.setMatrixAt(idx, dummy.matrix);
      });
      group.add(trunks, crowns);
    }

    this.root.add(group);
    return { group, geo, trunks, crowns };
  }

  update(aircraftPos) {
    this.oceanMesh.position.x = aircraftPos.x;
    this.oceanMesh.position.z = aircraftPos.z;
    this.stars.position.copy(aircraftPos);

    // Recycle clouds smoothly around aircraft
    const cloudSpan = 3200;
    const halfSpan = cloudSpan * 0.5;
    for (const cloud of this.clouds) {
      if (cloud.position.x - aircraftPos.x > halfSpan) cloud.position.x -= cloudSpan;
      else if (cloud.position.x - aircraftPos.x < -halfSpan) cloud.position.x += cloudSpan;
      if (cloud.position.z - aircraftPos.z > halfSpan) cloud.position.z -= cloudSpan;
      else if (cloud.position.z - aircraftPos.z < -halfSpan) cloud.position.z += cloudSpan;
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
        this.root.remove(entry.group);
        entry.geo.dispose();
        if (entry.trunks) entry.trunks.dispose();
        if (entry.crowns) entry.crowns.dispose();
        this.chunks.delete(key);
      }
    }
  }
}
