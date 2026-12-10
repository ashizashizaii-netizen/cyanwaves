(() => {
  const assets = {
    "outfit-ranger-male": ["Ranger · Male", "/assets/quaternius-ranger-male-v1.glb"],
    "outfit-ranger-female": ["Ranger · Female", "/assets/quaternius-ranger-female-v1.glb"]
  };
  const clips = {
    idle: "Sword_Idle",
    walk: "Walk_Loop",
    run: "Sprint_Loop",
    attack: "Sword_Attack",
    pickup: "Fixing_Kneeling",
    eat: "Interact",
    hit: "Hit_Chest",
    death: "Death01",
    victory: "Dance_Loop"
  };
  const looped = new Set(["idle", "walk", "run", "victory"]);
  const clamp = value => Math.max(0, Math.min(1, value));

  async function equippedRanger() {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch("/api/economy", {
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) {
          const error = new Error("Store equipment API returned HTTP " + response.status);
          if (response.status === 401 || response.status === 403) throw error;
          lastError = error;
          continue;
        }
        const data = await response.json();
        const id = data?.equipped?.outfit;
        if (!id) throw new Error("No character equipped in Store/Profile");
        if (!Object.hasOwn(assets, id)) throw new Error("Unsupported equipped character ID: " + String(id));
        return assets[id];
      } catch (error) {
        lastError = error;
        if (/HTTP (401|403)|No character equipped|Unsupported equipped/.test(String(error.message))) break;
      }
    }
    throw lastError || new Error("Could not read equipped character");
  }

  async function load(B, scene, player, height) {
    const outfit = await equippedRanger();
    if (!outfit) return null;
    const [name, path] = outfit;
    const container = await B.LoadAssetContainerAsync(path, scene, {
      pluginOptions: { gltf: { animationStartMode: 0 } }
    });
    let root;
    try {
      const groups = Object.fromEntries(Object.entries(clips).map(([mode, clip]) =>
        [mode, container.animationGroups.find(group => group.name === clip)]
      ));
      if (!groups.idle) throw Error("Ranger idle animation missing");
      for (const mode of Object.keys(groups)) if (!groups[mode]) { console.warn("Missing optional Ranger clip", clips[mode]); groups[mode] = groups.idle; }

      const hand = container.transformNodes.find(node => node.name === "hand_r");
      const fingers = ["index_01_r", "pinky_01_r"].map(joint =>
        container.transformNodes.find(node => node.name === joint)
      );
      if (!hand || fingers.some(node => !node)) console.warn("Ranger grip joints missing; using fallback sword position");

      const meshes = container.meshes.filter(mesh => mesh.getTotalVertices?.() > 0);
      if (!meshes.length) throw Error("Missing Ranger geometry");
      container.addAllToScene();
      root = new B.TransformNode("forest-ranger", scene);
      const nodes = new Set([...container.meshes, ...container.transformNodes]);
      for (const node of nodes) if (!nodes.has(node.parent)) node.parent = root;

      let min = new B.Vector3(Infinity, Infinity, Infinity);
      let max = new B.Vector3(-Infinity, -Infinity, -Infinity);
      for (const mesh of meshes) {
        mesh.isPickable = false;
        mesh.computeWorldMatrix(true);
        const box = mesh.getBoundingInfo().boundingBox;
        min = B.Vector3.Minimize(min, box.minimumWorld);
        max = B.Vector3.Maximize(max, box.maximumWorld);
      }
      const scale = height / (max.y - min.y);
      if (!Number.isFinite(scale) || scale <= 0) throw Error("Invalid Ranger bounds");
      root.scaling.setAll(scale);
      root.position.set(-(min.x + max.x) * .5 * scale, -min.y * scale, 0);
      root.parent = player;

      for (const [mode, group] of Object.entries(groups)) {
        if (!looped.has(mode)) continue;
        for (const { animation } of group.targetedAnimations) {
          animation.enableBlending = true;
          animation.blendingSpeed = .16;
        }
      }

      let active;
      let mode;
      let guardRotation;
      const guard = B.Quaternion.FromEulerAngles(-.2, 0, .15);

      function update(state, sword) {
        const { now, dead, won, deathAt, hitAt, pickupUntil, eatAt, attackTime,
          attackDuration, attackStyle, speed, sprinting, gait } = state;
        let next = "idle";
        let progress = 0;
        if (dead) {
          next = won ? "victory" : "death";
          progress = (now - deathAt) / 2400;
        } else {
          const attack = (now - attackTime) / attackDuration;
          if (attack >= 0 && attack < 1) {
            next = "attack";
            const impact = [.55, .58, .66][attackStyle];
            progress = attack <= impact
              ? attack * .52 / impact
              : .52 + (attack - impact) * .48 / (1 - impact);
            if (attackStyle === 1) progress = 1 - progress;
          } else if (pickupUntil > now) {
            next = "pickup";
            progress = 1 - (pickupUntil - now) / 1000;
          } else if (now - hitAt < 450) {
            next = "hit";
            progress = (now - hitAt) / 450;
          } else if (now - eatAt < 750) {
            next = "eat";
            progress = (now - eatAt) / 750;
          } else if (speed > .24) {
            next = sprinting ? "run" : "walk";
          }
        }
        if (mode !== next || (looped.has(next) && !active.isPlaying)) {
          active?.stop();
          mode = next;
          active = groups[next];
          active.start(true);
          if (!looped.has(next)) active.pause();
        }
        if (!looped.has(next)) {
          active.goToFrame(active.from + (active.to - active.from) * clamp(progress));
        } else if (next === "walk" || next === "run") {
          active.speedRatio = Math.max(.45, Math.min(2.2, speed / gait[next].speed));
        }

        const armed = !["pickup", "eat", "death", "victory"].includes(next);
        sword.setEnabled(armed);
        if (!armed) return;
        player.computeWorldMatrix(true);
        if (!hand || fingers.some(node => !node)) { sword.position.set(.38, 1.35, .2); sword.rotationQuaternion = guard.clone(); return; }
        hand.computeWorldMatrix(true);
        fingers.forEach(node => node.computeWorldMatrix(true));
        const knuckles = B.Vector3.Center(fingers[0].getAbsolutePosition(), fingers[1].getAbsolutePosition());
        const grip = B.Vector3.Lerp(hand.getAbsolutePosition(), knuckles, .66);
        const inverse = player.getWorldMatrix().clone().invert();
        B.Vector3.TransformCoordinatesToRef(grip, inverse, sword.position);
        const local = player.absoluteRotationQuaternion.conjugate().multiply(hand.absoluteRotationQuaternion);
        if (!guardRotation && next === "idle") guardRotation = local.clone().conjugate();
        sword.rotationQuaternion = guardRotation ? local.multiply(guardRotation).multiply(guard) : guard.clone();
      }
      return { name, root, update };
    } catch (error) {
      container.dispose();
      root?.dispose();
      throw error;
    }
  }

  window.forestRanger = { load };
})();

