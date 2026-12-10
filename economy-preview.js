(()=>{"use strict";
const dialog=document.getElementById("emote-dialog");
if(!dialog)return;
const canvas=document.getElementById("emote-canvas"),title=document.getElementById("emote-title"),message=document.getElementById("emote-message"),replay=document.getElementById("emote-replay"),action=document.getElementById("emote-action");
const clips={dance:"Dance_Loop",talk:"Idle_Talking_Loop"};
let packPromise=null,activeGroup=null;
function pack(){if(!packPromise)packPromise=(async()=>{if(!window.fflate)await script("https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js");if(!BABYLON.SceneLoader.IsPluginForExtensionAvailable(".glb"))await script("https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js");const res=await fetch("/Universal%20Animation%20Library%5BStandard%5D.zip");if(!res.ok)throw Error("Animation pack unavailable");const data=new Uint8Array(await res.arrayBuffer());const files=window.fflate.unzipSync(data,{filter:f=>/(^|\/)UAL1_Standard\.glb$/i.test(f.name)});const model=Object.values(files)[0];if(!model)throw Error("Standard GLB not found in pack");return model;})().catch(e=>{packPromise=null;throw e;});return packPromise;}
let engine=null,scene=null,rig=null,root=null,loading=null,version=0,start=0,mode="victory",observer=null;
function script(src){return new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=src;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error("Preview assets could not load"));};document.head.append(s);});}
function libraries(){if(!loading)loading=(async()=>{if(!window.BABYLON)await script("https://cdn.babylonjs.com/babylon.js");if(typeof createArenaFighter!=="function")await script("/arena-fighter.js?v=duelvora-polish-1");})().catch(e=>{loading=null;throw e;});return loading;}
function dispose(){activeGroup=null;if(observer){observer.disconnect();observer=null;}if(engine){engine.stopRenderLoop();scene?.dispose();engine.dispose();}engine=null;scene=null;rig=null;root=null;}
function animate(t){
 const B=window.BABYLON,p=(t%4)/4,blend=Math.min(1,p*8,(1-p)*8),s=Math.sin(t*5.5),c=Math.cos(t*5.5);
 root.position.y=.93;root.rotation.y=0;rig.body.rotation.set(0,0,0);rig.head.rotation.set(0,0,0);
 for(let i=0;i<2;i++){const side=i===0?-1:1;rig.arms[i].rotation.set(0,0,side*.12);rig.elbows[i].rotation.set(-.12,0,0);rig.legs[i].rotation.set(0,0,side*.04);rig.knees[i].rotation.set(0,0,0);rig.feet[i].rotation.set(0,0,0);}
 if(mode==="victory"){for(let i=0;i<2;i++){const side=i===0?-1:1;rig.arms[i].rotation.z=side*(.12+2.35*blend);rig.elbows[i].rotation.x=-.42*blend;}rig.head.rotation.x=-.10*blend;root.position.y+=.025*Math.abs(s)*blend;}
 else if(mode==="wave"){rig.arms[1].rotation.z=.12+2.05*blend;rig.elbows[1].rotation.z=.55*blend+.28*s*blend;rig.head.rotation.z=-.08*blend;}
 else if(mode==="talk"){rig.head.rotation.y=.12*Math.sin(t*1.4);rig.head.rotation.x=.05*Math.sin(t*2.2);rig.arms[1].rotation.z=.12+.18*(.5+.5*Math.sin(t*2.1));rig.elbows[1].rotation.x=-.24-.18*(.5+.5*Math.sin(t*2.1));rig.body.rotation.y=.04*Math.sin(t*1.1);}
 else if(mode==="dance"){root.rotation.y=.28*s*blend;rig.body.rotation.z=.12*s*blend;rig.arms[0].rotation.z=-.12-(.85+.5*s)*blend;rig.arms[1].rotation.z=.12+(.85-.5*s)*blend;rig.arms[0].rotation.x=.45*c*blend;rig.arms[1].rotation.x=-.45*c*blend;rig.elbows[0].rotation.x=rig.elbows[1].rotation.x=-.7*blend;for(let i=0;i<2;i++){rig.legs[i].rotation.x=(i===0?1:-1)*.22*s*blend;rig.knees[i].rotation.x=.20*Math.max(0,(i===0?s:-s))*blend;}root.position.y+=.035*Math.abs(s)*blend;}
 // Wrists are siblings of shoulders in the Duelvora model: follow elbow transforms.
 root.computeWorldMatrix(true);rig.body.computeWorldMatrix(true);
 for(let i=0;i<2;i++){const e=rig.elbows[i],h=rig.hands[i];rig.arms[i].computeWorldMatrix(true);e.computeWorldMatrix(true);const point=B.Vector3.TransformCoordinates(new B.Vector3(0,-.26,0),e.getWorldMatrix());h.position.copyFrom(B.Vector3.TransformCoordinates(point,rig.body.getWorldMatrix().clone().invert()));h.rotation.set(rig.arms[i].rotation.x+e.rotation.x,0,rig.arms[i].rotation.z+e.rotation.z);}
}
async function open(item,label,disabled,handler){
 const current=++version;dispose();mode=item.preview;title.textContent=item.name;message.textContent="Loading 3D character…";action.textContent=label;action.disabled=disabled;action.onclick=()=>{dialog.close();handler();};replay.disabled=true;if(!dialog.open)dialog.showModal();
 try{await libraries();if(current!==version||!dialog.open)return;const B=window.BABYLON;
 engine=new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:false},true);engine.setHardwareScalingLevel(Math.max(1,window.devicePixelRatio||1));
 scene=new B.Scene(engine);scene.clearColor=new B.Color4(0,0,0,0);
 const camera=new B.ArcRotateCamera("previewCamera",Math.PI/2,Math.PI/2.25,3.35,new B.Vector3(0,.94,0),scene);camera.lowerRadiusLimit=2.6;camera.upperRadiusLimit=4.5;camera.lowerBetaLimit=.65;camera.upperBetaLimit=1.6;camera.attachControl(canvas,true);
 const ambient=new B.HemisphericLight("ambient",new B.Vector3(.4,1,.2),scene);ambient.intensity=.9;const key=new B.DirectionalLight("key",new B.Vector3(-.4,-1,-.6),scene);key.intensity=.65;
 if(false && clips[mode]){
 const bytes=await pack();if(current!==version||!dialog.open)return;
 const localScene=scene;const modelUrl=URL.createObjectURL(new Blob([bytes],{type:"model/gltf-binary"}));
 let loaded;try{loaded=await B.SceneLoader.ImportMeshAsync("", "",modelUrl,localScene,undefined,".glb");}finally{URL.revokeObjectURL(modelUrl);}
 if(current!==version||!dialog.open)return;
 for(const g of loaded.animationGroups)g.stop();
 activeGroup=loaded.animationGroups.find(g=>g.name===clips[mode]);
 if(!activeGroup)throw Error("Animation clip not found");
 const meshes=loaded.meshes.filter(m=>m.getTotalVertices()>0);
 if(!meshes.length)throw Error("Preview model has no geometry");
 let min=new B.Vector3(Infinity,Infinity,Infinity),max=new B.Vector3(-Infinity,-Infinity,-Infinity);
 for(const m of meshes){m.computeWorldMatrix(true);const bb=m.getBoundingInfo().boundingBox;min=B.Vector3.Minimize(min,bb.minimumWorld);max=B.Vector3.Maximize(max,bb.maximumWorld);}
 const size=max.subtract(min);if(!Number.isFinite(size.y)||size.y<=0)throw Error("Invalid model bounds");
 const center=min.add(max).scale(.5);camera.setTarget(center);camera.lowerRadiusLimit=Math.max(size.y*.8,.1);camera.upperRadiusLimit=size.y*5;camera.radius=size.y*2.1;
 activeGroup.start(true);
 start=performance.now();message.textContent="Free preview · Quaternius mannequin";replay.disabled=false;engine.resize();
 if(typeof ResizeObserver==="function"){observer=new ResizeObserver(()=>engine?.resize());observer.observe(canvas);}
 engine.runRenderLoop(()=>{if(dialog.open)scene.render();});return;
 }
 root=new B.TransformNode("previewFighter",scene);rig=createArenaFighter(scene,root,"#195fc9","#204183");rig.weapon.setEnabled(false);
 const floor=B.MeshBuilder.CreateCylinder("stand",{diameter:1.35,height:.06,tessellation:40},scene);floor.position.y=-.04;const m=new B.StandardMaterial("standMat",scene);m.diffuseColor=B.Color3.FromHexString("#302c4b");floor.material=m;
 start=performance.now();message.textContent="Duelvora character · approximate motion (not retargeted)";replay.disabled=false;engine.resize();
 if(typeof ResizeObserver==="function"){observer=new ResizeObserver(()=>engine?.resize());observer.observe(canvas);}
 engine.runRenderLoop(()=>{if(!dialog.open)return;animate((performance.now()-start)/1000);scene.render();});
 }catch(e){if(current!==version)return;dispose();message.textContent="3D preview unavailable on this device or connection. Close and try again.";}
}
document.getElementById("emote-close").addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>{if(dialog.open)return;version++;dispose();action.onclick=null;});replay.addEventListener("click",()=>{start=performance.now();if(activeGroup){activeGroup.stop();activeGroup.start(mode!=="roll");}});window.dreamEmotePreview={open};
})();