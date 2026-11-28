import * as THREE from 'three';

function createFloorTextures() {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 512;
  colorCanvas.height = 512;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = '#0d1118';
  cCtx.fillRect(0, 0, 512, 512);

  // Subtle industrial concrete slabs & scuffs
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 3;
    const v = 12 + Math.floor(Math.random() * 20);
    cCtx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    cCtx.fillRect(x, y, s, s);
  }
  cCtx.strokeStyle = 'rgba(0,0,0,0.65)';
  cCtx.lineWidth = 3;
  cCtx.strokeRect(1.5, 1.5, 253, 253);
  cCtx.strokeRect(257.5, 1.5, 253, 253);
  cCtx.strokeRect(1.5, 257.5, 253, 253);
  cCtx.strokeRect(257.5, 257.5, 253, 253);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#626262';
  rCtx.fillRect(0, 0, 512, 512);

  // Damp glossy patches across the floor for moody hangar reflections
  for (let i = 0; i < 48; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const rad = 28 + Math.random() * 90;
    const grad = rCtx.createRadialGradient(x, y, 4, x, y, rad);
    const wet = Math.random() > 0.45;
    grad.addColorStop(0, wet ? 'rgba(26,26,26,0.72)' : 'rgba(135,135,135,0.45)');
    grad.addColorStop(1, 'rgba(98,98,98,0)');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(14, 14);
  colorMap.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(14, 14);

  return { colorMap, roughnessMap };
}

function createPlatformRingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const cx = 512;
  const cy = 512;

  ctx.clearRect(0, 0, 1024, 1024);

  // Subtle concentric dark plate markings
  ctx.fillStyle = '#11161f';
  ctx.beginPath();
  ctx.arc(cx, cy, 495, 0, Math.PI * 2);
  ctx.fill();

  // Radial panel seams
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
    ctx.lineTo(cx + Math.cos(a) * 485, cy + Math.sin(a) * 485);
    ctx.stroke();
  }

  // Inner subtle rings
  ctx.strokeStyle = 'rgba(242, 183, 5, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 430, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(56, 217, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 315, 0, Math.PI * 2);
  ctx.stroke();

  // Hazard ticks on cardinal arcs
  ctx.strokeStyle = 'rgba(242, 183, 5, 0.45)';
  ctx.lineWidth = 10;
  for (let i = 0; i < 48; i++) {
    if (i % 12 > 3) continue;
    const a0 = (i / 48) * Math.PI * 2;
    const a1 = ((i + 0.55) / 48) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 466, a0, a1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparkSprite(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 230, 170, 0.85)');
  grad.addColorStop(1, 'rgba(255, 180, 60, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

interface SparkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export interface HangarEnvironment {
  group: THREE.Group;
  update: (dt: number, elapsed: number, transformT: number, accentHex: number) => void;
  emitSparks: (origin: THREE.Vector3, count?: number, spread?: number) => void;
  triggerImpactFlash: (intensity?: number) => void;
}

export function createHangarEnvironment(scene: THREE.Scene): HangarEnvironment {
  const group = new THREE.Group();
  scene.add(group);

  scene.background = new THREE.Color(0x070a10);
  scene.fog = new THREE.FogExp2(0x070a10, 0.036);

  // --- Floor ---
  const { colorMap, roughnessMap } = createFloorTextures();
  const floorGeo = new THREE.PlaneGeometry(90, 90);
  const floorMat = new THREE.MeshStandardMaterial({
    map: colorMap,
    roughnessMap,
    roughness: 0.46,
    metalness: 0.48,
    envMapIntensity: 1.15,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.025;
  floor.receiveShadow = true;
  group.add(floor);

  // --- Hydraulic Turntable Platform ---
  const platformGroup = new THREE.Group();
  group.add(platformGroup);

  const deckGeo = new THREE.CylinderGeometry(3.85, 4.1, 0.05, 64);
  const deckTopTex = createPlatformRingTexture();
  const deckSideMat = new THREE.MeshStandardMaterial({
    color: 0x1b212c,
    metalness: 0.85,
    roughness: 0.35,
  });
  const deckTopMat = new THREE.MeshStandardMaterial({
    map: deckTopTex,
    roughnessMap,
    metalness: 0.65,
    roughness: 0.36,
    envMapIntensity: 1.3,
  });
  const deck = new THREE.Mesh(deckGeo, [deckSideMat, deckTopMat, deckSideMat]);
  deck.position.y = -0.025;
  deck.receiveShadow = true;
  platformGroup.add(deck);

  // Glowing platform energy ring
  const glowRingMat = new THREE.MeshStandardMaterial({
    color: 0x38d9ff,
    emissive: 0x38d9ff,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(3.92, 0.022, 12, 96), glowRingMat);
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.005;
  platformGroup.add(glowRing);

  // Outer recessed steel clamp pods around the turntable
  const clampMat = new THREE.MeshStandardMaterial({
    color: 0x222936,
    metalness: 0.88,
    roughness: 0.32,
  });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.42), clampMat);
    pod.position.set(Math.cos(angle) * 4.18, 0.04, Math.sin(angle) * 4.18);
    pod.rotation.y = -angle + Math.PI / 2;
    pod.receiveShadow = true;
    pod.castShadow = true;
    platformGroup.add(pod);
  }

  // --- Hangar Structural Steel Rib Arches & Overhead Light Bars ---
  const archMat = new THREE.MeshStandardMaterial({
    color: 0x131922,
    metalness: 0.82,
    roughness: 0.48,
  });
  const stripWarmMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b8,
    emissive: 0xffb347,
    emissiveIntensity: 1.5,
  });
  const stripCoolMat = new THREE.MeshStandardMaterial({
    color: 0xc8e8ff,
    emissive: 0x7acbff,
    emissiveIntensity: 1.45,
  });

  for (let i = 0; i < 5; i++) {
    const zPos = -14 + i * 7;
    const rib = new THREE.Group();
    rib.position.set(0, 0, zPos);

    // Left and right angled steel stanchions
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 11.5, 0.75), archMat);
      col.position.set(side * 10.5, 5.4, 0);
      col.rotation.z = side * 0.09;
      rib.add(col);

      // Vertical accent light strip facing inward
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 4.4, 0.14),
        i % 2 === 0 ? stripCoolMat : stripWarmMat
      );
      strip.position.set(side * 9.95, 3.2, 0.18);
      rib.add(strip);
    }

    // Overhead truss beam + softbox strip (creates awesome specular lines on the Camaro!)
    const beam = new THREE.Mesh(new THREE.BoxGeometry(21, 0.65, 0.7), archMat);
    beam.position.set(0, 10.8, 0);
    rib.add(beam);

    const overheadStrip = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.09, 0.34),
      i === 2 ? stripCoolMat : stripWarmMat
    );
    overheadStrip.position.set(0, 10.42, 0);
    rib.add(overheadStrip);

    group.add(rib);
  }

  // --- Cinematic Lighting Rig (Michael Bay Teal/Amber Hero Studio) ---
  const hemiLight = new THREE.HemisphereLight(0x88b4e8, 0x161210, 0.52);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
  keyLight.position.set(6.5, 11.5, 7.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 30;
  keyLight.shadow.camera.left = -6.5;
  keyLight.shadow.camera.right = 6.5;
  keyLight.shadow.camera.top = 7.5;
  keyLight.shadow.camera.bottom = -4.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  group.add(keyLight);

  // Soft studio cool-white rim light from rear-left (prevents greenish cast on Sunset Gold Camaro paint!)
  const cyanRim = new THREE.SpotLight(0xb6dcff, 9.5, 26, Math.PI / 3.2, 0.85, 1.5);
  cyanRim.position.set(-7.8, 5.4, -7.0);
  cyanRim.target.position.set(0, 2.0, 0);
  group.add(cyanRim);
  group.add(cyanRim.target);

  // Soft warm amber hero rim from rear-right
  const amberRim = new THREE.SpotLight(0xffb44c, 10.5, 24, Math.PI / 3.2, 0.85, 1.5);
  amberRim.position.set(7.8, 4.4, -6.4);
  amberRim.target.position.set(0, 1.8, 0);
  group.add(amberRim);
  group.add(amberRim.target);

  // Clean neutral-white front-low bounce fill so front grille, headlights & robot shins read true-to-color
  const frontFill = new THREE.PointLight(0xeef4ff, 4.8, 16, 1.8);
  frontFill.position.set(-2.6, 1.5, 5.2);
  group.add(frontFill);

  // Under-floor / core neutral studio bounce light
  const coreBounce = new THREE.PointLight(0xd4ecff, 1.8, 10, 1.8);
  coreBounce.position.set(0, 1.2, 0.8);
  group.add(coreBounce);

  const sparkSprite = createSparkSprite();

  // --- Ambient Floating Hangar Dust Motes ---
  const dustCount = 160;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 20;
    dustPos[i * 3 + 1] = 0.3 + Math.random() * 8.5;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 18;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0x99d6ff,
    map: sparkSprite,
    size: 0.085,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  group.add(dust);

  // --- Mechanical Transformation Sparks System ---
  const maxSparks = 140;
  const sparks: SparkParticle[] = [];
  const sparkPositions = new Float32Array(maxSparks * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffc857,
    map: sparkSprite,
    size: 0.2,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);

  let impactFlash = 0;

  function emitSparks(origin: THREE.Vector3, count = 28, spread = 3.2) {
    for (let i = 0; i < count; i++) {
      if (sparks.length >= maxSparks) sparks.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.1 + Math.random() * spread;
      sparks.push({
        x: origin.x + (Math.random() - 0.5) * 0.4,
        y: origin.y + Math.random() * 0.25,
        z: origin.z + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(angle) * speed,
        vy: 1.4 + Math.random() * 3.4,
        vz: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
      });
    }
  }

  function triggerImpactFlash(intensity = 1.0) {
    impactFlash = Math.max(impactFlash, intensity);
  }

  const targetRingColor = new THREE.Color();

  function update(dt: number, elapsed: number, transformT: number, accentHex: number) {
    // Shift turntable glow ring smoothly between warm amber (car) and energized cyan (robot)
    const carColor = new THREE.Color(0xf4b400);
    const botColor = new THREE.Color(accentHex);
    targetRingColor.copy(carColor).lerp(botColor, transformT);
    glowRingMat.color.copy(targetRingColor);
    glowRingMat.emissive.copy(targetRingColor);

    const pulse = 1.45 + Math.sin(elapsed * (2.2 + transformT * 1.8)) * 0.35 + impactFlash * 3.5;
    glowRingMat.emissiveIntensity = pulse;

    // Keep hero fill light clean neutral studio white-gold so yellow armor & chest plates NEVER turn greenish-olive!
    coreBounce.color.setHex(0xfff1dc);
    coreBounce.position.y = THREE.MathUtils.lerp(0.65, 2.55, transformT);
    coreBounce.intensity = 0.35 + transformT * 1.45 + impactFlash * 7.5;

    impactFlash = Math.max(0, impactFlash - dt * 3.4);

    // Drift dust motes
    const dAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < dustCount; i++) {
      let y = dAttr.getY(i) + dt * 0.08;
      if (y > 8.8) y = 0.3;
      dAttr.setY(i, y);
      dAttr.setX(i, dAttr.getX(i) + Math.sin(elapsed * 0.4 + i) * dt * 0.03);
    }
    dAttr.needsUpdate = true;

    // Update sparks physics
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        sparks.splice(i, 1);
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.02) {
        p.y = 0.02;
        p.vy *= -0.35;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
    }

    const sAttr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < maxSparks; i++) {
      if (i < sparks.length) {
        sAttr.setXYZ(i, sparks[i].x, sparks[i].y, sparks[i].z);
      } else {
        sAttr.setXYZ(i, 0, -50, 0);
      }
    }
    sAttr.needsUpdate = true;
  }

  return {
    group,
    update,
    emitSparks,
    triggerImpactFlash,
  };
}
