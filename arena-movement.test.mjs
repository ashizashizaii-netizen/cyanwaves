import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {MODELS, CLIPS, createRangerMovement} from "./arena-movement.js";

function glb(path) {
  const bytes = readFileSync(new URL("."+path, import.meta.url));
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  return JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
}

for (const [id,path] of Object.entries(MODELS)) {
  test(id+" preserves Store rig and appearance", () => {
    const model=glb(path), original=glb(path.replace("duelvora-","quaternius-ranger-").replace("v2","v1"));
    assert.equal(original.animations.length,43);
    assert.equal(model.skins[0].joints.length,65);
    assert.deepEqual(model.nodes,original.nodes);
    assert.deepEqual(model.materials,original.materials);
    assert.deepEqual(model.skins[0].joints,original.skins[0].joints);
    assert.deepEqual(model.animations.map(a=>a.name).sort(),Object.values(CLIPS).sort());
    for (const image of model.images) assert.ok(model.bufferViews[image.bufferView].byteLength>0);
  });
}

test("distance clock, reversal, speed thresholds and event priority",()=>{
  const rig={animTime:0,phase:0,hitTime:1,dirZ:1,animState:"walk",gaitSpeed:1};
  const imported=new Map();
  for(const side of ["l","r"]) for(const part of ["thigh","calf","foot"])
    imported.set(part+"_"+side,{rotationQuaternion:{}});
  let frame,active=0;
  const groups=Object.fromEntries(Object.keys(CLIPS).map(key=>[key,{
    from:0,to:60,targetedAnimations:[{target:{},animation:{framePerSecond:30}}],
    start(){active++},pause(){},stop(){active--},goToFrame(f){frame=f}
  }]));
  const update=createRangerMovement({},rig,groups,imported);
  const sample=(state,expected,time=0)=>{
    rig.animState=state;rig.animTime+=.05;
    assert.equal(update({time}),expected);
    assert.equal(active,1);assert.ok(frame>=0 && frame<=60);
  };
  sample("walk","walk");rig.phase=.25;sample("walk","walk");assert.equal(frame,15);
  rig.dirZ=-1;rig.phase=.375;sample("walk","walk");assert.equal(frame,7.5);
  for(const [speed,mode] of [[2,"jog"],[1.4,"jog"],[2.9,"run"],[2.45,"run"],[1,"walk"]]){
    rig.gaitSpeed=speed;sample("run",mode);
  }
  for(const state of ["idle","crouch","crouchWalk","takeoff","jump","landing"]) sample(state,state,.1);
  rig.hitTime=.12;sample("idle","hit");rig.death={time:2};sample("idle","death");assert.equal(frame,60);
});
