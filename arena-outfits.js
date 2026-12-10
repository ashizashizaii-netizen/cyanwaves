const MODELS = {
  "outfit-ranger-male": "/assets/quaternius-ranger-male-v1.glb",
  "outfit-ranger-female": "/assets/quaternius-ranger-female-v1.glb"
};
const CLIPS = {
  idle: "Idle_Loop", walk: "Walk_Loop", run: "Sprint_Loop",
  crouch: "Crouch_Idle_Loop", crouchWalk: "Crouch_Fwd_Loop",
  takeoff: "Jump_Start", jump: "Jump_Loop", landing: "Jump_Land",
  hit: "Hit_Chest", death: "Death01"
};

export async function equippedArenaOutfit() {
  try {
    const response = await fetch("/api/economy", {cache: "no-store", signal: AbortSignal.timeout(3000)});
    return response.ok ? (await response.json()).equipped?.outfit : null;
  } catch {
    return null;
  }
}

export function createArenaOutfits(B, scene) {
  const bundles = new Map();
  const clamp = value => Math.max(0, Math.min(1, value));

  function turnJoint(joint, child, target) {
    const parent = joint.parent;
    parent.computeWorldMatrix(true);
    child.computeWorldMatrix(true);
    joint.computeWorldMatrix(true);
    const inverse = parent.getWorldMatrix().clone().invert();
    const origin = joint.position;
    const current = B.Vector3.TransformCoordinates(child.getAbsolutePosition(), inverse).subtract(origin);
    const desired = B.Vector3.TransformCoordinates(target, inverse).subtract(origin);
    if (current.lengthSquared() < 1e-8 || desired.lengthSquared() < 1e-8) return;
    current.normalize();
    desired.normalize();
    const dot = B.Vector3.Dot(current, desired);
    if (dot > .99999) return;
    const axis = dot < -.99999
      ? B.Vector3.Cross(current, Math.abs(current.y) < .8 ? B.Axis.Y : B.Axis.X)
      : B.Vector3.Cross(current, desired);
    const delta = B.Quaternion.RotationAxis(axis.normalize(), Math.acos(Math.max(-1, Math.min(1, dot))));
    joint.rotationQuaternion = delta.multiply(joint.rotationQuaternion).normalize();
  }

  async function show(rig, outfit, team) {
    if (!Object.hasOwn(MODELS, outfit)) throw Error("Select a Ranger character in Store/Profile");
    if (rig.ranger) return;
    let load = bundles.get(outfit);
    if (!load) {
      load = B.LoadAssetContainerAsync(MODELS[outfit], scene, {
        pluginOptions: {gltf: {animationStartMode: 0}}
      }).catch(error => {
        bundles.delete(outfit);
        throw error;
      });
      bundles.set(outfit, load);
    }

    let copy, root;
    try {
      const bundle = await load;
      if (scene.isDisposed || rig.owner.isDisposed() || rig.ranger) return;
      const nodes = new Map();
      copy = bundle.instantiateModelsToScene(name => {
        const renamed = rig.owner.name + ":" + name;
        nodes.set(renamed, name);
        return renamed;
      }, false, {doNotInstantiate: true});
      root = new B.TransformNode(rig.owner.name + ":ranger", scene);
      for (const node of copy.rootNodes) node.parent = root;
      const imported = new Map(root.getDescendants().map(node => [nodes.get(node.name), node]));
      const groups = Object.fromEntries(Object.entries(CLIPS).map(([mode, clip]) =>
        [mode, copy.animationGroups.find(group => nodes.get(group.name) === clip)]
      ));
      const arms = ["l","r"].map(side =>
        ["upperarm","lowerarm","hand"].map(name => imported.get(name+"_"+side))
      );
      if (Object.values(groups).some(group => !group) || arms.flat().some(node => !node?.rotationQuaternion)) {
        throw Error("Ranger combat joints or animations missing");
      }

      let floor = Infinity, top = -Infinity;
      for (const mesh of root.getChildMeshes()) {
        mesh.isPickable = false;
        mesh.metadata = {...mesh.metadata, arenaCosmetic: true};
        if (!mesh.getTotalVertices()) continue;
        mesh.computeWorldMatrix(true);
        const box = mesh.getBoundingInfo().boundingBox;
        floor = Math.min(floor,box.minimumWorld.y);
        top = Math.max(top,box.maximumWorld.y);
      }
      const scale = 1.9/(top-floor);
      if (!Number.isFinite(scale) || scale <= 0) throw Error("Ranger bounds invalid");
      root.scaling.setAll(scale);
      root.position.y = -1-floor*scale;
      root.parent = rig.owner;

      const marker = B.MeshBuilder.CreatePlane(root.name+":team", {width:.25,height:.055},scene);
      marker.parent = root;
      marker.position.y = top + .13/scale;
      marker.billboardMode = B.Mesh.BILLBOARDMODE_ALL;
      marker.isPickable = false;
      marker.metadata = {arenaCosmetic:true};
      const markerMaterial = new B.StandardMaterial(marker.name,scene);
      markerMaterial.disableLighting = true;
      markerMaterial.emissiveColor = B.Color3.FromHexString(team === "Red" ? "#ff565e" : "#56baff");
      marker.material = markerMaterial;

      let active;
      function update(motion) {
        let mode = rig.animState in groups ? rig.animState : "idle";
        let phase = (rig.animTime || 0) / 1.6 % 1;
        if (rig.death) {
          mode = "death";
          phase = clamp(rig.death.time / 1.4);
        } else if (mode === "takeoff" || mode === "jump" || mode === "landing") {
          const seconds = {takeoff:.13,jump:.64,landing:.2}[mode];
          phase = clamp((motion?.time || 0)/seconds);
        } else if (rig.hitTime < .27) {
          mode = "hit";
          phase = clamp(rig.hitTime/.27);
        } else if (mode === "walk" || mode === "run" || mode === "crouchWalk") {
          phase = (rig.phase || 0)%1;
          if (rig.dirZ < -.25) phase = 1-phase;
        }
        const group = groups[mode];
        if (active !== group) {
          active?.stop();
          active = group;
          group.start(true);
          group.pause();
        }
        group.goToFrame(group.from+(group.to-group.from)*phase);
        marker.setEnabled(mode !== "death");
        if (mode === "death") return;
        // Retarget the existing weapon-specific reach to the Ranger's bone lengths.
        // The same procedural grips drive aim, recoil and both sides of each reload.
        for (const [index, [upper, lower, hand]] of arms.entries()) {
          const wrist = rig.hands[index];
          wrist.computeWorldMatrix(true);
          rig.elbows[index].computeWorldMatrix(true);
          const desired = wrist.getAbsolutePosition();
          const pole = rig.elbows[index].getAbsolutePosition();
          upper.computeWorldMatrix(true);
          lower.computeWorldMatrix(true);
          hand.computeWorldMatrix(true);
          const shoulder = upper.getAbsolutePosition();
          const a = B.Vector3.Distance(shoulder, lower.getAbsolutePosition());
          const b = B.Vector3.Distance(lower.getAbsolutePosition(), hand.getAbsolutePosition());
          const offset = desired.subtract(shoulder);
          if (offset.lengthSquared() < 1e-8) continue;
          const axis = offset.normalizeToNew();
          const reach = Math.max(Math.abs(a-b)+.001, Math.min(a+b-.001, offset.length()));
          const along = (a*a-b*b+reach*reach)/(2*reach);
          const bend = pole.subtract(shoulder);
          bend.subtractInPlace(axis.scale(B.Vector3.Dot(axis,bend)));
          if (bend.lengthSquared() < 1e-8) bend.copyFrom(B.Vector3.Cross(axis, B.Axis.X));
          const elbow = shoulder.add(axis.scale(along)).add(bend.normalize().scale(Math.sqrt(Math.max(0,a*a-along*along))));
          turnJoint(upper, lower, elbow);
          turnJoint(lower, hand, desired);
        }
      }
      update();
      for (const mesh of rig.owner.getChildMeshes()) {
        if (!mesh.metadata?.shotBody) continue;
        mesh.metadata.arenaInvisibleHitbox = true;
        mesh.visibility = 0;
      }
      rig.ranger = {update};
    } catch (error) {
      copy?.dispose();
      root?.dispose(false,true);
      console.warn("[Duelvora] Ranger cosmetic unavailable", error);
      throw error;
    }
  }
  return {show};
}

