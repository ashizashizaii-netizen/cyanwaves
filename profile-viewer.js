(() => {
  const viewer = document.getElementById('fighterViewer');
  const canvas = document.getElementById('fighterCanvas');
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
      loadScript('/arena-fighter.js')
    ]);
    const B = window.BABYLON;
    const engine = new B.Engine(canvas, true);
    engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
    const scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0, 0, 0, 0);
    const camera = new B.FreeCamera('previewCamera', new B.Vector3(0, 1.22, 4.6), scene);
    camera.setTarget(new B.Vector3(0, 0.99, 0));
    camera.fov = 0.57;
    const fill = new B.HemisphericLight('fill', new B.Vector3(0, 1, 1), scene);
    fill.intensity = 0.9;
    const key = new B.DirectionalLight('key', new B.Vector3(0.6, -1, -1), scene);
    key.intensity = 1.25;

    const stage = B.MeshBuilder.CreateCylinder('stage', { height: 0.07, diameter: 1.7, tessellation: 48 }, scene);
    stage.position.y = -0.035;
    const stageMaterial = new B.StandardMaterial('stageMaterial', scene);
    stageMaterial.diffuseColor = B.Color3.FromHexString('#553473');
    stage.material = stageMaterial;

    for (const [name, primary, accent] of [
      ['Blue', '#2563EB', '#1E40AF'],
      ['Red', '#D6001C', '#8B000E']
    ]) {
      const root = new B.TransformNode(name, scene);
      root.position.y = 1;
      const rig = createArenaFighter(scene, root, primary, accent, name === 'Blue');
      rig.weapon.setEnabled(false);
      rig.arms.forEach((arm, index) => {
        const side = index === 0 ? -1 : 1;
        arm.rotation.z = side * 0.12;
        rig.elbows[index].rotation.x = -0.13;
        const hand = rig.hands[index];
        hand.parent = rig.elbows[index];
        hand.position.set(0, -0.26, 0);
      });
      fighters.set(name, root);
    }

    let frame = 0;
    draw = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        engine.resize();
        scene.render();
      });
    };
    new ResizeObserver(draw).observe(canvas);
    engine.onContextRestoredObservable.add(draw);
    showFighter();
    status.hidden = true;
  }

  initialize().catch(() => {
    status.textContent = '3D character preview is unavailable.';
  });
})();
