import * as THREE from 'three';

// ==================== CONSTANTS ====================
const RIVAL_NAMES = [
  'DARK REAPER', 'THUNDER KING', 'BLAZE RIDER', 'SHADOW WOLF', 'STORM HUNTER',
  'IRON SNAKE', 'NIGHT FURY', 'GHOST RIDER', 'COBRA STRIKE', 'VIPER X',
  'RED PHOENIX', 'BLACK PANTHER', 'TURBO KING', 'STEEL HAWK', 'VENOM',
];
const SPLITS = [
  { name: '60 FT', distance: 18.288 },
  { name: '330 FT', distance: 100.584 },
  { name: '1/8 MILE', distance: 201.168 },
  { name: '1000 FT', distance: 304.8 },
  { name: '1/4 MILE', distance: 402.336 },
];
const CAMERA_MODES = ['chase', 'behind', 'side', 'front', 'top', 'cinematic'];
const CAMERA_LABELS = {
  chase: 'CHASE', behind: 'BEHIND', side: 'SIDE',
  front: 'FRONT', top: 'TOP', cinematic: 'CINE',
};
const MAX_KMH = 400;

// ==================== STATE ====================
const STATE = {
  screen: 'name',
  coins: 150,
  raceDistance: 400,
  playerName: '',
  bike: { color: '#39ff14', exhaust: 0, wheelSize: 1, spoiler: false },
  upgrades: { speed: 1, accel: 1, handling: 1 },
  keys: {},
  gasHeld: false,
  brakeHeld: false,
  cameraMode: 0,
};

const RACE = {
  state: 'idle',      // idle | countdown | racing | finished
  countdown: 3,
  lastCountdownInt: 3,
  distance: 400,
  raceTime: 0,
  player: null, ai: null,
  playerFinished: false, aiFinished: false,
  playerFinishTime: 0, aiFinishTime: 0,
  playerFinalSpeed: 0, aiFinalSpeed: 0,
  playerReaction: null,
  playerSplits: SPLITS.map(() => null),
  aiSplits: SPLITS.map(() => null),
  winner: null,
  lastCamMode: -1,
};

// ==================== SAVE / LOAD ====================
function load() {
  try {
    const d = JSON.parse(localStorage.getItem('motodrag') || '{}');
    if (d.coins != null) STATE.coins = d.coins;
    if (d.bike) STATE.bike = { ...STATE.bike, ...d.bike };
    if (d.upgrades) STATE.upgrades = { ...STATE.upgrades, ...d.upgrades };
    if (d.raceDistance) STATE.raceDistance = d.raceDistance;
    if (d.playerName) STATE.playerName = d.playerName;
  } catch (e) {}
  if (STATE.playerName) STATE.screen = 'menu';
}
function save() {
  localStorage.setItem('motodrag', JSON.stringify({
    coins: STATE.coins, bike: STATE.bike,
    upgrades: STATE.upgrades, raceDistance: STATE.raceDistance,
    playerName: STATE.playerName,
  }));
}
load();

// ==================== RENDERER ====================
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// ==================== SHOWROOM ====================
const showScene = new THREE.Scene();
showScene.background = new THREE.Color(0x0a0a1a);
const showCam = new THREE.PerspectiveCamera(45, innerWidth/innerHeight, 0.1, 100);
showCam.position.set(3.5, 2.5, 5);
showCam.lookAt(0, 1, 0);

showScene.add(new THREE.AmbientLight(0x8888ff, 0.4));
const sp1 = new THREE.SpotLight(0xffffff, 100);
sp1.position.set(5, 10, 5); sp1.angle = Math.PI/5; sp1.penumbra = 0.6;
sp1.castShadow = true;
showScene.add(sp1);
const sp2 = new THREE.SpotLight(0x00ff88, 50);
sp2.position.set(-5, 8, -5); sp2.angle = Math.PI/5; sp2.penumbra = 0.6;
showScene.add(sp2);
const sp3 = new THREE.SpotLight(0xff3355, 30);
sp3.position.set(0, 6, -6); sp3.angle = Math.PI/5; sp3.penumbra = 0.6;
showScene.add(sp3);

const platform = new THREE.Mesh(
  new THREE.CylinderGeometry(2.5, 2.7, 0.2, 48),
  new THREE.MeshStandardMaterial({ color: 0x1a1a3e, metalness: 0.7, roughness: 0.3 })
);
platform.receiveShadow = true;
showScene.add(platform);

const platformRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.6, 0.05, 8, 48),
  new THREE.MeshBasicMaterial({ color: 0x00d4ff })
);
platformRing.rotation.x = Math.PI/2;
platformRing.position.y = 0.15;
showScene.add(platformRing);

// ==================== RACE SCENE ====================
const raceScene = new THREE.Scene();
raceScene.background = new THREE.Color(0x87CEEB);
raceScene.fog = new THREE.Fog(0x87CEEB, 80, 280);
const raceCam = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, 0.1, 500);

raceScene.add(new THREE.AmbientLight(0xffffff, 0.65));
const sun = new THREE.DirectionalLight(0xffffff, 1.3);
sun.position.set(30, 60, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50 });
raceScene.add(sun);
raceScene.add(sun.target);

const grass = new THREE.Mesh(
  new THREE.PlaneGeometry(1000, 1000),
  new THREE.MeshStandardMaterial({ color: 0x3a8c3a })
);
grass.rotation.x = -Math.PI/2;
grass.position.y = -0.02;
grass.receiveShadow = true;
raceScene.add(grass);

// ==================== BIKE FACTORY ====================
function makeBike(color) {
  const g = new THREE.Group();
  const bodyMat  = new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.35 });
  const darkMat  = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.2 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });

  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.15, 20);
  wheelGeo.rotateZ(Math.PI/2);
  const rearW = new THREE.Mesh(wheelGeo, wheelMat);
  rearW.position.set(0, 0.35, -0.75); rearW.castShadow = true; g.add(rearW);
  const frontW = new THREE.Mesh(wheelGeo.clone(), wheelMat);
  frontW.position.set(0, 0.35, 0.75); frontW.castShadow = true; g.add(frontW);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.35, 1.2), bodyMat);
  body.position.set(0, 0.7, 0); body.castShadow = true; g.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.5), bodyMat);
  nose.position.set(0, 0.78, 0.65); nose.castShadow = true; g.add(nose);

  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.12, 0.15),
    new THREE.MeshStandardMaterial({ color: 0x111122, metalness: 0.8,
      roughness: 0.1, transparent: true, opacity: 0.7 })
  );
  shield.position.set(0, 0.95, 0.6); shield.rotation.x = -0.3; g.add(shield);

  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), bodyMat);
  tank.scale.set(1, 0.75, 1.5); tank.position.set(0, 0.9, 0.15);
  tank.castShadow = true; g.add(tank);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.55), darkMat);
  seat.position.set(0, 0.92, -0.35); g.add(seat);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.3), bodyMat);
  tail.position.set(0, 0.85, -0.85); tail.rotation.x = 0.15; g.add(tail);

  const fork = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.07), metalMat);
  fork.position.set(0, 0.62, 0.72); fork.rotation.x = -0.25; g.add(fork);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.05), darkMat);
  bar.position.set(0, 1.0, 0.62); g.add(bar);

  const rider = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.16, 0.35, 4, 8),
    new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 })
  );
  rider.position.set(0, 1.15, -0.1); rider.castShadow = true; g.add(rider);

  const riderHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.3, roughness: 0.4 })
  );
  riderHead.position.set(0, 1.6, -0.1); riderHead.castShadow = true; g.add(riderHead);

  const exhaust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.08, 0.45, 8), metalMat
  );
  exhaust.rotation.x = Math.PI/2;
  exhaust.position.set(0.25, 0.5, -0.85); g.add(exhaust);

  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.25), bodyMat);
  spoiler.position.set(0, 1.05, -0.95); spoiler.castShadow = true; g.add(spoiler);

  g.userData = { bodyMat, rearWheel: rearW, frontWheel: frontW, exhaust, spoiler };
  return g;
}

function applyMods(bike) {
  bike.userData.bodyMat.color.set(STATE.bike.color);
  bike.userData.spoiler.visible = STATE.bike.spoiler;
  bike.userData.rearWheel.scale.setScalar(STATE.bike.wheelSize);
  bike.userData.frontWheel.scale.setScalar(STATE.bike.wheelSize);
  const ex = bike.userData.exhaust;
  if (STATE.bike.exhaust === 1) { ex.scale.y = 1.6; ex.position.z = -0.95; }
  else                          { ex.scale.y = 1;   ex.position.z = -0.8; }
}

// ==================== NAME SPRITE ====================
function makeNameSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');

  // Background pill
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  const pad = 16, rad = 30;
  ctx.beginPath();
  ctx.moveTo(pad + rad, pad);
  ctx.lineTo(c.width - pad - rad, pad);
  ctx.quadraticCurveTo(c.width - pad, pad, c.width - pad, pad + rad);
  ctx.lineTo(c.width - pad, c.height - pad - rad);
  ctx.quadraticCurveTo(c.width - pad, c.height - pad, c.width - pad - rad, c.height - pad);
  ctx.lineTo(pad + rad, c.height - pad);
  ctx.quadraticCurveTo(pad, c.height - pad, pad, c.height - pad - rad);
  ctx.lineTo(pad, pad + rad);
  ctx.quadraticCurveTo(pad, pad, pad + rad, pad);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Text
  ctx.font = 'bold 52px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 20;
  ctx.fillStyle = color;
  ctx.fillText(text.slice(0, 14), c.width/2, c.height/2 + 4);

  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.8, 1);
  return sprite;
}

function updateNameSprite(bike, text, color) {
  if (bike.userData.nameSprite) {
    bike.remove(bike.userData.nameSprite);
    if (bike.userData.nameSprite.material.map) bike.userData.nameSprite.material.map.dispose();
    bike.userData.nameSprite.material.dispose();
  }
  const sprite = makeNameSprite(text, color);
  sprite.position.y = 2.6;
  bike.add(sprite);
  bike.userData.nameSprite = sprite;
}

// ==================== BIKES ====================
const showBike = makeBike(STATE.bike.color);
showBike.position.y = 0.15;
showScene.add(showBike);

const raceBike = makeBike(STATE.bike.color);
raceScene.add(raceBike);

const aiBike = makeBike(0xff2244);
raceScene.add(aiBike);

// ==================== TRACK ====================
let trackGroup = null;
function makeTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.4, 2, 8),
    new THREE.MeshStandardMaterial({ color: 0x5a3a1a })
  );
  trunk.position.y = 1; trunk.castShadow = true; g.add(trunk);
  const leaves = new THREE.Mesh(
    new THREE.ConeGeometry(1.5, 3, 8),
    new THREE.MeshStandardMaterial({ color: 0x2a8a2a })
  );
  leaves.position.y = 3.5; leaves.castShadow = true; g.add(leaves);
  return g;
}

function buildDragTrack(distance) {
  if (trackGroup) {
    raceScene.remove(trackGroup);
    trackGroup.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
  trackGroup = new THREE.Group();

  const roadLen = distance + 200;
  const roadCz = distance / 2 - 50;

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(10, roadLen),
    new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.95 })
  );
  road.rotation.x = -Math.PI/2; road.position.z = roadCz;
  road.receiveShadow = true; trackGroup.add(road);

  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-4.8, 4.8].forEach(x => {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.15, roadLen), whiteMat);
    line.rotation.x = -Math.PI/2; line.position.set(x, 0.01, roadCz);
    trackGroup.add(line);
  });

  for (let z = -50; z < distance + 50; z += 4) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 2), whiteMat);
    dash.rotation.x = -Math.PI/2; dash.position.set(0, 0.01, z);
    trackGroup.add(dash);
  }

  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 0.4),
    new THREE.MeshBasicMaterial({ color: 0x00ff00 })
  );
  startLine.rotation.x = -Math.PI/2; startLine.position.set(0, 0.02, 0);
  trackGroup.add(startLine);

  const blackMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  for (let i = 0; i < 20; i++) for (let j = 0; j < 2; j++) {
    const tile = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      (i + j) % 2 === 0 ? whiteMat : blackMat
    );
    tile.rotation.x = -Math.PI/2;
    tile.position.set(-5 + i * 0.5, 0.02, distance + j * 0.5);
    trackGroup.add(tile);
  }

  // Finish arch
  const archMat = new THREE.MeshStandardMaterial({ color: 0xffcc00, metalness: 0.7, roughness: 0.3 });
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 5, 8), archMat);
  postL.position.set(-5, 2.5, distance); postL.castShadow = true; trackGroup.add(postL);
  const postR = postL.clone(); postR.position.x = 5; trackGroup.add(postR);
  const top = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.4, 0.4), archMat);
  top.position.set(0, 5, distance); top.castShadow = true; trackGroup.add(top);

  // Distance markers
  for (let d = 50; d < distance; d += 50) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 2, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xffcc00 })
    );
    m.position.set(5.5, 1, d); m.castShadow = true; trackGroup.add(m);
  }

  for (let i = 0; i < 60; i++) {
    const z = -50 + Math.random() * (distance + 100);
    const x = (Math.random() > 0.5 ? 1 : -1) * (15 + Math.random() * 30);
    const t = makeTree();
    t.position.set(x, 0, z);
    t.scale.setScalar(0.8 + Math.random() * 0.7);
    trackGroup.add(t);
  }

  raceScene.add(trackGroup);
}

// ==================== STATS ====================
const getMaxSpeed = () => (30 + (STATE.upgrades.speed - 1) * 8) * (1 + (STATE.upgrades.handling - 1) * 0.03);
const getAccel    = () => (12 + (STATE.upgrades.accel - 1) * 4) * (1 + (STATE.upgrades.handling - 1) * 0.06);

// ==================== RACE FLOW ====================
function startRace(distance) {
  RACE.distance = distance;
  RACE.state = 'countdown';
  RACE.countdown = 3;
  RACE.lastCountdownInt = 3;
  RACE.raceTime = 0;
  RACE.playerFinished = false;
  RACE.aiFinished = false;
  RACE.playerFinishTime = 0;
  RACE.aiFinishTime = 0;
  RACE.playerFinalSpeed = 0;
  RACE.aiFinalSpeed = 0;
  RACE.playerReaction = null;
  RACE.playerSplits = SPLITS.map(() => null);
  RACE.aiSplits = SPLITS.map(() => null);
  RACE.winner = null;
  RACE.lastCamMode = -1;

  const rivalName = RIVAL_NAMES[Math.floor(Math.random() * RIVAL_NAMES.length)];

  RACE.player = { z: 0, velocity: 0, bike: raceBike };
  const baseSpeed = getMaxSpeed();
  const baseAccel = getAccel();
  RACE.ai = {
    z: 0, velocity: 0, bike: aiBike,
    name: rivalName,
    maxSpeed: baseSpeed * (0.85 + Math.random() * 0.25),
    accel:    baseAccel * (0.9  + Math.random() * 0.2),
    reactionTime: 0.15 + Math.random() * 0.35,
  };

  raceBike.position.set(-2.5, 0, 0);
  raceBike.rotation.set(0, 0, 0);
  aiBike.position.set(2.5, 0, 0);
  aiBike.rotation.set(0, 0, 0);
  [raceBike, aiBike].forEach(b => {
    b.userData.rearWheel.rotation.x = 0;
    b.userData.frontWheel.rotation.x = 0;
  });

  buildDragTrack(distance);
  applyMods(raceBike);
  updateNameSprite(raceBike, STATE.playerName || 'YOU', '#39ff14');
  updateNameSprite(aiBike, rivalName, '#ff3355');

  raceCam.position.set(-6, 4, -9);
  raceCam.lookAt(-2.5, 1.2, 4);
  raceCam.rotateZ(0.08);

  STATE.screen = 'race';
  updateUI();
  showCountdown('3');
}

function updateCountdown(dt) {
  RACE.countdown -= dt;
  const c = Math.ceil(RACE.countdown);
  if (c > 0 && c !== RACE.lastCountdownInt) {
    RACE.lastCountdownInt = c;
    showCountdown(String(c));
  }
  if (RACE.countdown <= 0) {
    RACE.state = 'racing';
    RACE.raceTime = 0;
    showCountdown('GO!');
    setTimeout(hideCountdown, 700);
  }
}

function updatePlayerDrag(dt) {
  const K = STATE.keys, p = RACE.player;
  const gas = K['KeyW'] || K['ArrowUp'] || STATE.gasHeld;
  const brake = K['KeyS'] || K['ArrowDown'] || STATE.brakeHeld;

  if (RACE.playerReaction === null && gas) {
    RACE.playerReaction = RACE.raceTime;
  }

  if (gas && RACE.playerReaction !== null) {
    p.velocity = Math.min(getMaxSpeed(), p.velocity + getAccel() * dt);
  } else {
    p.velocity = Math.max(0, p.velocity - getAccel() * 0.3 * dt);
  }
  if (brake) p.velocity = Math.max(0, p.velocity - getAccel() * 1.5 * dt);

  p.z += p.velocity * dt;
  p.bike.position.z = p.z;

  const wr = p.velocity * dt / 0.35;
  p.bike.userData.rearWheel.rotation.x += wr;
  p.bike.userData.frontWheel.rotation.x += wr;

  SPLITS.forEach((s, i) => {
    if (s.distance < RACE.distance && RACE.playerSplits[i] === null && p.z >= s.distance) {
      RACE.playerSplits[i] = RACE.raceTime;
    }
  });
}

function updateAI(dt) {
  const ai = RACE.ai;
  if (RACE.raceTime < ai.reactionTime) return;
  ai.velocity = Math.min(ai.maxSpeed, ai.velocity + ai.accel * dt);
  ai.z += ai.velocity * dt;
  ai.bike.position.z = ai.z;
  const wr = ai.velocity * dt / 0.35;
  ai.bike.userData.rearWheel.rotation.x += wr;
  ai.bike.userData.frontWheel.rotation.x += wr;

  SPLITS.forEach((s, i) => {
    if (s.distance < RACE.distance && RACE.aiSplits[i] === null && ai.z >= s.distance) {
      RACE.aiSplits[i] = RACE.raceTime;
    }
  });
}

// ==================== CAMERA ====================
function getCameraParams(mode, p, sf) {
  const b = p.bike.position;
  switch (mode) {
    case 'chase':
      return {
        pos: new THREE.Vector3(b.x - 3.5, 3 + sf*0.7, b.z - (7 + sf*2)),
        lookAt: new THREE.Vector3(b.x, 1.2, b.z + 4),
        dutch: 0.08,
      };
    case 'behind':
      return {
        pos: new THREE.Vector3(b.x, 3.5 + sf*0.7, b.z - (6.5 + sf*2)),
        lookAt: new THREE.Vector3(b.x, 1.2, b.z + 8),
        dutch: 0,
      };
    case 'side':
      return {
        pos: new THREE.Vector3(b.x - 8, 2.5, b.z + 2),
        lookAt: new THREE.Vector3(b.x, 1, b.z),
        dutch: 0.05,
      };
    case 'front':
      return {
        pos: new THREE.Vector3(b.x - 1, 2.5, b.z + 9),
        lookAt: new THREE.Vector3(b.x, 1, b.z),
        dutch: 0.05,
      };
    case 'top':
      return {
        pos: new THREE.Vector3(b.x, 18, b.z - 2),
        lookAt: new THREE.Vector3(b.x, 0, b.z + 2),
        dutch: 0,
      };
    case 'cinematic':
      return {
        pos: new THREE.Vector3(b.x - 4.5, 1.3, b.z - 5.5),
        lookAt: new THREE.Vector3(b.x + 0.5, 1.5, b.z + 2),
        dutch: 0.12,
      };
  }
}

function updateRaceCamera(dt) {
  if (!RACE.player) return;
  const p = RACE.player;
  const sf = Math.min(1, p.velocity / Math.max(getMaxSpeed(), 1));
  const mode = CAMERA_MODES[STATE.cameraMode];
  const { pos, lookAt, dutch } = getCameraParams(mode, p, sf);

  const modeChanged = RACE.lastCamMode !== STATE.cameraMode;
  RACE.lastCamMode = STATE.cameraMode;
  raceCam.position.lerp(pos, modeChanged ? 0.5 : 0.15);
  raceCam.lookAt(lookAt);
  if (dutch) raceCam.rotateZ(dutch);
}

function updateSun() {
  const p = RACE.player.bike.position;
  sun.position.set(p.x + 30, 60, p.z + 30);
  sun.target.position.set(p.x, 0, p.z);
  sun.target.updateMatrixWorld();
}

// ==================== RACE UPDATE ====================
function updateRace(dt) {
  if (RACE.state === 'countdown') {
    updateCountdown(dt);
    updateRaceCamera(dt);
    updateSun();
    return;
  }
  if (RACE.state !== 'racing') return;

  RACE.raceTime += dt;
  updatePlayerDrag(dt);
  updateAI(dt);
  updateRaceCamera(dt);
  updateSun();

  if (!RACE.playerFinished && RACE.player.z >= RACE.distance) {
    RACE.playerFinished = true;
    RACE.playerFinishTime = RACE.raceTime;
    RACE.playerFinalSpeed = RACE.player.velocity;
  }
  if (!RACE.aiFinished && RACE.ai.z >= RACE.distance) {
    RACE.aiFinished = true;
    RACE.aiFinishTime = RACE.raceTime;
    RACE.aiFinalSpeed = RACE.ai.velocity;
  }

  if (!RACE.winner) {
    if (RACE.playerFinished) RACE.winner = 'player';
    else if (RACE.aiFinished) RACE.winner = 'ai';
  }

  if ((RACE.playerFinished && RACE.aiFinished) || RACE.raceTime > 30) {
    if (!RACE.winner) {
      RACE.winner = RACE.player.z > RACE.ai.z ? 'player' : 'ai';
    }
    finishRace();
    return;
  }

  updateRaceHUD();
}

function updateRaceHUD() {
  const p = RACE.player, ai = RACE.ai;
  document.getElementById('timeVal').textContent = RACE.raceTime.toFixed(3);

  const pProgress = Math.min(100, (p.z / RACE.distance) * 100);
  const rProgress = Math.min(100, (ai.z / RACE.distance) * 100);
  document.getElementById('distBar').style.width = pProgress + '%';
  document.getElementById('playerMarker').style.left = `calc(${pProgress}% - 2px)`;
  document.getElementById('rivalMarker').style.left = `calc(${rProgress}% - 2px)`;
  document.getElementById('distLabel').textContent =
    `${Math.round(p.z)} / ${RACE.distance} m`;
  document.getElementById('raceCoins').textContent = STATE.coins;

  const speedKmh = p.velocity * 5;
  const fraction = Math.min(1, speedKmh / MAX_KMH);
  const angle = -135 + fraction * 270;
  document.getElementById('needle').setAttribute('transform', `rotate(${angle} 110 110)`);

  const C = 2 * Math.PI * 95;
  const ARC_MAX = C * 0.75;
  document.getElementById('speedArc').setAttribute('stroke-dasharray', `${ARC_MAX * fraction} ${C}`);
  document.getElementById('speedNum').textContent = Math.round(speedKmh);
}

// ==================== FINISH ====================
function finishRace() {
  RACE.state = 'finished';
  const won = RACE.winner === 'player';
  const coins = won ? 100 : 30;
  STATE.coins += coins;
  save();
  renderTimeslip(won);
  STATE.screen = 'result';
  updateUI();
}

function renderTimeslip(won) {
  document.getElementById('resultTitle').textContent = won ? '🏆 WIN!' : '💀 LOSE';
  document.getElementById('resultTitle').className = won ? 'win' : 'lose';

  document.getElementById('tsPlayerName').textContent = STATE.playerName || 'YOU';
  document.getElementById('tsRivalName').textContent = RACE.ai.name;

  const tbody = document.getElementById('tsBody');
  tbody.innerHTML = '';

  // Reaction
  addRow(tbody, 'REACTION',
    RACE.playerReaction != null ? RACE.playerReaction.toFixed(3) + 's' : '—',
    RACE.ai.reactionTime.toFixed(3) + 's',
    RACE.playerReaction != null && RACE.playerReaction < RACE.ai.reactionTime
  );

  // Splits
  const activeSplits = SPLITS.filter(s => s.distance < RACE.distance);
  activeSplits.forEach((split) => {
    const idx = SPLITS.indexOf(split);
    const pT = RACE.playerSplits[idx];
    const rT = RACE.aiSplits[idx];
    addRow(tbody, split.name,
      pT != null ? pT.toFixed(3) + 's' : '—',
      rT != null ? rT.toFixed(3) + 's' : '—',
      pT != null && rT != null && pT < rT
    );
  });

  // Final
  addRow(tbody, `FINAL (${RACE.distance}m)`,
    RACE.playerFinished ? RACE.playerFinishTime.toFixed(3) + 's' : 'DNF',
    RACE.aiFinished ? RACE.aiFinishTime.toFixed(3) + 's' : 'DNF',
    won
  );

  // Trap speed
  addRow(tbody, 'TRAP SPEED',
    Math.round(RACE.playerFinalSpeed * 5) + ' km/h',
    Math.round(RACE.aiFinalSpeed * 5) + ' km/h',
    RACE.playerFinalSpeed > RACE.aiFinalSpeed
  );
}

function addRow(tbody, label, pVal, rVal, playerBetter) {
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td class="ts-label">${label}</td>
    <td class="${playerBetter ? 'better' : ''}">${pVal}</td>
    <td class="${playerBetter ? '' : 'better'}">${rVal}</td>
  `;
  tbody.appendChild(tr);
}

// ==================== COUNTDOWN UI ====================
function showCountdown(text) {
  const el = document.getElementById('countdown');
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}
function hideCountdown() {
  document.getElementById('countdown').classList.remove('show');
}

// ==================== UI UPDATE ====================
function updateUI() {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(STATE.screen)?.classList.add('active');

  document.querySelectorAll('.coins-val').forEach(el => el.textContent = STATE.coins);
  document.querySelectorAll('.player-name').forEach(el =>
    el.textContent = STATE.playerName || 'Racer');

  document.getElementById('speedLv').textContent = STATE.upgrades.speed;
  document.getElementById('accelLv').textContent = STATE.upgrades.accel;
  document.getElementById('handlingLv').textContent = STATE.upgrades.handling;
  document.getElementById('colorPicker').value = STATE.bike.color;
  document.getElementById('exhaustSelect').value = String(STATE.bike.exhaust);
  document.getElementById('wheelSelect').value = String(STATE.bike.wheelSize);
  document.getElementById('spoilerCheck').checked = STATE.bike.spoiler;

  document.querySelectorAll('[data-distance]').forEach(btn => {
    btn.classList.toggle('active', +btn.dataset.distance === STATE.raceDistance);
  });

  const camLabel = document.getElementById('camLabel');
  if (camLabel) camLabel.textContent = CAMERA_LABELS[CAMERA_MODES[STATE.cameraMode]];
}

// ==================== EVENT LISTENERS ====================
document.body.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (btn) {
    const a = btn.dataset.action;
    if (a === 'saveName') {
      const name = document.getElementById('nameInput').value.trim().toUpperCase();
      if (!name) { document.getElementById('nameInput').focus(); return; }
      STATE.playerName = name;
      STATE.screen = 'menu';
      save(); updateUI();
    }
    else if (a === 'race')     startRace(STATE.raceDistance);
    else if (a === 'garage')   { STATE.screen = 'garage'; updateUI(); }
    else if (a === 'back')     { STATE.screen = 'menu'; updateUI(); }
    else if (a === 'exitRace') { RACE.state = 'idle'; STATE.screen = 'menu'; updateUI(); }
    else if (a === 'rematch')  startRace(RACE.distance);
    else if (a === 'cycleCamera') {
      STATE.cameraMode = (STATE.cameraMode + 1) % CAMERA_MODES.length;
      document.getElementById('camLabel').textContent = CAMERA_LABELS[CAMERA_MODES[STATE.cameraMode]];
    }
    else if (a === 'upgrade') {
      const t = btn.dataset.type;
      const cost = STATE.upgrades[t] * 50;
      if (STATE.coins >= cost && STATE.upgrades[t] < 5) {
        STATE.coins -= cost;
        STATE.upgrades[t]++;
        save(); updateUI();
      }
    }
    return;
  }
  const distBtn = e.target.closest('[data-distance]');
  if (distBtn) {
    STATE.raceDistance = +distBtn.dataset.distance;
    save(); updateUI();
  }
});

document.getElementById('nameInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.querySelector('[data-action="saveName"]').click();
});

const refreshMods = () => { applyMods(showBike); applyMods(raceBike); save(); };
document.getElementById('colorPicker').addEventListener('input', e => { STATE.bike.color = e.target.value; refreshMods(); });
document.getElementById('exhaustSelect').addEventListener('change', e => { STATE.bike.exhaust = +e.target.value; refreshMods(); });
document.getElementById('wheelSelect').addEventListener('change', e => { STATE.bike.wheelSize = parseFloat(e.target.value); refreshMods(); });
document.getElementById('spoilerCheck').addEventListener('change', e => { STATE.bike.spoiler = e.target.checked; refreshMods(); });

// Touch controls
function bindHold(el, onPress, onRelease) {
  if (!el) return;
  const press = (e) => { e.preventDefault(); onPress(); el.classList.add('held'); };
  const release = () => { onRelease(); el.classList.remove('held'); };
  el.addEventListener('pointerdown', press);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('pointercancel', release);
}
bindHold(document.getElementById('gasBtn'), () => STATE.gasHeld = true, () => STATE.gasHeld = false);
bindHold(document.getElementById('brakeBtn'), () => STATE.brakeHeld = true, () => STATE.brakeHeld = false);

addEventListener('keydown', e => {
  STATE.keys[e.code] = true;
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { STATE.keys[e.code] = false; });

// ==================== ANIMATION LOOP ====================
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (STATE.screen === 'race' || STATE.screen === 'result') {
    if (RACE.state === 'countdown' || RACE.state === 'racing') updateRace(dt);
    renderer.render(raceScene, raceCam);
  } else {
    showBike.rotation.y += dt * 0.6;
    showCam.position.x = 3.5 * Math.cos(clock.elapsedTime * 0.15) + 0;
    showCam.position.z = 5 * Math.cos(clock.elapsedTime * 0.15) + 5;
    showCam.lookAt(0, 1, 0);
    renderer.render(showScene, showCam);
  }
}
animate();

addEventListener('resize', () => {
  [showCam, raceCam].forEach(c => {
    c.aspect = innerWidth / innerHeight;
    c.updateProjectionMatrix();
  });
  renderer.setSize(innerWidth, innerHeight);
});

applyMods(showBike);
applyMods(raceBike);
updateUI();
