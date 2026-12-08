function createArenaFighter(scene, root, primary, accent, blue){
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
 function loft(n,parent,x,y,z,rows,m,exponent=.82,segments=16){
  const positions=[],indices=[],normals=[];
  for(const [h,rx,rz,dz=0] of rows){
   for(let j=0;j<segments;j++){
    const t=j*2*Math.PI/segments,c=Math.cos(t),q=Math.sin(t);
    positions.push(Math.sign(c)*Math.pow(Math.abs(c),exponent)*rx,h,dz+Math.sign(q)*Math.pow(Math.abs(q),exponent)*rz);
   }
  }
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<segments;j++){
   const a=i*segments+j,b=i*segments+(j+1)%segments,c=a+segments,d=b+segments;
   indices.push(a,c,b,b,c,d);
  }
  for(let j=1;j<segments-1;j++){
   indices.push(0,j,j+1);
   const k=(rows.length-1)*segments;indices.push(k,k+j+1,k+j);
  }
  BABYLON.VertexData.ComputeNormals(positions,indices,normals);
  // Babylon's left-handed normal convention: enforce outward-facing garment surfaces.
  const mid=Math.floor(rows.length/2)*segments;
  if(normals[mid*3]<0){
   for(let i=0;i<indices.length;i+=3){const t=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=t;}
   BABYLON.VertexData.ComputeNormals(positions,indices,normals);
  }
  const data=new BABYLON.VertexData();data.positions=positions;data.indices=indices;data.normals=normals;
  const mesh=new BABYLON.Mesh(prefix+n,scene);data.applyToMesh(mesh);
  mesh.parent=parent;mesh.position.set(x,y,z);mesh.material=m;mesh.isPickable=false;mesh.checkCollisions=false;return mesh;
 }
 const P=palette, S=shape, L=loft, body=pivot('Body',root,0,-.10,0);
 const seam=mat(prefix+'Seam',blue?'#172b58':'#501923'),rubber=mat(prefix+'Rubber','#171a20'),fold=mat(prefix+'Fold','#30343b');
 P.skin.specularColor=new BABYLON.Color3(.08,.065,.055);P.skin.specularPower=32;
 for(const m of [P.team,P.trim,P.cloth,P.pocket,P.hair,P.white,seam,fold])m.specularColor=new BABYLON.Color3(.055,.055,.055);

 // Reference-inspired 1.8 m silhouette, local +Z forward.
 L('hips',body,0,0,0,[[-.13,.16,.12],[-.09,.205,.15],[.045,.205,.145],[.09,.18,.13]],P.cloth);
 L('jacket',body,0,0,0,[[.045,.205,.145],[.09,.225,.165],[.21,.219,.164],[.38,.255,.174],[.49,.26,.151],[.535,.215,.13],[.57,.10,.09]],P.team);
 L('shirt',body,0,0,.149,[[.075,.093,.022],[.19,.11,.031],[.39,.12,.041],[.51,.108,.033],[.55,.062,.024]],blue?P.white:P.cloth,.67);
 L('hem',body,0,0,0,[[.035,.204,.145],[.045,.215,.151],[.095,.223,.166],[.105,.218,.163]],blue?P.white:P.cloth);
 L('hood',body,0,0,-.105,[[.40,.085,.045,-.05],[.44,.16,.085,-.047],[.50,.185,.095,-.026],[.55,.15,.082],[.60,.105,.055]],blue?P.white:P.cloth,.78);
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
 S('zip'+side,body,side*.119,.29,.19,.012,.40,.012,seam,'box');
 S('jacketPocket'+side,body,side*.155,.16,.156,.093,.023,.025,seam,'box',0,0,side*.35);
 S('backSeam'+side,body,side*.172,.18,-.117,.012,.18,.012,seam,'box');
 }
 const logoMat=mat(prefix+'Logo','#ffffff');
 const tex=new BABYLON.DynamicTexture(prefix+'Letter',{width:128,height:128},scene,false);
 const ctx=tex.getContext();ctx.clearRect(0,0,128,128);ctx.fillStyle='#ffffff';ctx.font='bold 100px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(blue?'A':'B',64,66);tex.update();tex.hasAlpha=true;logoMat.diffuseTexture=tex;logoMat.useAlphaFromDiffuseTexture=true;logoMat.backFaceCulling=false;
 const logo=BABYLON.MeshBuilder.CreatePlane(prefix+'ChestLogo',{size:.10},scene);logo.parent=body;logo.position.set(.15,.40,.185);logo.rotation.y=Math.PI;logo.material=logoMat;logo.isPickable=false;
 S('neck',body,0,.61,0,.125,.15,.13,P.skin,'cylinder');
 const head=pivot('Head',body,0,.76,0);
 L('face',head,0,0,0,[[-.155,.052,.065,.02],[-.124,.083,.092,.012],[-.075,.112,.112,.005],[.004,.126,.123],[.065,.128,.116,-.004],[.115,.111,.102,-.012],[.15,.065,.065,-.014]],P.skin,.94,24);
 S('nose',head,0,-.018,.121,.042,.055,.055,P.skin);
 S('mouth',head,0,-.072,.116,.075,.012,.012,P.trim);
 for(const side of [-1,1]){
 S('ear'+side,head,side*.127,-.015,0,.052,.085,.055,P.skin);
 S('eyeWhite'+side,head,side*.057,.018,.112,.073,.037,.022,P.white);
 S('eye'+side,head,side*.057,.018,.125,.029,.033,.013,P.eye);
 S('brow'+side,head,side*.057,.052,.117,.079,.018,.018,P.hair,'sphere',0,0,side*.12);
 }
 L('hairCap',head,0,0,-.014,[[.025,.132,.113,-.027],[.079,.15,.125],[.145,.14,.122],[.184,.105,.094],[.205,.035,.04]],P.hair,.98,20);
 if(!blue)S('headband',head,0,.079,.075,.265,.058,.125,P.team);
 for(let i=0;i<15;i++){const a=i*Math.PI*2/15;const lock=L('hairLock'+i,head,Math.sin(a)*.105,.125+Math.sin(i*3)*.017,Math.cos(a)*.103,[[-.074,.005,.009,.015],[-.034,.026,.025,.009],[.019,.043,.034],[.055,.026,.022,-.009],[.078,.006,.008,-.015]],blue&&(i===0||i===2)?P.team:P.hair,1,10);lock.rotation.set(.55*Math.cos(a),a,.55*Math.sin(a));}
 if(blue){for(const side of [-1,1]){S('headphone'+side,body,side*.105,.59,.10,.092,.105,.063,P.hair);S('headphoneAccent'+side,body,side*.105,.59,.135,.063,.075,.018,P.team)}}
 else S('pendant',body,0,.43,.185,.045,.07,.018,P.sole,'box');
 const arms=[],legs=[],knees=[],elbows=[],hands=[],feet=[];
 for(const side of [-1,1]){
 const a=pivot('Shoulder'+side,body,side*.265,.49,0);arms.push(a);
 L('upperSleeve'+side,a,0,0,0,[[-.298,.081,.087],[-.252,.088,.095],[-.16,.101,.104],[-.065,.106,.105],[.012,.102,.098],[.055,.078,.077]],P.team,.72);
 S('sleeveStripe'+side,a,side*.099,-.13,0,.018,.21,.105,P.white,'box');
 const e=pivot('Elbow'+side,a,0,-.26,0);elbows.push(e);
 L('forearm'+side,e,0,0,0,[[-.245,.051,.057],[-.21,.063,.065],[-.12,.077,.081],[-.035,.087,.09],[.05,.082,.086]],blue?P.white:P.skin,.8);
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
 L('thigh'+side,l,0,0,0,[[-.415,.104,.112],[-.36,.116,.122],[-.30,.112,.127],[-.23,.118,.123],[-.14,.125,.137],[-.04,.131,.136],[.055,.108,.119]],P.cloth);
 L('cargo'+side,l,side*.106,0,0,[[-.28,.043,.09],[-.25,.05,.098],[-.12,.05,.098],[-.10,.039,.085]],P.pocket,.54);S('pocketFlap'+side,l,side*.145,-.13,0,.025,.045,.17,fold,'box');
 S('strap'+side,l,side*.145,-.17,.005,.02,.15,.07,P.team,'box');
 const k=pivot('Knee'+side,l,0,-.36,0);knees.push(k);
 L('shin'+side,k,0,0,0,[[-.36,.083,.090],[-.325,.102,.110],[-.285,.108,.116],[-.24,.103,.114],[-.19,.114,.125],[-.125,.108,.120],[-.065,.112,.119],[-.02,.111,.116],[.07,.106,.112]],P.cloth);
 const foot=pivot('Ankle'+side,k,0,-.34,0);feet.push(foot);
 L('shoe'+side,foot,0,.34,.052,[[-.416,.105,.151],[-.389,.103,.15],[-.35,.10,.133],[-.31,.082,.094,-.025],[-.28,.073,.081,-.035]],P.team,.64);L('sole'+side,foot,0,.34,.052,[[-.447,.099,.148],[-.438,.112,.159],[-.409,.109,.156]],P.sole,.6);S('toe'+side,foot,0,-.033,.158,.179,.061,.095,P.white);S('outsole'+side,foot,0,-.106,.052,.20,.014,.30,rubber,'box');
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
