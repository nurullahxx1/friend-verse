const fullTurn = Math.PI * 2;
const defaultYaw = Math.PI / 6;

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

function releaseModel(gltf) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const bitmaps = new Set();
  const skeletons = new Set();
  for (const scene of gltf?.scenes || []) {
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) {
        for (const material of [object.material].flat()) materials.add(material);
      }
      if (object.skeleton) skeletons.add(object.skeleton);
    });
  }
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value?.isTexture) textures.add(value);
    }
    material.dispose();
  }
  for (const texture of textures) {
    if (typeof texture.image?.close === 'function') bitmaps.add(texture.image);
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const geometry of geometries) geometry.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
}

export function mountCatViewer(host, cat, { compact = false } = {}) {
  const root = node('div', compact ? 'cat-viewport cat-viewport--compact' : 'cat-viewport');
  const stage = node('div', 'cat-viewport__stage');
  const status = node('p', 'cat-viewport__status');
  status.setAttribute('role', 'status');
  const controls = node('div', 'cat-viewport__controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Kedi görünümü kontrolleri');
  controls.hidden = true;
  const canvas = node('canvas', 'cat-viewport__canvas');
  canvas.hidden = true;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', cat.name + ' 3D modeli. Sol ve sağ oklarla döndürülebilir.');
  const preview = node('img', 'cat-viewport__preview');
  preview.alt = cat.name + ' önizlemesi';
  preview.hidden = compact || !cat.preview;
  preview.addEventListener('error', () => { preview.hidden = true; });
  if (!compact && cat.preview) preview.src = cat.preview;
  stage.append(preview, canvas);
  root.append(stage, status, controls);
  host.replaceChildren(root);

  if (!cat.model) {
    status.textContent = 'Bu kedi için 3D model henüz hazır değil.';
    return () => root.remove();
  }

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let renderer;
  let camera;
  let scene;
  let pivot;
  let mixer;
  let idle;
  let active;
  let oneShot;
  let model;
  let ground;
  let loaded = false;
  let loading = false;
  let visible = !('IntersectionObserver' in window);
  let contextLost = false;
  let frameId = 0;
  let time = 0;
  let fadeUntil = 0;
  let dirty = true;
  let halfWidth = 1;
  let halfHeight = 1;
  let drag;
  const initialYaw = Number.isFinite(cat.yaw) ? cat.yaw : defaultYaw;
  let yaw = initialYaw;

  function addControl(label, run) {
    const button = node('button', 'cat-viewport__button', label);
    button.type = 'button';
    button.addEventListener('click', run, { signal });
    controls.append(button);
    return button;
  }
  addControl('Sola döndür', () => rotate(-Math.PI / 6));
  addControl('Sağa döndür', () => rotate(Math.PI / 6));

  function invalidate() {
    dirty = true;
    schedule();
  }

  function canRender() {
    return loaded && visible && !document.hidden && !contextLost && !signal.aborted;
  }

  function schedule() {
    if (!frameId && canRender()) frameId = window.requestAnimationFrame(draw);
  }

  function draw(now) {
    frameId = 0;
    if (!canRender()) {
      time = 0;
      return;
    }
    const animating = !motion.matches && Boolean(active || now < fadeUntil);
    if (dirty || (animating && (!time || now - time >= 1000 / (compact ? 15 : 30) - 1))) {
      if (animating) mixer?.update(time ? Math.min((now - time) / 1000, 0.08) : 0);
      time = now;
      pivot.rotation.y = yaw;
      renderer.render(scene, camera);
      dirty = false;
    }
    if (animating) schedule();
    else time = 0;
  }

  function rotate(angle) {
    yaw = ((yaw + angle) % fullTurn + fullTurn) % fullTurn;
    invalidate();
  }

  function resize() {
    if (!loaded) return;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const fit = Math.max(halfHeight, halfWidth / aspect);
    camera.left = -fit * aspect;
    camera.right = fit * aspect;
    camera.top = fit;
    camera.bottom = -fit;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    invalidate();
  }

  function motionChanged() {
    time = 0;
    for (const button of controls.querySelectorAll('[data-motion]')) button.disabled = motion.matches;
    invalidate();
  }

  function switchClip(next) {
    if (active === next) return;
    const previous = active;
    active = next;
    if (next) next.reset().setEffectiveWeight(1).fadeIn(0.28).play();
    if (previous) previous.fadeOut(0.28);
    fadeUntil = performance.now() + 320;
    invalidate();
  }

  function setupAnimation(THREE) {
    const names = Array.isArray(cat.animation) ? cat.animation : [cat.animation];
    const idleClip = model.animations.find(clip => names.includes(clip.name));
    const requested = (cat.actions || []).map(config => ({
      config,
      clip: model.animations.find(clip => clip.name === config.clip && clip !== idleClip),
    })).filter(item => item.clip);
    if (!idleClip && !requested.length) return;

    mixer = new THREE.AnimationMixer(model.scene);
    if (idleClip) {
      idle = mixer.clipAction(idleClip);
      idle.setEffectiveTimeScale(cat.animationSpeed ?? 1);
      switchClip(idle);
    }

    const buttons = [];
    function updateButtons() {
      for (const { button, action, config } of buttons) {
        button.disabled = motion.matches || Boolean(oneShot);
        if (config.loop) {
          const playing = active === action;
          button.setAttribute('aria-pressed', String(playing));
          button.textContent = playing ? config.stopLabel || config.label : config.label;
        }
      }
    }
    for (const { config, clip } of requested) {
      const action = mixer.clipAction(clip);
      if (!config.loop) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      const button = addControl(config.label, () => {
        if (motion.matches || oneShot) return;
        if (!config.loop) {
          oneShot = { action, restore: active || idle };
        }
        switchClip(active === action ? idle : action);
        updateButtons();
      });
      button.dataset.motion = '';
      buttons.push({ button, action, config });
    }
    mixer.addEventListener('finished', event => {
      if (event.action !== oneShot?.action) return;
      switchClip(oneShot.restore);
      oneShot = undefined;
      updateButtons();
    });
    motion.addEventListener('change', updateButtons, { signal });
    updateButtons();
  }

  function buildScene(THREE) {
    model.scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model.scene, true);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const maxSize = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(maxSize) || maxSize === 0) throw new Error('Empty model');
    const scale = 1 / maxSize;
    const radius = Math.hypot(size.x, size.z) * scale / 2;
    halfWidth = radius * 1.2;
    halfHeight = (size.y * scale / 2 + radius * 0.17) * 1.2;

    scene = new THREE.Scene();
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.set(0, 0.62, 3.6);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xf8f5ef, 0xc7c1bc, 1.65));
    const key = new THREE.DirectionalLight(0xfff5e6, 2.2);
    key.position.set(2, 3.5, 3);
    const fill = new THREE.DirectionalLight(0xe4edff, 0.58);
    fill.position.set(-2, 2, -3);
    scene.add(key, fill);

    pivot = new THREE.Group();
    const centered = new THREE.Group();
    centered.scale.setScalar(scale);
    centered.position.copy(center).multiplyScalar(-scale);
    centered.add(model.scene);
    pivot.add(centered);
    scene.add(pivot);

    const resolution = 32;
    const pixels = new Uint8Array(resolution * resolution * 4);
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
        const radius = Math.hypot((x + 0.5) * 2 / resolution - 1, (y + 0.5) * 2 / resolution - 1);
        const alpha = Math.round(Math.max(0, 1 - radius) ** 2 * 255);
        const offset = (y * resolution + x) * 4;
        pixels.set([alpha, alpha, alpha, 255], offset);
      }
    }
    const texture = new THREE.DataTexture(pixels, resolution, resolution);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    ground = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.35, radius * 2.35),
      new THREE.MeshBasicMaterial({ color: 0x554065, alphaMap: texture, transparent: true, opacity: 0.35, depthWrite: false }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = (bounds.min.y - center.y) * scale - 0.007;
    scene.add(ground);
  }

  function disposeScene() {
    mixer?.stopAllAction();
    if (model) mixer?.uncacheRoot(model.scene);
    releaseModel(model);
    if (ground) {
      ground.geometry.dispose();
      ground.material.alphaMap.dispose();
      ground.material.dispose();
      ground = undefined;
    }
    model = undefined;
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
      renderer = undefined;
    }
  }

  async function load() {
    if (loading || signal.aborted) return;
    loading = true;
    status.textContent = '3D kedi yükleniyor…';
    try {
      const { THREE, GLTFLoader } = await import('./vendor/cat-three.js');
      if (signal.aborted) return;
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1 : 1.5));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const modelUrl = new URL(cat.model, window.location.href);
      const response = await fetch(modelUrl, { signal });
      if (!response.ok) throw new Error('Model unavailable');
      const bytes = await response.arrayBuffer();
      const gltf = await new GLTFLoader().parseAsync(bytes, new URL('.', modelUrl).href);
      if (signal.aborted) {
        releaseModel(gltf);
        return;
      }
      model = gltf;
      buildScene(THREE);
      setupAnimation(THREE);
      loaded = true;
      canvas.hidden = contextLost;
      if (!contextLost) preview.hidden = true;
      controls.hidden = compact || contextLost;
      status.textContent = contextLost ? '3D görünüm şu anda kullanılamıyor.' : compact ? '' : 'Kediyi sağa veya sola sürükleyebilirsin.';
      resize();
    } catch {
      if (signal.aborted) return;
      canvas.hidden = true;
      controls.hidden = true;
      status.textContent = '3D görünüm yüklenemedi. Bu cihazda WebGL desteği sınırlı olabilir.';
      disposeScene();
    }
  }

  function stopWhenHidden() {
    if (canRender()) {
      resize();
      return;
    }
    window.cancelAnimationFrame(frameId);
    frameId = 0;
    time = 0;
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, horizontal: false };
    canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.horizontal) {
      const horizontal = Math.abs(event.clientX - drag.x);
      const vertical = Math.abs(event.clientY - drag.y);
      if (horizontal < 5 || horizontal <= vertical) return;
      drag.horizontal = true;
    }
    rotate((event.clientX - drag.lastX) * 0.013);
    drag.lastX = event.clientX;
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (drag?.id === event.pointerId) drag = undefined;
    }, { signal });
  }
  canvas.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      rotate((event.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 12);
    }
  }, { signal });
  canvas.addEventListener('webglcontextlost', event => {
    if (!renderer) return;
    event.preventDefault();
    contextLost = true;
    canvas.hidden = true;
    if (cat.preview && preview.naturalWidth) preview.hidden = false;
    controls.hidden = true;
    status.textContent = '3D görünüm şu anda kullanılamıyor.';
    stopWhenHidden();
  }, { signal });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    if (!loaded) return;
    canvas.hidden = false;
    preview.hidden = true;
    controls.hidden = compact;
    status.textContent = compact ? '' : 'Kediyi sağa veya sola sürükleyebilirsin.';
    resize();
  }, { signal });
  document.addEventListener('visibilitychange', stopWhenHidden, { signal });
  motion.addEventListener('change', motionChanged, { signal });
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  const intersection = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) load();
    stopWhenHidden();
  }) : null;
  if (intersection) intersection.observe(stage);
  else load();

  return () => {
    lifetime.abort();
    window.cancelAnimationFrame(frameId);
    resizeObserver.disconnect();
    intersection?.disconnect();
    disposeScene();
    root.remove();
  };
}
