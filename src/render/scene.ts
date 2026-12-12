import * as THREE from "three";
import { HUBS, MAP, applyMap, laneZAt, type MapId } from "../game/config";
import { ENTITIES, type EntityId } from "../game/entities";
import { allUnits, type Projectile, type Team, type Unit, type World } from "../game/sim";
import { v2, type Vec2 } from "../game/math";
import {
  buildCreep,
  buildHealthBar,
  buildEntity,
  buildMinion,
  buildNamePlate,
  buildNexus,
  buildTower,
  type BuiltModel,
  type HealthBar,
  type EntityRig,
} from "./models";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createEntityAvatar, entityModelReady, type EntityAvatar } from "./entityModels";

interface UnitView {
  root: THREE.Group;
  bar: HealthBar;
  kind: Unit["kind"];
  team: Team;
  height: number;
  spinner?: THREE.Object3D;
  rig?: EntityRig;
  walkPhase: number;
  swing: number;
  moving: boolean;
  lastX: number;
  lastZ: number;
  lastAttackReadyAt: number;
  swingUntil: number;
  /** Rigged Hyper3D avatar; the procedural rig is the fallback until it loads. */
  avatar: EntityAvatar | null;
  modelId?: string;
  nextAvatarAttempt: number;
  attackUntil: number;
  /** Last cast time already turned into a cast pose. */
  lastCastAt: number;
  /** Last Rite already turned into its choreography. */
  lastRiteAt: number;
}

interface ProjectileView {
  group: THREE.Group;
  core: THREE.Mesh;
  trail: THREE.Line;
  kind: Projectile["kind"];
}

interface ImpactView {
  group: THREE.Group;
  bornAt: number;
  until: number;
}

const SHOT_CAPACITY = 64;

function blastColor(blast: { kind: string; team: Team; tint?: number }): number {
  // Support effects keep their readable semantic colour; damage spells carry
  // their caster's own tint so the four kits never look alike.
  if (blast.kind === "heal") return 0x66e6a4;
  if (blast.kind === "shield") return 0x6ff2e2;
  if (blast.kind === "haste") return 0xffb454;
  if (blast.tint !== undefined) return blast.tint;
  return blast.team === "ally" ? 0xffc14d : 0xb18bff;
}

/** A road following a lane centreline, `halfWidth` to either side. */
function laneRibbon(laneZ: number, halfWidth: number, y: number): THREE.BufferGeometry {
  const steps = 66;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = MAP.minX + ((MAP.maxX - MAP.minX) * i) / steps;
    const z = laneZAt(laneZ, x);
    const slope = laneZAt(laneZ, x + 0.5) - laneZAt(laneZ, x - 0.5);
    const length = Math.hypot(1, slope);
    const nx = -slope / length;
    const nz = 1 / length;
    positions.push(x - nx * halfWidth, y, z - nz * halfWidth);
    positions.push(x + nx * halfWidth, y, z + nz * halfWidth);
    if (i < steps) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export type SceneQuality = "high" | "toaster";

export class SceneView {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private raycaster = new THREE.Raycaster();
  private focus = new THREE.Vector3(-20, 0, 0);
  private zoom = 1;
  /** Camera offset from the Entity, driven by edge steering (x, z). */
  private panOffset = new THREE.Vector2();
  private edgeHold = new THREE.Vector2();
  private views = new Map<number, UnitView>();
  private world: World | null = null;
  private selection: THREE.Mesh;
  private cursorRing: THREE.Mesh;
  private aimRing: THREE.Mesh;
  private aimLine: THREE.Mesh;
  private attackRangeRing: THREE.Mesh;
  private attackRangeUntil = 0;
  private playerPos: Vec2 | null = null;
  private shotAlly: THREE.LineSegments;
  private shotEnemy: THREE.LineSegments;
  private hubBeams: THREE.LineSegments;
  private blasts = new Map<number, THREE.Mesh>();
  private zoneViews = new Map<number, THREE.Group>();
  private rites: { group: THREE.Group; bornAt: number; until: number }[] = [];
  private projectiles = new Map<number, ProjectileView>();
  private impacts: ImpactView[] = [];
  private impacted = new Set<number>();
  private glowTexture: THREE.CanvasTexture;
  private marks: { mesh: THREE.Mesh; bornAt: number }[] = [];
  private elapsed = 0;
  private disposed = false;
  /** "toaster" drops the rigged GLB Entities and the PBR studio for weak GPUs. */
  private quality: SceneQuality;
  private envTexture: THREE.Texture | null = null;
  /**
   * Everything the arena is built from, so a map change can drop it whole.
   * A Scene rather than a Group so `buildMap` can swap the field it renders
   * into without every map-building `scene.add` having to change.
   */
  private mapRoot = new THREE.Scene();
  private mapId: MapId;
  /** High-quality arena dressing, rebuilt when the tier changes. */
  private decorRoot: THREE.Group | null = null;
  /** LineSegments for Seraph-style tethers; built lazily. */
  private tetherLine: THREE.LineSegments | null = null;
  /** Scratch vector for combat-text projection, reused every spawn. */
  private projector = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    quality: SceneQuality = "high",
    mapId: MapId = "sundered",
  ) {
    this.quality = quality;
    this.mapId = mapId;
    applyMap(mapId);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.glowTexture = this.makeGlowTexture();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080c12);
    this.scene.fog = new THREE.Fog(0x080c12, 30, 78);

    // Close enough that a 1.9 m champion reads as a person, not a speck.
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.4, 200);
    this.camera.position.set(-18, 19, 15);
    this.camera.lookAt(-18, 0, 0);
    this.scene.add(this.camera);

    this.scene.add(this.mapRoot);
    this.buildMap();

    this.selection = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.72, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffe6a3,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.selection.position.y = 0.035;
    this.scene.add(this.selection);

    this.cursorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.26, 0.34, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.cursorRing.visible = false;
    this.scene.add(this.cursorRing);

    // Cast aiming: a range ring and a direction strip, shown after an ability
    // is chosen and before the confirming click.
    this.aimRing = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1, 44).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffe6a3,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.aimRing.visible = false;
    this.scene.add(this.aimRing);

    this.aimLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffe6a3,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.aimLine.visible = false;
    this.scene.add(this.aimLine);

    // A flashes the basic-attack reach around the player for a moment.
    this.attackRangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.attackRangeRing.visible = false;
    this.scene.add(this.attackRangeRing);

    this.applyQuality();
    this.shotAlly = this.buildShotLines(0xffc14d);
    this.shotEnemy = this.buildShotLines(0xb18bff);
    this.hubBeams = this.buildShotLines(0xffe9a8);
    this.hubBeams.frustumCulled = false;
    this.scene.add(this.hubBeams);
  }

  private makeGlowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.35, "rgba(255,255,255,0.72)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private buildShotLines(color: number): THREE.LineSegments {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(SHOT_CAPACITY * 2 * 3), 3),
    );
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.frustumCulled = false;
    lines.visible = false;
    this.scene.add(lines);
    return lines;
  }

  private buildMap(): void {
    // The arena is built through this.scene so every existing `scene.add`
    // keeps working; swapping in the map group puts it all under one roof.
    const parent = this.scene;
    this.scene = this.mapRoot;
    try {
      this.buildMapGeometry();
    } finally {
      this.scene = parent;
    }
  }

  private buildMapGeometry(): void {
    this.scene.add(new THREE.HemisphereLight(0xbcd8f2, 0x1c2836, 2.1));
    const sun = new THREE.DirectionalLight(0xfff1d0, 2.7);
    sun.position.set(12, 26, 18);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x6f7dff, 0.85);
    rim.position.set(-18, 16, -14);
    this.scene.add(rim);
    this.scene.add(new THREE.AmbientLight(0x415a74, 0.55));

    // Larger than the playable crossing so the fog edge never reveals the void.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP.maxX - MAP.minX + 122, MAP.maxZ - MAP.minZ + 66),
      new THREE.MeshStandardMaterial({ color: 0x1b2733, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Three parallel lanes: top, mid and bot.
    const laneMaterial = new THREE.MeshStandardMaterial({ color: 0x2c3c4d, roughness: 0.95 });
    const laneEdge = new THREE.MeshStandardMaterial({
      color: 0x384b60,
      emissive: 0x0d1721,
      roughness: 0.8,
    });
    laneMaterial.side = THREE.DoubleSide;
    laneEdge.side = THREE.DoubleSide;
    for (const laneZ of MAP.lanes) {
      const lane = new THREE.Mesh(laneRibbon(laneZ, MAP.laneHalf, 0.012), laneMaterial);
      this.scene.add(lane);
      for (const side of [-1, 1]) {
        const trim = new THREE.Mesh(laneRibbon(laneZ + side * MAP.laneHalf, 0.09, 0.03), laneEdge);
        this.scene.add(trim);
      }
    }

    // Base plazas join all three lanes to the Nexus at either end.
    for (const team of ["ally", "enemy"] as Team[]) {
      const spanZ = MAP.lanes[MAP.lanes.length - 1] - MAP.lanes[0] + MAP.laneHalf * 2 + 6;
      const plaza = new THREE.Mesh(
        new THREE.PlaneGeometry(18, spanZ),
        new THREE.MeshStandardMaterial({ color: 0x334554, roughness: 0.9 }),
      );
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set((team === "ally" ? MAP.allyNexus.x : MAP.enemyNexus.x) + (team === "ally" ? 3 : -3), 0.014, 0);
      this.scene.add(plaza);
    }

    const allyTrim = new THREE.MeshStandardMaterial({
      color: 0x4a3400,
      emissive: 0xf2a900,
      emissiveIntensity: 0.5,
      roughness: 0.5,
    });
    const enemyTrim = new THREE.MeshStandardMaterial({
      color: 0x20123c,
      emissive: 0x9a6cff,
      emissiveIntensity: 0.5,
      roughness: 0.5,
    });

    for (const team of ["ally", "enemy"] as Team[]) {
      const material = team === "ally" ? allyTrim : enemyTrim;
      const sign = team === "ally" ? -1 : 1;
      const span = MAP.maxX - MAP.minX;
      for (const laneZ of MAP.lanes) {
        for (const side of [-1, 1]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(span / 2 + 2, 0.04, 0.07), material);
          strip.position.set(sign * (span / 4), 0.035, laneZ + side * (MAP.laneHalf - 1.2));
          this.scene.add(strip);
        }
      }
      const baseRing = new THREE.Mesh(
        new THREE.RingGeometry(4.4, 4.8, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: team === "ally" ? 0xf2a900 : 0x9a6cff,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      baseRing.position.set(team === "ally" ? MAP.allyNexus.x : MAP.enemyNexus.x, 0.03, 0);
      this.scene.add(baseRing);

      const light = new THREE.PointLight(team === "ally" ? 0xffb63a : 0x9a6cff, 22, 26, 2);
      light.position.set((team === "ally" ? MAP.allyNexus.x : MAP.enemyNexus.x) + (team === "ally" ? 3 : -3), 5, 0);
      this.scene.add(light);
    }

    // Dashed paving gives the eye something to measure movement against.
    const pavingMaterial = new THREE.MeshStandardMaterial({
      color: 0x31455a,
      emissive: 0x101a24,
      roughness: 0.8,
    });
    for (const laneZ of MAP.lanes) {
      for (let x = MAP.minX + 2; x <= MAP.maxX - 2; x += 4) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.01, 0.16), pavingMaterial);
        dash.position.set(x, 0.025, laneZAt(laneZ, x));
        this.scene.add(dash);
      }
    }

    // Scatter cover in the jungle gaps so the roads read as carved rock. The
    // gaps are derived from the lane list, so a one-lane arena works too.
    const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x2e3d4f, roughness: 0.95 });
    const gaps: number[] = [];
    for (let index = 0; index < MAP.lanes.length; index++) {
      gaps.push(MAP.lanes[index] - MAP.laneHalf - 1);
      gaps.push(MAP.lanes[index] + MAP.laneHalf + 1);
      if (index < MAP.lanes.length - 1) {
        gaps.push((MAP.lanes[index] + MAP.lanes[index + 1]) / 2);
      }
    }
    const rocks = Math.round((44 * (MAP.maxX - MAP.minX)) / 88);
    let seed = 17;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < rocks; i++) {
      const gap = gaps[Math.floor(random() * gaps.length)];
      const x = MAP.minX + 1 + random() * (MAP.maxX - MAP.minX - 2);
      const z = gap + (random() - 0.5) * 6.5;
      if (MAP.lanes.some((laneZ) => Math.abs(z - laneZ) < MAP.laneHalf + 0.6)) continue;
      const size = 0.4 + random() * 1.05;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), rockMaterial);
      rock.position.set(x, size * 0.55, z);
      rock.rotation.set(random() * 0.4, random() * 6, random() * 0.4);
      this.scene.add(rock);
    }

    for (const camp of MAP.camps) this.buildJungleCamp(camp);

    this.buildHubs();
    this.decorateMap();
  }

  /**
   * High-quality dressing: obelisks, ruined arches, banners, braziers and
   * crystal outcrops. Nothing here touches the simulation, and Toaster skips
   * the whole group, so the tier flip just shows or hides the layer.
   */
  private decorateMap(): void {
    if (this.decorRoot) {
      this.mapRoot.remove(this.decorRoot);
      this.disposeGroup(this.decorRoot);
      this.decorRoot = null;
    }
    if (this.quality !== "high") return;

    const group = new THREE.Group();
    this.decorRoot = group;
    this.mapRoot.add(group);

    const stone = new THREE.MeshStandardMaterial({ color: 0x3b4b5e, roughness: 0.88 });
    const darkStone = new THREE.MeshStandardMaterial({ color: 0x27333f, roughness: 0.95 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffe1a0,
      emissive: 0xf2a900,
      emissiveIntensity: 1.1,
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
    const violet = new THREE.MeshStandardMaterial({
      color: 0xd9c4ff,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.1,
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
    const rune = new THREE.MeshStandardMaterial({
      color: 0x9bf2e4,
      emissive: 0x2dd4bf,
      emissiveIntensity: 0.85,
      roughness: 0.35,
    });
    const crystal = new THREE.MeshStandardMaterial({
      color: 0x8ff0e2,
      emissive: 0x2dd4bf,
      emissiveIntensity: 1,
      roughness: 0.25,
      transparent: true,
      opacity: 0.9,
    });
    const moss = new THREE.MeshStandardMaterial({ color: 0x2f4a35, roughness: 1 });

    let seed = 1337;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };

    // A rune-tipped obelisk every few metres along both shoulders of a road.
    const shaftGeo = new THREE.CylinderGeometry(0.28, 0.52, 4.4, 6);
    const capGeo = new THREE.OctahedronGeometry(0.4, 0);
    for (const laneZ of MAP.lanes) {
      for (let x = MAP.minX + 12; x <= MAP.maxX - 12; x += 16) {
        for (const side of [-1, 1]) {
          const z = laneZ + side * (MAP.laneHalf + 2.2);
          if (z < MAP.minZ + 1 || z > MAP.maxZ - 1) continue;
          const height = 3.4 + rand() * 1.6;
          const shaft = new THREE.Mesh(shaftGeo, rand() > 0.5 ? stone : darkStone);
          shaft.scale.y = height / 4.4;
          shaft.position.set(x + (rand() - 0.5) * 2, (height * 1) / 2, z);
          shaft.rotation.z = (rand() - 0.5) * 0.06;
          const cap = new THREE.Mesh(capGeo, rand() > 0.7 ? rune : moss);
          cap.position.set(shaft.position.x, height + 0.28, z);
          group.add(shaft, cap);
        }
      }
    }

    // Ruined arches across the road at the two quarter marks.
    for (const x of [MAP.minX * 0.45, MAP.maxX * 0.45]) {
      const arch = new THREE.Group();
      arch.position.set(x, 0, 0);
      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.5), darkStone);
        pier.position.set(0, 2.6, side * (MAP.laneHalf + 1.9));
        pier.rotation.x = side * 0.04;
        const band = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.22, 1.65), side < 0 ? gold : violet);
        band.position.set(0, 4.1, side * (MAP.laneHalf + 1.9));
        arch.add(pier, band);
      }
      const span = MAP.laneHalf * 2 + 3.8;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, span), stone);
      lintel.position.set(0, 5.3, 0);
      lintel.rotation.y = 0.02;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 5), rune);
      shard.position.set(0, 6.3, 0);
      arch.add(lintel, shard);
      group.add(arch);
    }

    // Braziers at the road's midpoint: a warm island in the middle of a lane.
    for (const laneZ of MAP.lanes) {
      for (const side of [-1, 1]) {
        const z = laneZ + side * (MAP.laneHalf - 0.4);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.22, 0.7, 10), darkStone);
        bowl.position.set(0, 0.35, z);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.15, 8), rune);
        flame.position.set(0, 1.2, z);
        group.add(bowl, flame);
      }
    }

    // Banners flanking each gate, in the owning team's colour.
    for (const team of ["ally", "enemy"] as Team[]) {
      const cloth = team === "ally" ? gold : violet;
      const gateX =
        (team === "ally" ? MAP.allyNexus.x : MAP.enemyNexus.x) + (team === "ally" ? 6.5 : -6.5);
      for (const side of [-1, 1]) {
        const top = MAP.lanes[0] + side * (MAP.laneHalf * 0.55);
        const bottom = MAP.lanes[MAP.lanes.length - 1] + side * (MAP.laneHalf * 0.55);
        for (const z of [top, bottom]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.6, 6), darkStone);
          pole.position.set(gateX, 2.3, z);
          const clothMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(1.15, 2.6),
            cloth,
          );
          clothMesh.position.set(gateX + (team === "ally" ? 0.62 : -0.62), 3.1, z);
          clothMesh.rotation.y = Math.PI / 2;
          group.add(pole, clothMesh);
        }
      }
    }

    // Crystal outcrops in the jungle gaps, biased to the map's outer thirds.
    const gaps: number[] = [];
    for (let index = 0; index < MAP.lanes.length; index++) {
      gaps.push(MAP.lanes[index] - MAP.laneHalf - 1);
      gaps.push(MAP.lanes[index] + MAP.laneHalf + 1);
      if (index < MAP.lanes.length - 1) {
        gaps.push((MAP.lanes[index] + MAP.lanes[index + 1]) / 2);
      }
    }
    for (const gap of gaps) {
      for (let i = 0; i < 4; i++) {
        const x = MAP.minX + 6 + rand() * (MAP.maxX - MAP.minX - 12);
        const z = gap + (rand() - 0.5) * 4;
        if (MAP.lanes.some((laneZ) => Math.abs(z - laneZ) < MAP.laneHalf + 0.8)) continue;
        const cluster = new THREE.Group();
        cluster.position.set(x, 0, z);
        for (let shard = 0; shard < 3; shard++) {
          const spike = new THREE.Mesh(
            new THREE.ConeGeometry(0.16 + rand() * 0.16, 0.9 + rand() * 1.3, 5),
            crystal,
          );
          spike.position.set((rand() - 0.5) * 0.7, 0.5 + rand() * 0.4, (rand() - 0.5) * 0.7);
          spike.rotation.z = (rand() - 0.5) * 0.5;
          cluster.add(spike);
        }
        group.add(cluster);
      }
    }
  }

  /** The two Nexal hubs: Starlight Sanctuary Haven and Nexus Outpost Caldera. */
  private buildHubs(): void {
    for (const team of ["ally", "enemy"] as Team[]) {
      const hub = team === "ally" ? MAP.allyHub : MAP.enemyHub;
      const tint = team === "ally" ? 0xffc247 : 0xa173ff;
      const group = new THREE.Group();
      group.position.set(hub.x, 0, hub.z);

      const basin = new THREE.Mesh(
        new THREE.CylinderGeometry(3.5, 3.9, 0.55, 28),
        new THREE.MeshStandardMaterial({ color: 0x3a4a5c, roughness: 0.85 }),
      );
      basin.position.y = 0.28;
      const lip = new THREE.Mesh(
        new THREE.TorusGeometry(3.5, 0.16, 10, 40).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color: tint,
          emissive: tint,
          emissiveIntensity: 0.6,
          roughness: 0.4,
        }),
      );
      lip.position.y = 0.56;
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(3.05, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.5 }),
      );
      pool.position.y = 0.5;
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 1.5, 7, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: tint,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      column.position.y = 3.6;
      group.add(basin, lip, pool, column);

      const plate = buildNamePlate(team === "ally" ? HUBS.ally.short : HUBS.enemy.short, team);
      plate.position.set(0, 6.4, 0);
      group.add(plate);

      const light = new THREE.PointLight(tint, 26, 20, 2);
      light.position.set(0, 3.4, 0);
      group.add(light);

      this.scene.add(group);
    }
  }

  /**
   * A jungle terra: a raised mossy clearing ringed by heaped rock and trees on
   * three sides. The mouth always faces +z, so the ridge sits between the
   * guardian and the outer lane: the camp reads only from the mid-side entry.
   */
  private buildJungleCamp(camp: { x: number; z: number; model: string }): void {
    const { halfX, back } = MAP.campTerra;
    const group = new THREE.Group();
    group.position.set(camp.x, 0, camp.z);
    const stone = new THREE.MeshStandardMaterial({ color: 0x39474b, roughness: 0.95 });
    const moss = new THREE.MeshStandardMaterial({ color: 0x33513a, roughness: 1 });
    const bark = new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 1 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x24472b, roughness: 1 });
    const leafLight = new THREE.MeshStandardMaterial({ color: 0x2f5f36, roughness: 1 });
    const tint = camp.model === "pegasus" ? 0xffcf6a : 0x8f6bff;

    let seed = Math.round(camp.x * 7 + camp.z * 13 + 41);
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };

    // Raised terrace with a moss floor, so the clearing reads as a carved step
    // up out of the jungle rather than a painted ring.
    const terrace = new THREE.Mesh(
      new THREE.CylinderGeometry(halfX + 1.1, halfX + 1.7, 0.5, 30),
      stone,
    );
    terrace.position.y = 0.25;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(halfX + 0.9, 30).rotateX(-Math.PI / 2), moss);
    floor.position.y = 0.51;
    group.add(terrace, floor);

    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const chunk = (x: number, z: number, w: number, h: number, d: number) => {
      const y = 0.5 + h * 0.5;
      const rock = new THREE.Mesh(rockGeo, stone);
      rock.position.set(x, y, z);
      rock.scale.set(w, h * 0.62, d);
      rock.rotation.set(rand() * 0.18, rand() * Math.PI, rand() * 0.18);
      group.add(rock);
      if (rand() > 0.42) {
        const cap = new THREE.Mesh(rockGeo, moss);
        cap.position.set(x + (rand() - 0.5) * 0.3, y + h * 0.36, z + (rand() - 0.5) * 0.3);
        cap.scale.set(w * 0.78, h * 0.24, d * 0.78);
        cap.rotation.y = rand() * Math.PI;
        group.add(cap);
      }
    };

    // Three walled sides: the back run and the two flanks. Nothing across the
    // mouth, which is what makes the guardian visible from one angle only.
    for (let x = -halfX - 0.6; x <= halfX + 0.6; x += 1.9) {
      chunk(x + (rand() - 0.5) * 0.4, -back + (rand() - 0.5) * 0.5, 1.15 + rand() * 0.5, 2.5 + rand() * 1.1, 1.5 + rand() * 0.5);
    }
    for (const side of [-1, 1]) {
      for (let z = -back + 1.5; z <= 1.6; z += 1.9) {
        chunk(side * (halfX + (rand() - 0.5) * 0.45), z, 1.25 + rand() * 0.45, 2 + rand() * 1.2, 1.2 + rand() * 0.45);
      }
    }

    // The entry itself: carved pillars, a fallen lintel and hanging vines.
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.7, 0.9), stone);
      pillar.position.set(side * 2.6, 1.85, 2.2);
      pillar.rotation.y = side * 0.14;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.28, 1.2), moss);
      cap.position.set(side * 2.6, 3.78, 2.2);
      cap.rotation.y = side * 0.14;
      group.add(pillar, cap);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.6, 1.1), stone);
    lintel.position.set(0, 4.05, 2.2);
    lintel.rotation.z = 0.035;
    const lintelMoss = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.16, 0.9), moss);
    lintelMoss.position.set(0.05, 4.38, 2.2);
    lintelMoss.rotation.z = 0.035;
    group.add(lintel, lintelMoss);

    for (let i = 0; i < 5; i++) {
      const length = 0.6 + rand() * 1.3;
      const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, length, 5), leafLight);
      vine.position.set(-2.4 + i * 1.2 + rand() * 0.3, 3.85 - length * 0.5, 2.35 + rand() * 0.2);
      group.add(vine);
    }

    // Trees leaning over the back wall, so the block reads as growth, not wall.
    const tree = (x: number, z: number, scale: number) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * scale, 0.44 * scale, 3.4 * scale, 8), bark);
      trunk.position.set(x, 0.5 + 1.7 * scale, z);
      trunk.rotation.z = (rand() - 0.5) * 0.16;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75 * scale, 0), leaf);
      crown.position.set(x + trunk.rotation.z * -3, 0.5 + 3.9 * scale, z);
      const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 * scale, 0), leafLight);
      crown2.position.set(x + 0.9 * scale, 0.5 + 3.2 * scale, z + 0.6 * scale);
      group.add(trunk, crown, crown2);
    };
    tree(-halfX - 1.3, -back - 0.5, 1.2);
    tree(halfX + 1.4, -back - 0.3, 1.05);

    // Ferns crowding the inside of the mouth.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.25, 4), leafLight);
        blade.position.set(side * (halfX - 0.5) - side * i * 0.3, 1.05, 0.6 + i * 0.55);
        blade.rotation.z = side * (0.5 + i * 0.16);
        group.add(blade);
      }
    }

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    ring.position.y = 0.56;
    group.add(ring);

    const glow = new THREE.PointLight(tint, 7, 13, 2);
    glow.position.set(0, 2.7, 1.4);
    group.add(glow);

    this.scene.add(group);
  }

  /**
   * Swaps the arena under the match: the crossing, its lanes and its jungle
   * are rebuilt, while units, effects and the camera keep running.
   */
  setMap(mapId: MapId): void {
    if (mapId === this.mapId) return;
    this.mapId = mapId;
    applyMap(mapId);
    for (const child of [...this.mapRoot.children]) {
      this.mapRoot.remove(child);
      this.disposeGroup(child);
    }
    this.decorRoot = null;
    this.buildMap();
    this.focus.set(MAP.allyNexus.x + 12, 0, 0);
    this.panOffset.set(0, 0);
  }

  private createView(unit: Unit): UnitView {
    let model: BuiltModel;
    let barWidth: number;
    let barHeight: number;

    if (unit.kind === "champion") {
      model = buildEntity(unit.entity);
      model.root.scale.setScalar(1.3);
      barWidth = 1.7;
      barHeight = 2.6;
    } else if (unit.kind === "minion") {
      model = buildMinion(unit.ranged, unit.team);
      model.root.scale.setScalar(1.18);
      barWidth = 0.8;
      barHeight = 1.2;
    } else if (unit.kind === "creep") {
      model = buildCreep(unit.model);
      model.root.scale.setScalar(1.25);
      barWidth = 1.3;
      barHeight = 2.3;
    } else if (unit.kind === "tower") {
      model = buildTower(unit.team);
      barWidth = 2.1;
      barHeight = 4.15;
    } else {
      model = buildNexus(unit.team);
      barWidth = 3.2;
      barHeight = 5;
    }

    const bar = buildHealthBar(unit.team, barWidth);
    bar.group.position.set(0, barHeight, 0);
    model.root.add(bar.group);
    if (unit.kind === "champion") {
      const plate = buildNamePlate(unit.name, unit.team);
      plate.position.set(0, barHeight + 0.38, 0);
      model.root.add(plate);
    }
    model.root.userData.unitId = unit.id;
    this.scene.add(model.root);

    const view: UnitView = {
      root: model.root,
      bar,
      kind: unit.kind,
      team: unit.team,
      height: barHeight,
      spinner: model.spinner,
      rig: model.rig,
      walkPhase: 0,
      swing: 0,
      moving: false,
      lastX: unit.pos.x,
      lastZ: unit.pos.z,
      lastAttackReadyAt: 0,
      swingUntil: 0,
      avatar: null,
      modelId:
        unit.kind === "champion"
          ? unit.entity
          : unit.kind === "minion"
            ? unit.team === "ally"
              ? "solari-legionnaire"
              : "umbri-thrall"
            : unit.kind === "creep"
              ? unit.model === "pegasus"
                ? "gilded-pegasus"
                : "void-stalker"
              : undefined,
      nextAvatarAttempt: 0,
      attackUntil: 0,
      lastCastAt: 0,
      lastRiteAt: 0,
    };

    if (view.modelId) this.attachAvatar(view, this.elapsed);
    return view;
  }

  /** Swaps the block-built champion for the rigged Hyper3D model once loaded. */
  private attachAvatar(view: UnitView, now: number): void {
    if (view.avatar || !view.modelId || now < view.nextAvatarAttempt) return;
    // Toaster never starts a GLB download, but it does keep avatars that were
    // already decoded, hidden, so switching back to High is a visibility flip
    // rather than a fresh decode and clone.
    if (this.quality === "toaster" && !entityModelReady(view.modelId)) return;
    view.nextAvatarAttempt = now + 0.5;
    const avatar = createEntityAvatar(view.modelId);
    if (!avatar) return;
    view.avatar = avatar;
    avatar.group.visible = this.quality !== "toaster";
    view.root.add(avatar.group);
    // The block model stays visible until the GLB reports ready, so a slow or
    // failed download never leaves an empty champion on the lane.
  }

  /** Applies a tier to one existing unit without rebuilding it. */
  private dressView(view: UnitView): void {
    const toaster = this.quality === "toaster";
    if (!view.avatar) return;
    view.avatar.group.visible = !toaster;
    if (view.rig) view.rig.hips.visible = toaster || !view.avatar.ready;
  }

  private disposeView(view: UnitView): void {
    if (view.avatar) {
      view.avatar.dispose();
      view.root.remove(view.avatar.group);
      view.avatar = null;
    }
    const disposeMaterial = (material: THREE.Material) => {
      (material as THREE.SpriteMaterial).map?.dispose();
      material.dispose();
    };
    view.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach(disposeMaterial);
      else if (material) disposeMaterial(material);
    });
  }

  clearUnits(): void {
    for (const view of this.views.values()) {
      this.scene.remove(view.root);
      this.disposeView(view);
    }
    this.views.clear();
    for (const mesh of this.blasts.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.blasts.clear();
    for (const group of this.zoneViews.values()) {
      this.scene.remove(group);
      this.disposeGroup(group);
    }
    this.zoneViews.clear();
    for (const rite of this.rites) {
      this.scene.remove(rite.group);
      this.disposeGroup(rite.group);
    }
    this.rites = [];
    for (const entry of this.projectiles.values()) {
      this.scene.remove(entry.group);
      this.disposeGroup(entry.group);
    }
    this.projectiles.clear();
    this.impacted.clear();
    for (const impact of this.impacts) {
      this.scene.remove(impact.group);
      this.disposeGroup(impact.group);
    }
    this.impacts = [];
  }

  private disposeGroup(group: THREE.Object3D): void {
    group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material?.dispose();
    });
  }

  sync(world: World, playerId: number): void {
    if (world !== this.world) {
      this.clearUnits();
      this.world = world;
    }

    const seen = new Set<number>();
    for (const unit of allUnits(world)) {
      seen.add(unit.id);
      let view = this.views.get(unit.id);
      if (!view) {
        view = this.createView(unit);
        this.views.set(unit.id, view);
      }
      view.root.visible = unit.alive;
      const moved = Math.hypot(unit.pos.x - view.lastX, unit.pos.z - view.lastZ);
      view.lastX = unit.pos.x;
      view.lastZ = unit.pos.z;
      view.moving = moved > 0.002;
      if (view.moving) view.walkPhase += moved * 8;
      view.root.position.set(unit.pos.x, 0, unit.pos.z);
      if (unit.kind === "champion" || unit.kind === "minion") {
        view.root.rotation.y = Math.atan2(unit.facing.x, unit.facing.z);
        // A spell cast borrows the rig's attack clip, so even a flash that only
        // produces a blast still moves the body that cast it.
        if (unit.kind === "champion" && unit.lastCastAt > view.lastCastAt) {
          view.lastCastAt = unit.lastCastAt;
          view.attackUntil = this.elapsed + Math.max(0.45, view.avatar?.attackDuration ?? 0.6);
          if (unit.lastCastSlot === "r" && unit.lastCastAt > view.lastRiteAt) {
            view.lastRiteAt = unit.lastCastAt;
            this.spawnRite(unit.entity, unit.pos);
          }
        }
        if (unit.attackReadyAt > view.lastAttackReadyAt + 0.001) {
          view.swingUntil = this.elapsed + 0.3;
          view.attackUntil = this.elapsed + (view.avatar?.attackDuration ?? 0.3);
        }
        view.lastAttackReadyAt = unit.attackReadyAt;
      }
      const ratio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
      view.bar.redraw(ratio);
    }

    for (const [id, view] of this.views) {
      if (seen.has(id)) continue;
      this.scene.remove(view.root);
      this.disposeView(view);
      this.views.delete(id);
    }

    const player = world.entities.find((champ) => champ.id === playerId);
    this.selection.visible = Boolean(player?.alive);
    if (player) {
      this.selection.position.set(player.pos.x, 0.035, player.pos.z);
      this.playerPos = { x: player.pos.x, z: player.pos.z };
    } else {
      this.playerPos = null;
    }
  }

  /**
   * Hold the pointer near a border and the camera slides that way. The hold
   * time ramps the speed, so a quick flick nudges and a long lean sweeps.
   */
  edgePan(dt: number, point: { x: number; y: number } | null): void {
    if (!point) {
      this.edgeHold.set(0, 0);
      return;
    }
    const edge = 56;
    const dirX = point.x <= edge ? -1 : point.x >= window.innerWidth - edge ? 1 : 0;
    const dirY = point.y <= edge ? -1 : point.y >= window.innerHeight - edge ? 1 : 0;
    this.edgeHold.x = dirX === 0 ? 0 : Math.min(2.4, this.edgeHold.x + dt);
    this.edgeHold.y = dirY === 0 ? 0 : Math.min(2.4, this.edgeHold.y + dt);
    if (dirX !== 0) this.panOffset.x += dirX * (6 + this.edgeHold.x * 20) * dt;
    if (dirY !== 0) this.panOffset.y += dirY * (6 + this.edgeHold.y * 20) * dt;
    this.panOffset.x = Math.max(-30, Math.min(30, this.panOffset.x));
    this.panOffset.y = Math.max(-18, Math.min(18, this.panOffset.y));
  }

  /**
   * A two-finger drag moves the view by a world step. Touch screens have no
   * screen edge to lean on, so the fingers do the panning themselves.
   */
  panBy(dx: number, dz: number): void {
    this.panOffset.x = Math.max(-30, Math.min(30, this.panOffset.x + dx));
    this.panOffset.y = Math.max(-18, Math.min(18, this.panOffset.y + dz));
    this.edgeHold.set(0, 0);
  }

  recenter(): void {
    this.panOffset.set(0, 0);
    this.edgeHold.set(0, 0);
  }

  setCamera(target: Vec2, zoom: number, dt: number): void {
    const fx = Math.max(MAP.minX + 9, Math.min(MAP.maxX - 9, target.x + this.panOffset.x));
    const fz = Math.max(MAP.minZ + 3, Math.min(MAP.maxZ - 3, target.z + this.panOffset.y));
    const blend = Math.min(1, dt * 8);
    this.focus.x += (fx - this.focus.x) * blend;
    this.focus.z += (fz - this.focus.z) * blend;
    this.zoom += (zoom - this.zoom) * Math.min(1, dt * 6);
    this.camera.position.set(this.focus.x, 15.5 * this.zoom, this.focus.z + 11 * this.zoom);
    this.camera.lookAt(this.focus.x, 0, this.focus.z - 2.8);
  }

  /**
   * Toaster mode keeps the whole sim, HUD and map but renders the block-built
   * units instead of the rigged GLBs, at 1x pixel ratio without the PBR
   * studio environment. High quality restores all of it in place.
   */
  setQuality(next: SceneQuality): void {
    if (next === this.quality) return;
    this.refreshQuality(next);
  }

  /**
   * Applies a tier in place. The arena, unit views, materials and the decoded
   * GLBs are all reused: Toaster only hides the rigged avatars, halves the
   * pixel ratio and switches the studio light off. Rebinding the environment
   * instead of nulling it (and leaving the never-used shadow map alone) keeps
   * every shader program warm, so the tiers can be flipped back and forth
   * without the long rebuild that used to follow the button.
   */
  refreshQuality(next: SceneQuality): void {
    // Applied even when the tier is unchanged: it is cheap and idempotent, and
    // it re-dresses views that were built while the other tier was active
    // (entering a lane after switching in the lobby, for instance).
    this.quality = next;
    this.applyQuality();
    // The dressing is part of the tier: Toaster keeps the bare arena.
    this.decorateMap();
  }

  private applyQuality(): void {
    const toaster = this.quality === "toaster";
    const size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(toaster ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    // setPixelRatio only records the value; the drawing buffer resizes inside
    // setSize. Without this the tier only looks different after a window resize.
    if (size.x > 0 && size.y > 0) this.renderer.setSize(size.x, size.y, false);

    // PBR metal and gold read as black without reflections, so the Entity
    // models get a soft studio environment to bounce. The texture is built
    // once and kept for both tiers; Toaster just sets its intensity to zero.
    if (!this.envTexture) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = toaster ? 0 : 0.5;
    this.scene.fog = new THREE.Fog(0x080c12, toaster ? 34 : 30, toaster ? 96 : 78);

    for (const view of this.views.values()) this.dressView(view);
  }


  setCursor(point: Vec2 | null): void {
    this.cursorRing.visible = point !== null;
    if (point) this.cursorRing.position.set(point.x, 0.04, point.z);
  }

  /**
   * Projects a unit's health-bar anchor into CSS pixels for the combat-text
   * layer. The unit id lets a live view supply its current position and its
   * authored bar height; the sim's hit position is the fallback. `visible`
   * is false behind the camera, outside the frame or deep in the fog, so
   * damage numbers are culled exactly like the unit itself.
   */
  projectUnit(
    unitId: number,
    pos: Vec2,
  ): { x: number; y: number; visible: boolean } {
    const view = this.views.get(unitId);
    const x = view ? view.root.position.x : pos.x;
    const z = view ? view.root.position.z : pos.z;
    const height = view ? view.height + 0.35 : 2.4;
    const anchor = this.projector.set(x, height, z);
    const distance = this.camera.position.distanceTo(anchor);
    anchor.project(this.camera);
    const canvas = this.renderer.domElement;
    return {
      x: (anchor.x * 0.5 + 0.5) * canvas.clientWidth,
      y: (-anchor.y * 0.5 + 0.5) * canvas.clientHeight,
      visible:
        anchor.z > -1 &&
        anchor.z < 1 &&
        Math.abs(anchor.x) < 1.08 &&
        Math.abs(anchor.y) < 1.08 &&
        distance < 58,
    };
  }

  /** A: flash the basic-attack reach around the player for a second. */
  showAttackRange(radius: number): void {
    this.attackRangeUntil = this.elapsed + 1.3;
    this.attackRangeRing.scale.setScalar(radius + 0.55);
    this.attackRangeRing.visible = true;
  }

  /**
   * Draws where a chosen Flash or Rite would land. Circles sit at the aim
   * point (or on the caster for self-casts); lines and dashes show a heading
   * strip from the caster to the clamped aim point.
   */
  setAim(
    spec: { kind: string; point: Vec2; radius: number; range: number; width: number } | null,
  ): void {
    if (!spec || !this.playerPos) {
      this.aimRing.visible = false;
      this.aimLine.visible = false;
      return;
    }
    const origin = this.playerPos;
    const dx = spec.point.x - origin.x;
    const dz = spec.point.z - origin.z;
    const distance = Math.hypot(dx, dz) || 0.0001;
    const reach = Math.min(distance, spec.range);
    const dirX = dx / distance;
    const dirZ = dz / distance;
    const atOrigin =
      spec.kind === "nova" ||
      spec.kind === "heal" ||
      spec.kind === "shield" ||
      spec.kind === "haste";
    const target = atOrigin
      ? origin
      : { x: origin.x + dirX * reach, z: origin.z + dirZ * reach };
    const circular = atOrigin || spec.kind === "ground";

    this.aimRing.visible = circular;
    this.aimLine.visible = !circular;
    if (circular) {
      const radius = atOrigin ? (spec.kind === "nova" ? spec.radius : 1.9) : spec.radius;
      this.aimRing.position.set(target.x, 0.045, target.z);
      this.aimRing.scale.setScalar(radius);
    } else {
      const width = Math.max(0.8, spec.kind === "line" ? spec.width : spec.width * 0.9);
      this.aimLine.position.set(
        origin.x + (dirX * reach) / 2,
        0.045,
        origin.z + (dirZ * reach) / 2,
      );
      this.aimLine.rotation.y = Math.atan2(dirX, dirZ);
      this.aimLine.scale.set(width, 1, Math.max(0.6, reach));
    }
  }

  markMove(point: Vec2): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.4, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffe6a3,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.position.set(point.x, 0.05, point.z);
    this.scene.add(mesh);
    this.marks.push({ mesh, bornAt: this.elapsed });
  }

  pick(clientX: number, clientY: number): { point: Vec2; unitId: number | null } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const groundPoint = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.groundPlane, groundPoint);
    const point = v2(groundPoint.x, groundPoint.z);

    const roots = [...this.views.values()].filter((view) => view.root.visible).map((view) => view.root);
    const hits = this.raycaster.intersectObjects(roots, true);
    let unitId: number | null = null;
    if (hits.length > 0) {
      let object: THREE.Object3D | null = hits[0].object;
      while (object && object.userData.unitId === undefined) object = object.parent;
      if (object) unitId = object.userData.unitId as number;
    }
    return { point, unitId };
  }

  private syncHubBeams(world: World): void {
    const attribute = this.hubBeams.geometry.getAttribute("position") as THREE.BufferAttribute;
    const capacity = Math.min(world.hubBeams.length, 24);
    for (let i = 0; i < capacity; i++) {
      const beam = world.hubBeams[i];
      const base = i * 6;
      attribute.array[base] = beam.from.x;
      attribute.array[base + 1] = 1.1;
      attribute.array[base + 2] = beam.from.z;
      attribute.array[base + 3] = beam.to.x;
      attribute.array[base + 4] = 1.1;
      attribute.array[base + 5] = beam.to.z;
    }
    attribute.needsUpdate = true;
    this.hubBeams.geometry.setDrawRange(0, capacity * 2);
  }

  private syncEffects(world: World): void {
    this.syncProjectiles(world);
    this.syncHubBeams(world);
    this.syncZones(world);
    this.syncTethers(world);
    const groups: Record<Team, THREE.LineSegments> = {
      ally: this.shotAlly,
      enemy: this.shotEnemy,
      neutral: this.shotEnemy,
    };
    const counts: Record<Team, number> = { ally: 0, enemy: 0, neutral: 0 };

    for (const shot of world.shots) {
      if (counts[shot.team] >= SHOT_CAPACITY) continue;
      const line = groups[shot.team];
      const attribute = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      const base = counts[shot.team] * 6;
      attribute.array[base] = shot.from.x;
      attribute.array[base + 1] = 1.15;
      attribute.array[base + 2] = shot.from.z;
      attribute.array[base + 3] = shot.to.x;
      attribute.array[base + 4] = 1.15;
      attribute.array[base + 5] = shot.to.z;
      counts[shot.team] += 1;
    }

    for (const team of ["ally", "enemy"] as Team[]) {
      const line = groups[team];
      const attribute = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      attribute.needsUpdate = true;
      line.geometry.setDrawRange(0, counts[team] * 2);
      line.visible = counts[team] > 0;
    }

    for (const blast of world.blasts) {
      let mesh = this.blasts.get(blast.id);
      if (!mesh) {
        mesh = this.createBlastMesh(blast);
        this.blasts.set(blast.id, mesh);
        this.scene.add(mesh);
      }
      const life = Math.max(0.001, blast.until - blast.bornAt);
      const progress = Math.min(1, Math.max(0, 1 - (blast.until - world.time) / life));
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.opacity = 0.6 * (1 - progress);
      mesh.position.set(blast.pos.x, 0.07, blast.pos.z);
      if (blast.kind === "line" || blast.kind === "slash") {
        mesh.scale.set(blast.radius, 1, Math.max(0.8, blast.length * (0.4 + 0.6 * progress)));
        mesh.rotation.y = blast.angle;
      } else {
        mesh.scale.setScalar(Math.max(0.5, blast.radius * (0.55 + 0.45 * progress)));
      }
    }

    const live = new Set(world.blasts.map((blast) => blast.id));
    for (const [id, mesh] of this.blasts) {
      if (live.has(id)) continue;
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      this.blasts.delete(id);
    }
  }

  private createProjectileView(projectile: Projectile): ProjectileView {
    const color =
      projectile.tint ?? (projectile.team === "ally" ? 0xffc14d : 0xb18bff);
    const group = new THREE.Group();
    const coreMaterial = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    let core: THREE.Mesh;
    if (projectile.kind === "beam") {
      core = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.15, 2.6, 8), coreMaterial);
      core.rotation.x = Math.PI / 2;
    } else if (projectile.kind === "arc") {
      core = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 18, Math.PI * 0.9), coreMaterial);
    } else if (projectile.kind === "spark") {
      core = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), coreMaterial);
    } else {
      core = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.7, 3, 8), coreMaterial);
      core.rotation.x = Math.PI / 2;
    }

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.scale.setScalar(
      projectile.kind === "beam" ? 2.4 : projectile.kind === "arc" ? 1.7 : 1.15,
    );

    const trail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    group.add(core, glow, trail);
    this.scene.add(group);
    return { group, core, trail, kind: projectile.kind };
  }

  private syncProjectiles(world: World): void {
    const live = new Set<number>();
    for (const projectile of world.projectiles) {
      live.add(projectile.id);
      let entry = this.projectiles.get(projectile.id);
      if (!entry) {
        entry = this.createProjectileView(projectile);
        this.projectiles.set(projectile.id, entry);
      }
      const life = Math.max(0.001, projectile.until - projectile.bornAt);
      const progress = Math.min(1, Math.max(0, 1 - (projectile.until - world.time) / life));
      const height =
        entry.kind === "beam" ? 1.9 : entry.kind === "spark" ? 0.9 : entry.kind === "arc" ? 1.0 : 1.2;
      const dx = projectile.to.x - projectile.from.x;
      const dz = projectile.to.z - projectile.from.z;
      entry.group.position.set(
        projectile.from.x + dx * progress,
        height,
        projectile.from.z + dz * progress,
      );
      entry.group.rotation.y = Math.atan2(dx, dz);
      if (entry.kind === "arc") entry.core.rotation.z += 0.32;

      const trail = entry.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
      const length = entry.kind === "beam" ? 2.3 : entry.kind === "arc" ? 1 : 0.8;
      trail.setXYZ(0, 0, 0, -length);
      trail.setXYZ(1, 0, 0, 0);
      trail.needsUpdate = true;
      (entry.trail.material as THREE.LineBasicMaterial).opacity = 0.55 * (1 - progress * 0.5);

      if (progress >= 0.98 && entry.kind !== "arc" && !this.impacted.has(projectile.id)) {
        this.impacted.add(projectile.id);
        this.spawnImpact(projectile, height);
      }
    }

    for (const [id, entry] of this.projectiles) {
      if (live.has(id)) continue;
      this.scene.remove(entry.group);
      this.disposeGroup(entry.group);
      this.projectiles.delete(id);
      this.impacted.delete(id);
    }

    for (let index = this.impacts.length - 1; index >= 0; index--) {
      const impact = this.impacts[index];
      const life = Math.max(0.001, impact.until - impact.bornAt);
      const progress = Math.min(1, Math.max(0, (this.elapsed - impact.bornAt) / life));
      impact.group.scale.setScalar(0.4 + progress * 1.5);
      impact.group.traverse((object) => {
        const sprite = object as THREE.Sprite;
        if (sprite.material) {
          (sprite.material as THREE.SpriteMaterial).opacity = 0.7 * (1 - progress);
        }
      });
      if (progress >= 1) {
        this.scene.remove(impact.group);
        this.disposeGroup(impact.group);
        this.impacts.splice(index, 1);
      }
    }
  }

  private spawnImpact(projectile: Projectile, height: number): void {
    const group = new THREE.Group();
    const color =
      projectile.tint ?? (projectile.team === "ally" ? 0xffc14d : 0xb18bff);
    const flash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    flash.scale.setScalar(projectile.kind === "beam" ? 2.8 : 1.5);
    group.add(flash);
    group.position.set(projectile.to.x, Math.min(height, 1.4), projectile.to.z);
    this.scene.add(group);
    this.impacts.push({ group, bornAt: this.elapsed, until: this.elapsed + 0.22 });
  }

  private createBlastMesh(blast: World["blasts"][number]): THREE.Mesh {
    let geometry: THREE.BufferGeometry;
    if (blast.kind === "line" || blast.kind === "slash") {
      geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    } else {
      const inner = blast.kind === "ground" || blast.kind === "cone" ? 0 : 0.82;
      geometry = new THREE.RingGeometry(inner, 1, 40).rotateX(-Math.PI / 2);
    }
    const material = new THREE.MeshBasicMaterial({
      color: blastColor(blast),
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return new THREE.Mesh(geometry, material);
  }

  /** Lingering spell ground: a pulsing disc and rim per zone. */
  private syncZones(world: World): void {
    const live = new Set<number>();
    for (const zone of world.zones) {
      live.add(zone.id);
      let group = this.zoneViews.get(zone.id);
      if (!group) {
        group = new THREE.Group();
        const color = zone.tint ?? (zone.team === "ally" ? 0xffc14d : 0xb18bff);
        const disc = new THREE.Mesh(
          new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.16,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        disc.position.y = 0.045;
        rim.position.y = 0.05;
        group.add(disc, rim);
        group.traverse((object) => {
          const material = (object as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
          if (material) material.userData.baseOpacity = material.opacity;
        });
        this.scene.add(group);
        this.zoneViews.set(zone.id, group);
      }
      group.position.set(zone.pos.x, 0, zone.pos.z);
      const life = Math.max(0.001, zone.until - zone.bornAt);
      const left = Math.max(0, zone.until - world.time) / life;
      group.scale.setScalar(zone.radius * (1 + Math.sin(world.time * 7) * 0.04));
      group.traverse((object) => {
        const material = (object as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (material) {
          material.opacity =
            ((material.userData.baseOpacity as number) ?? 0.3) * (0.35 + 0.65 * left);
        }
      });
    }
    for (const [id, group] of this.zoneViews) {
      if (live.has(id)) continue;
      this.scene.remove(group);
      this.disposeGroup(group);
      this.zoneViews.delete(id);
    }
  }

  /** Beams that drain an enemy while the pair stays close. */
  private syncTethers(world: World): void {
    const capacity = 16;
    if (!this.tetherLine) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(capacity * 6), 3),
      );
      const material = new THREE.LineBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.tetherLine = new THREE.LineSegments(geometry, material);
      this.tetherLine.frustumCulled = false;
      this.scene.add(this.tetherLine);
    }
    const attribute = this.tetherLine.geometry.getAttribute("position") as THREE.BufferAttribute;
    let count = 0;
    for (const tether of world.tethers) {
      if (count >= capacity) break;
      const source = world.entities.find((champ) => champ.id === tether.sourceId);
      const target = world.entities.find((champ) => champ.id === tether.targetId);
      if (!source || !target || !source.alive || !target.alive) continue;
      const base = count * 6;
      attribute.array[base] = source.pos.x;
      attribute.array[base + 1] = 1.5;
      attribute.array[base + 2] = source.pos.z;
      attribute.array[base + 3] = target.pos.x;
      attribute.array[base + 4] = 1.5;
      attribute.array[base + 5] = target.pos.z;
      count += 1;
    }
    attribute.needsUpdate = true;
    this.tetherLine.geometry.setDrawRange(0, count * 2);
    const tint = world.tethers[0]?.tint;
    (this.tetherLine.material as THREE.LineBasicMaterial).color.setHex(tint ?? 0xffd27a);
  }

  /**
   * A Rite gets its own staged burst, tinted per Entity: a dawn pillar, three
   * ember rings, a citadel dome or a crown of dusk. High quality adds the
   * vertical pieces; Toaster keeps the cheap ground ring.
   */
  private spawnRite(entity: EntityId, pos: Vec2): void {
    const tint = ENTITIES[entity].accent;
    const group = new THREE.Group();
    const mat = (opacity: number) =>
      new THREE.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.65, 48).rotateX(-Math.PI / 2),
      mat(0.85),
    );
    ring.position.y = 0.06;
    group.add(ring);

    if (this.quality === "high") {
      if (entity === "vanguard") {
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.7, 1.7, 13, 20, 1, true),
          mat(0.32),
        );
        pillar.position.y = 6.5;
        group.add(pillar);
      } else if (entity === "courier") {
        for (let i = 0; i < 3; i++) {
          const flame = new THREE.Mesh(
            new THREE.TorusGeometry(2 + i * 0.55, 0.06, 8, 44).rotateX(-Math.PI / 2),
            mat(0.6 - i * 0.12),
          );
          flame.position.y = 0.6 + i * 1.15;
          group.add(flame);
        }
      } else if (entity === "seraph") {
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(3.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
          mat(0.2),
        );
        dome.position.y = 0.05;
        const column = new THREE.Mesh(
          new THREE.CylinderGeometry(0.5, 1.2, 9, 18, 1, true),
          mat(0.24),
        );
        column.position.y = 4.5;
        group.add(dome, column);
      } else {
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2;
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.34, 2.2, 6), mat(0.5));
          spike.position.set(Math.cos(angle) * 2.7, 1.1, Math.sin(angle) * 2.7);
          spike.rotation.z = Math.cos(angle) * 0.35;
          spike.rotation.x = Math.sin(angle) * -0.35;
          group.add(spike);
        }
      }
    }

    group.position.set(pos.x, 0, pos.z);
    group.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (material) material.userData.baseOpacity = material.opacity;
    });
    this.scene.add(group);
    this.rites.push({ group, bornAt: this.elapsed, until: this.elapsed + 1.7 });
  }

  private syncRites(dt: number): void {
    for (let index = this.rites.length - 1; index >= 0; index--) {
      const rite = this.rites[index];
      const age = this.elapsed - rite.bornAt;
      const progress = Math.min(1, age / 1.7);
      rite.group.scale.setScalar(0.7 + progress * 0.8);
      rite.group.rotation.y += dt * 0.9;
      rite.group.traverse((object) => {
        const material = (object as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (material) {
          material.opacity = ((material.userData.baseOpacity as number) ?? 0.5) * (1 - progress);
        }
      });
      if (age >= 1.7) {
        this.scene.remove(rite.group);
        this.disposeGroup(rite.group);
        this.rites.splice(index, 1);
      }
    }
  }

  render(world: World, dt: number): void {
    this.elapsed += dt;
    for (const view of this.views.values()) {
      if (view.spinner) view.spinner.rotation.y += dt * 0.9;
      if (view.modelId && !view.avatar) this.attachAvatar(view, this.elapsed);
      if (view.avatar) view.avatar.group.visible = this.quality !== "toaster";
      if (this.quality !== "toaster" && view.avatar?.ready) {
        if (view.rig) view.rig.hips.visible = false;
        const attacking = view.attackUntil > this.elapsed;
        view.avatar.play(attacking ? "attack" : view.moving ? "run" : "idle");
        view.avatar.update(dt);
        continue;
      }
      if (!view.rig) continue;

      // Walk cycle: hips bob, legs and arms counter-swing. Attacks add a
      // forward arm sweep for a beat after each basic attack fires.
      const targetSwing = view.moving ? Math.sin(view.walkPhase) * 0.62 : 0;
      view.swing += (targetSwing - view.swing) * Math.min(1, dt * 10);
      const attackLeft = Math.max(0, view.swingUntil - this.elapsed);
      const attack = attackLeft > 0 ? Math.sin((1 - attackLeft / 0.3) * Math.PI) : 0;
      const rig = view.rig;
      rig.legL.rotation.x = view.swing;
      rig.legR.rotation.x = -view.swing;
      rig.armL.rotation.x = -view.swing * 0.7;
      rig.armR.rotation.x = view.swing * 0.7 - attack * 1.5;
      rig.armR.rotation.z = -attack * 0.35;
      rig.torso.rotation.y = view.swing * 0.07;
      rig.torso.rotation.x = -attack * 0.1;
      rig.head.rotation.y = Math.sin(this.elapsed * 0.8 + view.walkPhase * 0.15) * 0.14;
      rig.hips.position.y =
        rig.baseHipY +
        Math.abs(view.swing) * 0.035 +
        (view.moving ? 0 : Math.sin(this.elapsed * 2 + view.root.id * 0.7) * 0.008);
    }
    this.selection.rotation.y += dt * 0.8;
    this.selection.scale.setScalar(1 + Math.sin(world.time * 3) * 0.05);

    const rangeLeft = this.attackRangeUntil - this.elapsed;
    this.attackRangeRing.visible = rangeLeft > 0 && this.playerPos !== null;
    if (this.attackRangeRing.visible && this.playerPos) {
      this.attackRangeRing.position.set(this.playerPos.x, 0.05, this.playerPos.z);
      (this.attackRangeRing.material as THREE.MeshBasicMaterial).opacity =
        0.55 * Math.min(1, rangeLeft / 0.45);
    }

    this.syncEffects(world);
    this.syncRites(dt);

    for (let i = this.marks.length - 1; i >= 0; i--) {
      const mark = this.marks[i];
      const age = this.elapsed - mark.bornAt;
      if (age > 0.6) {
        this.scene.remove(mark.mesh);
        mark.mesh.geometry.dispose();
        (mark.mesh.material as THREE.Material).dispose();
        this.marks.splice(i, 1);
        continue;
      }
      const progress = age / 0.6;
      mark.mesh.scale.setScalar(1 + progress * 1.4);
      (mark.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - progress);
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** Draws the arena with no match running, for the hero-select backdrop. */
  renderEmpty(): void {
    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearUnits();
    for (const mark of this.marks) {
      this.scene.remove(mark.mesh);
      mark.mesh.geometry.dispose();
      (mark.mesh.material as THREE.Material).dispose();
    }
    this.marks = [];
    this.selection.geometry.dispose();
    (this.selection.material as THREE.Material).dispose();
    this.cursorRing.geometry.dispose();
    (this.cursorRing.material as THREE.Material).dispose();
    this.aimRing.geometry.dispose();
    (this.aimRing.material as THREE.Material).dispose();
    this.aimLine.geometry.dispose();
    (this.aimLine.material as THREE.Material).dispose();
    this.attackRangeRing.geometry.dispose();
    (this.attackRangeRing.material as THREE.Material).dispose();
    this.glowTexture.dispose();
    this.envTexture?.dispose();
    this.renderer.dispose();
  }
}

/** Kept for scene-side name tags if they are added later. */
export function entityName(id: EntityId): string {
  return ENTITIES[id].name;
}
