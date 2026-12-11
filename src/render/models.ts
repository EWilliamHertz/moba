import * as THREE from "three";
import { ENTITIES, type EntityId } from "../game/entities";
import type { Team } from "../game/sim";

export interface EntityRig {
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  baseHipY: number;
}

export interface BuiltModel {
  root: THREE.Group;
  spinner?: THREE.Object3D;
  rig?: EntityRig;
}

export interface HealthBar {
  group: THREE.Group;
  width: number;
  redraw: (ratio: number) => void;
}

const box = (w: number, h: number, d: number, material: THREE.Material): THREE.Mesh =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);

const cyl = (
  top: number,
  bottom: number,
  height: number,
  material: THREE.Material,
  segments = 10,
): THREE.Mesh => new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material);

const cone = (radius: number, height: number, material: THREE.Material, segments = 10): THREE.Mesh =>
  new THREE.Mesh(new THREE.ConeGeometry(radius, height, segments), material);

const ball = (radius: number, material: THREE.Material, segments = 12): THREE.Mesh =>
  new THREE.Mesh(new THREE.SphereGeometry(radius, segments, segments), material);

function lit(
  color: number,
  emissive = 0x000000,
  metalness = 0.25,
  roughness = 0.6,
  emissiveIntensity = 1,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    metalness,
    roughness,
    flatShading: true,
  });
}

function glow(color: number, intensity = 1.4): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.35,
    metalness: 0.1,
  });
}

const skin = () => lit(0xd8b08a, 0x1a0f08, 0.05, 0.85);
const leather = () => lit(0x141a22, 0x000000, 0.15, 0.85);

function buildArm(
  side: number,
  body: THREE.Material,
  accent: THREE.Material,
  y: number,
): THREE.Group {
  const arm = new THREE.Group();
  arm.position.set(side * 0.36, y, 0);
  const upper = box(0.15, 0.42, 0.18, body);
  upper.position.y = -0.2;
  const fore = box(0.13, 0.34, 0.16, accent);
  fore.position.y = -0.52;
  const hand = ball(0.085, skin(), 8);
  hand.position.y = -0.72;
  arm.add(upper, fore, hand);
  return arm;
}

function buildLeg(side: number, cloth: THREE.Material): THREE.Group {
  const leg = new THREE.Group();
  leg.position.set(side * 0.17, 0, 0);
  const thigh = box(0.18, 0.55, 0.2, cloth);
  thigh.position.y = -0.28;
  const boot = box(0.22, 0.14, 0.3, leather());
  boot.position.set(0, -0.6, 0.04);
  leg.add(thigh, boot);
  return leg;
}

function attachSpear(hand: THREE.Group, material: THREE.Material, glowMaterial: THREE.Material): void {
  const weapon = new THREE.Group();
  weapon.position.set(0, -0.72, 0.04);
  const shaft = cyl(0.022, 0.022, 1.9, material, 6);
  shaft.position.y = 0.05;
  const tip = cone(0.06, 0.28, glowMaterial, 6);
  tip.position.y = 1.12;
  const grip = box(0.07, 0.16, 0.09, leather());
  grip.position.y = -0.02;
  weapon.add(shaft, tip, grip);
  weapon.rotation.z = -0.08;
  hand.add(weapon);
}

function attachStaff(hand: THREE.Group, material: THREE.Material, glowMaterial: THREE.Material): void {
  const weapon = new THREE.Group();
  weapon.position.set(0, -0.72, 0.04);
  const shaft = cyl(0.028, 0.028, 1.6, material, 6);
  shaft.position.y = 0.22;
  const orb = ball(0.11, glowMaterial);
  orb.position.y = 1.04;
  weapon.add(shaft, orb);
  hand.add(weapon);
}

function attachBlade(hand: THREE.Group, accent: THREE.Material, glowMaterial: THREE.Material): void {
  const weapon = new THREE.Group();
  weapon.position.set(0, -0.72, 0.04);
  const blade = box(0.08, 1.2, 0.14, glowMaterial);
  blade.position.y = 0.6;
  const guard = box(0.34, 0.06, 0.12, accent);
  guard.position.y = 0;
  const grip = box(0.07, 0.2, 0.09, leather());
  grip.position.y = -0.11;
  weapon.add(blade, guard, grip);
  hand.add(weapon);
}

function attachShield(hand: THREE.Group, body: THREE.Material, glowMaterial: THREE.Material): void {
  const shield = new THREE.Group();
  shield.position.set(-0.02, -0.66, 0.08);
  const face = box(0.5, 0.62, 0.09, body);
  const boss = ball(0.1, glowMaterial, 8);
  boss.position.set(0, 0.03, -0.08);
  shield.add(face, boss);
  hand.add(shield);
}

function wings(torso: THREE.Group, feather: THREE.Material, glowMaterial: THREE.Material): void {
  for (const side of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(side * 0.3, 0.5, -0.2);
    for (let i = 0; i < 3; i++) {
      const blade = box(0.5 - i * 0.08, 0.03, 0.14, feather);
      blade.position.set(side * (0.24 + i * 0.2), 0.12 - i * 0.14, -0.02 - i * 0.08);
      blade.rotation.z = side * (0.3 + i * 0.16);
      wing.add(blade);
    }
    const tipGlow = ball(0.05, glowMaterial, 6);
    tipGlow.position.set(side * 0.62, -0.12, 0.02);
    wing.add(tipGlow);
    torso.add(wing);
  }
}

export function buildEntity(entityId: EntityId): BuiltModel {
  const def = ENTITIES[entityId];
  const root = new THREE.Group();
  const body = lit(def.color, def.color, 0.45, 0.42, 0.18);
  const accent = lit(def.accent, def.accent, 0.3, 0.35, 0.3);
  const cloth = lit(def.cloth, 0x000000, 0.1, 0.9);
  const glowMat = glow(def.accent);

  // Hips carry the legs, the torso carries the arms and head: a small rig the
  // scene can swing for walking and basic attacks.
  const hips = new THREE.Group();
  hips.position.y = 0.72;
  root.add(hips);

  const torso = new THREE.Group();
  hips.add(torso);
  const chest = box(0.56, 0.58, 0.34, body);
  chest.position.y = 0.3;
  const belt = box(0.6, 0.1, 0.38, accent);
  belt.position.y = 0;
  const plate = box(0.46, 0.28, 0.38, accent);
  plate.position.set(0, 0.4, 0);
  torso.add(chest, belt, plate);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.8;
  const skull = ball(0.16, skin());
  skull.position.y = 0.08;
  const helm = box(0.3, 0.18, 0.3, body);
  helm.position.y = 0.16;
  headGroup.add(skull, helm);
  torso.add(headGroup);

  const armL = buildArm(-1, body, accent, 0.52);
  const armR = buildArm(1, body, accent, 0.52);
  torso.add(armL, armR);
  const legL = buildLeg(-1, cloth);
  const legR = buildLeg(1, cloth);
  hips.add(legL, legR);

  if (entityId === "vanguard") {
    for (const side of [-1, 1]) {
      const pad = ball(0.17, accent, 8);
      pad.position.set(side * 0.4, 0.62, 0);
      torso.add(pad);
    }
    const crest = cone(0.08, 0.3, accent, 6);
    crest.position.y = 0.34;
    headGroup.add(crest);
    attachSpear(armR, leather(), glowMat);
    attachShield(armL, body, glowMat);
  } else if (entityId === "courier") {
    const hood = cone(0.24, 0.32, cloth, 8);
    hood.position.y = 0.24;
    headGroup.add(hood);
    wings(torso, accent, glowMat);
    attachStaff(armR, leather(), glowMat);
    const sash = box(0.5, 0.08, 0.4, accent);
    sash.position.y = -0.06;
    sash.rotation.z = 0.1;
    torso.add(sash);
  } else if (entityId === "seraph") {
    const skirt = cone(0.42, 0.6, cloth, 10);
    skirt.position.y = 0.06;
    hips.add(skirt);
    wings(torso, accent, glowMat);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.022, 8, 20), glowMat);
    halo.position.y = 0.34;
    halo.rotation.x = Math.PI / 2;
    headGroup.add(halo);
    attachStaff(armR, body, glowMat);
  } else {
    const crown = new THREE.Group();
    crown.position.y = 0.28;
    for (let i = 0; i < 3; i++) {
      const spike = cone(0.05, 0.2, accent, 5);
      spike.position.set((i - 1) * 0.11, 0.06, 0);
      crown.add(spike);
    }
    headGroup.add(crown);
    const cape = box(0.56, 0.95, 0.05, cloth);
    cape.position.set(0, 0.12, -0.22);
    cape.rotation.x = -0.08;
    torso.add(cape);
    attachBlade(armR, accent, glowMat);
  }

  // A personal light so the Entity reads against the dark lane; the rigged
  // Hyper3D armour is metal and needs it even more than the block model did.
  const lamp = new THREE.PointLight(def.accent, 1.35, 7, 2);
  lamp.position.set(0, 1.7, 0.4);
  root.add(lamp);

  return {
    root,
    rig: { hips, torso, head: headGroup, armL, armR, legL, legR, baseHipY: 0.72 },
  };
}

export function buildMinion(ranged: boolean, team: Team): BuiltModel {
  const color = team === "ally" ? 0xf2a900 : 0x9a6cff;
  const dark = team === "ally" ? 0x6b4b00 : 0x40216f;
  const body = lit(color, color, 0.3, 0.55, 0.22);
  const cloth = lit(dark, 0x000000, 0.2, 0.8);
  const glowMat = glow(color, 1.1);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.36;
  root.add(hips);

  const torso = new THREE.Group();
  hips.add(torso);
  const chest = box(0.34, 0.46, 0.28, body);
  chest.position.y = 0.2;
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.48;
  const headMesh = box(0.24, 0.2, 0.24, cloth);
  const eye = box(0.16, 0.04, 0.03, glowMat);
  eye.position.set(0, 0.02, 0.125);
  headGroup.add(headMesh, eye);
  torso.add(chest, headGroup);

  const armL = buildArm(-1, body, cloth, 0.34);
  const armR = buildArm(1, body, cloth, 0.34);
  armL.scale.setScalar(0.7);
  armR.scale.setScalar(0.7);
  torso.add(armL, armR);

  const legL = buildLeg(-1, cloth);
  const legR = buildLeg(1, cloth);
  legL.scale.setScalar(0.62);
  legR.scale.setScalar(0.62);
  legL.position.set(-0.1, 0, 0);
  legR.position.set(0.1, 0, 0);
  hips.add(legL, legR);

  if (ranged) {
    const stick = cyl(0.018, 0.018, 0.76, cloth, 5);
    stick.position.set(0, -0.2, 0.12);
    stick.rotation.x = -1.15;
    const orb = ball(0.06, glowMat, 6);
    orb.position.set(0, -0.5, 0.42);
    armR.add(stick, orb);
  } else {
    const shaft = cyl(0.018, 0.018, 1.02, cloth, 5);
    shaft.position.set(0, -0.16, 0.14);
    shaft.rotation.x = -1.25;
    const tip = cone(0.05, 0.16, glowMat, 5);
    tip.position.set(0, -0.62, 0.66);
    tip.rotation.x = -1.25;
    armR.add(shaft, tip);
  }

  return {
    root,
    rig: { hips, torso, head: headGroup, armL, armR, legL, legR, baseHipY: 0.36 },
  };
}

export function buildTower(team: Team): BuiltModel {
  const color = team === "ally" ? 0xf2a900 : 0x9a6cff;
  const stone = lit(0x44566c, 0x000000, 0.15, 0.85);
  const trim = lit(color, color, 0.3, 0.4, 0.35);
  const glowMat = glow(color, 1.6);
  const root = new THREE.Group();

  const base = cyl(1.5, 1.8, 0.5, stone, 12);
  base.position.y = 0.25;
  const plinth = cyl(1.1, 1.35, 0.35, trim, 10);
  plinth.position.y = 0.63;
  const shaft = cyl(0.55, 0.85, 2.3, stone, 10);
  shaft.position.y = 1.9;
  const collar = cyl(0.7, 0.7, 0.16, trim, 10);
  collar.position.y = 3.05;
  const crystals = new THREE.Group();
  crystals.position.y = 3.55;
  const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), glowMat);
  crystals.add(shard);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62 + i * 0.08, 0.018, 6, 24), glowMat);
    ring.rotation.x = Math.PI / 2 + i * 0.3;
    ring.rotation.y = i * 0.5;
    crystals.add(ring);
  }
  root.add(base, plinth, shaft, collar, crystals);
  return { root, spinner: crystals };
}

export function buildNexus(team: Team): BuiltModel {
  const color = team === "ally" ? 0xf2a900 : 0x9a6cff;
  const stone = lit(0x364355, 0x000000, 0.2, 0.85);
  const trim = lit(color, color, 0.3, 0.4, 0.35);
  const glowMat = glow(color, 1.8);
  const root = new THREE.Group();

  const base = cyl(2.9, 3.3, 0.5, stone, 16);
  base.position.y = 0.25;
  const ringLow = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.06, 8, 32), trim);
  ringLow.rotation.x = Math.PI / 2;
  ringLow.position.y = 0.55;
  const crystal = new THREE.Group();
  crystal.position.y = 2.1;
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.25), glowMat);
  crystal.add(core);
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.035, 6, 32), glowMat);
  ringA.rotation.x = Math.PI / 2.2;
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.025, 6, 32), glowMat);
  ringB.rotation.x = Math.PI / 1.7;
  ringB.rotation.y = 0.6;
  crystal.add(ringA, ringB);
  const spire = cone(0.12, 1.1, trim, 6);
  spire.position.y = 3.6;
  root.add(base, ringLow, crystal, spire);
  return { root, spinner: crystal };
}

export function buildNamePlate(text: string, team: Team): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  if (context) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = "700 40px ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = team === "ally" ? "#ffe6a3" : "#d8c6ff";
    context.shadowColor = "rgba(0,0,0,0.95)";
    context.shadowBlur = 12;
    context.fillText(text.slice(0, 18), 256, 52, 460);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
  );
  sprite.scale.set(3.2, 0.6, 1);
  sprite.renderOrder = 22;
  return sprite;
}

const HEALTH_WIDTH = 256;
const HEALTH_HEIGHT = 32;

/**
 * One bar per unit: a dark track, a team-coloured fill and nine black
 * dividers marking every tenth of the pool. Drawn to a canvas so there is no
 * second overlapping sprite above the Entity.
 */
export function buildHealthBar(team: Team, width: number): HealthBar {
  const canvas = document.createElement("canvas");
  canvas.width = HEALTH_WIDTH;
  canvas.height = HEALTH_HEIGHT;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
  );
  sprite.scale.set(width, width / 8, 1);
  sprite.renderOrder = 21;

  const redraw = (ratio: number) => {
    if (!context) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const innerWidth = HEALTH_WIDTH - 4;
    context.clearRect(0, 0, HEALTH_WIDTH, HEALTH_HEIGHT);
    context.fillStyle = "rgba(4, 7, 12, 0.94)";
    context.fillRect(0, 0, HEALTH_WIDTH, HEALTH_HEIGHT);
    context.fillStyle = "#1b2734";
    context.fillRect(2, 2, innerWidth, HEALTH_HEIGHT - 4);
    context.fillStyle = team === "ally" ? "#48e0a4" : "#ef5b6b";
    context.fillRect(2, 2, innerWidth * clamped, HEALTH_HEIGHT - 4);
    context.fillStyle = "rgba(255, 255, 255, 0.25)";
    context.fillRect(2, 2, innerWidth * clamped, 3);
    context.fillStyle = "rgba(0, 0, 0, 0.9)";
    for (let i = 1; i < 10; i++) {
      const x = Math.round((HEALTH_WIDTH / 10) * i);
      context.fillRect(x - 1, 0, 2, HEALTH_HEIGHT);
    }
    context.strokeStyle = "rgba(0, 0, 0, 0.95)";
    context.lineWidth = 2;
    context.strokeRect(1, 1, HEALTH_WIDTH - 2, HEALTH_HEIGHT - 2);
    texture.needsUpdate = true;
  };
  redraw(1);

  const group = new THREE.Group();
  group.add(sprite);
  return { group, width, redraw };
}


/**
 * Neutral jungle camp guardians. Block-built placeholders in the same palette
 * as the camp rings; the rigged GLB replaces them when it is available.
 */
export function buildCreep(model: string): BuiltModel {
  const root = new THREE.Group();
  const isPegasus = model === "pegasus";
  const bodyColor = isPegasus ? 0xd8a33f : 0x5b3f8f;
  const accentColor = isPegasus ? 0xffe6a3 : 0xc084fc;
  const body = lit(bodyColor, bodyColor, 0.35, 0.5, 0.18);
  const accent = lit(accentColor, accentColor, 0.3, 0.4, 0.4);
  const glowMat = glow(accentColor, 1.3);
  const hoof = leather();

  const hips = new THREE.Group();
  hips.position.y = isPegasus ? 1.15 : 0.95;
  root.add(hips);

  const torso = new THREE.Group();
  hips.add(torso);
  const barrel = box(isPegasus ? 0.72 : 0.86, isPegasus ? 0.62 : 0.7, 1.5, body);
  barrel.position.y = 0.05;
  torso.add(barrel);

  const head = new THREE.Group();
  head.position.set(0, isPegasus ? 0.42 : 0.24, 0.86);
  const skull = box(0.34, 0.32, 0.52, body);
  const muzzle = box(0.22, 0.2, 0.3, accent);
  muzzle.position.set(0, -0.06, 0.34);
  const eyeL = box(0.05, 0.06, 0.04, glowMat);
  const eyeR = eyeL.clone();
  eyeL.position.set(-0.14, 0.06, 0.24);
  eyeR.position.set(0.14, 0.06, 0.24);
  head.add(skull, muzzle, eyeL, eyeR);
  torso.add(head);

  const leg = (x: number, z: number, scale = 1): THREE.Group => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const shin = box(0.16 * scale, 0.9 * scale, 0.18 * scale, body);
    shin.position.y = -0.45 * scale;
    const foot = box(0.2 * scale, 0.16, 0.26 * scale, hoof);
    foot.position.y = -0.9 * scale;
    group.add(shin, foot);
    return group;
  };

  const armL = leg(-0.32, 0.52);
  const armR = leg(0.32, 0.52);
  const legL = leg(-0.32, -0.52);
  const legR = leg(0.32, -0.52);
  torso.add(armL, armR);
  hips.add(legL, legR);

  if (isPegasus) {
    const wingMaterial = lit(0xffe6a3, 0xffc247, 0.2, 0.55, 0.3);
    for (const side of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(side * 0.34, 0.3, -0.05);
      for (let i = 0; i < 3; i++) {
        const feather = box(0.72 - i * 0.12, 0.05, 0.2, wingMaterial);
        feather.position.set(side * (0.3 + i * 0.5), 0.12 + i * 0.16, -0.1);
        feather.rotation.z = side * (0.32 + i * 0.12);
        wing.add(feather);
      }
      torso.add(wing);
    }
    const mane = cone(0.16, 0.6, accent, 6);
    mane.position.set(0, 0.44, 0.5);
    mane.rotation.x = 0.8;
    torso.add(mane);
    const tail = box(0.16, 0.16, 0.7, accent);
    tail.position.set(0, 0.16, -0.9);
    tail.rotation.x = -0.3;
    torso.add(tail);
  } else {
    for (let i = 0; i < 4; i++) {
      const spike = cone(0.09, 0.42, accent, 5);
      spike.position.set(0, 0.5, 0.42 - i * 0.32);
      spike.rotation.x = -0.22;
      torso.add(spike);
    }
    const hornL = cone(0.06, 0.4, glowMat, 5);
    const hornR = cone(0.06, 0.4, glowMat, 5);
    hornL.position.set(-0.16, 0.4, 0.86);
    hornR.position.set(0.16, 0.4, 0.86);
    torso.add(hornL, hornR);
  }

  const lamp = new THREE.PointLight(accentColor, 1.4, 7, 2);
  lamp.position.set(0, 1.6, 0);
  root.add(lamp);

  return {
    root,
    rig: { hips, torso, head, armL, armR, legL, legR, baseHipY: hips.position.y },
  };
}
