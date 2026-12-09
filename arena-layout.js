export const arenaWidth = 36;
export const arenaDepth = 32 * 32 * 1.5 / arenaWidth;
export const fighterRadius = .45;
export const wallThickness = .5;
export const arenaLimitX = arenaWidth / 2 - wallThickness / 2 - fighterRadius;
export const arenaLimitZ = arenaDepth / 2 - wallThickness / 2 - fighterRadius;
export const arenaLayoutVersion = 2;

const spawnDepth = 18.8;
const spawnCoverHalf = 1.35;
const spawnClearance = .03;

export const spawnSlots = {
 Blue: [-3,3].map(x=>({x,z:-spawnDepth,yaw:0})),
 Red: [-3,3].map(x=>({x,z:spawnDepth,yaw:Math.PI})),
};

const mirroredCover = (x,z,half,height) => [-1,1].flatMap(side=>[-1,1].map(end=>({
 x:side*x,z:end*z,half,height,kind:'cover',
})));

export const arenaObstacles = [
 {x:0,z:0,half:1.4,height:2.2,kind:'cover'},
 ...mirroredCover(6.5,5.5,1.25,2.2),
 ...mirroredCover(12,10,1.15,2.35),
 ...Object.entries(spawnSlots).flatMap(([kind,slots])=>slots.map(({x,z})=>({
  x,z:z-Math.sign(z)*(spawnCoverHalf+fighterRadius+spawnClearance),
  half:spawnCoverHalf,height:2.5,kind,spawnZ:z,
 }))),
];

function overlapsCover(x,z,box){
 const dx=Math.max(0,Math.abs(x-box.x)-box.half);
 const dz=Math.max(0,Math.abs(z-box.z)-box.half);
 return dx*dx+dz*dz<fighterRadius*fighterRadius;
}

export function arenaPositionClear(x,z){
 return Math.abs(x)<=arenaLimitX&&Math.abs(z)<=arenaLimitZ&&
  !arenaObstacles.some(box=>overlapsCover(x,z,box));
}

// The cover layout changed while some matches may still have saved positions.
export function nearestClearArenaPosition(x,z,isFree){
 const box=arenaObstacles.find(box=>overlapsCover(x,z,box));
 if(!box)return null;
 const edge=box.half+fighterRadius+.01;
 const exits=[[box.x-edge,z],[box.x+edge,z],[x,box.z-edge],[x,box.z+edge]];
 exits.sort(([ax,az],[bx,bz])=>Math.hypot(ax-x,az-z)-Math.hypot(bx-x,bz-z));
 return exits.find(([nx,nz])=>arenaPositionClear(nx,nz)&&isFree(nx,nz))??null;
}
