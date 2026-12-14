const PHONE_IDS = ["A", "I", "U", "E", "O", "Closed", "FV"];
const LETTERS = [
  ["A","അആാഅa"], ["I","ഇഈിീiy"], ["U","ഉഊുൂuw"],
  ["E","എഏെേൈe"], ["O","ഒഓൊോൌo"], ["Closed","മപബഭmpb"], ["FV","ഫfv"],
];
const phonemeByLetter = new Map(LETTERS.flatMap(([id, letters]) =>
  Array.from(letters, letter => [letter, id])));
const SEGMENTER = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("ml", { granularity: "grapheme" }) : null;

export function speechPlan(text) {
  const units = SEGMENTER ? Array.from(SEGMENTER.segment(text), item => [item.segment, item.index])
    : Array.from(text, (letter, index) => [letter, index]);
  return units.map(([letters, index]) => {
    const [first, ...rest] = Array.from(letters.toLowerCase());
    const phone = rest.map(letter => phonemeByLetter.get(letter)).find(Boolean)
      || phonemeByLetter.get(first) || (/\p{L}/u.test(first) ? "A" : "Closed");
    return { index, phone: letters.endsWith("്") ? "Closed" : phone, pause: !/\p{L}/u.test(first) };
  });
}

let babylon;
function loadScripts() {
  const script = url => new Promise((resolve, reject) => {
    const element = document.createElement("script");
    element.src = url;
    element.onload = resolve;
    element.onerror = () => { element.remove(); reject(new Error("3D library unavailable")); };
    document.head.append(element);
  });
  babylon ||= script("https://cdn.babylonjs.com/babylon.js")
    .then(() => script("https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js"))
    .then(() => window.BABYLON)
    .catch(error => { babylon = null; throw error; });
  return babylon;
}

export function createMiyuAvatar(frame) {
  const canvas = frame.querySelector("canvas");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let active = false, engine, pending, scene, speech;
  function start() {
    active = true;
    clearTimeout(frame.releaseAvatar);
    if (engine && scene) { engine.resize(); engine.runRenderLoop(render); return; }
    pending ||= setup().catch(error => {
      frame.classList.remove("has-3d");
      engine?.dispose();
      engine = scene = null;
      console.warn("Miyu 3D unavailable", error);
    }).finally(() => { pending = null; });
  }
  function render() { if (active && scene) scene.render(); }
  function stop() {
    active = false;
    speech = null;
    engine?.stopRenderLoop(render);
    frame.releaseAvatar = setTimeout(() => {
      if (active) return;
      frame.classList.remove("has-3d");
      engine?.dispose();
      engine = scene = null;
    }, 45000);
  }
  function begin(text, now = performance.now()) {
    speech = { units: speechPlan(text), started: now, cursor: 0, marked: now, interval: 83, boundary: 0 };
    return speech;
  }
  function mark(run, charIndex, now = performance.now()) {
    if (!run || speech !== run || !Number.isFinite(charIndex)) return;
    const i = run.units.findIndex(unit => unit.index >= charIndex);
    if (i < 0) return;
    if (i > run.cursor && run.boundary++) {
      const observed = (now - run.marked) / (i - run.cursor);
      run.interval = Math.max(45, Math.min(155, (run.interval + observed) * .5));
    }
    run.cursor = i;
    run.marked = now;
  }
  function end(run) { if (run === speech) speech = null; }
  async function setup() {
    const B = await loadScripts();
    if (!active) return;
    engine = new B.Engine(canvas, true, { preserveDrawingBuffer:false, stencil:false });
    const maxDpr = matchMedia("(pointer: coarse)").matches ? 1.35 : 1.8;
    engine.setHardwareScalingLevel(1 / Math.min(maxDpr, window.devicePixelRatio || 1));
    const world = new B.Scene(engine);
    world.clearColor = new B.Color4(0,0,0,0);
    const camera = new B.FreeCamera("Portrait",new B.Vector3(.07,1.44,6),world);
    camera.setTarget(new B.Vector3(.025,1.19,0));
    camera.mode = B.Camera.ORTHOGRAPHIC_CAMERA;
    function fitCamera() {
      const aspect=engine.getRenderWidth()/Math.max(1,engine.getRenderHeight());
      const halfHeight=Math.max(1.27,1.21/Math.max(.1,aspect));
      camera.orthoTop=halfHeight;
      camera.orthoBottom=-halfHeight;
      camera.orthoLeft=-halfHeight*aspect;
      camera.orthoRight=halfHeight*aspect;
    }
    const fill = new B.HemisphericLight("Ambient",new B.Vector3(0,1,.6),world);
    fill.intensity = 1.02;
    fill.groundColor = new B.Color3(.44,.36,.56);
    const key = new B.DirectionalLight("Soft key",new B.Vector3(.46,-.54,-.71),world);
    key.intensity = .87;
    key.diffuse = new B.Color3(1,.86,.90);
    const rim = new B.DirectionalLight("Rim",new B.Vector3(-.45,-.36,.8),world);
    rim.intensity = 1.1;
    rim.diffuse = new B.Color3(.67,.39,1);
    await B.ImportMeshAsync("/assets/miyu-posed.glb?v=2", world, {pluginExtension:".glb"});
    if (!active || world.isDisposed) { engine?.dispose(); engine = null; return; }
    const targets = new Map();
    for (const mesh of world.meshes) {
      if (mesh.material) mesh.material.backFaceCulling = false;
      const manager = mesh.morphTargetManager;
      for (let i=0; i<(manager?.numTargets || 0); i++) {
        const target = manager.getTarget(i);
        if (!targets.has(target.name)) targets.set(target.name, []);
        targets.get(target.name).push(target);
      }
    }
    if ([...PHONE_IDS, "Blink"].some(id => !targets.has(id))) throw new Error("Incomplete facial rig");
    const nodes = Object.fromEntries(["Breath","Head","Jaw","Hair_L","Hair_R","Gaze_L","Gaze_R"]
      .map(name => [name, world.getTransformNodeByName(name)]));
    if (Object.values(nodes).some(node => !node)) throw new Error("Incomplete portrait rig");
    const neutral = Object.fromEntries(Object.entries(nodes).map(([name,node]) =>
      [name, node.rotationQuaternion?.clone() || B.Quaternion.FromEulerVector(node.rotation)]));
    const rotate = (name, pitch, yaw, roll) => {
      nodes[name].rotationQuaternion = neutral[name].multiply(B.Quaternion.RotationYawPitchRoll(yaw,pitch,roll));
    };
    let blinkAt = performance.now()+1300;
    let px=.1, py=0, targetX=.1, targetY=0, hairA=0, hairB=0, springV=0;
    const pointer = event => {
      const rect=canvas.getBoundingClientRect();
      targetX=(event.clientX-rect.left)/rect.width-.5;
      targetY=(event.clientY-rect.top)/rect.height-.5;
    };
    const center = () => { targetX=.1; targetY=0; };
    canvas.addEventListener("pointermove",pointer);
    canvas.addEventListener("pointerleave",center);
    const resize = new ResizeObserver(() => { engine?.resize(); if(engine) fitCamera(); });
    resize.observe(frame);
    scene = world;
    world.onDisposeObservable.addOnce(() => {
      resize.disconnect();
      canvas.removeEventListener("pointermove",pointer);
      canvas.removeEventListener("pointerleave",center);
    });
    world.onBeforeRenderObservable.add(() => {
      const now=performance.now(), t=now/1000;
      const dt=Math.min(.037,engine.getDeltaTime()/1000);
      const blend=1-Math.exp(-dt*21);
      let phone="Closed", lipAmount=0;
      if (speech) {
        const elapsed=(now-speech.marked)/speech.interval;
        const unit=speech.units[speech.cursor+Math.floor(elapsed)];
        if (unit && !unit.pause) {
          phone=unit.phone;
          lipAmount=.84+.14*Math.sin(Math.PI*(elapsed%1));
        }
      }
      for(const id of PHONE_IDS) {
        for(const target of targets.get(id)) target.influence+=((id===phone ? lipAmount : 0)-target.influence)*blend;
      }
      const age=now-blinkAt;
      const blink=age>=0 && age<=165 ? Math.sin(Math.PI*age/165)**.72 : 0;
      for(const target of targets.get("Blink")) target.influence=blink;
      if(age>165) blinkAt=now+2550+900*(1+Math.sin(t*.77));
      if(reduced.matches) return;
      px+=(targetX-px)*dt*5;
      py+=(targetY-py)*dt*5;
      const yaw=px*.071 + .017*Math.sin(t*.72);
      const pitch=py*.05 + .014*Math.sin(t*1.31) + (speech ? .007*Math.sin(t*3.1) : 0);
      rotate("Head",pitch,yaw,.016*Math.cos(t*.58));
      rotate("Jaw",phone==="Closed" ? 0 : -.045*lipAmount,0,0);
      for(const name of ["Gaze_L","Gaze_R"]) {
        nodes[name].scaling.y=1-blink*.84;
        rotate(name,py*.09,px*.14,0);
      }
      nodes.Breath.scaling.y=1+.007*Math.sin(t*1.62);
      springV+=((yaw-hairA)*26-springV*8)*dt;
      hairA+=springV*dt;
      hairB+=(hairA-hairB)*dt*4;
      rotate("Hair_L",.016*Math.sin(t*1.6),hairB-yaw,(hairB-yaw)*.52);
      rotate("Hair_R",.018*Math.sin(t*1.6+.7),hairA-yaw,(hairA-yaw)*.68);
    });
    engine.resize();
    fitCamera();
    engine.runRenderLoop(render);
    world.onAfterRenderObservable.addOnce(() => frame.classList.add("has-3d"));
  }
  return { start, stop, begin, mark, end };
}
