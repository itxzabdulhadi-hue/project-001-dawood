// 3MEEM — genuine interactive 3D perfume bottle (Three.js).
// Drag/touch rotate, idle spin, scroll tilt, cursor lighting, glass refraction,
// dynamic shadows, hotspots, reset, zoom, reduced-motion + static fallback.
import * as THREE from 'three';

(async () => {
  const canvas = document.getElementById('bottleCanvas');
  const hero = document.getElementById('flavors');
  if (!canvas || !hero) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- WebGL capability check + static fallback ----
  function webglOK() {
    try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); }
    catch (e) { return false; }
  }
  if (!webglOK()) {
    canvas.style.display = 'none';
    const fb = document.createElement('img');
    fb.src = '/assets/bottle-oud.png'; fb.alt = '3MEEM perfume bottle';
    fb.style.cssText = 'position:absolute;right:6%;bottom:8%;width:min(40vw,320px);opacity:.92;filter:drop-shadow(0 30px 40px rgba(0,0,0,.35))';
    hero.appendChild(fb);
    return;
  }

  // ---- fragrance accent palette (independent of hero) ----
  const SCENTS = [
    { name: 'Oud & Amber', color: 0xc9a24a },
    { name: 'Desert Rose', color: 0xe6a6b8 },
    { name: 'White Musk', color: 0xd9c7b0 },
    { name: 'Saffron Noir', color: 0xe0913a },
    { name: 'Wild Fig', color: 0x9fc6c9 }
  ];
  let scentIndex = 0;
  const accent = new THREE.Color(SCENTS[0].color);

  // ---- renderer ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 0.5, 6);

  // ---- environment for glass reflections (optional) ----
  try {
    const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  } catch (e) { /* lights-only fallback */ }

  // ---- lights ----
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const hemi = new THREE.HemisphereLight(0xfff3df, 0x20242b, 0.4); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0d8, 2.4);
  key.position.set(3, 6, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 1; key.shadow.camera.far = 20;
  key.shadow.bias = -0.0004; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb6ff, 1.1); rim.position.set(-4, 3, -5); scene.add(rim);
  const cursorLight = new THREE.PointLight(0xffd9a0, 0, 8, 2); cursorLight.position.set(0, 1, 3); scene.add(cursorLight);

  // ---- ground shadow catcher ----
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.ShadowMaterial({ opacity: 0.28 })
  );
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.85; ground.receiveShadow = true; scene.add(ground);

  // ---- bottle ----
  const bottle = new THREE.Group(); scene.add(bottle);

  function latheProfile() {
    const pts = [
      [0.02, -1.6], [0.78, -1.58], [0.92, -1.4], [0.95, -0.4], [0.92, 0.7],
      [0.8, 1.05], [0.45, 1.28], [0.34, 1.45], [0.33, 1.62], [0.4, 1.7]
    ].map(p => new THREE.Vector2(p[0], p[1]));
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p.x, p.y, 0)));
    const sampled = curve.getPoints(40).map(p => new THREE.Vector2(p.x, p.y));
    return new THREE.LatheGeometry(sampled, 72);
  }

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbf4ea, metalness: 0, roughness: 0.06, transmission: 1, thickness: 1.4,
    ior: 1.46, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.5,
    transparent: true, attenuationColor: new THREE.Color(0xffe9c8), attenuationDistance: 3.2
  });
  const body = new THREE.Mesh(latheProfile(), glassMat);
  body.castShadow = true; body.renderOrder = 2; bottle.add(body);

  // liquid (fills lower portion)
  const liquidMat = new THREE.MeshPhysicalMaterial({
    color: accent.clone(), metalness: 0, roughness: 0.18, transmission: 0.55, thickness: 1.0,
    ior: 1.34, transparent: true, opacity: 0.92, envMapIntensity: 1.0
  });
  function liquidProfile() {
    const pts = [[0.02, -1.55], [0.72, -1.53], [0.86, -1.38], [0.88, -0.4], [0.85, 0.2]]
      .map(p => new THREE.Vector2(p[0], p[1]));
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p.x, p.y, 0)));
    return new THREE.LatheGeometry(curve.getPoints(28).map(p => new THREE.Vector2(p.x, p.y)), 72);
  }
  const liquid = new THREE.Mesh(liquidProfile(), liquidMat);
  liquid.renderOrder = 1; bottle.add(liquid);
  // liquid surface
  const surf = new THREE.Mesh(new THREE.CircleGeometry(0.84, 48), new THREE.MeshPhysicalMaterial({ color: accent.clone(), roughness: 0.25, transmission: 0.4, transparent: true, opacity: 0.9, ior: 1.33 }));
  surf.rotation.x = -Math.PI / 2; surf.position.y = 0.2; bottle.add(surf);

  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.28, envMapIntensity: 1.4 });
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.16, 48), gold);
  collar.position.y = 1.34; bottle.add(collar);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.62, 6), gold);
  cap.position.y = 1.85; cap.castShadow = true; bottle.add(cap);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.06, 6), gold);
  capTop.position.y = 2.17; bottle.add(capTop);

  // ---- hotspots ----
  const HOTSPOTS = [
    { id: 'scent', label: 'Change scent', info: 'Tap to cycle through 3MEEM fragrances', pos: new THREE.Vector3(0, 2.3, 0), action: 'cycle' },
    { id: 'cap', label: 'Gold cap', info: 'Hand-finished metal cap', pos: new THREE.Vector3(0.5, 1.9, 0.3) },
    { id: 'neck', label: 'Spray collar', info: 'Precision atomiser', pos: new THREE.Vector3(0.4, 1.35, 0.2) },
    { id: 'body', label: 'Crystal glass', info: 'Faceted lead-free crystal', pos: new THREE.Vector3(0.95, -0.2, 0.4) }
  ];
  const ui = document.createElement('div'); ui.className = 'bottle-ui'; hero.appendChild(ui);
  HOTSPOTS.forEach(h => {
    const d = document.createElement('button'); d.className = 'bottle-hotspot'; d.dataset.id = h.id;
    d.setAttribute('aria-label', h.label);
    const tip = document.createElement('span'); tip.className = 'bottle-tip'; tip.textContent = h.label; d.appendChild(tip);
    d.addEventListener('click', (e) => { e.stopPropagation(); if (h.action === 'cycle') cycleScent(); });
    ui.appendChild(d); h.el = d;
  });
  const hint = document.createElement('div'); hint.className = 'bottle-hint'; hint.textContent = 'Drag to rotate · scroll to zoom · click ✦';
  ui.appendChild(hint);
  const resetBtn = document.createElement('button'); resetBtn.className = 'bottle-reset'; resetBtn.textContent = 'Reset view';
  resetBtn.addEventListener('click', () => { resetView = true; });
  ui.appendChild(resetBtn);

  function cycleScent() {
    scentIndex = (scentIndex + 1) % SCENTS.length;
    const target = new THREE.Color(SCENTS[scentIndex].color);
    liquidMat.color.copy(target); surf.material.color.copy(target); accent.copy(target);
    hint.textContent = 'Scent: ' + SCENTS[scentIndex].name + ' · drag to rotate';
    markDirty();
  }

  // ---- interaction state ----
  let dragging = false, lastX = 0, lastY = 0, moved = false;
  let targetYaw = 0.4, targetPitch = -0.05, curYaw = 0.4, curPitch = -0.05;
  let radius = 6, targetRadius = 6;
  let idleYaw = 0, scrollTilt = 0, resetView = false, autoIdle = !reduceMotion;
  let lightTarget = 0.3, lightCur = 0.3;
  let pointerNX = 0, pointerNY = 0;

  function markDirty() { dirty = true; }
  let dirty = true;

  function onDown(x, y) { dragging = true; moved = false; lastX = x; lastY = y; autoIdle = false; }
  function onMove(x, y) {
    if (dragging) {
      const dx = x - lastX, dy = y - lastY; lastX = x; lastY = y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      targetYaw += dx * 0.01; targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.008, -0.6, 0.6);
      markDirty();
    }
    const r = canvas.getBoundingClientRect();
    pointerNX = ((x - r.left) / r.width) * 2 - 1;
    pointerNY = -((y - r.top) / r.height) * 2 + 1;
    lightTarget = 2.2; markDirty();
  }
  function onUp() { dragging = false; setTimeout(() => { autoIdle = !reduceMotion && !resetView; }, 1500); }

  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); onDown(e.clientX, e.clientY); });
  canvas.addEventListener('pointermove', (e) => onMove(e.clientX, e.clientY));
  canvas.addEventListener('pointerup', (e) => { onUp(); });
  canvas.addEventListener('pointerleave', () => { lightTarget = 0.3; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); targetRadius = THREE.MathUtils.clamp(targetRadius + e.deltaY * 0.003, 4.6, 8.5); markDirty(); }, { passive: false });

  // pinch zoom
  let pinch = null;
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy);
      if (pinch == null) pinch = d; else { targetRadius = THREE.MathUtils.clamp(targetRadius + (pinch - d) * 0.02, 4.6, 8.5); pinch = d; markDirty(); }
    }
  }, { passive: true });
  canvas.addEventListener('touchend', () => { pinch = null; });

  // scroll tilt (only while hero visible)
  function onScroll() {
    if (reduceMotion) return;
    const rect = hero.getBoundingClientRect();
    const prog = THREE.MathUtils.clamp(-rect.top / (window.innerHeight * 0.9), 0, 1);
    scrollTilt = prog * 0.5;
    canvas.style.opacity = String(1 - prog * 0.65);
    markDirty();
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---- resize ----
  function resize() {
    const r = canvas.getBoundingClientRect();
    const w = Math.max(2, r.width), h = Math.max(2, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    markDirty();
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);

  // ---- hotspot projection ----
  const tmp = new THREE.Vector3();
  function updateHotspots() {
    const r = canvas.getBoundingClientRect();
    HOTSPOTS.forEach(h => {
      tmp.copy(h.pos).applyMatrix4(bottle.matrixWorld).project(camera);
      const behind = tmp.z > 1;
      const x = (tmp.x * 0.5 + 0.5) * r.width;
      const y = (-tmp.y * 0.5 + 0.5) * r.height;
      h.el.style.transform = `translate(${x}px, ${y}px)`;
      h.el.style.opacity = behind ? '0' : '0.95';
      h.el.style.pointerEvents = behind ? 'none' : 'auto';
    });
  }

  // ---- loop ----
  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;

    if (resetView) {
      targetYaw = 0.4; targetPitch = -0.05; targetRadius = 6;
      if (Math.abs(curYaw - targetYaw) < 0.01 && Math.abs(radius - targetRadius) < 0.05) { resetView = false; autoIdle = !reduceMotion; }
    }
    if (autoIdle && !dragging) targetYaw += dt * 0.25;

    curYaw += (targetYaw - curYaw) * Math.min(1, dt * 6);
    curPitch += (targetPitch - curPitch) * Math.min(1, dt * 6);
    radius += (targetRadius - radius) * Math.min(1, dt * 6);
    lightCur += (lightTarget - lightCur) * Math.min(1, dt * 4);
    lightTarget += (0.3 - lightTarget) * Math.min(1, dt * 0.6); // decay toward rest

    bottle.rotation.y = curYaw + idleYaw;
    bottle.rotation.x = curPitch + scrollTilt * 0.5;
    bottle.position.y = Math.sin(now * 0.001) * 0.04 * (reduceMotion ? 0 : 1);
    camera.position.set(0, 0.5, radius);
    camera.lookAt(0, 0.1, 0);

    // cursor light follows pointer on a plane in front of bottle
    const p = new THREE.Vector3(pointerNX, pointerNY, 0.5).unproject(camera);
    const dir = p.sub(camera.position).normalize();
    const dist = -camera.position.z / dir.z;
    cursorLight.position.copy(camera.position).add(dir.multiplyScalar(dist));
    cursorLight.intensity = lightCur;

    if (dirty || autoIdle || dragging || resetView || lightCur > 0.31) {
      bottle.updateMatrixWorld();
      renderer.render(scene, camera);
      updateHotspots();
      dirty = false;
    }
    requestAnimationFrame(tick);
  }

  resize();
  onScroll();
  requestAnimationFrame(tick);
})();
