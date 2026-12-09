const DUELVORA_FIGHTER_COLORS = {
  Blue: ['#195fc9', '#204183'],
  Red: ['#b82235', '#781d30']
};

function createArenaFighter(scene, root, primary, accent) {
  const B = BABYLON;
  const prefix = root.name;
  const material = (name, hex, sheen = .04, power = 32) => {
    const m = new B.StandardMaterial(prefix + name, scene);
    m.diffuseColor = B.Color3.FromHexString(hex);
    m.specularColor = new B.Color3(sheen, sheen, sheen);
    m.specularPower = power;
    return m;
  };
  const team = material('Team', primary);
  const trim = material('Trim', accent);
  const fleece = material('Fleece', '#e7e8ed');
  const cloth = material('Cloth', '#25262d');
  const pocket = material('Pocket', '#2c2e36');
  const thread = material('Thread', '#3a3c46');
  const leather = material('Leather', '#1d1e24', .085);
  const rubber = material('Rubber', '#15161b');
  const skin = material('Skin', '#d59a71', .10);
  const hair = material('Hair', '#241e1d', .12, 24);
  const hairLight = material('HairLight', '#2d2523', .12, 24);
  const eyes = material('Eyes', '#141014', .26, 45);
  const smile = material('Smile', '#583426', .025);

  function pivot(name, parent, x, y, z) {
    const node = new B.TransformNode(prefix + name, scene);
    node.parent = parent;
    node.position.set(x, y, z);
    return node;
  }

  function attach(mesh, parent, m) {
    mesh.parent = parent;
    mesh.material = m;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    return mesh;
  }

  function shape(name, parent, m, position, size, rotation = [0, 0, 0], box = false) {
    const mesh = box
      ? B.MeshBuilder.CreateBox(prefix + name, {size: 1}, scene)
      : B.MeshBuilder.CreateSphere(prefix + name, {diameter: 1, segments: 8}, scene);
    attach(mesh, parent, m);
    mesh.position.set(...position);
    mesh.scaling.set(...size);
    mesh.rotation.set(...rotation);
    return mesh;
  }

  // Contiguous garment rings with a fitted inset panel on the jacket.
  function loft(name, parent, rows, m, {segments = 16, exponent = .87, panel} = {}) {
    const positions = [], shell = [], inset = [];
    for (const [y, rx, rz, z = 0, fold = 0] of rows) {
      for (let j = 0; j < segments; j++) {
        const angle = j * Math.PI * 2 / segments;
        const c = Math.cos(angle), s = Math.sin(angle);
        positions.push(Math.sign(c) * Math.abs(c) ** exponent * rx, y + fold * Math.cos(angle * 2 + .5), z + Math.sign(s) * Math.abs(s) ** exponent * rz);
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < segments; j++) {
        const a = i * segments + j;
        const b = i * segments + (j + 1) % segments;
        const faces = panel && Math.abs(j + .5 - segments / 4) < segments / 25 ? inset : shell;
        faces.push(a, a + segments, b, b, a + segments, b + segments);
      }
    }
    for (let j = 1, end = (rows.length - 1) * segments; j < segments - 1; j++) {
      shell.push(0, j, j + 1, end, end + j + 1, end + j);
    }
    const indices = [...shell, ...inset];
    const normals = [];
    B.VertexData.ComputeNormals(positions, indices, normals);
    if (normals[Math.floor(rows.length / 2) * segments * 3] < 0) {
      for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
      B.VertexData.ComputeNormals(positions, indices, normals);
    }
    const mesh = attach(new B.Mesh(prefix + name, scene), parent, m);
    const data = new B.VertexData();
    Object.assign(data, {positions, indices, normals});
    data.applyToMesh(mesh);
    if (panel) {
      const materials = new B.MultiMaterial(prefix + name + 'Materials', scene);
      materials.subMaterials = [m, panel];
      mesh.material = materials;
      mesh.releaseSubMeshes();
      new B.SubMesh(0, 0, positions.length / 3, 0, shell.length, mesh);
      new B.SubMesh(1, 0, positions.length / 3, shell.length, inset.length, mesh);
    }
    return mesh;
  }

  function curve(name, parent, m, points, radius, options = {}) {
    const path = B.Curve3.CreateCatmullRomSpline(points.map(p => new B.Vector3(...p)), 3).getPoints();
    return attach(B.MeshBuilder.CreateTube(prefix + name, {path, radius, tessellation: 8, cap: B.Mesh.CAP_ALL, ...options}, scene), parent, m);
  }

  function sectionAt(rows, y) {
    const upper = rows.findIndex(row => row[0] >= y);
    if (upper <= 0) return rows[upper === 0 ? 0 : rows.length - 1].slice(1);
    const a = rows[upper - 1], b = rows[upper];
    const t = (y - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map(i => (a[i] || 0) * (1 - t) + (b[i] || 0) * t);
  }

  const body = pivot('Body', root, 0, -.10, 0);
  loft('hips', body, [[-.151,.117,.077,-.013],[-.099,.161,.101,-.013],[-.042,.180,.117,-.009],[.002,.192,.136],[.067,.176,.124]], cloth);
  const jacketRows = [[.044,.170,.127],[.057,.197,.145],[.085,.206,.151],[.158,.209,.153],[.235,.217,.156],[.314,.233,.164],[.394,.249,.171],[.455,.246,.161],[.502,.226,.148],[.538,.179,.120],[.568,.098,.078]];
  loft('Jacket', body, jacketRows, team, {segments: 32, panel: fleece});
  loft('Hem', body, [[.025,.181,.132],[.035,.201,.146],[.067,.207,.152],[.078,.198,.145]], fleece);
  loft('Hood', body, [[.419,.075,.037,-.153],[.444,.125,.071,-.146],[.479,.168,.088,-.129],[.523,.167,.087,-.111],[.564,.146,.073,-.098],[.595,.111,.051,-.090],[.609,.070,.029,-.088]], fleece, {segments: 20});
  loft('Neck', body, [[.534,.082,.066],[.576,.069,.059],[.639,.059,.056],[.680,.073,.063]], skin);
  curve('HeadphoneBand', body, leather, [[-.118,.557,.103],[-.114,.575,.010],[-.076,.570,-.048],[0,.561,-.061],[.076,.570,-.048],[.114,.575,.010],[.118,.557,.103]], .012);
  for (const side of [-1, 1]) {
    curve('HoodRim' + side, body, fleece, [[side*.051,.522,.098],[side*.116,.545,.064],[side*.143,.580,-.015],[side*.126,.593,-.093],[side*.089,.583,-.144]], .022);
    const drawstring = [[side*.062,.522,.116],[side*.069,.437,.158],[side*.078,.366,.169],[side*.083,.316,.169]];
    curve('Drawstring' + side, body, fleece, drawstring, .0058);
    shape('DrawstringTip' + side, body, fleece, drawstring.at(-1), [.016,.026,.015]);
    curve('PocketWelt' + side, body, fleece, [[side*.117,.218,.135],[side*.141,.190,.124],[side*.173,.162,.103]], .0075);
    const cup = pivot('HeadphoneCup' + side, body, side*.097,.575,.087);
    cup.rotation.set(.26,side*.39,side*-.20);
    shape('HeadphoneShell' + side, cup, trim, [0,0,-.003], [.084,.097,.043]);
    shape('HeadphonePad' + side, cup, leather, [0,0,.014], [.079,.090,.043]);
    shape('HeadphoneInset' + side, cup, rubber, [0,0,.032], [.048,.062,.013]);
  }

  const head = pivot('Head', body, 0, .76, 0);
  const face = [[-.156,.041,.052,.021],[-.143,.075,.075,.017],[-.119,.108,.094,.013],[-.084,.126,.107,.006],[-.039,.138,.116,.003],[.016,.140,.118],[.067,.139,.115,-.005],[.115,.128,.104,-.011],[.155,.105,.087,-.019],[.179,.067,.059,-.021],[.189,.024,.025,-.021]];
  loft('Face', head, face, skin, {segments: 32, exponent: .93});
  const faceFront = (x, y, offset) => {
    const [rx, rz, z = 0] = sectionAt(face, y);
    const s = Math.sqrt(Math.max(0, 1 - (Math.abs(x) / rx) ** (2 / .93)));
    return [x, y, z + rz * s ** .93 + offset];
  };
  for (const side of [-1, 1]) {
    shape('Ear' + side, head, skin, [side*.134,-.017,-.002], [.056,.082,.055], [0,0,-side*.12]);
    const eye = faceFront(side*.051,.030,.001);
    shape('Eye' + side, head, eyes, eye, [.027,.060,.015], [0,side*.25,side*.04]);
    shape('EyeShine' + side, head, fleece, [eye[0]-.004,eye[1]+.012,eye[2]+.0065], [.005,.009,.003]);
    curve('Brow' + side, head, hair, [
      faceFront(side*.021,.074,.004), faceFront(side*.040,.084,.004),
      faceFront(side*.055,.085,.004), faceFront(side*.074,.075,.004),
    ], .0055);
  }
  curve('Smile', head, smile, [
    faceFront(-.040,-.058,.004), faceFront(-.026,-.073,.004),
    faceFront(-.002,-.079,.004), faceFront(.022,-.073,.004), faceFront(.037,-.058,.004),
  ], .0034);

  // A continuous cap keeps the skin covered between the swept hair locks.
  const capPositions = [], capIndices = [], capNormals = [];
  const rings = 9, hairSegments = 32;
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    for (let j = 0; j < hairSegments; j++) {
      const angle = j * Math.PI * 2 / hairSegments;
      const front = Math.sin(angle);
      const hairline = .045 + .076 * Math.max(0, front) + .075 * Math.min(0, front) - .008 * Math.cos(angle);
      const y = hairline + (.211 - hairline) * Math.sin(t * Math.PI / 2);
      const [faceX, faceZ, center = 0] = sectionAt(face, y);
      const width = Math.max(faceX + .008, .151 * Math.cos(t * 1.53));
      const depth = Math.max(faceZ + .008, .134 * Math.cos(t * 1.53));
      capPositions.push(width * Math.cos(angle), y, center + depth * front);
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let j = 0; j < hairSegments; j++) {
      const a = ring * hairSegments + j, b = ring * hairSegments + (j + 1) % hairSegments;
      capIndices.push(a,a+hairSegments,b,b,a+hairSegments,b+hairSegments);
    }
  }
  const crown = capPositions.length / 3;
  capPositions.push(0,.213,-.020);
  for (let j = 0; j < hairSegments; j++) capIndices.push(rings*hairSegments+j,crown,rings*hairSegments+(j+1)%hairSegments);
  B.VertexData.ComputeNormals(capPositions, capIndices, capNormals);
  if (capNormals[0] < 0) {
    for (let i = 0; i < capIndices.length; i += 3) [capIndices[i+1],capIndices[i+2]] = [capIndices[i+2],capIndices[i+1]];
    B.VertexData.ComputeNormals(capPositions, capIndices, capNormals);
  }
  const capData = new B.VertexData();
  Object.assign(capData, {positions: capPositions, indices: capIndices, normals: capNormals});
  capData.applyToMesh(attach(new B.Mesh(prefix + 'HairCap', scene), head, hair));
  const quiff = [
    [[-.119,.103,.077],[-.138,.148,.103],[-.124,.190,.107],[-.097,.218,.078],[-.078,.222,.038]],
    [[-.094,.111,.095],[-.111,.160,.127],[-.091,.211,.123],[-.058,.238,.088],[-.030,.231,.039]],
    [[-.059,.116,.112],[-.080,.166,.140],[-.048,.225,.130],[-.008,.249,.092],[.026,.240,.045]],
    [[-.017,.122,.118],[-.036,.166,.134],[.005,.220,.125],[.052,.239,.084],[.078,.224,.030]],
    [[.031,.125,.116],[.026,.165,.121],[.077,.207,.095],[.113,.206,.041],[.115,.181,-.029]],
    [[.060,.115,.103],[.085,.146,.107],[.123,.166,.074],[.143,.151,.019],[.137,.120,-.038]],
    [[.096,.094,.088],[.124,.113,.092],[.146,.130,.059],[.153,.112,.004],[.141,.088,-.051]],
  ];
  quiff.forEach((points, i) => {
    curve('Quiff' + i, head, i % 3 === 1 ? hairLight : hair, points, .024, {
      radiusFunction(index) {
        const profile = Math.sin(Math.PI * Math.min(1, index / 12)) ** .66;
        return .002 + (i < 5 ? .035 : .022) * profile;
      }
    });
  });

  const arms = [], legs = [], knees = [], elbows = [], hands = [], feet = [];
  for (const side of [-1, 1]) {
    const arm = pivot('Shoulder' + side, body, side*.234,.49,0);
    arms.push(arm);
    const sleeve = [[-.282,.072,.077,0,.009],[-.255,.081,.086,0,.008],[-.212,.091,.095,0,.003],[-.155,.098,.102],[-.095,.099,.104],[-.041,.099,.103],[-.001,.093,.098],[.029,.077,.085],[.046,.047,.059]];
    loft('UpperSleeve' + side, arm, sleeve, team);
    const badge = [[-.191,.15],[-.172,.37],[-.092,.36],[-.074,.16]].map(([height, span]) => {
      const [width, depth] = sectionAt(sleeve, height);
      return [-1,0,1].map(step => {
        const angle = .44 + step * span;
        return new B.Vector3(side*(width+.003)*Math.cos(angle)**.87,height,(depth+.003)*Math.sin(angle)**.87);
      });
    });
    attach(B.MeshBuilder.CreateRibbon(prefix + 'SleeveBadge' + side, {pathArray: badge, sideOrientation: B.Mesh.DOUBLESIDE}, scene), arm, fleece);
    const elbow = pivot('Elbow' + side, arm, 0,-.26,0);
    elbows.push(elbow);
    loft('LowerSleeve' + side, elbow, [[-.246,.058,.061],[-.215,.064,.069],[-.164,.071,.078],[-.100,.078,.083],[-.050,.083,.086,0,.004],[-.005,.082,.087,0,.008],[.035,.073,.078,0,.008],[.047,.061,.065,0,.007]], team);
    loft('Cuff' + side, elbow, [[-.253,.055,.061],[-.243,.064,.068],[-.221,.069,.074],[-.209,.066,.073]], fleece);
    const hand = pivot('Wrist' + side, body, 0,0,0);
    hands.push(hand);
    loft('Glove' + side, hand, [[-.053,.035,.028],[-.037,.050,.035],[.020,.050,.036],[.047,.037,.030]], leather, {exponent:.70});
    for (let i = 0; i < 4; i++) {
      const y = -.037+i*.022;
      shape('FingerWrap' + side + i, hand, leather, [-side*.030,y,.027], [.044,.022,.036]);
      shape('FingerTip' + side + i, hand, skin, [-side*.012,y,.046], [.033,.020,.026]);
    }
    shape('Thumb' + side, hand, leather, [side*.040,.022,.020], [.036,.058,.037], [.25,0,-side*.45]);
    shape('ThumbTip' + side, hand, skin, [side*.034,.046,.035], [.029,.032,.027]);

    const leg = pivot('Hip' + side, body, side*.115,-.055,0);
    legs.push(leg);
    loft('Thigh' + side, leg, [[-.409,.076,.085,0,.012],[-.379,.087,.098,0,.013],[-.349,.091,.106,0,.010],[-.311,.098,.112,0,.005],[-.251,.106,.118],[-.172,.117,.130],[-.093,.125,.136],[-.035,.121,.126],[.037,.104,.109]], cloth);
    const cargo = pivot('Cargo' + side, leg, side*.109,-.183,.082);
    cargo.rotation.y = side*.89;
    loft('CargoPocket' + side, cargo, [[-.106,.048,.018,.003],[-.093,.069,.025,.006],[-.008,.071,.027,.007],[.046,.065,.025,.005],[.056,.050,.019,.002]], pocket, {exponent:.51});
    loft('CargoFlap' + side, cargo, [[.008,.060,.016,.025],[.015,.072,.023,.025],[.039,.071,.024,.023],[.047,.065,.016,.020]], thread, {exponent:.47});
    shape('CargoStripe' + side, cargo, team, [0,.020,.048], [.118,.009,.005], [0,0,0], true);
    shape('CargoPull' + side, cargo, team, [.018,-.042,.037], [.012,.090,.005], [0,0,side*.06], true);
    const knee = pivot('Knee' + side, leg, 0,-.36,0);
    knees.push(knee);
    loft('TrouserLeg' + side, knee, [[-.361,.071,.087],[-.343,.083,.093,-.005],[-.317,.091,.103,-.008],[-.295,.088,.100,-.004],[-.263,.093,.110],[-.215,.094,.111,.006],[-.151,.097,.113,.006],[-.087,.094,.108,.002,.005],[-.023,.092,.106,0,.013],[.015,.090,.103,0,.012],[.063,.075,.085,0,.010]], cloth);
    const foot = pivot('Ankle' + side, knee, 0,-.34,0);
    feet.push(foot);
    loft('BootUpper' + side, foot, [[-.094,.104,.153,.059],[-.076,.106,.155,.059],[-.052,.103,.145,.060],[-.023,.094,.126,.046],[.002,.084,.103,.027],[.035,.077,.093,.012],[.074,.079,.085,.008],[.097,.064,.071,.008]], leather, {exponent:.72});
    loft('BootCollar' + side, foot, [[.033,.076,.084,.006],[.045,.083,.088,.006],[.075,.083,.089,.006],[.086,.077,.084,.006]], pocket, {exponent:.74});
    loft('BootOutsole' + side, foot, [[-.111,.098,.148,.061],[-.104,.110,.158,.060],[-.087,.110,.159,.059]], rubber, {exponent:.69});
    loft('BootTeamTrim' + side, foot, [[-.091,.110,.158,.059],[-.085,.111,.160,.059],[-.077,.108,.157,.060]], team, {exponent:.69});
    curve('BootSideStripe' + side, foot, team, [[side*.096,-.077,.046],[side*.093,-.038,.011],[side*.083,.017,-.027],[side*.076,.020,-.065]], .005);
    for (let i = 0; i < 4; i++) {
      const y=.042-i*.022, z=.099+i*.025;
      curve('Lace' + side + i, foot, rubber, [[-.044,y,z-.006],[0,y+.002,z+.008],[.044,y,z-.006]], .0045);
    }
  }

  const weapon = pivot('Weapon', body, .055,.43,.20);
  shape('WeaponBody', weapon, leather, [0,0,.13], [.082,.105,.38], [0,0,0], true);
  shape('WeaponFront', weapon, pocket, [0,.012,.345], [.052,.052,.16], [0,0,0], true);
  shape('WeaponGrip', weapon, leather, [0,-.077,.045], [.065,.115,.065], [0,0,0], true);
  const magazine = pivot('Magazine', weapon, 0,-.064,.145);
  shape('MagazineShell', magazine, pocket, [0,-.052,0], [.063,.13,.073], [0,0,0], true);
  return {
    arms, legs, knees, elbows, hands, feet, body, head, weapon, magazine, owner: root,
    setTeam(color, accentColor) {
      team.diffuseColor = B.Color3.FromHexString(color);
      trim.diffuseColor = B.Color3.FromHexString(accentColor);
    },
    weaponId: 'rifle', weaponModels: {}, legacyWeaponMeshes: weapon.getChildMeshes(),
    phase: 0, recoil: 0, moveBlend: 0, runBlend: 0, lean: 0, stance: 0, dirX: 0, dirZ: 1, animTime: 0, animState: 'idle'
  };
}
