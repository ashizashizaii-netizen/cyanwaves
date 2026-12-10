(()=>{"use strict";
const dialog=document.getElementById("emote-dialog");if(!dialog)return;
const canvas=document.getElementById("emote-canvas"),title=document.getElementById("emote-title"),message=document.getElementById("emote-message"),replay=document.getElementById("emote-replay"),action=document.getElementById("emote-action");
const clipNames={dance:["Dance_Loop"],talk:["Idle_Talking_Loop"],victory:["Victory","Cheer","Celebrate"],wave:["Wave","Waving"],magic:["Magic"],hiphop:["Dance_Loop"],roll:["Roll"]};
let engine=null,scene=null,activeGroup=null,observer=null,version=0,loading=null,loop=true;
function script(src){return new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=src;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error("Preview assets could not load"));};document.head.append(s);});}
function libraries(){if(!loading)loading=(async()=>{if(!window.BABYLON)await script("https://cdn.babylonjs.com/babylon.js");if(!BABYLON.SceneLoader.IsPluginForExtensionAvailable(".glb"))await script("https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js");})().catch(e=>{loading=null;throw e;});return loading;}
function dispose(){activeGroup=null;observer?.disconnect();observer=null;if(engine){engine.stopRenderLoop();scene?.dispose();engine.dispose();}engine=null;scene=null;}
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,"");
function findClip(groups,mode){const names=clipNames[mode]||[mode];for(const name of names){const n=norm(name);const exact=groups.find(g=>norm(g.name)===n);if(exact)return exact;const partial=groups.find(g=>norm(g.name).startsWith(n));if(partial)return partial;}return null;}
async function open(item,label,disabled,handler,outfit){
const characterName=outfit?.model?outfit.name:"Dream Character";
const current=++version;dispose();title.textContent=item.name;message.textContent="Loading character…";action.textContent=label;action.disabled=disabled;action.onclick=()=>{dialog.close();handler();};replay.disabled=true;if(!dialog.open)dialog.showModal();
try{await libraries();if(current!==version||!dialog.open)return;const B=window.BABYLON;
engine=new B.Engine(canvas,true,{preserveDrawingBuffer:false,stencil:false},true);engine.maxFPS=30;engine.setHardwareScalingLevel(1/Math.min(window.devicePixelRatio||1,1.35));
const localScene=scene=new B.Scene(engine);scene.clearColor=new B.Color4(0,0,0,0);
const camera=new B.ArcRotateCamera("previewCamera",Math.PI/2,Math.PI/2.25,3.35,new B.Vector3(0,.94,0),scene);camera.lowerBetaLimit=.65;camera.upperBetaLimit=1.6;camera.attachControl(canvas,true);
const ambient=new B.HemisphericLight("ambient",new B.Vector3(0,1,.75),scene);ambient.intensity=.82;
const key=new B.DirectionalLight("key",new B.Vector3(.65,-.77,-.75),scene);key.intensity=2.45;
const rim=new B.DirectionalLight("rim",new B.Vector3(-.5,-.48,.78),scene);rim.intensity=1.8;
const loaded=await B.ImportMeshAsync(outfit?.model||"/assets/Dream_Character.glb?v=royal-coat-1",localScene,{pluginOptions:{gltf:{animationStartMode:0}}});
if(current!==version||!dialog.open)return;
for(const g of loaded.animationGroups)g.stop();
const meshes=loaded.meshes.filter(m=>m.getTotalVertices()>0);if(!meshes.length)throw Error("Preview model has no geometry");
let min=new B.Vector3(Infinity,Infinity,Infinity),max=new B.Vector3(-Infinity,-Infinity,-Infinity);
for(const m of meshes){m.computeWorldMatrix(true);const box=m.getBoundingInfo().boundingBox;min=B.Vector3.Minimize(min,box.minimumWorld);max=B.Vector3.Maximize(max,box.maximumWorld);}
const size=max.subtract(min);if(!Number.isFinite(size.y)||size.y<=0)throw Error("Invalid model bounds");
camera.setTarget(min.add(max).scale(.5));camera.lowerRadiusLimit=size.y*.9;camera.upperRadiusLimit=size.y*5;camera.radius=size.y*2.1;
const requested=findClip(loaded.animationGroups,item.preview);activeGroup=requested||loaded.animationGroups.find(g=>g.name==="Idle_Loop");if(!activeGroup)throw Error("Idle animation missing");
loop=requested?(/loop/i.test(activeGroup.name)||["dance","talk","hiphop"].includes(item.preview)):true;
activeGroup.start(loop);message.textContent=requested?characterName+" · "+activeGroup.name:characterName+" · requested emote not available; Idle shown";
replay.disabled=!requested;engine.resize();if(typeof ResizeObserver==="function"){observer=new ResizeObserver(()=>engine?.resize());observer.observe(canvas);}engine.runRenderLoop(()=>{if(dialog.open&&scene===localScene)localScene.render();});
}catch(e){if(current!==version)return;dispose();console.warn("Dream Character preview:",e);message.textContent="3D preview unavailable on this device or connection. Close and try again.";}
}
document.getElementById("emote-close").addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>{if(dialog.open)return;version++;dispose();action.onclick=null;});replay.addEventListener("click",()=>{if(activeGroup){activeGroup.stop();activeGroup.start(loop);}});window.dreamEmotePreview={open};
})();