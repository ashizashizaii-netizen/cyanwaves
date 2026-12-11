export const MODELS = {
  "outfit-ranger-male": "/assets/duelvora-male-v2.glb",
  "outfit-ranger-female": "/assets/duelvora-female-v2.glb"
};
export const CLIPS = {
  idle: "Idle_Loop", walk: "Walk_Loop", jog: "Jog_Fwd_Loop", run: "Sprint_Loop",
  crouch: "Crouch_Idle_Loop", crouchWalk: "Crouch_Fwd_Loop",
  takeoff: "Jump_Start", jump: "Jump_Loop", landing: "Jump_Land",
  hit: "Hit_Chest", death: "Death01"
};

const airDuration = {takeoff:.13, jump:.64, landing:.2};
const clamp = value => Math.max(0, Math.min(1, value));

// One independent playback clock and pose buffer per instantiated Ranger.
export function createRangerMovement(B, rig, groups, imported, turnJoint) {
  const legs = ["l", "r"].map(side =>
    ["thigh", "calf", "foot"].map(bone => imported.get(bone + "_" + side))
  );
  const pose = [...new Set(groups.idle.targetedAnimations.map(track => track.target))]
    .filter(node => node.rotationQuaternion)
    .map(node => ({node, position: node.position.clone(), rotation: node.rotationQuaternion.clone()}));
  const seconds = Object.fromEntries(Object.entries(groups).map(([mode, group]) =>
    [mode, (group.to - group.from) / group.targetedAnimations[0].animation.framePerSecond]
  ));
  if (legs.flat().some(node => !node?.rotationQuaternion)) throw Error('Ranger leg joints missing');
  let active;
  let fade = 1;
  let lastTime = 0;
  let gait = 0;
  let lastPhase;
  let previousMode;
  return function sample(motion) {
    let mode = Object.hasOwn(groups, rig.animState) ? rig.animState : "idle";
    const time = rig.death ? rig.death.time : (rig.animTime || 0);
    const dt = Math.min(.1, Math.max(0, time - lastTime));
    lastTime = time;
    const moving = mode === "walk" || mode === "run" || mode === "jog" || mode === "crouchWalk";
    let phase;
    if (rig.death) {
      mode = "death";
      phase = clamp(time / 1.4);
    } else if (Object.hasOwn(airDuration, mode)) {
      phase = clamp((motion?.time || 0) / airDuration[mode]);
    } else if (rig.hitTime < .27) {
      mode = "hit";
      phase = clamp(rig.hitTime / .27);
    } else if (moving) {
      const speed = rig.gaitSpeed;
      if (mode !== "crouchWalk" && Number.isFinite(speed)) {
        const sprintAt = previousMode === "run" ? 2.38 : 2.6;
        const jogAt = previousMode === "jog" ? 1.36 : 1.55;
        mode = speed > sprintAt ? "run" : speed > jogAt ? "jog" : "walk";
      }
      // Keep one continuous distance clock, including reversals and phase wrap.
      const delta = (rig.phase || 0) - (lastPhase ?? (rig.phase || 0));
      const step = delta < -999 ? delta - Math.floor(delta) : Math.max(0, delta);
      gait = (gait + (rig.dirZ < -.25 ? -step : step) + 1) % 1;
      phase = gait;
    } else {
      phase = time / seconds[mode] % 1;
    }
    lastPhase = rig.phase || 0;
    const group = groups[mode];
    if (active !== group) {
      fade = active && previousMode !== "death" ? 0 : 1;
      if (fade === 0) {
        for (const joint of pose) {
          joint.position.copyFrom(joint.node.position);
          joint.rotation.copyFrom(joint.node.rotationQuaternion);
        }
      }
      active?.stop();
      previousMode = mode;
      active = group;
      group.start(true);
      group.pause();
    }
    group.goToFrame(group.from + (group.to - group.from) * phase);
    // Use Duelvora's direction-aware procedural leg targets on lateral steps.
    if (moving && !rig.death && mode !== "hit" && rig.feet && rig.knees) {
      const sideways = clamp((Math.abs(rig.dirX || 0) - .18) / .7);
      if (sideways > 0) {
        legs.forEach(([hip, knee, foot], side) => {
          rig.knees[side].computeWorldMatrix(true);
          rig.feet[side].computeWorldMatrix(true);
          knee.computeWorldMatrix(true);
          const bend = B.Vector3.Lerp(knee.getAbsolutePosition(), rig.knees[side].getAbsolutePosition(), sideways);
          turnJoint(hip, knee, bend);
          foot.computeWorldMatrix(true);
          const step = B.Vector3.Lerp(foot.getAbsolutePosition(), rig.feet[side].getAbsolutePosition(), sideways);
          turnJoint(knee, foot, step);
        });
      }
    }
    if (fade < 1) {
      fade = clamp(fade + dt / (mode === "takeoff" || mode === "hit" ? .06 : .13));
      const smooth = fade * fade * (3 - 2 * fade);
      for (const {node, position, rotation} of pose) {
        B.Vector3.LerpToRef(position, node.position, smooth, node.position);
        B.Quaternion.SlerpToRef(rotation, node.rotationQuaternion, smooth, node.rotationQuaternion);
      }
    }
    return mode;
  };
}
