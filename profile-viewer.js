(() => {
  const viewer = document.getElementById('fighterViewer');
  const canvas = document.getElementById('fighterCanvas');
  const fallback = document.getElementById('fighterFallback');
  const status = document.getElementById('fighterStatus');
  const expand = document.getElementById('fighterExpand');
  const close = document.getElementById('fighterClose');
  const dialog = document.getElementById('fighterDialog');
  const cover = viewer.parentElement;
  const options = viewer.querySelectorAll('[data-fighter]');
  const fighters = new Map();
  let team = 'Blue';
  let angle = -0.32;
  let pointer = null;
  let draw = () => {};

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  function showFighter() {
    for (const [name, root] of fighters) {
      root.setEnabled(name === team);
      root.rotation.y = angle;
    }
    draw();
  }

  for (const option of options) {
    option.addEventListener('click', () => {
      team = option.dataset.fighter;
      for (const button of options) {
        button.setAttribute('aria-pressed', String(button === option));
      }
      if (!fallback.hidden) {
        fallback.src = team === 'Red' ? '/assets/profile-fighter-red.webp' : '/assets/profile-fighter-blue.webp';
        fallback.alt = team + ' Arena character preview';
      }
      showFighter();
    });
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    angle += (event.clientX - pointer.x) * 0.012;
    pointer.x = event.clientX;
    showFighter();
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
  canvas.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    angle += event.key === 'ArrowLeft' ? -0.18 : 0.18;
    showFighter();
  });

  expand.addEventListener('click', () => {
    dialog.showModal();
    dialog.append(viewer);
    close.focus();
    draw();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    cover.insertBefore(viewer, dialog);
    expand.focus();
    draw();
  });

  async function initialize() {
    await Promise.all([
      loadScript('https://cdn.babylonjs.com/babylon.js'),
      loadScript('/arena-fighter.js?v=duelvora-polish-1')
    ]);
    const B = window.BABYLON;
    const engine = new B.Engine(canvas, true);
    engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
    const scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0, 0, 0, 0);
    const camera = new B.FreeCamera('previewCamera', new B.Vector3(0, 1.22, 4.18), scene);
    function frameCharacter() {
      if (dialog.open) {
        camera.position.set(0, 1.22, 4.18);
        camera.setTarget(new B.Vector3(0, 0.91, 0));
        camera.fov = 0.59;
      } else {
        camera.position.set(0, 1.18, 3.05);
        camera.setTarget(new B.Vector3(0, 0.95, 0));
        camera.fov = 0.65;
      }
    }
    const fill = new B.HemisphericLight('fill', new B.Vector3(0, 1, 1), scene);
    fill.intensity = 0.63;
    fill.groundColor = B.Color3.FromHexString('#4d4652');
    const key = new B.DirectionalLight('key', new B.Vector3(0.6, -1, -1), scene);
    key.intensity = 0.78;
    key.diffuse = B.Color3.FromHexString('#fff1e3');
    const rim = new B.DirectionalLight('rim', new B.Vector3(-0.7, -0.5, 1), scene);
    rim.diffuse = B.Color3.FromHexString('#b7a8e8');
    rim.intensity = 0.41;

    const stage = B.MeshBuilder.CreateCylinder('stage', { height: 0.07, diameter: 1.56, tessellation: 48 }, scene);
    stage.position.y = -0.035;
    const stageMaterial = new B.StandardMaterial('stageMaterial', scene);
    stageMaterial.diffuseColor = B.Color3.FromHexString('#383044');
    stage.material = stageMaterial;

    const shadowTexture = new B.DynamicTexture('contactShadow', 128, scene, false);
    const shadowContext = shadowTexture.getContext();
    const gradient = shadowContext.createRadialGradient(64, 64, 9, 64, 64, 63);
    gradient.addColorStop(0, 'rgba(5, 3, 9, 0.65)');
    gradient.addColorStop(1, 'rgba(5, 3, 9, 0)');
    shadowContext.fillStyle = gradient;
    shadowContext.fillRect(0, 0, 128, 128);
    shadowTexture.hasAlpha = true;
    shadowTexture.update();
    const shadowMaterial = new B.StandardMaterial('contactShadowMaterial', scene);
    shadowMaterial.diffuseTexture = shadowTexture;
    shadowMaterial.useAlphaFromDiffuseTexture = true;
    shadowMaterial.disableLighting = true;
    shadowMaterial.emissiveColor = B.Color3.White();
    const shadow = B.MeshBuilder.CreateGround('contactShadow', {width: 0.9, height: 0.75}, scene);
    shadow.position.y = 0.002;
    shadow.material = shadowMaterial;


    // Prefer the Dream Character asset when available; preserve the original fighters as fallback.
    let dreamRoot = null;
    try {
      const response = await fetch('/assets/Dream_Character.glb', {method: 'HEAD', cache: 'no-store'});
      if (response.ok) {
        await loadScript('https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js');
        const imported = await B.SceneLoader.ImportMeshAsync('', '/assets/', 'Dream_Character.glb', scene);
        dreamRoot = new B.TransformNode('DreamCharacterPreview', scene);
        for (const mesh of imported.meshes) {
          if (!mesh.parent) mesh.parent = dreamRoot;
        }
        const bounds = imported.meshes.filter(m => m.getBoundingInfo && m.getTotalVertices && m.getTotalVertices() > 0);
        if (bounds.length) {
          let min = new B.Vector3(Infinity,Infinity,Infinity), max = new B.Vector3(-Infinity,-Infinity,-Infinity);
          for (const mesh of bounds) {
            mesh.computeWorldMatrix(true);
            const box = mesh.getBoundingInfo().boundingBox;
            min = B.Vector3.Minimize(min, box.minimumWorld);
            max = B.Vector3.Maximize(max, box.maximumWorld);
          }
          const height = Math.max(.001, max.y - min.y);
          dreamRoot.scaling.setAll(1.8 / height);
          dreamRoot.position.y = -min.y * (1.8 / height);
        }
        for (const option of options) option.hidden = true;
        status.textContent = 'Dream Character development preview';
      }
    } catch (error) {
      console.warn('Dream Character model unavailable; original preview retained:', error.message);
      if (dreamRoot) dreamRoot.dispose();
      dreamRoot = null;
    }

    if (!dreamRoot) for (const [name, colors] of Object.entries(DUELVORA_FIGHTER_COLORS)) {
      const root = new B.TransformNode(name, scene);
      root.position.y = 0.97;
      const rig = createArenaFighter(scene, root, ...colors);
      rig.weapon.setEnabled(false);
      rig.arms.forEach((arm, index) => {
        const side = index === 0 ? -1 : 1;
        arm.rotation.set(index === 0 ? 0.02 : -0.08, 0, side * 0.15);
        rig.elbows[index].rotation.x = index === 0 ? -0.18 : -0.27;
        rig.feet[index].rotation.y = side * 0.09;
        const hand = rig.hands[index];
        hand.parent = rig.elbows[index];
        hand.position.set(0, -0.26, 0);
      });
      fighters.set(name, root);
    }

    if (dreamRoot) {
      fighters.set('Blue', dreamRoot);
      team = 'Blue';
    }

    let frame = 0;
    draw = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        engine.resize();
        frameCharacter();
        stage.setEnabled(dialog.open);
        shadow.setEnabled(dialog.open);
        scene.render();
      });
    };
    new ResizeObserver(draw).observe(canvas);
    engine.onContextRestoredObservable.add(draw);
    showFighter();
    scene.onAfterRenderObservable.addOnce(() => {
      fallback.hidden = true;
      canvas.removeAttribute('aria-hidden');
      canvas.tabIndex = 0;
      status.textContent = '';
    });
  }

  canvas.tabIndex = -1;
  canvas.setAttribute('aria-hidden', 'true');
  initialize().catch(error => {
    console.warn('Interactive arena preview unavailable:', error.message);
    status.textContent = 'Static character preview. 3D rotation is unavailable on this browser.';
  });
})();
