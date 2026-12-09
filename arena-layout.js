export const arenaWidth = 36;
export const arenaDepth = 32 * 32 * 1.5 / arenaWidth;
export const fighterRadius = .45;
export const wallThickness = .5;
export const arenaLimitX = arenaWidth / 2 - wallThickness / 2 - fighterRadius;
export const arenaLimitZ = arenaDepth / 2 - wallThickness / 2 - fighterRadius;

export const spawnSlots = {
 Blue: [{x:-3,z:-18.8,yaw:0}, {x:3,z:-18.8,yaw:0}],
 Red: [{x:-3,z:18.8,yaw:Math.PI}, {x:3,z:18.8,yaw:Math.PI}],
};

export const arenaObstacles = [
 ...[[-6,-3],[6,3],[-5,6],[5,-6],[0,0]].map(([x,z])=>({x,z,half:1.3,height:2.2,kind:'cover'})),
 ...[[-12,-12],[12,-12],[-12,12],[12,12]].map(([x,z])=>({x,z,half:.4,height:3,kind:'pillar'})),
 ...[[-15.95,-5],[-15.95,5],[15.95,-5],[15.95,5]].map(([x,z])=>({x,z,half:.6,height:2.45,kind:'cover'})),
 ...Object.entries(spawnSlots).flatMap(([kind,slots])=>slots.map(({x,z})=>({
  x,z:Math.sign(z)*16.9,half:1.35,height:2.5,kind,
 }))),
];

export function arenaPositionClear(x,z){
 return Math.abs(x)<=arenaLimitX&&Math.abs(z)<=arenaLimitZ&&!arenaObstacles.some(box=>
  Math.abs(x-box.x)<box.half+fighterRadius&&Math.abs(z-box.z)<box.half+fighterRadius);
}
