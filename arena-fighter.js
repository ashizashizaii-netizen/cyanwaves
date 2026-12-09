function createArenaFighter(scene, root, primary, accent, blue, detailed=false){
 const prefix=root.name;
 const mat=(name,color)=>{
  const material=new BABYLON.StandardMaterial(name,scene);
  material.diffuseColor=BABYLON.Color3.FromHexString(color);
  return material;
 };
 const palette={team:mat(prefix+'Team',primary),trim:mat(prefix+'Trim',accent),white:mat(prefix+'White','#f5f5f5'),cloth:mat(prefix+'Cloth','#25272d'),pocket:mat(prefix+'Pocket','#383b42'),skin:mat(prefix+'Skin','#f5cba7'),hair:mat(prefix+'Hair','#111827'),eye:mat(prefix+'Eye','#272127'),sole:mat(prefix+'Sole','#e5e7eb')};
 function pivot(n,parent,x,y,z){const p=new BABYLON.TransformNode(prefix+n,scene);p.parent=parent;p.position.set(x,y,z);return p}
 function shape(n,parent,x,y,z,w,h,d,m,kind='sphere',rx=0,ry=0,rz=0){
 const p=kind==='box'?BABYLON.MeshBuilder.CreateBox(prefix+n,{size:1},scene):kind==='cylinder'?BABYLON.MeshBuilder.CreateCylinder(prefix+n,{height:1,diameter:1,tessellation:12},scene):BABYLON.MeshBuilder.CreateSphere(prefix+n,{diameter:1,segments:10},scene);
 p.parent=parent;p.position.set(x,y,z);p.scaling.set(w,h,d);p.rotation.set(rx,ry,rz);p.material=m;p.isPickable=false;p.checkCollisions=false;return p;
 }
 // Shaped garment geometry: closed, tapered cross-sections rather than disconnected balls.
 function loft(n,parent,x,y,z,rows,m,exponent=.82,segments=16,frontMaterial){
  const positions=[],indices=[],normals=[],frontIndices=[];
  for(const [h,rx,rz,dz=0] of rows){
   for(let j=0;j<segments;j++){
    const t=j*2*Math.PI/segments,c=Math.cos(t),q=Math.sin(t);
    positions.push(Math.sign(c)*Math.pow(Math.abs(c),exponent)*rx,h,dz+Math.sign(q)*Math.pow(Math.abs(q),exponent)*rz);
   }
  }
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<segments;j++){
   const a=i*segments+j,b=i*segments+(j+1)%segments,c=a+segments,d=b+segments;
   // Paint the shirt panel on the torso surface so the fabrics cannot intersect.
   const front = frontMaterial && j >= segments / 8 && j < 3 * segments / 8;
   (front ? frontIndices : indices).push(a,c,b,b,c,d);
  }
  for(let j=1;j<segments-1;j++){
   indices.push(0,j,j+1);
   const k=(rows.length-1)*segments;indices.push(k,k+j+1,k+j);
  }
  const shellCount=indices.length;
  indices.push(...frontIndices);
  BABYLON.VertexData.ComputeNormals(positions,indices,normals);
  // Babylon's left-handed normal convention: enforce outward-facing garment surfaces.
  const mid=Math.floor(rows.length/2)*segments;
  if(normals[mid*3]<0){
   for(let i=0;i<indices.length;i+=3){const t=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=t;}
   BABYLON.VertexData.ComputeNormals(positions,indices,normals);
  }
  const data=new BABYLON.VertexData();data.positions=positions;data.indices=indices;data.normals=normals;
  const mesh=new BABYLON.Mesh(prefix+n,scene);data.applyToMesh(mesh);
  mesh.parent=parent;mesh.position.set(x,y,z);mesh.material=m;mesh.isPickable=false;mesh.checkCollisions=false;
  if(frontMaterial){
   const torsoMaterials=new BABYLON.MultiMaterial(prefix+n+'Materials',scene);
   torsoMaterials.subMaterials=[m,frontMaterial];
   mesh.material=torsoMaterials;
   mesh.releaseSubMeshes();
   const vertexCount=positions.length/3;
   new BABYLON.SubMesh(0,0,vertexCount,0,shellCount,mesh);
   new BABYLON.SubMesh(1,0,vertexCount,shellCount,frontIndices.length,mesh);
  }
  return mesh;
 }
 const P=palette, S=shape, L=loft, body=pivot('Body',root,0,-.10,0);
 const seam=mat(prefix+'Seam',blue?'#172b58':'#501923'),rubber=mat(prefix+'Rubber','#171a20'),fold=mat(prefix+'Fold','#30343b');
 P.skin.specularColor=new BABYLON.Color3(.08,.065,.055);P.skin.specularPower=32;
 for(const m of [P.team,P.trim,P.cloth,P.pocket,P.hair,P.white,seam,fold])m.specularColor=new BABYLON.Color3(.055,.055,.055);

 let faceRows;
 const lip = detailed ? mat(prefix+'Lip',blue?'#975c54':'#884e47') : P.trim;
 const eyelid = detailed ? mat(prefix+'Eyelid',blue?'#926350':'#734737') : P.skin;
 if(detailed){
  P.skin.diffuseColor=BABYLON.Color3.FromHexString(blue?'#c7987b':'#a87355');
  P.white.diffuseColor=BABYLON.Color3.FromHexString('#d4d0c6');
  P.hair.diffuseColor=BABYLON.Color3.FromHexString(blue?'#26201e':'#191818');
  P.eye.diffuseColor=BABYLON.Color3.FromHexString(blue?'#504d41':'#473124');
  P.sole.diffuseColor=BABYLON.Color3.FromHexString('#77736b');
  P.skin.specularColor.set(.045,.035,.03);
  for(const fabric of [P.team,P.trim,P.cloth,P.pocket,P.white,seam,fold]){
   fabric.specularColor.set(.018,.018,.018);
  }
 }
 // Reference-inspired 1.8 m silhouette, local +Z forward.
 L('hips',body,0,0,0,detailed?[[-.132,.139,.101],[-.093,.179,.119],[-.008,.193,.131],[.052,.191,.131],[.09,.174,.122]]:[[-.13,.16,.12],[-.09,.205,.15],[.045,.205,.145],[.09,.18,.13]],P.cloth);
 const jacketRows=detailed?[[.045,.181,.134],[.070,.197,.147],[.105,.204,.148],[.142,.197,.152],[.196,.203,.153],[.248,.212,.15],[.314,.226,.161],[.378,.242,.169],[.43,.247,.16],[.478,.245,.145],[.515,.219,.134],[.549,.166,.113],[.573,.087,.081]]:[[.045,.205,.145],[.09,.225,.165],[.21,.219,.164],[.38,.255,.174],[.49,.26,.151],[.535,.215,.13],[.57,.10,.09]];
 L('jacket',body,0,0,0,jacketRows,P.team,.82,16,detailed?(blue?P.white:P.cloth):undefined);
 if(!detailed)L('shirt',body,0,0,.149,[[.075,.093,.022],[.19,.11,.031],[.39,.12,.041],[.51,.108,.033],[.55,.062,.024]],blue?P.white:P.cloth,.67);
 L('hem',body,0,0,0,detailed?[[.025,.181,.131],[.045,.195,.145],[.074,.203,.148],[.097,.199,.144]]:[[.035,.204,.145],[.045,.215,.151],[.095,.223,.166],[.105,.218,.163]],blue?P.white:P.cloth);
 L('hood',body,0,0,-.105,detailed&&!blue?[[.392,.046,.024,-.054],[.409,.087,.041,-.052],[.436,.128,.064,-.047],[.470,.153,.076,-.038],[.503,.163,.082,-.025],[.536,.151,.075,-.012],[.560,.135,.064],[.578,.109,.052],[.588,.089,.043]]:[[.40,.085,.045,-.05],[.44,.16,.085,-.047],[.50,.185,.095,-.026],[.55,.15,.082],[.60,.105,.055]],blue?P.white:P.cloth,.78,detailed&&!blue?32:16);
 // Fitted rear chevron, following the jacket surface, not a floating crossed box.
 if(blue){
  const points=[[-.205,.39,-.136],[-.025,.23,-.172],[0,.255,-.177],[.025,.23,-.172],[.205,.39,-.136],[.16,.28,-.155],[0,.135,-.173],[-.16,.28,-.155]];
  const back=new BABYLON.Mesh(prefix+'BackChevron',scene);
  const v=new BABYLON.VertexData(),pos=points.flat(),ix=[0,1,7,1,6,7,1,2,6,2,3,6,3,5,6,3,4,5],nn=[];
  BABYLON.VertexData.ComputeNormals(pos,ix,nn);
  if(nn[2]>0){for(let j=0;j<ix.length;j+=3){const q=ix[j+1];ix[j+1]=ix[j+2];ix[j+2]=q;}BABYLON.VertexData.ComputeNormals(pos,ix,nn);}
  v.positions=pos;v.indices=ix;v.normals=nn;v.applyToMesh(back);back.parent=body;back.material=P.white;back.isPickable=false;
 }
 for(const side of [-1,1]){
 if(detailed){
  // Follow the same vertices that separate the shirt panel from the jacket.
  const boundary=Math.pow(Math.SQRT1_2,.82);
  const path=jacketRows.slice(1,-1).map(([height,width,depth])=>
   new BABYLON.Vector3(side*boundary*width,height,boundary*depth+.001));
  const piping=BABYLON.MeshBuilder.CreateTube(prefix+'Piping'+side,{path,radius:.003,tessellation:6},scene);
  piping.parent=body;
  piping.material=seam;
  piping.isPickable=false;
 }else S('zip'+side,body,side*.119,.29,.19,.012,.40,.012,seam,'box');
 S('jacketPocket'+side,body,side*.155,.16,detailed?.109:.156,.093,.023,.025,seam,'box',0,detailed?side*.56:0,side*.35);
 if(detailed){
  S('collar'+side,body,side*.082,.512,.123,.070,.104,.015,P.trim,'sphere',-.44,0,-side*.45);
  S('pocketWelt'+side,body,side*.155,.165,.114,.082,.009,.012,P.trim,'sphere',0,side*.56,side*.35);
  S('shoulderSeam'+side,body,side*.168,.482,.11,.108,.012,.015,P.trim,'sphere',0,0,-side*.20);

 }
 if(!detailed)S('backSeam'+side,body,side*.172,.18,-.117,.012,.18,.012,seam,'box');
 }
 const logoMat=mat(prefix+'Logo','#ffffff');
 const tex=new BABYLON.DynamicTexture(prefix+'Letter',{width:128,height:128},scene,false);
 const ctx=tex.getContext();ctx.clearRect(0,0,128,128);ctx.fillStyle='#ffffff';ctx.font='bold 100px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(blue?'A':'B',64,66);tex.update();tex.hasAlpha=true;logoMat.diffuseTexture=tex;logoMat.useAlphaFromDiffuseTexture=true;logoMat.backFaceCulling=false;
 const logo=BABYLON.MeshBuilder.CreatePlane(prefix+'ChestLogo',{size:.10},scene);logo.parent=body;logo.position.set(.15,.40,detailed?.141:.185);logo.rotation.y=Math.PI+(detailed?.42:0);logo.material=logoMat;logo.isPickable=false;
 if(detailed)L('neck',body,0,0,0,[[.535,.083,.069,-.004],[.562,.069,.062,-.004],[.61,.055,.052],[.65,.055,.052,.003],[.693,.062,.058,.007]],P.skin,1,24);
 else S('neck',body,0,.61,0,.125,.15,.13,P.skin,'cylinder');
 const head=pivot('Head',body,0,.76,0);
 if(detailed){
  head.scaling.set(.96,.98,.96);
  const jaw=blue?.079:.088;
  faceRows=[[-.151,.028,.037,.037],[-.140,.048,.062,.029],[-.115,jaw,.084,.019],[-.083,jaw+.017,.099,.009],[-.051,.109,.106,.006],[-.025,.117,.112,.004],[.004,.119,.111],[.024,.116,.106,.001],[.050,.120,.105],[.079,.119,.104,-.004],[.108,.106,.095,-.012],[.137,.084,.083,-.015],[.154,.047,.052,-.015]];
  L('face',head,0,0,0,faceRows,P.skin,1,36);
  S('noseBridge',head,0,-.008,.110,.026,.076,.031,P.skin,'sphere',-.26);
  S('noseTip',head,0,-.040,.125,blue?.029:.033,.023,.025,P.skin);
  S('lowerLip',head,0,-.084,.106,.054,.008,.016,lip);
  S('upperLip',head,0,-.076,.107,.052,.007,.016,lip);
  S('mouthLine',head,0,-.079,.117,.049,.0026,.005,eyelid);
  for(const side of [-1,1]){
   const x=side*.050;
   const angle=side*.27;
   S('ear'+side,head,side*.118,-.023,-.006,.039,.071,.047,P.skin,'sphere',0,0,-side*.11);
   S('earBowl'+side,head,side*.131,-.025,.012,.012,.029,.009,eyelid);
   S('noseWing'+side,head,side*.012,-.044,.117,.017,.018,.022,P.skin);
   // Follow the cheek curvature so the eyelids and iris sit outside the face.
   const eye = pivot('Eye'+side,head,x,.019,.096);
   eye.rotation.y=angle;
   S('eyeSocket',eye,0,0,0,.051,.024,.016,eyelid);
   S('eyeWhite',eye,0,0,.007,.044,.016,.011,P.white);
   S('iris',eye,-side*.002,0,.013,.017,.016,.006,P.eye);
   S('pupil',eye,-side*.002,0,.015,.007,.009,.003,P.hair);
   S('eyeCatchlight',eye,-side*.002-.003,.003,.017,.003,.003,.002,P.white);
   S('upperLid',eye,0,.009,.007,.046,.006,.009,P.skin,'sphere',0,0,side*.09);
   S('lowerLid',eye,0,-.009,.006,.046,.005,.008,P.skin,'sphere',0,0,-side*.06);
   S('brow'+side,head,x,.044,.106,.043,.009,.012,P.hair,'sphere',0,angle,side*.13);
   S('browTail'+side,head,side*.075,.041,.097,.019,.005,.009,P.hair,'sphere',0,angle*2,-side*.25);
  }
 }else{
 L('face',head,0,0,0,[[-.155,.052,.065,.02],[-.124,.083,.092,.012],[-.075,.112,.112,.005],[.004,.126,.123],[.065,.128,.116,-.004],[.115,.111,.102,-.012],[.15,.065,.065,-.014]],P.skin,.94,24);
 S('nose',head,0,-.018,.121,.042,.055,.055,P.skin);
 S('mouth',head,0,-.072,.116,.075,.012,.012,P.trim);
 for(const side of [-1,1]){
 S('ear'+side,head,side*.127,-.015,0,.052,.085,.055,P.skin);
 S('eyeWhite'+side,head,side*.057,.018,.112,.073,.037,.022,P.white);
 S('eye'+side,head,side*.057,.018,.125,.029,.033,.013,P.eye);
 S('brow'+side,head,side*.057,.052,.117,.079,.018,.018,P.hair,'sphere',0,0,side*.12);
 }
 }
 if(detailed){
  // A continuous scalp surface drops behind the ears and rises at the forehead.
  const positions=[],indices=[],normals=[];
  const segments=40, rows=9;
  for(let row=0;row<=rows;row++){
   const progress=row/rows;
   for(let index=0;index<segments;index++){
    const azimuth=index*Math.PI*2/segments;
    const front=Math.max(0,Math.sin(azimuth));
    const back=Math.max(0,-Math.sin(azimuth));
    const hairline=.061+.027*front-.086*back+.007*front*Math.sin(5*azimuth+.6);
    const width=Math.cos(progress*1.546);
    const lift=Math.sin(progress*Math.PI/2);
    const height=hairline+(.183-hairline)*lift;
    const upper=faceRows.findIndex(r=>r[0]>=height);
    let rx=.128*width, rz=.121*width, center=-.013;
    if(upper>0){
     const a=faceRows[upper-1], b=faceRows[upper];
     const t=(height-a[0])/(b[0]-a[0]);
     center=(a[3]||0)*(1-t)+(b[3]||0)*t;
     rx=Math.max(rx,a[1]*(1-t)+b[1]*t+.008);
     rz=Math.max(rz,a[2]*(1-t)+b[2]*t+.008);
    }
    positions.push(rx*Math.cos(azimuth),height,center+rz*Math.sin(azimuth));
   }
  }
  for(let row=0;row<rows;row++){
   for(let index=0;index<segments;index++){
    const lower=row*segments+index,next=row*segments+(index+1)%segments;
    indices.push(lower,lower+segments,next,next,lower+segments,next+segments);
   }
  }
  const crown=positions.length/3;
  positions.push(0,.184,-.013);
  for(let index=0;index<segments;index++){
   indices.push(rows*segments+index,crown,rows*segments+(index+1)%segments);
  }
  BABYLON.VertexData.ComputeNormals(positions,indices,normals);
  if(normals[0]<0){
   for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
   BABYLON.VertexData.ComputeNormals(positions,indices,normals);
  }
  const scalp=new BABYLON.Mesh(prefix+'Scalp',scene);
  const data=new BABYLON.VertexData();
  data.positions=positions;data.indices=indices;data.normals=normals;
  data.applyToMesh(scalp);
  scalp.parent=head;scalp.material=P.hair;
  const chestnut=mat(prefix+'HairSheen',blue?'#392c29':'#302523');
  chestnut.specularColor=new BABYLON.Color3(.055,.045,.04);
  for(let index=0;index<9;index++){
   const t=index/8;
   const x=(t-.5)*.202;
   const arch=Math.sin(t*Math.PI);
   const lock=L('sweptFringe'+index,head,x,.132+.022*arch,.043+.022*arch,[
    [-.059,.002,.004,.042],[-.038,.015,.015,.035],
    [-.009,.026,.030,.021],[.023,.028,.044,0],
    [.047,.020,.039,-.022],[.058,.005,.014,-.039]
   ],index%3===1?chestnut:P.hair,.95,12);
   if(blue){
    lock.rotation.z=-.48+.15*t;
   }else{
    const lift=Math.sin((t+.13)*Math.PI);
    lock.position.y+=.011*lift-.015*t;
    lock.position.z+=.013*Math.sin(index*1.8);
    lock.scaling.set(1.12-.25*t,.79+.27*lift,.94+.12*lift);
    lock.rotation.set(.12+.18*t,-.25+.45*t,-.83+.72*t);
   }
  }
  if(!blue)L('headband',head,0,0,-.012,[[.076,.123,.111],[.080,.129,.118],[.094,.128,.118],[.099,.123,.112]],P.team,1,32);
 }else{
 L('hairCap',head,0,0,-.014,[[.025,.132,.113,-.027],[.079,.15,.125],[.145,.14,.122],[.184,.105,.094],[.205,.035,.04]],P.hair,.98,20);
 if(!blue)S('headband',head,0,.079,.075,.265,.058,.125,P.team);
 for(let i=0;i<15;i++){const a=i*Math.PI*2/15;const lock=L('hairLock'+i,head,Math.sin(a)*.105,.125+Math.sin(i*3)*.017,Math.cos(a)*.103,[[-.074,.005,.009,.015],[-.034,.026,.025,.009],[.019,.043,.034],[.055,.026,.022,-.009],[.078,.006,.008,-.015]],blue&&(i===0||i===2)?P.team:P.hair,1,10);lock.rotation.set(.55*Math.cos(a),a,.55*Math.sin(a));}
 }
 if(blue){for(const side of [-1,1]){S('headphone'+side,body,side*.105,.59,.10,.092,.105,.063,P.hair);S('headphoneAccent'+side,body,side*.105,.59,.135,.063,.075,.018,P.team)}}
 else if(detailed){
  const cordPath=[[-.067,.547,.105],[-.035,.508,.137],[0,.463,.153],[.035,.508,.137],[.067,.547,.105]].map(p=>new BABYLON.Vector3(...p));
  const cord=BABYLON.MeshBuilder.CreateTube(prefix+'NeckCord',{path:cordPath,radius:.0025,tessellation:6},scene);
  cord.parent=body;cord.material=rubber;cord.isPickable=false;
  S('pendant',body,0,.438,.160,.034,.053,.008,P.sole,'box',-.30);
 }else S('pendant',body,0,.43,.185,.045,.07,.018,P.sole,'box');
 const arms=[],legs=[],knees=[],elbows=[],hands=[],feet=[];
 for(const side of [-1,1]){
 const a=pivot('Shoulder'+side,body,side*(detailed?.234:.265),.49,0);arms.push(a);
 L('upperSleeve'+side,a,0,0,0,detailed&&!blue?[[-.241,.083,.087],[-.238,.086,.090],[-.229,.086,.090],[-.217,.084,.089],[-.204,.083,.088],[-.151,.089,.094],[-.087,.094,.100],[-.034,.093,.099],[.017,.082,.092],[.052,.056,.061]]:detailed?[[-.286,.072,.076],[-.253,.077,.084],[-.204,.083,.088],[-.151,.089,.094],[-.087,.094,.100],[-.034,.093,.099],[.017,.082,.092],[.052,.056,.061]]:[[-.298,.081,.087],[-.252,.088,.095],[-.16,.101,.104],[-.065,.106,.105],[.012,.102,.098],[.055,.078,.077]],P.team,detailed?1:.72);
 if(detailed){
  // Sample the sleeve rings so the insignia follows the outer arm through rotation.
  const badgeRows=[[-.204,.083,.088,.12],[-.151,.089,.094,.32],[-.087,.094,.100,.24],[-.073,.094,.100,.10]];
  const paths=badgeRows.map(([height,width,depth,halfArc])=>
   [-1,0,1].map(step=>{
    const angle=.18+step*halfArc;
    return new BABYLON.Vector3(side*(width+.0015)*Math.cos(angle),height,(depth+.0015)*Math.sin(angle));
   }));
  const badge=BABYLON.MeshBuilder.CreateRibbon(prefix+'SleeveBadge'+side,{pathArray:paths,sideOrientation:BABYLON.Mesh.DOUBLESIDE},scene);
  badge.parent=a;
  badge.material=P.white;
  badge.isPickable=false;
 }else S('sleeveStripe'+side,a,side*.099,-.13,0,.018,.21,.105,P.white,'box');
 const e=pivot('Elbow'+side,a,0,-.26,0);elbows.push(e);
 L('forearm'+side,e,0,0,0,detailed?[[-.247,.050,.055],[-.207,.054,.060],[-.16,.061,.067],[-.106,.071,.074],[-.047,.078,.079],[.012,blue?.082:.075,blue?.081:.074],[.061,blue?.080:.060,blue?.077:.059]]:[[-.245,.051,.057],[-.21,.063,.065],[-.12,.077,.081],[-.035,.087,.09],[.05,.082,.086]],detailed&&blue?P.team:blue?P.white:P.skin,detailed?.96:.8);
 L('cuff'+side,e,0,0,0,[[-.245,.059,.062],[-.222,.066,.069],[-.205,.067,.070]],blue?P.trim:P.cloth,.72);
 // The wrist follows a two-bone arm solve; fingers are curved around the grip.
 const hand=pivot('Wrist'+side,body,0,0,0);hands.push(hand);
 L('palm'+side,hand,0,0,0,[[-.054,.035,.025],[-.032,.052,.033],[.028,.050,.034],[.052,.035,.027]],P.hair,.62);
 for(let f=0;f<4;f++){
  const fy=-.038+f*.024;
  S('gloveFinger'+side+f,hand,-side*.030,fy,.029,.048,.023,.038,P.hair,'sphere',0,side*.24,0);
  S('fingerTip'+side+f,hand,-side*.012,fy,.047,.032,.020,.030,P.skin);
 }
 S('thumb'+side,hand,side*.043,.025,.018,.040,.064,.037,P.hair,'sphere',.25,0,-side*.48);
 S('thumbTip'+side,hand,side*.035,.047,.037,.029,.035,.026,P.skin);
 const l=pivot('Hip'+side,body,side*.115,-.055,0);legs.push(l);
 if(detailed){
  if(blue)S('sleeveFold'+side,e,0,-.11,.078,.10,.012,.018,P.trim,'sphere',0,0,side*.20);
  S('thighFold'+side,l,side*.032,-.13,.119,.099,.012,.016,fold,'sphere',0,0,side*.23);
  S('kneeFold'+side,l,0,-.32,.100,.102,.011,.016,fold,'sphere',0,0,-side*.15);
 }
 L('thigh'+side,l,0,0,0,detailed?[[-.393,.082,.095],[-.348,.089,.105],[-.296,.091,.112],[-.244,.100,.118],[-.177,.110,.127],[-.101,.119,.132],[-.051,.121,.126],[.031,.099,.108]]:[[-.415,.104,.112],[-.36,.116,.122],[-.30,.112,.127],[-.23,.118,.123],[-.14,.125,.137],[-.04,.131,.136],[.055,.108,.119]],P.cloth);
 L('cargo'+side,l,side*.106,0,0,[[-.28,.043,.09],[-.25,.05,.098],[-.12,.05,.098],[-.10,.039,.085]],P.pocket,.54);S('pocketFlap'+side,l,side*.145,-.13,0,.025,.045,.17,fold,'box');
 S('strap'+side,l,side*.145,-.17,.005,.02,.15,.07,P.team,'box');
 const k=pivot('Knee'+side,l,0,-.36,0);knees.push(k);
 L('shin'+side,k,0,0,0,detailed?[[-.358,.068,.081],[-.325,.076,.087],[-.282,.076,.096],[-.232,.083,.106],[-.176,.090,.110],[-.119,.093,.107],[-.061,.092,.100],[.006,.083,.093],[.051,.079,.088]]:[[-.36,.083,.090],[-.325,.102,.110],[-.285,.108,.116],[-.24,.103,.114],[-.19,.114,.125],[-.125,.108,.120],[-.065,.112,.119],[-.02,.111,.116],[.07,.106,.112]],P.cloth);
 const foot=pivot('Ankle'+side,k,0,-.34,0);feet.push(foot);
 if(detailed){
  L('trouserCuff'+side,k,0,-.31,0,[[-.033,.071,.084],[-.026,.075,.089],[-.011,.076,.090],[.002,.074,.088]],P.cloth,.87);
  S('shinFold'+side,k,0,-.233,.101,.098,.013,.015,fold,'sphere',0,0,side*.20);
  S('bootTongue'+side,foot,0,-.013,.105,.083,.099,.026,P.trim,'sphere',-.48);
 }
 L('shoe'+side,foot,0,.34,.052,[[-.416,.105,.151],[-.389,.103,.15],[-.35,.10,.133],[-.31,.082,.094,-.025],[-.28,.073,.081,-.035]],P.team,.64);L('sole'+side,foot,0,.34,.052,[[-.447,.099,.148],[-.438,.112,.159],[-.409,.109,.156]],P.sole,.6);S('toe'+side,foot,0,-.033,.158,.179,.061,.095,detailed?P.trim:P.white);S('outsole'+side,foot,0,-.106,.052,.20,.014,.30,rubber,'box');
 for(let j=0;j<3;j++)S('lace'+side+j,foot,0,.037-j*.013,.09+j*.035,.12,.012,.021,P.white,'box');
 }
 const weapon=pivot('Weapon',body,.055,.43,.20);
 S('weaponBody',weapon,0,0,.13,.082,.105,.38,P.hair,'box');
 S('weaponFront',weapon,0,.012,.345,.052,.052,.16,P.pocket,'box');
 S('weaponGrip',weapon,0,-.077,.045,.065,.115,.065,P.hair,'box');
 const magazine=pivot('Magazine',weapon,0,-.064,.145);
 S('magazineShell',magazine,0,-.052,0,.063,.13,.073,P.pocket,'box');
 const rig={arms,legs,knees,elbows,hands,feet,body,head,weapon,magazine,owner:root,weaponId:"rifle",weaponModels:{},legacyWeaponMeshes:weapon.getChildMeshes(),phase:0,recoil:0,moveBlend:0,runBlend:0,lean:0,stance:0,dirX:0,dirZ:1,animTime:0,animState:'idle'};
 return rig;
}
