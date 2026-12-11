import { createRng } from './lifecycle.js';

/**
 * Interactive 3D Apple Orchard Farm powered by Three.js + OrbitControls.
 *
 * Renders a sunlit pastoral farm (rolling meadow hills, wooden fence, storybook red barn,
 * stepping-stone path, drifting clouds) populated with unique procedural 3D apple trees
 * for every Google Task across all 11 lifecycle stages:
 *   sapling -> blossoming -> bearing -> ripening -> ripe -> overripe -> rotting -> withering -> dead
 *   plus perennial (no due date) and harvested (completed).
 */

const STAGE_COLORS = {
  harvested: {
    trunk: 0x6f4e37,
    canopy: [0x4c8a42, 0x65a84e, 0x82c45e],
    soil: 0x7c6042,
    dot: '#d49a26',
  },
  perennial: {
    trunk: 0x6d503b,
    canopy: [0x3c7347, 0x529158, 0x6db06c],
    soil: 0x785e43,
    dot: '#4d9258',
  },
  sapling: {
    trunk: 0x7d5d43,
    canopy: [0x609e47, 0x7dc159, 0x9bd772],
    soil: 0x7d6247,
    dot: '#6db14c',
  },
  blossoming: {
    trunk: 0x71513a,
    canopy: [0x4c8942, 0x68ab50, 0x85c465],
    soil: 0x7b6045,
    dot: '#e38ca0',
  },
  bearing: {
    trunk: 0x6b4b34,
    canopy: [0x3f7b38, 0x589a47, 0x74b558],
    soil: 0x785c41,
    dot: '#7ab93d',
  },
  ripening: {
    trunk: 0x684832,
    canopy: [0x3c7435, 0x569342, 0x73ae50],
    soil: 0x785b3f,
    dot: '#e38934',
  },
  ripe: {
    trunk: 0x62422c,
    canopy: [0x346b30, 0x4c893b, 0x6aa74c],
    soil: 0x74573a,
    dot: '#cf372e',
  },
  overripe: {
    trunk: 0x624a38,
    canopy: [0x617036, 0x808c40, 0xa2a64f],
    soil: 0x745d44,
    dot: '#9b7128',
  },
  rotting: {
    trunk: 0x5b4a3d,
    canopy: [0x6b5d34, 0x89753f, 0xa38b4e],
    soil: 0x6d5a46,
    dot: '#7b5528',
  },
  withering: {
    trunk: 0x5c5249,
    canopy: [0x75593c, 0x8f6e4b, 0xa6835c],
    soil: 0x706254,
    dot: '#7d5f43',
  },
  dead: {
    trunk: 0x645e58,
    canopy: [0x645e58],
    soil: 0x7a7168,
    dot: '#645e58',
  },
};

const APPLE_COLORS = {
  fruitlet: { color: 0x97ca59, roughness: 0.45 },
  green: { color: 0x83be3b, roughness: 0.35 },
  blush: { color: 0xe68b3c, roughness: 0.3 },
  ripe: { color: 0xd6342c, roughness: 0.22 },
  bruised: { color: 0x9e502d, roughness: 0.58 },
  rotten: { color: 0x6a512e, roughness: 0.8 },
  shriveled: { color: 0x49382b, roughness: 0.92 },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Computes meadow ground elevation so the inner orchard stays level
 * while the surrounding countryside rises into gentle pastoral hills.
 */
function getTerrainHeight(x, z, flatRadius = 17.5) {
  const dist = Math.hypot(x, z);
  const blend = clamp((dist - flatRadius) / 14, 0, 1);
  const smooth = blend * blend * (3 - 2 * blend);
  const hills =
    Math.sin(x * 0.085 + 0.6) * 1.9 +
    Math.cos(z * 0.09 - 0.4) * 1.8 +
    Math.sin((x + z) * 0.055) * 1.5 +
    1.1;
  return smooth * Math.max(0, hills);
}

export class OrchardFarm3D {
  constructor({
    canvasHost,
    labelsLayer,
    tooltipEl,
    fallbackEl,
    onSelectTask,
    onHoverTask,
  }) {
    this.canvasHost = canvasHost;
    this.labelsLayer = labelsLayer;
    this.tooltipEl = tooltipEl;
    this.fallbackEl = fallbackEl;
    this.onSelectTask = onSelectTask || (() => {});
    this.onHoverTask = onHoverTask || (() => {});

    this.THREE = null;
    this.OrbitControls = null;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    this.treeEntries = []; // { task, life, group, hitMeshes, canopyGroup, hoverRing, basePos, animatedFlies, animatedLeaves, animatedSparkles, ripeRing, labelEl }
    this.treesRoot = null;
    this.bunniesRoot = null;
    this.bunnies = [];
    this.clouds = [];
    this.pollenPoints = null;
    this.starsPoints = null;
    this.skyMesh = null;
    this.sunMesh = null;
    this.hemiLight = null;
    this.sunLight = null;
    this.rimLight = null;
    this.barnWindowMat = null;
    this.skyMode = 'day'; // 'day' | 'sunset' | 'night' | 'live'
    this.resizeObserver = null;
    this.lastFrameTime = 0;

    this.selectedTaskId = null;
    this.hoveredEntry = null;
    this.showLabels = true;
    this.autoRotate = false;
    this.isActive = true;
    this.ready = false;
    this.failed = false;

    this.rafId = null;
    this.clock = null;
    this.raycaster = null;
    this.pointer = null;
    this.pointerDownPos = null;
    this.lastClickTime = 0;
    this.lastClickTaskId = null;

    // Smooth camera transition state
    this.camAnim = null;
    this.defaultCamPos = null;
    this.defaultTarget = null;

    // Shared geometries & materials cache
    this.shared = {};
    this._boundResize = () => this.resize();
  }

  async init() {
    if (this.ready || this.failed) return !this.failed;

    try {
      const [THREE, orbitMod] = await Promise.all([
        import('three'),
        import('three/addons/controls/OrbitControls.js'),
      ]);
      this.THREE = THREE;
      this.OrbitControls = orbitMod.OrbitControls;
    } catch (err) {
      this._showFallback(
        'Could not load the 3D engine (Three.js). You can switch to the Cards view anytime.',
        err
      );
      return false;
    }

    const THREE = this.THREE;
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      this._showFallback(
        'WebGL is unavailable in this browser. Switch to the Cards view to browse your orchard.',
        err
      );
      return false;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.canvasHost.innerHTML = '';
    this.canvasHost.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdcebf4);
    this.scene.fog = new THREE.FogExp2(0xebe6d6, 0.0095);

    const width = this.canvasHost.clientWidth || 960;
    const height = this.canvasHost.clientHeight || 580;
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.25, 220);
    this.defaultCamPos = new THREE.Vector3(10.5, 11.4, 26.8);
    this.defaultTarget = new THREE.Vector3(-0.6, 2.1, -1.2);
    this.camera.position.copy(this.defaultCamPos);

    this.controls = new this.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 48;
    this.controls.maxPolarAngle = Math.PI * 0.465;
    this.controls.minPolarAngle = 0.14;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.65;
    this.controls.screenSpacePanning = false;

    // Cancel camera fly-to if user grabs controls manually
    this.controls.addEventListener('start', () => {
      this.camAnim = null;
    });

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-10, -10);

    this._initSharedAssets();
    this._buildSkyAndLighting();
    this._buildFarmWorld();

    this.treesRoot = new THREE.Group();
    this.scene.add(this.treesRoot);

    this.bunniesRoot = new THREE.Group();
    this.scene.add(this.bunniesRoot);

    this._bindPointerEvents();
    window.addEventListener('resize', this._boundResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvasHost);
    }
    this.resize();
    this.setSkyMode(this.skyMode);

    this.ready = true;
    this._startLoop();
    return true;
  }

  _showFallback(message, err) {
    this.failed = true;
    if (err) console.warn('OrchardFarm3D fallback:', err);
    if (this.fallbackEl) {
      this.fallbackEl.hidden = false;
      this.fallbackEl.innerHTML = `
        <div class="farm3d-fallback-card">
          <h3>3D Farm Unavailable</h3>
          <p>${message}</p>
        </div>
      `;
    }
  }

  _initSharedAssets() {
    const THREE = this.THREE;
    this.shared = {
      appleGeo: new THREE.SphereGeometry(0.16, 10, 8),
      appleStemGeo: new THREE.CylinderGeometry(0.015, 0.02, 0.12, 5),
      appleLeafGeo: new THREE.SphereGeometry(0.075, 6, 5),
      blossomPetalGeo: new THREE.SphereGeometry(0.075, 6, 5),
      blossomCenterGeo: new THREE.SphereGeometry(0.045, 6, 5),
      flyBodyGeo: new THREE.SphereGeometry(0.038, 6, 5),
      flyWingGeo: new THREE.PlaneGeometry(0.08, 0.045),
      fallingLeafGeo: new THREE.CircleGeometry(0.11, 5),
      sparkleGeo: new THREE.OctahedronGeometry(0.08, 0),
      canopyUnitGeo: new THREE.IcosahedronGeometry(1, 1),
      moundGeo: new THREE.CylinderGeometry(1.05, 1.38, 0.24, 14),
      ringGeo: new THREE.RingGeometry(1.36, 1.56, 32),

      stemMat: new THREE.MeshStandardMaterial({ color: 0x4d331f, roughness: 0.9 }),
      leafAccentMat: new THREE.MeshStandardMaterial({ color: 0x54983c, roughness: 0.7 }),
      petalMat: new THREE.MeshStandardMaterial({ color: 0xfff3f5, roughness: 0.65 }),
      petalCenterMat: new THREE.MeshStandardMaterial({ color: 0xf4c445, roughness: 0.55 }),
      flyBodyMat: new THREE.MeshStandardMaterial({ color: 0x221d19, roughness: 0.5 }),
      flyWingMat: new THREE.MeshBasicMaterial({
        color: 0xf6f2ec,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      }),
      sparkleMat: new THREE.MeshBasicMaterial({
        color: 0xffe484,
        transparent: true,
        opacity: 0.9,
      }),
      wickerMat: new THREE.MeshStandardMaterial({ color: 0xc28e4f, roughness: 0.85 }),
      wickerRimMat: new THREE.MeshStandardMaterial({ color: 0x9b6b32, roughness: 0.82 }),
      appleMats: {},
    };

    for (const [variant, cfg] of Object.entries(APPLE_COLORS)) {
      this.shared.appleMats[variant] = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: 0.04,
      });
    }
  }

  _buildSkyAndLighting() {
    const THREE = this.THREE;

    // Procedural sunlit sky dome
    const skyGeo = new THREE.SphereGeometry(125, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    // Warm sun / moon disc in the sky
    this.sunMesh = new THREE.Mesh(
      new THREE.CircleGeometry(7.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff7dc, fog: false })
    );
    this.sunMesh.position.set(42, 54, -48);
    this.sunMesh.lookAt(0, 0, 0);
    this.scene.add(this.sunMesh);

    // Twinkling stars for moonlit night mode
    const starCount = 160;
    const starPos = new Float32Array(starCount * 3);
    const starRng = createRng('orchard-stars');
    for (let i = 0; i < starCount; i++) {
      const theta = starRng() * Math.PI * 2;
      const phi = 0.1 + starRng() * (Math.PI * 0.36);
      const r = 116;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starsPoints = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xfff8e0, size: 0.75, transparent: true, opacity: 0, fog: false })
    );
    this.scene.add(this.starsPoints);

    // Hemisphere sky-ground bounce
    this.hemiLight = new THREE.HemisphereLight(0xddf0ff, 0x6f8b49, 0.96);
    this.scene.add(this.hemiLight);

    // Main sunlit directional light with crisp soft shadows
    this.sunLight = new THREE.DirectionalLight(0xfff3d4, 1.85);
    this.sunLight.position.set(22, 34, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 90;
    const d = 29;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);

    // Warm fill rim light from opposite side
    this.rimLight = new THREE.DirectionalLight(0xffdfad, 0.42);
    this.rimLight.position.set(-20, 12, -22);
    this.scene.add(this.rimLight);
  }

  _paintSkyDome(topHex, midHex, horizonHex) {
    if (!this.skyMesh) return;
    const THREE = this.THREE;
    const geo = this.skyMesh.geometry;
    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const topColor = new THREE.Color(topHex);
    const midColor = new THREE.Color(midHex);
    const horizonColor = new THREE.Color(horizonHex);
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const t = clamp((y + 12) / 110, 0, 1);
      if (t < 0.34) {
        tmp.lerpColors(horizonColor, midColor, t / 0.34);
      } else {
        tmp.lerpColors(midColor, topColor, (t - 0.34) / 0.66);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.attributes.color.needsUpdate = true;
  }

  setSkyMode(mode = 'day') {
    this.skyMode = mode;
    if (!this.scene || !this.THREE) return;

    let effective = mode;
    if (mode === 'live') {
      const hr = new Date().getHours();
      if (hr >= 6 && hr < 17) effective = 'day';
      else if (hr >= 17 && hr < 20) effective = 'sunset';
      else effective = 'night';
    }

    const presets = {
      day: {
        sky: [0x78b7e6, 0xcde4f2, 0xf8efd8],
        fog: 0xebe6d6,
        sunColor: 0xfff3d4,
        sunIntensity: 1.85,
        sunPos: [22, 34, 18],
        discColor: 0xfff7dc,
        discPos: [42, 54, -48],
        hemiSky: 0xddf0ff,
        hemiGround: 0x6f8b49,
        hemiIntensity: 0.96,
        rimColor: 0xffdfad,
        rimIntensity: 0.42,
        starsOpacity: 0,
        barnGlow: 0.35,
      },
      sunset: {
        sky: [0x4c5f94, 0xd88c72, 0xf8ca8e],
        fog: 0xe8b992,
        sunColor: 0xffb36b,
        sunIntensity: 1.75,
        sunPos: [-28, 16, -20],
        discColor: 0xffcf7d,
        discPos: [-48, 22, -52],
        hemiSky: 0xffcfa1,
        hemiGround: 0x69553e,
        hemiIntensity: 0.85,
        rimColor: 0xff9a62,
        rimIntensity: 0.55,
        starsOpacity: 0.25,
        barnGlow: 0.9,
      },
      night: {
        sky: [0x15223d, 0x24385c, 0x3b4f6e],
        fog: 0x26354f,
        sunColor: 0xb9d5ff,
        sunIntensity: 1.05,
        sunPos: [20, 30, 14],
        discColor: 0xf4f7ff,
        discPos: [36, 46, -50],
        hemiSky: 0x6b89bd,
        hemiGround: 0x2d3f34,
        hemiIntensity: 0.78,
        rimColor: 0x99b7e8,
        rimIntensity: 0.38,
        starsOpacity: 0.88,
        barnGlow: 1.45,
      },
    };

    const p = presets[effective] || presets.day;
    this._paintSkyDome(p.sky[0], p.sky[1], p.sky[2]);
    this.scene.fog.color.setHex(p.fog);
    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.sunLight.position.set(...p.sunPos);
    this.sunMesh.material.color.setHex(p.discColor);
    this.sunMesh.position.set(...p.discPos);
    this.sunMesh.lookAt(0, 0, 0);
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.rimLight.color.setHex(p.rimColor);
    this.rimLight.intensity = p.rimIntensity;
    if (this.starsPoints) this.starsPoints.material.opacity = p.starsOpacity;
    if (this.barnWindowMat) this.barnWindowMat.emissiveIntensity = p.barnGlow;
  }

  _buildFarmWorld() {
    const THREE = this.THREE;
    const world = new THREE.Group();

    // 1. Undulating Meadow Ground with vertex color warmth
    const groundGeo = new THREE.PlaneGeometry(140, 140, 68, 68);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position;
    const vColors = [];
    const innerGrass = new THREE.Color(0x8bc05e);
    const outerGrass = new THREE.Color(0x6e9f4b);
    const hillSun = new THREE.Color(0xa6ce6c);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = getTerrainHeight(x, z, 17.5);
      pos.setY(i, h);

      const dist = Math.hypot(x, z);
      const patch = Math.sin(x * 0.25) * Math.cos(z * 0.22) * 0.5 + 0.5;
      if (dist < 17.5) {
        cTmp.lerpColors(innerGrass, hillSun, patch * 0.35);
      } else {
        cTmp.lerpColors(outerGrass, hillSun, clamp(h / 4.2, 0, 1) * 0.65 + patch * 0.2);
      }
      vColors.push(cTmp.r, cTmp.g, cTmp.b);
    }
    groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(vColors, 3));
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    world.add(ground);

    // 2. Winding Stepping-Stone Footpath from front gate toward the barn
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xd9cdb6,
      roughness: 0.92,
      flatShading: true,
    });
    const pathPoints = [
      [0, 15.2],
      [0.3, 13.4],
      [-0.4, 11.6],
      [-1.1, 9.8],
      [-1.8, 8.0],
      [-2.2, 6.1],
      [-4.1, -6.2],
      [-6.0, -7.8],
      [-7.9, -9.3],
      [-9.8, -10.7],
    ];
    for (let i = 0; i < pathPoints.length; i++) {
      const [px, pz] = pathPoints[i];
      const stone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55 + (i % 3) * 0.1, 0.62 + (i % 3) * 0.1, 0.1, 7),
        stoneMat
      );
      stone.position.set(px, 0.04, pz);
      stone.rotation.y = i * 0.9;
      stone.receiveShadow = true;
      world.add(stone);
    }

    // 3. Wooden Post-and-Rail Orchard Fence with welcoming front entrance arch
    this._buildFence(world, 17.2, 15.0);

    // 4. Cozy Storybook Red Apple Barn & Crates at north-west corner
    this._buildBarn(world, -13.2, -13.4, 0.42);

    // 5. Distant decorative background hills trees (outside the fence)
    this._buildPerimeterPineAndWildflowers(world);

    // 6. Drifting fluffy 3D clouds
    this._buildClouds(world);

    // 7. Soft sunlit floating pollen motes
    const pollenCount = 85;
    const pollenPositions = new Float32Array(pollenCount * 3);
    const rng = createRng('orchard-pollen');
    for (let i = 0; i < pollenCount; i++) {
      pollenPositions[i * 3] = (rng() - 0.5) * 34;
      pollenPositions[i * 3 + 1] = 1.2 + rng() * 6.5;
      pollenPositions[i * 3 + 2] = (rng() - 0.5) * 30;
    }
    const pollenGeo = new THREE.BufferGeometry();
    pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPositions, 3));
    const pollenMat = new THREE.PointsMaterial({
      color: 0xfff6cf,
      size: 0.14,
      transparent: true,
      opacity: 0.65,
    });
    this.pollenPoints = new THREE.Points(pollenGeo, pollenMat);
    world.add(this.pollenPoints);

    this.scene.add(world);
  }

  _buildFence(parent, halfW, halfD) {
    const THREE = this.THREE;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9b754f, roughness: 0.88 });
    const postGeo = new THREE.BoxGeometry(0.22, 1.32, 0.22);
    const group = new THREE.Group();

    const addSegment = (x1, z1, x2, z2) => {
      const dist = Math.hypot(x2 - x1, z2 - z1);
      const count = Math.max(2, Math.round(dist / 3.2));
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const px = x1 + (x2 - x1) * t;
        const pz = z1 + (z2 - z1) * t;
        const py = getTerrainHeight(px, pz, 17.5);
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(px, py + 0.62, pz);
        post.castShadow = true;
        post.receiveShadow = true;
        group.add(post);

        if (i < count) {
          const nx = x1 + (x2 - x1) * ((i + 1) / count);
          const nz = z1 + (z2 - z1) * ((i + 1) / count);
          const ny = getTerrainHeight(nx, nz, 17.5);
          const segLen = Math.hypot(nx - px, nz - pz);
          const angle = Math.atan2(nx - px, nz - pz);
          for (const railH of [0.46, 0.96]) {
            const rail = new THREE.Mesh(
              new THREE.BoxGeometry(0.09, 0.12, segLen),
              woodMat
            );
            rail.position.set((px + nx) / 2, (py + ny) / 2 + railH, (pz + nz) / 2);
            rail.rotation.y = angle;
            rail.castShadow = true;
            group.add(rail);
          }
        }
      }
    };

    // Back, left, right sides, plus front split around welcome gate
    addSegment(-halfW, -halfD, halfW, -halfD);
    addSegment(halfW, -halfD, halfW, halfD);
    addSegment(-halfW, -halfD, -halfW, halfD);
    addSegment(-halfW, halfD, -2.3, halfD);
    addSegment(2.3, halfD, halfW, halfD);

    // Front Orchard Welcome Archway
    const archMat = new THREE.MeshStandardMaterial({ color: 0x7f5b3a, roughness: 0.85 });
    for (const gx of [-2.3, 2.3]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 0.32), archMat);
      pillar.position.set(gx, 1.58, halfD);
      pillar.castShadow = true;
      group.add(pillar);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.28, 0.34), archMat);
    lintel.position.set(0, 3.16, halfD);
    lintel.castShadow = true;
    group.add(lintel);

    // Little red apple emblem atop the welcome arch
    const crest = new THREE.Mesh(this.shared.appleGeo, this.shared.appleMats.ripe);
    crest.scale.setScalar(1.9);
    crest.position.set(0, 3.56, halfD);
    crest.castShadow = true;
    group.add(crest);

    parent.add(group);
  }

  _buildBarn(parent, x, z, rotY) {
    const THREE = this.THREE;
    const barn = new THREE.Group();
    const y = getTerrainHeight(x, z, 17.5);
    barn.position.set(x, y, z);
    barn.rotation.y = rotY;

    const redWall = new THREE.MeshStandardMaterial({ color: 0xb84035, roughness: 0.85 });
    const creamTrim = new THREE.MeshStandardMaterial({ color: 0xf7f0df, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x5c4636, roughness: 0.88 });
    const windowGlow = new THREE.MeshStandardMaterial({
      color: 0xffdf96,
      emissive: 0xffb84d,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    this.barnWindowMat = windowGlow;

    // Main body
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.1, 3.8), redWall);
    body.position.y = 1.55;
    body.castShadow = true;
    body.receiveShadow = true;
    barn.add(body);

    // Gabled roof (triangular prism)
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-2.75, 0);
    roofShape.lineTo(0, 2.05);
    roofShape.lineTo(2.75, 0);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: 4.3,
      bevelEnabled: false,
    });
    roofGeo.translate(0, 0, -2.15);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 3.02;
    roof.castShadow = true;
    roof.receiveShadow = true;
    barn.add(roof);

    // Cream barn doors + X-brace
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.95, 2.15, 0.14), creamTrim);
    doorFrame.position.set(0, 1.08, 1.9);
    barn.add(doorFrame);
    const doorInner = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.92, 0.16), redWall);
    doorInner.position.set(0, 1.08, 1.91);
    barn.add(doorInner);

    for (const ang of [0.76, -0.76]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 0.18), creamTrim);
      brace.position.set(0, 1.08, 1.92);
      brace.rotation.z = ang;
      barn.add(brace);
    }

    // Warm loft window
    const loftFrame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.9, 0.16), creamTrim);
    loftFrame.position.set(0, 3.65, 1.92);
    barn.add(loftFrame);
    const loftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.18), windowGlow);
    loftGlass.position.set(0, 3.65, 1.93);
    barn.add(loftGlass);

    // Stacked wooden apple crates beside the barn door
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xb6864e, roughness: 0.88 });
    const crateCoords = [
      [1.75, 0.34, 2.3],
      [2.52, 0.34, 2.18],
      [2.12, 0.98, 2.24],
    ];
    for (const [cx, cy, cz] of crateCoords) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.64, 0.56), crateMat);
      crate.position.set(cx, cy, cz);
      crate.castShadow = true;
      barn.add(crate);
      // Little apples peeking out of top crate
      if (cy > 0.6) {
        for (const ox of [-0.16, 0.04, 0.18]) {
          const a = new THREE.Mesh(this.shared.appleGeo, this.shared.appleMats.ripe);
          a.scale.setScalar(0.8);
          a.position.set(cx + ox, cy + 0.34, cz);
          barn.add(a);
        }
      }
    }

    parent.add(barn);
  }

  _buildPerimeterPineAndWildflowers(parent) {
    const THREE = this.THREE;
    const rng = createRng('farm-scenery');
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x674c37, roughness: 0.9 });
    const hillTreeColors = [0x4c7d48, 0x5d8d4a, 0x416e43];

    // Background rolling-hill woodland trees framing the horizon
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.2;
      const radius = 23 + rng() * 14;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (z > 14 && Math.abs(x) < 9) continue; // keep front view open!
      const y = getTerrainHeight(x, z, 17.5);
      const scale = 0.9 + rng() * 0.7;

      const bgTree = new THREE.Group();
      bgTree.position.set(x, y, z);

      const t = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18 * scale, 0.3 * scale, 1.7 * scale, 6),
        trunkMat
      );
      t.position.y = 0.85 * scale;
      t.castShadow = true;
      bgTree.add(t);

      const foliageMat = new THREE.MeshStandardMaterial({
        color: hillTreeColors[i % hillTreeColors.length],
        roughness: 0.88,
        flatShading: true,
      });
      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.55 * scale, 0),
        foliageMat
      );
      crown.position.y = 2.55 * scale;
      crown.scale.set(1, 1.15, 1);
      crown.castShadow = true;
      bgTree.add(crown);
      parent.add(bgTree);
    }

    // Meadow wildflowers scattered around the orchard grass
    const flowerColors = [0xfff8df, 0xf8cad4, 0xf7d560];
    const flowerGeo = new THREE.SphereGeometry(0.085, 5, 4);
    for (let i = 0; i < 56; i++) {
      const x = (rng() - 0.5) * 32;
      const z = (rng() - 0.5) * 28;
      if (Math.hypot(x, z) < 2.2) continue;
      const y = getTerrainHeight(x, z, 17.5);
      const f = new THREE.Mesh(
        flowerGeo,
        new THREE.MeshStandardMaterial({
          color: flowerColors[i % flowerColors.length],
          roughness: 0.7,
        })
      );
      f.position.set(x, y + 0.08, z);
      parent.add(f);
    }
  }

  _buildClouds(parent) {
    const THREE = this.THREE;
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      flatShading: true,
    });
    const rng = createRng('orchard-clouds');

    for (let i = 0; i < 7; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(rng() * 3);
      for (let p = 0; p < puffs; p++) {
        const r = 1.4 + rng() * 1.1;
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat);
        puff.position.set((p - (puffs - 1) / 2) * 1.45, (rng() - 0.3) * 0.55, (rng() - 0.5) * 0.8);
        puff.scale.set(1.2, 0.72, 0.95);
        cloud.add(puff);
      }
      cloud.position.set((rng() - 0.5) * 76, 17 + rng() * 8, -36 + rng() * 54);
      cloud.userData.speed = 0.22 + rng() * 0.28;
      parent.add(cloud);
      this.clouds.push(cloud);
    }
  }

  /**
   * Computes scenic orchard coordinates for N tasks, arranged in neat orchard rows
   * with slight organic jitter so it feels like a real apple grove.
   */
  _computeOrchardPositions(items) {
    const n = items.length;
    if (n === 0) return [];
    const cols = n <= 3 ? n : n <= 8 ? 4 : Math.ceil(Math.sqrt(n * 1.25));
    const rows = Math.ceil(n / cols);
    const spacingX = cols > 5 ? 5.1 : 6.0;
    const spacingZ = rows > 4 ? 5.2 : 6.0;

    return items.map(({ task }, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const itemsInRow = row === rows - 1 ? n - row * cols : cols;
      const rowOffsetX = ((itemsInRow - 1) * spacingX) / 2;
      const gridOffsetZ = ((rows - 1) * spacingZ) / 2;

      const rng = createRng(`${task.id}-pos`);
      const jitterX = (rng() - 0.5) * 0.65;
      const jitterZ = (rng() - 0.5) * 0.65;

      const x = col * spacingX - rowOffsetX + jitterX;
      const z = row * spacingZ - gridOffsetZ + 0.6 + jitterZ;
      return { x, z };
    });
  }

  /**
   * Builds a complete, stage-accurate 3D apple tree for one task.
   */
  _buildTreeEntry(task, life, pos) {
    const THREE = this.THREE;
    const stageId = life.stage.id;
    const rng = createRng(task.id);
    const palette = STAGE_COLORS[stageId] || STAGE_COLORS.perennial;

    const isSapling = stageId === 'sapling';
    const isDead = stageId === 'dead';
    const isWithering = stageId === 'withering';
    const isRotting = stageId === 'rotting';
    const isOverripe = stageId === 'overripe';
    const isRipe = stageId === 'ripe';
    const isHarvested = stageId === 'harvested';

    const root = new THREE.Group();
    const groundY = getTerrainHeight(pos.x, pos.z, 17.5);
    root.position.set(pos.x, groundY, pos.z);

    const hitMeshes = [];
    const registerHit = (mesh) => {
      mesh.userData.taskId = task.id;
      hitMeshes.push(mesh);
    };

    // 1. Soil Mound
    const soilMat = new THREE.MeshStandardMaterial({
      color: palette.soil,
      roughness: 0.95,
      flatShading: true,
    });
    const mound = new THREE.Mesh(this.shared.moundGeo, soilMat);
    mound.position.y = 0.08;
    mound.receiveShadow = true;
    root.add(mound);
    registerHit(mound);

    // Cracked earth spokes for dead trees
    if (isDead) {
      const crackMat = new THREE.MeshBasicMaterial({ color: 0x3b332c });
      for (let i = 0; i < 5; i++) {
        const crack = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.72), crackMat);
        const ang = (i / 5) * Math.PI * 2 + rng() * 0.4;
        crack.position.set(Math.cos(ang) * 0.56, 0.2, Math.sin(ang) * 0.56);
        crack.rotation.y = ang + 0.5;
        root.add(crack);
      }
    }

    // Selection / Hover Ring
    const hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const hoverRing = new THREE.Mesh(this.shared.ringGeo, hoverRingMat);
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.position.y = 0.05;
    root.add(hoverRing);

    // Warm pulsing golden aura ring for Ripe (due today/tomorrow) trees
    let ripeRing = null;
    if (isRipe) {
      const ripeMat = new THREE.MeshBasicMaterial({
        color: 0xf4bd46,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
      });
      ripeRing = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.66, 32), ripeMat);
      ripeRing.rotation.x = -Math.PI / 2;
      ripeRing.position.y = 0.04;
      root.add(ripeRing);
    }

    // Little wooden plot signpost stake beside the mound
    const stakeGroup = new THREE.Group();
    const stakeWood = new THREE.MeshStandardMaterial({ color: 0x8d6946, roughness: 0.88 });
    const stakePost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), stakeWood);
    stakePost.position.y = 0.35;
    stakePost.castShadow = true;
    stakeGroup.add(stakePost);
    const stakeBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.28, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xf4ead4, roughness: 0.8 })
    );
    stakeBoard.position.set(0, 0.58, 0.04);
    stakeBoard.castShadow = true;
    stakeGroup.add(stakeBoard);
    stakeGroup.position.set(1.22, 0, 0.82);
    stakeGroup.rotation.y = -0.35;
    root.add(stakeGroup);

    // 2. Organic Trunk & Branches
    const trunkMat = new THREE.MeshStandardMaterial({
      color: palette.trunk,
      roughness: 0.92,
      flatShading: true,
    });
    const heightScale = isSapling ? 0.72 : 0.92 + rng() * 0.22;
    const trunkH = 2.05 * heightScale;
    const trunkRBot = isSapling ? 0.19 : 0.32;
    const trunkRTop = isSapling ? 0.11 : 0.19;

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(trunkRTop, trunkRBot, trunkH, 7),
      trunkMat
    );
    trunk.position.y = trunkH / 2 + 0.12;
    trunk.rotation.z = (rng() - 0.5) * 0.09;
    trunk.rotation.x = (rng() - 0.5) * 0.08;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    root.add(trunk);
    registerHit(trunk);

    // Flared root buttresses
    for (let r = 0; r < 3; r++) {
      const ang = (r / 3) * Math.PI * 2 + rng() * 0.5;
      const rootFlare = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.14, 0.55, 5),
        trunkMat
      );
      rootFlare.position.set(Math.cos(ang) * 0.22, 0.24, Math.sin(ang) * 0.22);
      rootFlare.rotation.z = -Math.cos(ang) * 0.55;
      rootFlare.rotation.x = Math.sin(ang) * 0.55;
      root.add(rootFlare);
    }

    // Primary radiating boughs
    const branchCount = isDead || isWithering ? 5 : 4;
    const branchTips = [];
    for (let b = 0; b < branchCount; b++) {
      const ang = (b / branchCount) * Math.PI * 2 + rng() * 0.5;
      const bLen = (isSapling ? 0.85 : 1.35) * (0.85 + rng() * 0.3);
      const tilt = 0.52 + rng() * 0.32;
      const bough = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.1, bLen, 5),
        trunkMat
      );
      const bx = Math.cos(ang) * Math.sin(tilt) * (bLen * 0.5);
      const by = trunkH + 0.05 + Math.cos(tilt) * (bLen * 0.45);
      const bz = Math.sin(ang) * Math.sin(tilt) * (bLen * 0.5);
      bough.position.set(bx, by, bz);
      bough.rotation.order = 'YXZ';
      bough.rotation.y = -ang + Math.PI / 2;
      bough.rotation.x = tilt;
      bough.castShadow = true;
      root.add(bough);
      registerHit(bough);

      const tipX = Math.cos(ang) * Math.sin(tilt) * bLen;
      const tipY = trunkH + 0.05 + Math.cos(tilt) * bLen;
      const tipZ = Math.sin(ang) * Math.sin(tilt) * bLen;
      branchTips.push({ x: tipX, y: tipY, z: tipZ, ang });

      // Secondary crooked twigs for Dead & Withering trees
      if (isDead || isWithering) {
        for (const side of [-1, 1]) {
          const twigLen = 0.62 + rng() * 0.38;
          const twig = new THREE.Mesh(
            new THREE.CylinderGeometry(0.018, 0.042, twigLen, 4),
            trunkMat
          );
          const tAng = ang + side * (0.45 + rng() * 0.35);
          const tTilt = 0.45 + rng() * 0.45;
          twig.position.set(
            tipX + Math.cos(tAng) * Math.sin(tTilt) * (twigLen * 0.45),
            tipY + Math.cos(tTilt) * (twigLen * 0.42),
            tipZ + Math.sin(tAng) * Math.sin(tTilt) * (twigLen * 0.45)
          );
          twig.rotation.order = 'YXZ';
          twig.rotation.y = -tAng + Math.PI / 2;
          twig.rotation.x = tTilt;
          twig.castShadow = true;
          root.add(twig);
        }
      }
    }

    // 3. Multi-Lobe 3D Canopy Group (gently sways in the breeze)
    const canopyGroup = new THREE.Group();
    const canopyCenterY = trunkH + (isSapling ? 0.85 : 1.35);
    canopyGroup.position.set(0, canopyCenterY, 0);
    root.add(canopyGroup);

    const canopyScale = isSapling ? 0.66 : isRotting ? 0.86 : isWithering ? 0.5 : 1.0;
    const canopyMats = palette.canopy.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: isRotting || isWithering ? 0.92 : 0.82,
          flatShading: true,
        })
    );

    const fruitAnchors = [];

    if (!isDead) {
      if (isWithering) {
        // Sparse brittle autumn leaf tufts clinging to a few branch tips
        for (let i = 0; i < Math.min(3, branchTips.length); i++) {
          const tip = branchTips[i];
          const tuft = new THREE.Mesh(
            this.shared.canopyUnitGeo,
            canopyMats[i % canopyMats.length]
          );
          tuft.scale.set(0.58, 0.42, 0.54);
          tuft.position.set(tip.x, tip.y - canopyCenterY + 0.15, tip.z);
          tuft.castShadow = true;
          canopyGroup.add(tuft);
          registerHit(tuft);
        }
      } else {
        // Full organic sculpted cloud of 7 overlapping foliage lobes
        const lobeSpecs = [
          { x: 0, y: 0.42, z: 0, r: 1.02 },
          { x: -0.82, y: 0.05, z: 0.35, r: 0.86 },
          { x: 0.84, y: 0.08, z: 0.25, r: 0.85 },
          { x: -0.45, y: 0.14, z: -0.78, r: 0.86 },
          { x: 0.56, y: 0.12, z: -0.72, r: 0.84 },
          { x: 0.05, y: -0.1, z: 0.82, r: 0.82 },
          { x: 0.0, y: 0.82, z: -0.1, r: 0.72 },
        ];

        lobeSpecs.forEach((spec, idx) => {
          const r = spec.r * canopyScale * (0.92 + rng() * 0.16);
          const lx = spec.x * canopyScale + (rng() - 0.5) * 0.18;
          const ly = spec.y * canopyScale + (rng() - 0.5) * 0.14;
          const lz = spec.z * canopyScale + (rng() - 0.5) * 0.18;

          const lobe = new THREE.Mesh(
            this.shared.canopyUnitGeo,
            canopyMats[idx % canopyMats.length]
          );
          lobe.position.set(lx, ly, lz);
          lobe.scale.set(r * 1.06, r * 0.86, r * 1.02);
          lobe.rotation.set(rng() * 3, rng() * 3, rng() * 3);
          lobe.castShadow = true;
          lobe.receiveShadow = true;
          canopyGroup.add(lobe);
          registerHit(lobe);

          // Generate surface anchor points around outer shell for apples & blossoms
          for (let k = 0; k < 2; k++) {
            const theta = rng() * Math.PI * 2;
            const phi = 0.42 + rng() * 0.95;
            fruitAnchors.push({
              x: lx + Math.sin(phi) * Math.cos(theta) * r * 0.98,
              y: ly + Math.cos(phi) * r * 0.78,
              z: lz + Math.sin(phi) * Math.sin(theta) * r * 0.98,
            });
          }
        });
      }
    }

    // Helper: create a 3D apple mesh
    const makeApple = (variant, scale = 1) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        this.shared.appleGeo,
        this.shared.appleMats[variant] || this.shared.appleMats.ripe
      );
      body.scale.set(1, 0.92, 1);
      body.castShadow = true;
      g.add(body);

      const stem = new THREE.Mesh(this.shared.appleStemGeo, this.shared.stemMat);
      stem.position.y = 0.15;
      stem.rotation.z = 0.18;
      g.add(stem);

      if (variant === 'ripe' || variant === 'green' || variant === 'blush') {
        const leaf = new THREE.Mesh(this.shared.appleLeafGeo, this.shared.leafAccentMat);
        leaf.scale.set(1.3, 0.45, 0.8);
        leaf.position.set(0.08, 0.17, 0);
        leaf.rotation.z = 0.35;
        g.add(leaf);
      }

      g.scale.setScalar(scale);
      return g;
    };

    // Helper: create a 3D apple blossom cluster
    const makeBlossom = (scale = 1) => {
      const g = new THREE.Group();
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        const petal = new THREE.Mesh(this.shared.blossomPetalGeo, this.shared.petalMat);
        petal.scale.set(1.1, 0.45, 0.85);
        petal.position.set(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09);
        g.add(petal);
      }
      const center = new THREE.Mesh(this.shared.blossomCenterGeo, this.shared.petalCenterMat);
      center.position.y = 0.02;
      g.add(center);
      g.scale.setScalar(scale);
      return g;
    };

    // 4. Stage-specific blossoms, apples, fallen fruit, flies, falling leaves, harvest basket
    const animatedFlies = [];
    const animatedLeaves = [];
    const animatedSparkles = [];

    const addFliesAt = (anchors) => {
      anchors.forEach((pt, idx) => {
        const fly = new THREE.Group();
        const body = new THREE.Mesh(this.shared.flyBodyGeo, this.shared.flyBodyMat);
        fly.add(body);
        for (const side of [-1, 1]) {
          const wing = new THREE.Mesh(this.shared.flyWingGeo, this.shared.flyWingMat);
          wing.position.set(side * 0.045, 0.025, 0);
          wing.rotation.z = side * 0.4;
          fly.add(wing);
        }
        fly.position.set(pt.x, pt.y + 0.38, pt.z);
        root.add(fly);
        animatedFlies.push({
          mesh: fly,
          center: new THREE.Vector3(pt.x, pt.y + 0.38, pt.z),
          radius: 0.22 + (idx % 3) * 0.09,
          speed: 2.3 + (idx % 4) * 0.55,
          phase: rng() * Math.PI * 2,
        });
      });
    };

    const addFallenApples = (count, variant) => {
      const pts = [];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rng() * 0.7;
        const rad = 0.55 + rng() * 0.62;
        const fx = Math.cos(a) * rad;
        const fz = Math.sin(a) * rad;
        const apple = makeApple(variant, 0.85 + rng() * 0.2);
        apple.position.set(fx, 0.26, fz);
        apple.rotation.set(rng() * 1.4, rng() * 3, rng() * 1.4);
        root.add(apple);
        pts.push({ x: fx, y: 0.26, z: fz });
      }
      return pts;
    };

    const addDriftingLeaves = (count, colorHex) => {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.85,
        side: THREE.DoubleSide,
      });
      for (let i = 0; i < count; i++) {
        const leaf = new THREE.Mesh(this.shared.fallingLeafGeo, mat);
        const startY = trunkH + 0.8 + rng() * 1.2;
        const baseR = 0.45 + rng() * 0.95;
        const angle = rng() * Math.PI * 2;
        leaf.position.set(Math.cos(angle) * baseR, startY, Math.sin(angle) * baseR);
        root.add(leaf);
        animatedLeaves.push({
          mesh: leaf,
          angle,
          baseR,
          startY,
          speed: 0.35 + rng() * 0.35,
          phase: rng() * Math.PI * 2,
        });
      }
    };

    switch (stageId) {
      case 'sapling': {
        fruitAnchors.slice(0, 5).forEach((pt) => {
          const b = makeBlossom(0.95);
          b.position.set(pt.x, pt.y, pt.z);
          b.lookAt(pt.x * 2, pt.y * 2 + 0.5, pt.z * 2);
          canopyGroup.add(b);
        });
        break;
      }
      case 'perennial': {
        fruitAnchors.slice(0, 4).forEach((pt) => {
          const b = makeBlossom(1.0);
          b.position.set(pt.x, pt.y, pt.z);
          b.lookAt(pt.x * 2, pt.y * 2 + 0.5, pt.z * 2);
          canopyGroup.add(b);
        });
        break;
      }
      case 'blossoming': {
        fruitAnchors.slice(0, 10).forEach((pt) => {
          const b = makeBlossom(1.15);
          b.position.set(pt.x, pt.y, pt.z);
          b.lookAt(pt.x * 2, pt.y * 2 + 0.5, pt.z * 2);
          canopyGroup.add(b);
        });
        fruitAnchors.slice(10, 13).forEach((pt) => {
          const a = makeApple('fruitlet', 0.72);
          a.position.set(pt.x, pt.y, pt.z);
          canopyGroup.add(a);
        });
        break;
      }
      case 'bearing': {
        fruitAnchors.slice(0, 9).forEach((pt) => {
          const a = makeApple('green', 0.95 + rng() * 0.15);
          a.position.set(pt.x, pt.y, pt.z);
          canopyGroup.add(a);
        });
        break;
      }
      case 'ripening': {
        fruitAnchors.slice(0, 10).forEach((pt, idx) => {
          const a = makeApple(idx % 3 === 0 ? 'ripe' : 'blush', 1.05 + rng() * 0.14);
          a.position.set(pt.x, pt.y, pt.z);
          canopyGroup.add(a);
        });
        break;
      }
      case 'ripe': {
        fruitAnchors.slice(0, 12).forEach((pt) => {
          const a = makeApple('ripe', 1.18 + rng() * 0.16);
          a.position.set(pt.x, pt.y, pt.z);
          canopyGroup.add(a);
        });
        break;
      }
      case 'overripe': {
        fruitAnchors.slice(0, 6).forEach((pt, idx) => {
          const a = makeApple(idx < 2 ? 'ripe' : 'bruised', 1.0);
          a.position.set(pt.x, pt.y, pt.z);
          canopyGroup.add(a);
        });
        const fallen = addFallenApples(3, 'bruised');
        addFliesAt(fallen.slice(0, 2));
        break;
      }
      case 'rotting': {
        fruitAnchors.slice(0, 4).forEach((pt) => {
          const a = makeApple('rotten', 0.92);
          a.position.set(pt.x, pt.y, pt.z);
          canopyGroup.add(a);
        });
        const fallen = addFallenApples(5, 'rotten');
        addFliesAt([...fallen.slice(0, 3), { x: 0.4, y: canopyCenterY - 0.1, z: 0.4 }]);
        addDriftingLeaves(4, 0x997f43);
        break;
      }
      case 'withering': {
        if (branchTips[0]) {
          const a = makeApple('shriveled', 0.8);
          a.position.set(branchTips[0].x, branchTips[0].y - 0.15, branchTips[0].z);
          root.add(a);
        }
        const fallen = addFallenApples(2, 'shriveled');
        addFliesAt(fallen.slice(0, 1));
        addDriftingLeaves(6, 0x9c7248);
        break;
      }
      case 'dead': {
        addFallenApples(1, 'shriveled');
        // Fallen dead branch beside trunk
        const deadTwig = new THREE.Mesh(
          new THREE.CylinderGeometry(0.03, 0.045, 0.95, 5),
          trunkMat
        );
        deadTwig.position.set(-0.65, 0.22, 0.45);
        deadTwig.rotation.set(Math.PI / 2, 0.4, 0.8);
        root.add(deadTwig);
        break;
      }
      case 'harvested': {
        // Woven 3D wicker basket brimming with glossy crimson apples at roots
        const basket = new THREE.Group();
        basket.position.set(-0.78, 0.2, 0.62);
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.31, 0.42, 10),
          this.shared.wickerMat
        );
        body.position.y = 0.21;
        body.castShadow = true;
        basket.add(body);

        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(0.42, 0.045, 6, 14),
          this.shared.wickerRimMat
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.42;
        basket.add(rim);

        const pileCoords = [
          [-0.16, 0.44, 0.1],
          [0.14, 0.44, 0.12],
          [0, 0.46, -0.14],
          [-0.14, 0.45, -0.12],
          [0.16, 0.44, -0.1],
          [0, 0.56, 0],
        ];
        pileCoords.forEach(([ax, ay, az]) => {
          const a = makeApple('ripe', 0.82);
          a.position.set(ax, ay, az);
          basket.add(a);
        });
        root.add(basket);
        registerHit(body);

        // Floating warm celebration sparkles
        for (let s = 0; s < 5; s++) {
          const sp = new THREE.Mesh(this.shared.sparkleGeo, this.shared.sparkleMat);
          const ang = (s / 5) * Math.PI * 2;
          sp.position.set(Math.cos(ang) * 1.15, canopyCenterY + (rng() - 0.3) * 1.1, Math.sin(ang) * 1.15);
          root.add(sp);
          animatedSparkles.push({
            mesh: sp,
            baseY: sp.position.y,
            phase: rng() * Math.PI * 2,
          });
        }
        break;
      }
      default:
        break;
    }

    // 5. Floating HTML label element
    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.className = `farm3d-tree-tag tone-${life.stage.badgeTone}`;
    labelEl.innerHTML = `<span class="tag-dot" style="background:${palette.dot}"></span><span class="tag-text"></span>`;
    labelEl.querySelector('.tag-text').textContent =
      task.title.length > 17 ? `${task.title.slice(0, 16)}…` : task.title;
    labelEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.selectTask(task.id);
      this.flyToTask(task.id);
    });
    this.labelsLayer.appendChild(labelEl);

    this.treesRoot.add(root);

    return {
      task,
      life,
      group: root,
      hitMeshes,
      canopyGroup,
      hoverRing,
      ripeRing,
      labelEl,
      labelWorldOffsetY: canopyCenterY + (isDead ? 1.55 : isSapling ? 1.4 : 1.9),
      swayPhase: rng() * Math.PI * 2,
      animatedFlies,
      animatedLeaves,
      animatedSparkles,
    };
  }

  /**
   * Rebuilds the 3D trees in the orchard whenever tasks, filters, or Time Preview change.
   */
  syncTasks(evaluatedItems) {
    if (!this.ready) return;

    // Clear previous trees & labels cleanly
    for (const entry of this.treeEntries) {
      entry.labelEl.remove();
    }
    this.treeEntries = [];
    this.hoveredEntry = null;
    if (this.tooltipEl) this.tooltipEl.hidden = true;

    while (this.treesRoot.children.length > 0) {
      this.treesRoot.remove(this.treesRoot.children[0]);
    }

    const positions = this._computeOrchardPositions(evaluatedItems);
    evaluatedItems.forEach((item, idx) => {
      const entry = this._buildTreeEntry(item.task, item.life, positions[idx]);
      this.treeEntries.push(entry);
    });

    // Keep selection highlight if still visible
    if (this.selectedTaskId && !this.treeEntries.some((e) => e.task.id === this.selectedTaskId)) {
      this.selectedTaskId = null;
      this.onSelectTask(null);
    } else {
      this._refreshRingVisuals();
    }
  }

  /**
   * Scales the hopping 3D bunny population directly with the number of harvested trees!
   * 0 harvested -> 0 bunnies; each harvested tree adds another bunny hopping around the orchard (up to 18).
   */
  syncBunnies(harvestedCount) {
    if (!this.ready || !this.bunniesRoot) return;
    const targetCount = clamp(Number(harvestedCount) || 0, 0, 18);

    // Remove excess bunnies if user replanted/un-harvested trees
    while (this.bunnies.length > targetCount) {
      const removed = this.bunnies.pop();
      this.bunniesRoot.remove(removed.group);
    }

    // Spawn adorable new bunnies as more trees are harvested
    while (this.bunnies.length < targetCount) {
      const idx = this.bunnies.length;
      const bunny = this._createBunny(idx);
      this.bunnies.push(bunny);
      this.bunniesRoot.add(bunny.group);
    }
  }

  _pickBunnySpot(rng) {
    // Pick an open meadow spot inside the fence, avoiding tree trunks
    for (let attempt = 0; attempt < 16; attempt++) {
      const x = (rng() - 0.5) * 26;
      const z = (rng() - 0.5) * 22 + 1.2;
      const tooCloseToBarn = x < -9 && z < -9.5;
      if (tooCloseToBarn) continue;
      const hitsTree = this.treeEntries.some(
        (e) => Math.hypot(e.group.position.x - x, e.group.position.z - z) < 1.85
      );
      if (!hitsTree) return { x, z };
    }
    return { x: (rng() - 0.5) * 14, z: 9 + (rng() - 0.5) * 4 };
  }

  _createBunny(index) {
    const THREE = this.THREE;
    const rng = createRng(`orchard-bunny-${index}`);
    const coats = [0xfcf7ef, 0xd4a476, 0x9b7252, 0xcac5bd, 0xe4b887, 0xf2e6d5];
    const furMat = new THREE.MeshStandardMaterial({
      color: coats[index % coats.length],
      roughness: 0.88,
      flatShading: true,
    });
    const whiteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      flatShading: true,
    });
    const pinkMat = new THREE.MeshStandardMaterial({
      color: 0xf4b2bc,
      roughness: 0.72,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x1c1714,
      roughness: 0.2,
    });

    const group = new THREE.Group();
    const bodyRig = new THREE.Group();
    group.add(bodyRig);

    const scale = 0.92 + rng() * 0.26;
    bodyRig.scale.setScalar(scale);

    // Plump oval body
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), furMat);
    body.scale.set(0.95, 0.88, 1.24);
    body.position.set(0, 0.3, 0);
    body.castShadow = true;
    bodyRig.add(body);

    // Fluffy white cotton tail
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), whiteMat);
    tail.position.set(0, 0.28, -0.39);
    tail.castShadow = true;
    bodyRig.add(tail);

    // Head group (bobs & nibbles)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.48, 0.28);
    bodyRig.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), furMat);
    head.scale.set(0.95, 0.92, 1.08);
    head.castShadow = true;
    headGroup.add(head);

    // Glossy eyes & pink nose
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), eyeMat);
      eye.position.set(side * 0.125, 0.045, 0.145);
      headGroup.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), pinkMat);
    nose.position.set(0, -0.015, 0.22);
    headGroup.add(nose);

    // Tall perky ears with pink inner highlight
    const earGeo = new THREE.SphereGeometry(0.068, 7, 6);
    const innerEarGeo = new THREE.SphereGeometry(0.04, 6, 5);
    const ears = [];
    for (const side of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(side * 0.09, 0.16, -0.02);
      const ear = new THREE.Mesh(earGeo, furMat);
      ear.scale.set(0.75, 2.75, 0.55);
      ear.position.y = 0.18;
      ear.castShadow = true;
      earPivot.add(ear);

      const inner = new THREE.Mesh(innerEarGeo, pinkMat);
      inner.scale.set(0.65, 2.2, 0.45);
      inner.position.set(0, 0.17, 0.026);
      earPivot.add(inner);

      const floppy = index % 4 === 2 && side === 1;
      earPivot.rotation.z = side * (floppy ? -0.46 : -0.14);
      earPivot.rotation.x = floppy ? 0.22 : -0.08;
      headGroup.add(earPivot);
      ears.push(earPivot);
    }

    // Little paws
    const pawGeo = new THREE.SphereGeometry(0.075, 6, 5);
    for (const side of [-1, 1]) {
      const frontPaw = new THREE.Mesh(pawGeo, furMat);
      frontPaw.scale.set(0.85, 0.65, 1.15);
      frontPaw.position.set(side * 0.13, 0.08, 0.22);
      bodyRig.add(frontPaw);

      const hindPaw = new THREE.Mesh(pawGeo, furMat);
      hindPaw.scale.set(0.95, 0.65, 1.55);
      hindPaw.position.set(side * 0.17, 0.08, -0.14);
      bodyRig.add(hindPaw);
    }

    const start = this._pickBunnySpot(rng);
    const groundY = getTerrainHeight(start.x, start.z, 17.5);
    group.position.set(start.x, groundY, start.z);
    group.rotation.y = rng() * Math.PI * 2;

    const target = this._pickBunnySpot(rng);
    return {
      group,
      bodyRig,
      headGroup,
      ears,
      rng,
      state: index % 2 === 0 ? 'hopping' : 'idle',
      timer: 0.4 + rng() * 1.6,
      hopProgress: rng(),
      hopDuration: 0.46 + rng() * 0.14,
      hopHeight: 0.48 + rng() * 0.22,
      speed: 2.1 + rng() * 0.85,
      targetX: target.x,
      targetZ: target.z,
      phase: rng() * Math.PI * 2,
    };
  }

  _updateBunnies(dt, elapsed) {
    if (!this.bunnies.length) return;
    const stepDt = Math.min(dt, 0.05);

    for (const b of this.bunnies) {
      if (b.state === 'idle') {
        b.timer -= stepDt;
        // Cute meadow grazing head bob & ear wiggle
        b.bodyRig.position.y = 0;
        b.bodyRig.rotation.x = 0.08 + Math.sin(elapsed * 4.5 + b.phase) * 0.07;
        b.headGroup.rotation.x = 0.24 + Math.sin(elapsed * 6.5 + b.phase) * 0.12;
        b.ears[0].rotation.x = -0.08 + Math.sin(elapsed * 5 + b.phase) * 0.09;

        if (b.timer <= 0) {
          const next = this._pickBunnySpot(b.rng);
          b.targetX = next.x;
          b.targetZ = next.z;
          b.state = 'hopping';
          b.hopProgress = 0;
        }
      } else {
        const dx = b.targetX - b.group.position.x;
        const dz = b.targetZ - b.group.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.45) {
          b.state = 'idle';
          b.timer = 1.1 + b.rng() * 2.4;
          b.bodyRig.position.y = 0;
          b.bodyRig.rotation.x = 0;
          continue;
        }

        // Smoothly turn toward hop direction
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - b.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        b.group.rotation.y += diff * Math.min(1, stepDt * 7.5);

        // Parabolic hop cycle
        b.hopProgress += stepDt / b.hopDuration;
        if (b.hopProgress >= 1) {
          b.hopProgress -= 1;
        }
        const arc = Math.sin(b.hopProgress * Math.PI);
        const moveScale = 0.35 + arc * 0.95;

        const nextX = b.group.position.x + (dx / dist) * b.speed * moveScale * stepDt;
        const nextZ = b.group.position.z + (dz / dist) * b.speed * moveScale * stepDt;
        const clampedX = clamp(nextX, -15.4, 15.4);
        const clampedZ = clamp(nextZ, -13.2, 13.4);
        const gy = getTerrainHeight(clampedX, clampedZ, 17.5);

        b.group.position.set(clampedX, gy, clampedZ);
        b.bodyRig.position.y = arc * b.hopHeight;
        // Tilt slightly up on takeoff, forward on landing
        b.bodyRig.rotation.x = (b.hopProgress - 0.5) * 0.46;
        b.headGroup.rotation.x = -0.05;
        b.ears[0].rotation.x = -0.25 * arc;
        b.ears[1].rotation.x = -0.25 * arc;
      }
    }
  }

  selectTask(taskId) {
    this.selectedTaskId = taskId || null;
    this._refreshRingVisuals();
    const entry = this.treeEntries.find((e) => e.task.id === this.selectedTaskId) || null;
    this.onSelectTask(entry ? { task: entry.task, life: entry.life } : null);
  }

  _refreshRingVisuals() {
    for (const entry of this.treeEntries) {
      const isSelected = entry.task.id === this.selectedTaskId;
      const isHovered = this.hoveredEntry === entry;
      const mat = entry.hoverRing.material;
      if (isSelected) {
        mat.color.setHex(0x2e5d38);
        mat.opacity = 0.92;
      } else if (isHovered) {
        mat.color.setHex(0xffffff);
        mat.opacity = 0.78;
      } else {
        mat.opacity = 0;
      }
      entry.labelEl.classList.toggle('is-selected', isSelected);
    }
  }

  flyToTask(taskId) {
    if (!this.ready) return;
    const entry = this.treeEntries.find((e) => e.task.id === taskId);
    if (!entry) return;
    const THREE = this.THREE;
    const p = entry.group.position;
    const target = new THREE.Vector3(p.x, p.y + 1.9, p.z);

    // Approach from the camera's current horizontal angle so rotation feels natural
    const dir = new THREE.Vector3()
      .subVectors(this.camera.position, this.controls.target)
      .setY(0);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();

    const dest = new THREE.Vector3(
      p.x + dir.x * 8.4,
      p.y + 4.6,
      p.z + dir.z * 8.4
    );

    this.camAnim = {
      startPos: this.camera.position.clone(),
      endPos: dest,
      startTarget: this.controls.target.clone(),
      endTarget: target,
      startTime: performance.now(),
      duration: 680,
    };
  }

  resetCamera() {
    if (!this.ready) return;
    this.camAnim = {
      startPos: this.camera.position.clone(),
      endPos: this.defaultCamPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: this.defaultTarget.clone(),
      startTime: performance.now(),
      duration: 720,
    };
  }

  zoomStep(factor) {
    if (!this.ready) return;
    const THREE = this.THREE;
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const nextDist = clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(nextDist);
    this.camAnim = {
      startPos: this.camera.position.clone(),
      endPos: this.controls.target.clone().add(offset),
      startTarget: this.controls.target.clone(),
      endTarget: this.controls.target.clone(),
      startTime: performance.now(),
      duration: 280,
    };
  }

  setAutoRotate(enabled) {
    this.autoRotate = Boolean(enabled);
    if (this.controls) this.controls.autoRotate = this.autoRotate;
  }

  setShowLabels(show) {
    this.showLabels = Boolean(show);
    if (this.labelsLayer) {
      this.labelsLayer.style.display = this.showLabels ? '' : 'none';
    }
  }

  setActive(active) {
    this.isActive = Boolean(active);
    if (this.isActive) {
      this.resize();
      this._startLoop();
    } else if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resize() {
    if (!this.renderer || !this.camera || !this.canvasHost) return;
    const w = this.canvasHost.clientWidth;
    const h = this.canvasHost.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _bindPointerEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointermove', (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const hit = this._pickEntry();
      if (hit !== this.hoveredEntry) {
        this.hoveredEntry = hit;
        this._refreshRingVisuals();
        dom.style.cursor = hit ? 'pointer' : 'grab';
        this.onHoverTask(hit ? { task: hit.task, life: hit.life } : null);
      }

      if (hit && this.tooltipEl) {
        const stage = hit.life.stage;
        this.tooltipEl.hidden = false;
        this.tooltipEl.innerHTML = `
          <div class="tt-top">
            <span class="stage-pill tone-${stage.badgeTone}">${stage.shortLabel}</span>
            <span class="tt-countdown">${hit.life.countdownText}</span>
          </div>
          <div class="tt-title"></div>
          <div class="tt-hint">Click to inspect · Double-click to zoom in</div>
        `;
        this.tooltipEl.querySelector('.tt-title').textContent = hit.task.title;
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        const flipX = localX > rect.width - 260 ? -245 : 16;
        const flipY = localY < 100 ? 18 : -88;
        this.tooltipEl.style.transform = `translate(${Math.round(localX + flipX)}px, ${Math.round(localY + flipY)}px)`;
      } else if (this.tooltipEl) {
        this.tooltipEl.hidden = true;
      }
    });

    dom.addEventListener('pointerleave', () => {
      this.hoveredEntry = null;
      this._refreshRingVisuals();
      if (this.tooltipEl) this.tooltipEl.hidden = true;
    });

    dom.addEventListener('pointerup', (e) => {
      if (!this.pointerDownPos || e.button !== 0) return;
      const moved = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      this.pointerDownPos = null;
      if (moved > 6) return; // Was an orbit drag, not a click

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hit = this._pickEntry();

      if (hit) {
        const now = performance.now();
        const isDouble =
          this.lastClickTaskId === hit.task.id && now - this.lastClickTime < 360;
        this.lastClickTaskId = hit.task.id;
        this.lastClickTime = now;

        this.selectTask(hit.task.id);
        if (isDouble) {
          this.flyToTask(hit.task.id);
        }
      } else {
        this.selectTask(null);
      }
    });
  }

  _pickEntry() {
    if (!this.treeEntries.length) return null;
    const allHitMeshes = this.treeEntries.flatMap((e) => e.hitMeshes);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(allHitMeshes, false);
    if (!hits.length) return null;
    const taskId = hits[0].object.userData.taskId;
    return this.treeEntries.find((e) => e.task.id === taskId) || null;
  }

  _updateLabelsProjection() {
    if (!this.showLabels || !this.treeEntries.length) return;
    const THREE = this.THREE;
    const w = this.canvasHost.clientWidth;
    const h = this.canvasHost.clientHeight;
    const proj = new THREE.Vector3();

    // Project and sort front-to-back so closer labels get clean placement
    const projected = [];
    for (const entry of this.treeEntries) {
      proj.copy(entry.group.position);
      proj.y += entry.labelWorldOffsetY;
      const dist = this.camera.position.distanceTo(proj);
      proj.project(this.camera);

      if (proj.z > 1 || proj.x < -1.06 || proj.x > 1.06 || proj.y < -1.06 || proj.y > 1.06) {
        entry.labelEl.style.opacity = '0';
        entry.labelEl.style.pointerEvents = 'none';
        continue;
      }

      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;
      projected.push({ entry, sx, sy, dist });
    }

    projected.sort((a, b) => a.dist - b.dist);
    const placed = [];

    for (const item of projected) {
      let { sx, sy } = item;
      const lw = Math.min(138, item.entry.labelEl.offsetWidth || 110);
      const lh = 22;

      // Gentle vertical stagger if overlapping an already-placed closer label
      for (let attempt = 0; attempt < 3; attempt++) {
        const collides = placed.some(
          (p) => Math.abs(p.x - sx) < (p.w + lw) * 0.48 && Math.abs(p.y - sy) < lh + 3
        );
        if (!collides) break;
        sy -= lh + 4;
      }

      placed.push({ x: sx, y: sy, w: lw });
      const fade = clamp(1.35 - item.dist / 48, 0.42, 1);
      item.entry.labelEl.style.transform = `translate(-50%, -100%) translate(${Math.round(sx)}px, ${Math.round(sy)}px)`;
      item.entry.labelEl.style.opacity = String(fade.toFixed(2));
      item.entry.labelEl.style.pointerEvents = 'auto';
    }
  }

  _startLoop() {
    if (this.rafId || !this.isActive) return;

    const tick = () => {
      if (!this.isActive) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);

      const elapsed = this.clock.getElapsedTime();
      const dt = this.lastFrameTime ? Math.max(0.001, elapsed - this.lastFrameTime) : 0.016;
      this.lastFrameTime = elapsed;

      // Smooth camera fly-to animation
      if (this.camAnim) {
        const t = clamp((performance.now() - this.camAnim.startTime) / this.camAnim.duration, 0, 1);
        const k = easeOutCubic(t);
        this.camera.position.lerpVectors(this.camAnim.startPos, this.camAnim.endPos, k);
        this.controls.target.lerpVectors(this.camAnim.startTarget, this.camAnim.endTarget, k);
        if (t >= 1) this.camAnim = null;
      }

      // Keep pan target within farm bounds
      this.controls.target.x = clamp(this.controls.target.x, -18, 18);
      this.controls.target.z = clamp(this.controls.target.z, -16, 16);
      this.controls.target.y = clamp(this.controls.target.y, 0.4, 7.5);
      this.controls.update();

      // Gentle breeze, flies, drifting leaves, harvest sparkles, clouds
      for (const entry of this.treeEntries) {
        const isHovered = this.hoveredEntry === entry;
        const targetScale = isHovered ? 1.045 : 1.0;
        entry.group.scale.lerp(
          new this.THREE.Vector3(targetScale, targetScale, targetScale),
          0.12
        );

        if (entry.life.stage.id !== 'dead') {
          entry.canopyGroup.rotation.z = Math.sin(elapsed * 1.15 + entry.swayPhase) * 0.03;
          entry.canopyGroup.rotation.x = Math.cos(elapsed * 0.9 + entry.swayPhase) * 0.02;
        }

        if (entry.ripeRing) {
          const pulse = 0.42 + Math.sin(elapsed * 2.6 + entry.swayPhase) * 0.25;
          entry.ripeRing.material.opacity = pulse;
          const s = 1 + Math.sin(elapsed * 2.6 + entry.swayPhase) * 0.04;
          entry.ripeRing.scale.set(s, s, 1);
        }

        for (const fly of entry.animatedFlies) {
          const a = elapsed * fly.speed + fly.phase;
          fly.mesh.position.set(
            fly.center.x + Math.cos(a) * fly.radius,
            fly.center.y + Math.sin(a * 2.2) * 0.14,
            fly.center.z + Math.sin(a * 1.3) * fly.radius
          );
          fly.mesh.rotation.y = -a;
        }

        for (const leaf of entry.animatedLeaves) {
          const progress = ((elapsed * leaf.speed + leaf.phase) % 2.4) / 2.4;
          const y = leaf.startY * (1 - progress) + 0.18;
          const a = leaf.angle + progress * 3.8;
          leaf.mesh.position.set(
            Math.cos(a) * (leaf.baseR + Math.sin(progress * 6) * 0.22),
            y,
            Math.sin(a) * (leaf.baseR + Math.cos(progress * 5) * 0.22)
          );
          leaf.mesh.rotation.set(progress * 5, a, progress * 3);
        }

        for (const sp of entry.animatedSparkles) {
          sp.mesh.position.y = sp.baseY + Math.sin(elapsed * 2.1 + sp.phase) * 0.28;
          sp.mesh.rotation.y = elapsed * 1.8 + sp.phase;
        }
      }

      for (const cloud of this.clouds) {
        cloud.position.x += cloud.userData.speed * 0.012;
        if (cloud.position.x > 46) cloud.position.x = -46;
      }

      if (this.pollenPoints) {
        this.pollenPoints.rotation.y = elapsed * 0.015;
      }

      this._updateBunnies(dt, elapsed);

      this.renderer.render(this.scene, this.camera);
      this._updateLabelsProjection();
    };

    this.rafId = requestAnimationFrame(tick);
  }
}
