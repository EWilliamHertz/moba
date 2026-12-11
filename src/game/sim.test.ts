import { describe, expect, it } from "vitest";
import { CONFIG, MAP, applyMap } from "./config";
import {
  addXp,
  beginRecall,
  buyItem,
  castAbility,
  championOf,
  clearOrder,
  createWorld,
  dealDamage,
  levelAbility,
  nexusOf,
  orderAttack,
  orderAttackMove,
  orderMove,
  sellItem,
  stepWorld,
  type SimEvent,
  type World,
} from "./sim";
import { RECOMMENDED_ITEMS, SHOP_ITEM_BY_ID } from "./items";
import { ENTITIES, ENTITY_FX, ENTITY_LIST } from "./entities";
import { v2 } from "./math";

/** Runs the sim in fixed steps, as the game loop does. */
function advance(world: ReturnType<typeof createWorld>, seconds: number): void {
  const steps = Math.round(seconds / 0.05);
  for (let i = 0; i < steps; i++) stepWorld(world, 0.05);
}

describe("the arena", () => {
  it("builds two entities, a tower in each of three lanes and two nexuses", () => {
    const world = createWorld("vanguard", "courier", "Sunspire Echo");
    expect(world.entities).toHaveLength(2);
    expect(world.towers).toHaveLength(6);
    expect(world.nexuses).toHaveLength(2);
    const allyTowers = world.towers.filter((tower) => tower.team === "ally");
    expect(allyTowers.map((tower) => tower.pos.z)).toEqual(MAP.lanes);
    expect(championOf(world, "ally").entity).toBe("vanguard");
    expect(championOf(world, "ally").name).toBe("Sunspire Echo");
    expect(championOf(world, "enemy").entity).toBe("courier");
    expect(championOf(world, "enemy").name).toBe("Emberwing Courier");
    expect(world.over).toBeNull();
  });

  it("keeps a jungle guardian in its clearing and lets a level 1 Entity kill it", () => {
    const world = createWorld("vanguard", "courier", "Sunspire Echo");
    const player = championOf(world, "ally");
    const creep = world.creeps.find((entry) => entry.home.x < 0 && entry.home.z > 0);
    expect(creep).toBeDefined();
    const home = { ...creep!.home };

    // Bait it from the top of its range and walk off: a guardian never follows.
    player.pos = v2(home.x, home.z + 6);
    advance(world, 6);
    expect(creep!.pos).toEqual(home);
    expect(creep!.alive).toBe(true);

    // A level 1 Entity clears the camp alone and walks away alive.
    player.pos = v2(home.x, home.z + 2.4);
    player.hp = player.maxHp;
    orderAttack(world, player.id, creep!.id);
    advance(world, 24);
    expect(creep!.alive).toBe(false);
    expect(player.hp).toBeGreaterThan(0);
  });

  it("pauses a jungle guardian's regeneration while it is in combat", () => {
    const world = createWorld("vanguard", "courier", "Sunspire Echo");
    const player = championOf(world, "ally");
    const creep = world.creeps.find((entry) => entry.home.x < 0 && entry.home.z > 0)!;

    // Wound the guardian, then stay in its reach so the camp keeps fighting.
    player.pos = v2(creep.home.x, creep.home.z + 2.4);
    dealDamage(world, player, creep, 80, "attack");
    const wounded = creep.hp;
    advance(world, 3);
    expect(creep.targetId).toBe(player.id);
    expect(creep.hp).toBeLessThanOrEqual(wounded);

    // Leave the clearing: once the fight is over the wounds close again.
    player.pos = v2(creep.home.x, creep.home.z + CONFIG.creep.aggro + 8);
    creep.targetId = null;
    advance(world, CONFIG.creep.regenDelay + 2);
    expect(creep.hp).toBeGreaterThan(wounded);
  });

  it("sends a wave down every lane on the interval", () => {
    const world = createWorld("vanguard", "nightfall");
    advance(world, CONFIG.wave.first + 0.1);
    expect(world.wave).toBe(1);
    expect(world.minions).toHaveLength(30);
    expect([...new Set(world.minions.map((minion) => minion.laneZ))].sort()).toEqual(MAP.lanes);

    advance(world, CONFIG.wave.interval);
    expect(world.wave).toBe(2);
  });

  it("marches allied minions toward the enemy Nexus", () => {
    const world = createWorld("courier", "vanguard");
    advance(world, CONFIG.wave.first + 1);
    const ally = world.minions.filter((minion) => minion.team === "ally");
    const before = ally.map((minion) => minion.pos.x);
    advance(world, 2);
    const after = world.minions.filter((minion) => minion.team === "ally").map((minion) => minion.pos.x);
    expect(after[0]).toBeGreaterThan(before[0]);
    for (const x of after) expect(x).toBeGreaterThan(-44);
  });

  it("turns a tower onto an Entity that damages an ally in its reach", () => {
    const world = createWorld("vanguard", "courier", "Tester", { squadSize: 3 });
    const allyTower = world.towers.find(
      (tower) => tower.team === "ally" && tower.pos.z === 0,
    )!;
    const enemy = world.entities.find((champ) => champ.team === "enemy")!;
    const ally = world.entities.find((champ) => champ.team === "ally")!;
    enemy.pos = v2(allyTower.pos.x + 3, allyTower.pos.z);
    ally.pos = v2(allyTower.pos.x + 4, allyTower.pos.z);

    dealDamage(world, enemy, ally, 10, "ability");
    stepWorld(world, 0.05);

    expect(allyTower.targetId).toBe(enemy.id);
  });

  it("lets a tower shoot a champion standing in range", () => {
    const world = createWorld("vanguard", "nightfall");
    const player = championOf(world, "ally");
    player.pos = v2(MAP.enemyTower.x - 4, 0);
    const before = player.hp;
    advance(world, 1.4);
    expect(player.hp).toBeLessThan(before);
  });
});


describe("entities", () => {
  it("pays damage for a line cast and misses what stands behind", () => {
    const world = createWorld("courier", "vanguard");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");

    player.pos = v2(0, 0);
    enemy.pos = v2(5, 0);
    enemy.hp = enemy.maxHp;
    player.ranks.q = 1;
    const before = enemy.hp;
    expect(castAbility(world, player.id, "q", v2(10, 0))).toBe(true);
    expect(enemy.hp).toBeLessThan(before);

    enemy.hp = enemy.maxHp;
    const hpBefore = enemy.hp;
    enemy.pos = v2(-5, 0);
    player.cooldowns.q = 0;
    expect(castAbility(world, player.id, "q", v2(10, 0))).toBe(true);
    expect(enemy.hp).toBe(hpBefore);
  });

  it("spends mana, starts a cooldown and refuses a second cast", () => {
    const world = createWorld("courier", "vanguard");
    const player = championOf(world, "ally");
    player.ranks.q = 1;
    const mana = player.mana;
    expect(castAbility(world, player.id, "q", v2(player.pos.x + 8, player.pos.z))).toBe(true);
    expect(player.mana).toBeLessThan(mana);
    expect(player.cooldowns.q).toBeGreaterThan(world.time);
    expect(castAbility(world, player.id, "q", v2(player.pos.x + 8, player.pos.z))).toBe(false);
  });

  it("lets a shield eat damage before health", () => {
    const world = createWorld("vanguard", "nightfall");
    const player = championOf(world, "ally");
    player.shield = 50;
    player.shieldUntil = 99;
    const hp = player.hp;
    dealDamage(world, null, player, 80, "ability");
    expect(player.shield).toBe(0);
    expect(player.hp).toBeCloseTo(hp - 30, 5);
  });

  it("reduces basic attacks with armour", () => {
    const world = createWorld("vanguard", "nightfall");
    const player = championOf(world, "ally");
    const hp = player.hp;
    dealDamage(world, null, player, 100, "attack");
    expect(player.hp).toBeCloseTo(hp - 100 * (100 / (100 + player.armor)), 4);
  });

  it("levels a champion and raises its stats", () => {
    const world = createWorld("vanguard", "nightfall");
    const player = championOf(world, "ally");
    const maxHp = player.maxHp;
    addXp(player, 600);
    expect(player.level).toBeGreaterThan(1);
    expect(player.maxHp).toBeGreaterThan(maxHp);
    expect(player.xp).toBeLessThan(600);
  });

  it("brings a dead champion back after its timer", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    dealDamage(world, null, player, 10_000, "ability");
    expect(player.alive).toBe(false);
    advance(world, 0.5);
    expect(player.alive).toBe(false);
    advance(world, CONFIG.respawnBase + 2);
    expect(player.alive).toBe(true);
    expect(player.hp).toBe(player.maxHp);
  });
});

describe("orders and victory", () => {
  it("walks a champion toward a move order", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const start = player.pos.x;
    orderMove(world, player.id, v2(start + 8, 0));
    advance(world, 0.8);
    expect(player.pos.x).toBeGreaterThan(start);
  });

  it("holds fire after S and resumes on the next order", () => {
    const world = createWorld("courier", "vanguard");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(4, 0);
    clearOrder(player);
    expect(player.autoAttack).toBe(false);

    const held = enemy.hp;
    advance(world, 0.4);
    expect(enemy.hp).toBe(held);

    orderMove(world, player.id, v2(0, 0));
    expect(player.autoAttack).toBe(true);
    advance(world, 0.5);
    expect(enemy.hp).toBeLessThan(held);
  });

  it("launches a projectile for a ranged basic attack", () => {
    const world = createWorld("courier", "vanguard");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(4, 0);
    orderAttack(world, player.id, enemy.id);
    stepWorld(world, 0.05);
    expect(world.projectiles.length).toBeGreaterThan(0);
    expect(world.projectiles[0].kind).toBe("bolt");
    advance(world, 0.4);
    expect(world.projectiles).toHaveLength(0);
  });

  it("attacks a clicked enemy", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(2.5, 0);
    orderAttack(world, player.id, enemy.id);
    const hp = enemy.hp;
    advance(world, 0.4);
    expect(enemy.hp).toBeLessThan(hp);
  });

  it("stops an attack-move at the first target instead of walking to the click", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(4, 0);
    const hp = enemy.hp;
    orderAttackMove(world, player.id, v2(10, 0));
    advance(world, 0.9);
    expect(player.pos.x).toBeLessThan(2);
    expect(enemy.hp).toBeLessThan(hp);
  });

  it("walks an attack-move to the point when nothing is in the way", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const start = player.pos.x;
    orderAttackMove(world, player.id, v2(start + 6, 0));
    advance(world, 0.6);
    expect(player.pos.x).toBeGreaterThan(start + 1);
  });

  it("builds the wide Duskwater crossing from the map table", () => {
    try {
      applyMap("duskwater");
      const world = createWorld("vanguard", "courier");
      expect(nexusOf(world, "ally").pos.x).toBe(-60);
      expect(nexusOf(world, "enemy").pos.x).toBe(60);
      expect(MAP.lanes).toEqual([-34, 0, 34]);
      expect(world.creeps).toHaveLength(6);
      expect(world.towers).toHaveLength(6);
    } finally {
      applyMap("sundered");
    }
  });

  it("keeps a Duskwater lane running, not just its opening build", () => {
    try {
      applyMap("duskwater");
      const world = createWorld("vanguard", "courier");
      const player = championOf(world, "ally");
      orderAttackMove(world, player.id, v2(0, 0));
      advance(world, 90);
      expect(world.over).toBeNull();
      expect(world.wave).toBeGreaterThan(1);
      expect(world.minions.length).toBeGreaterThan(0);
      // The allied wave has left its base and is pushing the long road.
      expect(
        world.minions.some((minion) => minion.team === "ally" && minion.pos.x > -40),
      ).toBe(true);
      expect(player.goldEarned).toBeGreaterThanOrEqual(CONFIG.gold.start);
    } finally {
      applyMap("sundered");
    }
  });

  it("pins a rooted Entity in place until the root expires", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.rootUntil = world.time + 1;
    const startX = player.pos.x;
    orderMove(world, player.id, v2(startX + 5, player.pos.z));
    advance(world, 0.4);
    expect(player.pos.x).toBeCloseTo(startX, 1);
    advance(world, 0.9);
    expect(player.pos.x).toBeGreaterThan(startX + 0.5);
  });

  it("silences casting but leaves movement alone", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.ranks.q = 1;
    player.mana = 999;
    const target = v2(player.pos.x + 3, player.pos.z);
    player.silenceUntil = world.time + 1;
    expect(castAbility(world, player.id, "q", target)).toBe(false);
    player.silenceUntil = 0;
    player.cooldowns.q = 0;
    expect(castAbility(world, player.id, "q", target)).toBe(true);
  });

  it("applies Radiant Cleave's slow to an enemy in the ring", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.ranks.e = 1;
    player.mana = 999;
    enemy.pos = v2(player.pos.x + 2, player.pos.z);
    expect(castAbility(world, player.id, "e", enemy.pos)).toBe(true);
    expect(enemy.slowUntil).toBeGreaterThan(world.time);
    expect(enemy.slowPower).toBeCloseTo(0.35, 2);
  });

  it("telegraphs Burning Sky, then lands the field after the delay", () => {
    const world = createWorld("courier", "vanguard");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.ranks.r = 1;
    player.mana = 999;
    player.autoAttack = false;
    // The Rite channels; the enemy must not break it while we watch the timer.
    enemy.bot = false;
    enemy.autoAttack = false;
    // Mid-lane, clear of both bases: hub beams and towers are not the subject.
    player.pos = v2(0, 0);
    enemy.pos = v2(4, 0);
    enemy.rootUntil = world.time + 3;
    const hp = enemy.hp;
    expect(castAbility(world, player.id, "r", enemy.pos)).toBe(true);
    expect(player.channelSlot).toBe("r");
    expect(world.detonations).toHaveLength(0);
    advance(world, 1.25);
    // The channel completed, so the warning ring exists; nothing has landed.
    expect(player.channelSlot).toBeNull();
    expect(world.detonations).toHaveLength(1);
    expect(world.zones).toHaveLength(0);
    expect(enemy.hp).toBe(hp);
    advance(world, 1.5);
    expect(world.detonations).toHaveLength(0);
    expect(enemy.hp).toBeLessThan(hp);
    expect(world.zones).toHaveLength(1);
    expect(world.zones[0]?.until).toBeGreaterThan(world.time + 5);
  });

  it("grows a tier-one item into its ascension without taking a new slot", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 5000;
    expect(buyItem(world, player.id, "mirrorgate").ok).toBe(true);
    const attackDamage = player.attackDamage;
    expect(buyItem(world, player.id, "mirrorgate_prism").ok).toBe(true);
    expect(player.items).toEqual(["mirrorgate_prism"]);
    expect(player.attackDamage).toBe(attackDamage + 15);
    expect(buyItem(world, player.id, "mirrorgate_prism").ok).toBe(false);
    // An ascension needs its base in the slots; nothing grows out of nothing.
    expect(buyItem(world, player.id, "radiant_aegis").ok).toBe(false);
  });

  it("spends level 25's twenty-five points on six ranks each and a seventh Rite", () => {
    expect(CONFIG.maxLevel).toBe(25);
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    addXp(player, 100_000);
    expect(player.level).toBe(25);
    expect(player.abilityPoints).toBe(25);
    const slots = ["q", "w", "e", "r"] as const;
    for (const slot of slots) {
      player.ranks[slot] = 0;
    }
    for (const slot of slots) {
      const max = slot === "r" ? 7 : 6;
      for (let rank = 0; rank < max; rank++) {
        expect(levelAbility(world, player.id, slot)).toBe(true);
      }
      expect(player.ranks[slot]).toBe(max);
      expect(levelAbility(world, player.id, slot)).toBe(false);
    }
    // 6 + 6 + 6 + 7 is exactly the 25 points level 25 hands out.
    expect(player.abilityPoints).toBe(0);
  });

  it("keeps the Rite behind level 6, 9, 12, 15, 18, 21 and 23", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.abilityPoints = 20;
    const learnAt = (level: number) => {
      player.level = level;
      return levelAbility(world, player.id, "r");
    };
    expect(learnAt(5)).toBe(false);
    expect(learnAt(6)).toBe(true);
    expect(learnAt(8)).toBe(false);
    expect(learnAt(9)).toBe(true);
    expect(learnAt(11)).toBe(false);
    expect(learnAt(12)).toBe(true);
    expect(learnAt(14)).toBe(false);
    expect(learnAt(15)).toBe(true);
    expect(learnAt(17)).toBe(false);
    expect(learnAt(18)).toBe(true);
    expect(learnAt(20)).toBe(false);
    expect(learnAt(21)).toBe(true);
    expect(learnAt(22)).toBe(false);
    expect(learnAt(23)).toBe(true);
    expect(player.ranks.r).toBe(7);
    expect(learnAt(25)).toBe(false);
  });

  it("damages and destroys an enemy tower", () => {
    const world = createWorld("vanguard", "courier");
    const tower = world.towers.find((entry) => entry.team === "enemy")!;
    dealDamage(world, null, tower, 400, "ability");
    expect(tower.hp).toBe(tower.maxHp - 400);
    dealDamage(world, null, tower, 5000, "ability");
    expect(tower.alive).toBe(false);
    expect(world.feed[world.feed.length - 1].text).toContain("tower");
  });

  it("ends the match when a Nexus falls", () => {
    const world = createWorld("vanguard", "courier");
    dealDamage(world, null, nexusOf(world, "enemy"), 10_000, "ability");
    expect(world.over).toBe("victory");

    const lost = createWorld("vanguard", "courier");
    dealDamage(lost, null, nexusOf(lost, "ally"), 10_000, "ability");
    expect(lost.over).toBe("defeat");
  });

  it("only beams intruders in the fountain core, not Nexus siegers", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemyNexus = nexusOf(world, "enemy");

    // Melee reach on the lane side of the enemy Nexus is a fair siege spot.
    player.pos = v2(enemyNexus.pos.x - enemyNexus.radius - 4, enemyNexus.pos.z);
    advance(world, 0.5);
    expect(world.hubBeams.some((beam) => beam.team === "enemy")).toBe(false);

    // Walking into the well behind the Nexus still gets you melted.
    const before = player.hp;
    player.pos = v2(MAP.enemyHub.x, MAP.enemyHub.z);
    advance(world, 0.2);
    expect(world.hubBeams.some((beam) => beam.team === "enemy")).toBe(true);
    expect(player.hp).toBeLessThan(before);
  });

  it("resolves an undefended lane instead of stalling forever", () => {
    const world = createWorld("vanguard", "courier");
    // The Nexal hubs heal the defender, so an undefended base now falls later.
    // The point of the test is that it falls at all rather than stalling.
    advance(world, 780);
    expect(world.over).not.toBeNull();
    expect(world.over).toBe("defeat");
  });

  it("stops the clock once the match is over", () => {
    const world = createWorld("vanguard", "courier");
    dealDamage(world, null, nexusOf(world, "enemy"), 10_000, "ability");
    const time = world.time;
    stepWorld(world, 1);
    expect(world.time).toBe(time);
  });
});

describe("gold and the armory", () => {
  it("pays minion gold to the champion who lands the last hit", () => {
    const world = createWorld("vanguard", "courier");
    advance(world, CONFIG.wave.first + 0.1);
    const player = championOf(world, "ally");
    const minion = world.minions.find((entry) => entry.team === "enemy")!;
    minion.hp = 1;
    const before = player.gold;
    dealDamage(world, player, minion, 10, "ability");
    expect(player.gold).toBe(before + CONFIG.gold.minion);
  });

  it("pays tower gold to every ally and a bonus to the destroyer", () => {
    const world = createWorld("vanguard", "courier", "Tester", { squadSize: 3 });
    const allies = world.entities.filter((champ) => champ.team === "ally");
    const killer = allies[0];
    const tower = world.towers.find((entry) => entry.team === "enemy")!;
    const before = allies.map((champ) => champ.gold);

    dealDamage(world, killer, tower, 99_999, "ability");

    for (const ally of allies) {
      const expected =
        before[allies.indexOf(ally)] +
        CONFIG.gold.towerTeam +
        (ally === killer ? CONFIG.gold.towerDestroyer : 0);
      expect(ally.gold).toBe(expected);
    }
  });

  it("pays an assist to an ally who damaged the victim earlier", () => {
    const world = createWorld("vanguard", "courier", "Tester", { squadSize: 3 });
    const allies = world.entities.filter((champ) => champ.team === "ally");
    const helper = allies[1];
    const killer = allies[0];
    const victim = world.entities.find((champ) => champ.team === "enemy")!;
    killer.gold = 0;
    helper.gold = 0;

    dealDamage(world, helper, victim, 40, "ability");
    // Well past a last-hit window, still inside the credit window.
    world.time += 20;
    dealDamage(world, killer, victim, 99_999, "ability");

    expect(killer.kills).toBe(1);
    expect(helper.assists).toBe(1);
    expect(helper.gold).toBe(CONFIG.gold.assist);
    expect(victim.creditedDamage).toHaveLength(0);
  });

  it("credits the kill to the last champion when a tower lands the last hit", () => {
    const world = createWorld("vanguard", "courier", "Tester", { squadSize: 3 });
    const player = championOf(world, "ally");
    const victim = world.entities.find((champ) => champ.team === "enemy")!;
    const tower = world.towers.find((entry) => entry.team === "ally")!;
    player.gold = 0;

    dealDamage(world, player, victim, 60, "ability");
    world.time += 18;
    dealDamage(world, tower, victim, 99_999, "ability");

    expect(player.kills).toBe(1);
    expect(player.gold).toBeGreaterThanOrEqual(CONFIG.gold.champion);
  });

  it("cuts a repeatedly dying Entity's worth until it gets a kill", () => {
    const world = createWorld("vanguard", "courier", "Tester", { squadSize: 3 });
    const killer = championOf(world, "ally");
    const victim = world.entities.find((champ) => champ.team === "enemy")!;
    const ally = world.entities.filter((champ) => champ.team === "ally")[1];
    killer.gold = 0;

    dealDamage(world, killer, victim, 99_999, "ability");
    const first = killer.gold;
    expect(first).toBe(CONFIG.gold.champion + victim.level * CONFIG.gold.perVictimLevel);

    victim.alive = true;
    victim.hp = victim.maxHp;
    dealDamage(world, killer, victim, 99_999, "ability");
    expect(killer.gold - first).toBeLessThan(first);

    // The victim gets a kill, so its own worth resets to full.
    victim.alive = true;
    victim.hp = victim.maxHp;
    dealDamage(world, victim, ally, 99_999, "ability");
    expect(victim.bountyMultiplier).toBe(1);

    victim.alive = true;
    victim.hp = victim.maxHp;
    const before = killer.gold;
    dealDamage(world, killer, victim, 99_999, "ability");
    expect(killer.gold - before).toBe(first);
  });

  it("pays one gold per second, and Treasure items raise the meter", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const before = player.gold;
    const earned = player.goldEarned;

    advance(world, 10);
    // 1 / second: 60 a minute, 600 every ten minutes.
    expect(player.gold - before).toBeCloseTo(10, 4);
    expect(player.goldEarned - earned).toBeCloseTo(10, 4);

    player.gold = 5_000;
    const result = buyItem(world, player.id, "green_ledger_tithe");
    if (!result.ok) throw new Error(result.error);
    expect(player.goldPerSec).toBeCloseTo(1.6, 5);
    expect(player.maxHp).toBe(player.baseStats.maxHp + 80);

    // Selling the tithe returns the meter to the crossing's baseline rate.
    sellItem(world, player.id, "green_ledger_tithe");
    expect(player.goldPerSec).toBeCloseTo(CONFIG.gold.incomePerSecond, 5);
  });

  it("buys an item once, spends gold and applies its stats", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 5_000;
    const attackDamage = player.attackDamage;

    const result = buyItem(world, player.id, "mirrorgate");
    if (!result.ok) throw new Error(result.error);

    expect(player.items).toContain("mirrorgate");
    expect(player.gold).toBe(5_000 - SHOP_ITEM_BY_ID.mirrorgate.cost);
    expect(player.attackDamage).toBeGreaterThan(attackDamage);
    expect(buyItem(world, player.id, "mirrorgate").ok).toBe(false);
  });
});

describe("recall", () => {
  it("channels in place, then steps out at the allied hub", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.pos = v2(0, 0);

    expect(beginRecall(world, player.id)).toBe(true);
    advance(world, CONFIG.recall.channel - 0.5);
    expect(player.pos).toEqual(v2(0, 0));

    advance(world, 1);
    expect(player.recallAt).toBe(0);
    expect(player.pos.x).toBeGreaterThan(-43);
    expect(player.pos.x).toBeLessThan(-38);
    expect(player.pos.z).toBe(0);
  });

  it("is interrupted by a hit and by a fresh order", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");

    beginRecall(world, player.id);
    dealDamage(world, enemy, player, 10, "ability");
    expect(player.recallAt).toBe(0);

    beginRecall(world, player.id);
    orderMove(world, player.id, v2(0, 0));
    expect(player.recallAt).toBe(0);
  });
});

describe("ability ranks", () => {
  it("starts every ability unlearned with a single point to spend", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    expect(player.ranks).toEqual({ q: 0, w: 0, e: 0, r: 0 });
    expect(player.abilityPoints).toBe(1);
    expect(castAbility(world, player.id, "q", v2(0, 0))).toBe(false);
  });

  it("learns a Flash first and holds the Rite behind its level gate", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    expect(levelAbility(world, player.id, "q")).toBe(true);
    expect(player.ranks.q).toBe(1);
    expect(player.abilityPoints).toBe(0);
    expect(levelAbility(world, player.id, "w")).toBe(false);
    expect(levelAbility(world, player.id, "r")).toBe(false);

    addXp(player, 2000);
    expect(player.level).toBeGreaterThanOrEqual(6);
    expect(levelAbility(world, player.id, "r")).toBe(true);
    expect(player.ranks.r).toBe(1);
  });

  it("scales a Flash with its second rank", () => {
    const hitAt = (rank: number) => {
      const world = createWorld("courier", "vanguard");
      const player = championOf(world, "ally");
      const enemy = championOf(world, "enemy");
      player.pos = v2(0, 0);
      enemy.pos = v2(5, 0);
      player.ranks.q = rank;
      const before = enemy.hp;
      castAbility(world, player.id, "q", v2(10, 0));
      return before - enemy.hp;
    };
    expect(hitAt(2)).toBeGreaterThan(hitAt(1));
  });

  it("gives bots ranks as they level", () => {
    const world = createWorld("vanguard", "nightfall");
    const bot = championOf(world, "enemy");
    addXp(bot, 500);
    advance(world, 0.2);
    expect(bot.ranks.q + bot.ranks.w + bot.ranks.e + bot.ranks.r).toBeGreaterThan(0);
  });
});
describe("3v3 squads and attack visuals", () => {
  it("fills both teams with bots around the player", () => {
    const world = createWorld("vanguard", "courier", "Echo", { squadSize: 3 });
    expect(world.entities).toHaveLength(6);
    expect(world.entities.filter((champ) => champ.team === "ally")).toHaveLength(3);
    expect(world.entities.filter((champ) => champ.team === "enemy")).toHaveLength(3);
    expect(world.entities.filter((champ) => champ.bot)).toHaveLength(5);
    const player = championOf(world, "ally");
    expect(player.bot).toBe(false);
    expect(player.name).toBe("Echo");
    const allyZ = world.entities.filter((champ) => champ.team === "ally").map((champ) => champ.laneZ);
    expect(new Set(allyZ).size).toBe(3);
    expect(player.laneZ).toBe(0);
    expect([...allyZ].sort((a, b) => a - b)).toEqual(MAP.lanes);
  });

  it("throws a travelling arc on a melee basic attack", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(2.5, 0);
    orderAttack(world, player.id, enemy.id);
    stepWorld(world, 0.05);
    expect(world.projectiles[0]?.kind).toBe("arc");
  });
});

describe("combat sound events", () => {
  it("queues a cast cue when a Flash actually fires", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    world.events.length = 0;
    expect(levelAbility(world, player.id, "q")).toBe(true);
    expect(castAbility(world, player.id, "q", v2(player.pos.x + 6, player.pos.z))).toBe(true);
    const cast = world.events.find((event) => event.type === "cast");
    expect(cast).toMatchObject({ type: "cast", team: "ally", entity: "vanguard" });
    expect(cast?.pos).toEqual(player.pos);
  });

  it("queues a hit and then a death for a lethal blow", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    world.events.length = 0;
    dealDamage(world, player, enemy, 9999, "ability");
    expect(world.events.some((event) => event.type === "hit" && event.target === "champion")).toBe(
      true,
    );
    expect(
      world.events.some((event) => event.type === "death" && event.kind === "champion"),
    ).toBe(true);
  });

  it("queues a level-up cue for the Entity that earned it", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    world.events.length = 0;
    addXp(player, 500, world);
    const levels = world.events.filter((event) => event.type === "levelUp");
    expect(levels.length).toBeGreaterThanOrEqual(2);
    expect(levels[0]).toMatchObject({ team: "ally", level: 2 });
  });
});

describe("floating combat text events", () => {
  const texts = (world: World) =>
    world.events.filter(
      (event): event is Extract<SimEvent, { type: "combatText" }> =>
        event.type === "combatText",
    );

  it("reports post-mitigation damage on the unit that was hit", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    world.events.length = 0;
    const dealt = dealDamage(world, player, enemy, 100, "attack");
    const [text] = texts(world);
    expect(text).toBeDefined();
    expect(text.amount).toBe(Math.round(dealt));
    expect(text.targetId).toBe(enemy.id);
    expect(text.variant).toBe("attack");
    expect(text.pos).toEqual(enemy.pos);
  });

  it("splits a shielded blow into blue absorb and the health actually lost", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    enemy.shield = 40;
    enemy.shieldUntil = world.time + 5;
    world.events.length = 0;
    const dealt = dealDamage(world, player, enemy, 100, "ability");
    const shield = texts(world).find((event) => event.variant === "shield");
    const health = texts(world).find((event) => event.variant === "ability");
    expect(shield?.amount).toBe(40);
    expect(health?.amount).toBe(Math.round(dealt));
    expect(enemy.shield).toBe(0);
  });

  it("a potion reports the health actually restored, not its full heal", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 500;
    player.hp = player.maxHp - 50;
    player.mana = player.maxMana;
    world.events.length = 0;
    expect(buyItem(world, player.id, "health_potion").ok).toBe(true);
    const [heal] = texts(world);
    expect(heal?.variant).toBe("heal");
    expect(heal?.amount).toBe(50);
    expect(player.hp).toBe(player.maxHp);
  });
});

describe("mechanical hooks", () => {
  it("delays First Dawn's root and damage until the warning ends", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.ranks.r = 1;
    player.mana = 999;
    // Freeze both bodies mid-lane: this test is about the timer, not about
    // trading blows or tower fire.
    player.autoAttack = false;
    player.pos = v2(0, 0);
    enemy.bot = false;
    enemy.pos = v2(6, 0);
    const hp = enemy.hp;

    expect(castAbility(world, player.id, "r", enemy.pos)).toBe(true);
    // First Dawn now channels for 1.0s before the warning ring appears.
    expect(player.channelSlot).toBe("r");
    expect(world.detonations).toHaveLength(0);
    advance(world, 1.05);
    expect(world.detonations).toHaveLength(1);
    expect(enemy.hp).toBe(hp);
    expect(enemy.rootUntil).toBe(0);

    advance(world, 1);
    expect(enemy.hp).toBe(hp);
    advance(world, 0.35);
    expect(world.detonations).toHaveLength(0);
    expect(enemy.hp).toBeLessThan(hp);
    expect(enemy.rootUntil).toBeGreaterThan(world.time);
  });

  it("burns a champion hit by Burning Road after the line is gone", () => {
    const world = createWorld("courier", "vanguard");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.ranks.q = 1;
    player.mana = 999;
    player.pos = v2(0, 0);
    enemy.pos = v2(5, 0);

    expect(castAbility(world, player.id, "q", v2(12, 0))).toBe(true);
    expect(enemy.dots).toHaveLength(1);
    const burned = enemy.hp;
    advance(world, 1.2);
    expect(enemy.hp).toBeLessThan(burned);
    advance(world, 2);
    expect(enemy.dots).toHaveLength(0);
  });

  it("splits Umbral Step into three hops with an afterimage each", () => {
    const world = createWorld("nightfall", "vanguard");
    const player = championOf(world, "ally");
    player.ranks.q = 1;
    player.mana = 999;
    player.pos = v2(0, 0);
    world.blasts.length = 0;

    expect(castAbility(world, player.id, "q", v2(20, 0))).toBe(true);
    expect(player.pos.x).toBeCloseTo(7, 1);
    // Nightfall's dash dressing is a slash: one per hop.
    expect(world.blasts.filter((blast) => blast.kind === "slash")).toHaveLength(3);
  });

  it("drains a tethered champion and snaps when they break away", () => {
    const world = createWorld("seraph", "vanguard");
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.ranks.r = 1;
    player.mana = 999;
    player.autoAttack = false;
    enemy.bot = false;
    enemy.pos = v2(player.pos.x + 5, player.pos.z);

    expect(castAbility(world, player.id, "r", enemy.pos)).toBe(true);
    // Sovereign Dawn channels for 1.4s before the tether starts.
    expect(player.channelSlot).toBe("r");
    advance(world, 1.45);
    expect(world.tethers).toHaveLength(1);
    const drained = enemy.hp;
    advance(world, 1.1);
    expect(enemy.hp).toBeLessThan(drained);

    enemy.pos = v2(player.pos.x + 40, player.pos.z);
    advance(world, 0.6);
    expect(world.tethers).toHaveLength(0);
  });

  it("executes a low champion harder with Soul Toll", () => {
    const hitFor = (health: number) => {
      const world = createWorld("nightfall", "vanguard");
      const player = championOf(world, "ally");
      const enemy = championOf(world, "enemy");
      player.pos = v2(0, 0);
      enemy.pos = v2(2, 0);
      enemy.hp = health;
      player.ranks.e = 1;
      player.mana = 999;
      const before = enemy.hp;
      castAbility(world, player.id, "e", enemy.pos);
      return before - enemy.hp;
    };

    // 200 / 590 is below the 35 % threshold; full health is not.
    expect(hitFor(200)).toBeGreaterThan(hitFor(590));
  });

  it("plays the one-lane Glimmergate with every squad on the same road", () => {
    applyMap("glimmergate");
    try {
      const world = createWorld("vanguard", "courier", "Gatekeeper", { squadSize: 3 });
      expect(MAP.lanes).toEqual([0]);
      expect(world.towers).toHaveLength(2);
      expect(world.creeps).toHaveLength(0);
      expect(world.entities.every((champ) => champ.laneZ === 0)).toBe(true);
      advance(world, CONFIG.wave.first + 0.1);
      expect(world.minions.every((minion) => minion.laneZ === 0)).toBe(true);
    } finally {
      applyMap("sundered");
    }
  });
});

describe("restored saves", () => {
  it("steps a world whose snapshot predates the effect lists", () => {
    const world = createWorld("vanguard", "courier");
    // What a save written before build 0.96 looks like after JSON.parse.
    delete (world as Partial<World>).tethers;
    delete (world as Partial<World>).detonations;
    for (const champ of world.entities) {
      delete (champ as Partial<typeof champ>).dots;
      delete (champ as Partial<typeof champ>).itemBoughtAt;
      delete (champ as Partial<typeof champ>).baseStats;
    }
    expect(() => advance(world, 0.2)).not.toThrow();
    expect(world.tethers).toEqual([]);
    expect(world.detonations).toEqual([]);
    expect(championOf(world, "ally").dots).toEqual([]);
  });
});

describe("armory recipes and selling", () => {
  it("combines two foundations into one ascension in a single slot", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 5000;
    expect(buyItem(world, player.id, "bastion_greaves").ok).toBe(true);
    expect(buyItem(world, player.id, "radiant_shield").ok).toBe(true);
    expect(player.items).toHaveLength(2);

    expect(buyItem(world, player.id, "bastion_colossus").ok).toBe(true);
    expect(player.items).toEqual(["bastion_colossus"]);
    expect(player.maxHp).toBe(700 + 350);
    expect(player.armor).toBe(32 + 40);
    // Without both ingredients the same recipe must refuse.
    expect(buyItem(world, player.id, "glimmer_diadem").ok).toBe(false);
  });

  it("refunds in full inside the undo window and 70 % after it", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 5000;

    expect(buyItem(world, player.id, "mirrorgate").ok).toBe(true);
    expect(player.gold).toBe(4100);
    const undo = sellItem(world, player.id, "mirrorgate");
    expect(undo).toMatchObject({ ok: true, refund: 900, undo: true });
    expect(player.gold).toBe(5000);
    expect(player.items).toHaveLength(0);
    expect(player.attackDamage).toBe(64);

    expect(buyItem(world, player.id, "mirrorgate").ok).toBe(true);
    player.itemBoughtAt.mirrorgate = world.time - 20;
    const sale = sellItem(world, player.id, "mirrorgate");
    expect(sale).toMatchObject({ ok: true, refund: 630, undo: false });
    expect(player.gold).toBe(4730);
  });
});

describe("draughts", () => {
  it("heals on purchase without using a slot", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 500;
    player.hp = 100;

    expect(buyItem(world, player.id, "health_potion").ok).toBe(true);
    expect(player.hp).toBe(360);
    expect(player.gold).toBe(380);
    expect(player.items).toHaveLength(0);
    // A full bar refuses the second draught instead of wasting the gold.
    player.hp = player.maxHp;
    expect(buyItem(world, player.id, "health_potion").ok).toBe(false);
    expect(player.gold).toBe(380);
  });

  it("restores mana, clamps at the maximum and never enters the slots", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 500;
    player.mana = 10;
    const expected = Math.min(player.maxMana, 190);

    expect(buyItem(world, player.id, "mana_potion").ok).toBe(true);
    expect(player.mana).toBe(expected);
    expect(player.gold).toBe(410);
    expect(player.items).toHaveLength(0);
  });
});

describe("critical hits", () => {
  /** One frozen basic attack; returns the world and the health removed. */
  function swing(critChance: number, critMultiplier = 1.5) {
    const world = createWorld("vanguard", "courier");
    for (const champ of world.entities) champ.bot = false;
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(1, 0);
    player.critChance = critChance;
    player.critMultiplier = critMultiplier;
    player.order = { type: "attack", targetId: enemy.id };
    const before = enemy.hp;
    stepWorld(world, 0.05);
    return { world, removed: before - enemy.hp };
  }

  it("applies the multiplier exactly once when the roll crits", () => {
    const normal = swing(0);
    const crit = swing(1);
    expect(normal.removed).toBeGreaterThan(0);
    expect(crit.removed).toBeCloseTo(normal.removed * 1.5, 0);
    // 2x multiplier doubles, it does not square.
    expect(swing(1, 2).removed).toBeCloseTo(normal.removed * 2, 0);
  });

  it("paints a crit as its own gold number", () => {
    const { world } = swing(1);
    const text = world.events.find(
      (event): event is Extract<SimEvent, { type: "combatText" }> =>
        event.type === "combatText" && event.variant === "crit",
    );
    expect(text).toBeDefined();
    expect(text?.amount).toBeGreaterThan(0);
  });

  it("keeps chance and multiplier on the item sheet", () => {
    const world = createWorld("vanguard", "courier");
    const player = championOf(world, "ally");
    player.gold = 9000;
    expect(buyItem(world, player.id, "duskveil_dagger").ok).toBe(true);
    expect(player.critChance).toBeCloseTo(0.15, 2);

    expect(buyItem(world, player.id, "prismatic_edge").ok).toBe(true);
    expect(player.critChance).toBeCloseTo(0.25, 2);

    // The ascension consumes the edge and re-adds its crit, never twice.
    expect(buyItem(world, player.id, "prismatic_rend").ok).toBe(true);
    expect(player.items).toEqual(["duskveil_dagger", "prismatic_rend"]);
    expect(player.critChance).toBeCloseTo(0.3, 2);
    expect(player.critMultiplier).toBeCloseTo(1.65, 2);
  });
});

describe("channelled Rites", () => {
  function riteWorld(playerEntity: "nightfall" | "umbri-thrall" | "gilded-pegasus", enemyEntity: "vanguard") {
    const world = createWorld(playerEntity, enemyEntity);
    for (const champ of world.entities) champ.bot = false;
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(4, 0);
    player.ranks.r = 1;
    player.mana = 300;
    player.autoAttack = false;
    return { world, player, enemy };
  }

  it("does nothing until the channel elapses, then lands the full Rite", () => {
    const { world, player, enemy } = riteWorld("nightfall", "vanguard");
    const hp = enemy.hp;
    expect(castAbility(world, player.id, "r", enemy.pos)).toBe(true);
    expect(player.channelSlot).toBe("r");
    // Mana and recharge are spent at the start, not at completion.
    expect(player.mana).toBe(180);
    expect(player.cooldowns.r).toBeGreaterThan(50);

    advance(world, 0.5);
    expect(enemy.hp).toBe(hp);
    advance(world, 0.45);
    expect(player.channelSlot).toBeNull();
    // Rank 1 Crown of Dusk: 170 base plus 0.9 x 22 AP, less a tick of regen.
    expect(hp - enemy.hp).toBeGreaterThan(185);
    expect(hp - enemy.hp).toBeLessThan(195);
  });

  it("breaks on enemy damage, refunds half the mana and shortens the recharge", () => {
    const { world, player, enemy } = riteWorld("nightfall", "vanguard");
    expect(castAbility(world, player.id, "r", enemy.pos)).toBe(true);
    const fullRecharge = player.cooldowns.r;
    dealDamage(world, enemy, player, player.maxHp * 0.2, "ability");

    expect(player.channelSlot).toBeNull();
    expect(player.mana).toBe(240);
    expect(player.cooldowns.r).toBeLessThan(fullRecharge);
    expect(player.cooldowns.r).toBeLessThanOrEqual(world.time + 5);
    expect(world.events.some((event) => event.type === "riteBroken")).toBe(true);
  });

  it("breaks on a root and on a silence", () => {
    const rooted = riteWorld("nightfall", "vanguard");
    expect(castAbility(rooted.world, rooted.player.id, "r", rooted.enemy.pos)).toBe(true);
    rooted.player.rootUntil = rooted.world.time + 1;
    advance(rooted.world, 0.1);
    expect(rooted.player.channelSlot).toBeNull();

    const silenced = riteWorld("nightfall", "vanguard");
    expect(castAbility(silenced.world, silenced.player.id, "r", silenced.enemy.pos)).toBe(true);
    silenced.player.silenceUntil = silenced.world.time + 1;
    advance(silenced.world, 0.1);
    expect(silenced.player.channelSlot).toBeNull();
  });

  it("breaks when the caster walks, and a second press refunds in full", () => {
    const walked = riteWorld("nightfall", "vanguard");
    expect(castAbility(walked.world, walked.player.id, "r", walked.enemy.pos)).toBe(true);
    orderMove(walked.world, walked.player.id, v2(12, 0));
    expect(walked.player.channelSlot).toBeNull();
    expect(walked.player.mana).toBe(240);

    const cancelled = riteWorld("nightfall", "vanguard");
    expect(castAbility(cancelled.world, cancelled.player.id, "r", cancelled.enemy.pos)).toBe(true);
    expect(castAbility(cancelled.world, cancelled.player.id, "r", cancelled.enemy.pos)).toBe(true);
    expect(cancelled.player.channelSlot).toBeNull();
    expect(cancelled.player.mana).toBe(300);
    expect(cancelled.player.cooldowns.r).toBeLessThanOrEqual(cancelled.world.time + 3);
  });

  it("keeps a low-health bot from starting its Rite", () => {
    const world = createWorld("vanguard", "umbri-thrall");
    const bot = championOf(world, "enemy");
    const player = championOf(world, "ally");
    bot.ranks.r = 1;
    bot.mana = 999;
    bot.hp = bot.maxHp * 0.3;
    bot.nextShopAt = 999;
    player.pos = v2(0, 0);
    bot.pos = v2(4, 0);
    advance(world, 2);
    expect(bot.channelSlot).toBeNull();
  });
});

describe("new spell vocabulary", () => {
  it("holds Umbri Thrall's Litany as a ticking beam after the channel", () => {
    const world = createWorld("umbri-thrall", "vanguard");
    for (const champ of world.entities) champ.bot = false;
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(6, 0);
    player.ranks.r = 1;
    player.mana = 400;

    expect(castAbility(world, player.id, "r", enemy.pos)).toBe(true);
    advance(world, 1.45);
    expect(world.beams).toHaveLength(1);
    const hp = enemy.hp;
    advance(world, 1);
    expect(enemy.hp).toBeLessThan(hp);
    expect(enemy.silenceUntil).toBeGreaterThan(world.time);
    advance(world, 1.5);
    expect(world.beams).toHaveLength(0);
  });

  it("blinks Void Stalker 6.5m without dealing damage", () => {
    const world = createWorld("void-stalker", "vanguard");
    for (const champ of world.entities) champ.bot = false;
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    enemy.pos = v2(20, 0);
    player.ranks.w = 1;
    player.mana = 300;
    const hp = enemy.hp;

    expect(castAbility(world, player.id, "w", v2(20, 0))).toBe(true);
    expect(player.pos.x).toBeCloseTo(6.5, 1);
    expect(enemy.hp).toBe(hp);
  });

  it("leaves a healing ward that only helps the caster's team", () => {
    const world = createWorld("gilded-pegasus", "vanguard");
    for (const champ of world.entities) champ.bot = false;
    const player = championOf(world, "ally");
    const enemy = championOf(world, "enemy");
    player.pos = v2(0, 0);
    // Out of reach, so the channel cannot be broken while we watch the ward.
    enemy.pos = v2(20, 0);
    enemy.autoAttack = false;
    player.ranks.r = 1;
    player.mana = 400;
    player.hp = 200;
    const enemyHp = enemy.hp;

    expect(castAbility(world, player.id, "r", player.pos)).toBe(true);
    advance(world, 1.25);
    expect(world.zones.some((zone) => zone.kind === "ward")).toBe(true);
    // The first breath heals 90; the ward adds more over the next second.
    expect(player.hp).toBeGreaterThan(280);
    const healed = player.hp;
    advance(world, 1);
    expect(player.hp).toBeGreaterThan(healed);
    expect(enemy.hp).toBe(enemyHp);
  });

  it("fields eight Entities, each with three Flashes and one channelled Rite", () => {
    expect(ENTITY_LIST).toHaveLength(8);
    for (const id of ENTITY_LIST) {
      const def = ENTITIES[id];
      expect(def.abilities.q.channel).toBeUndefined();
      expect(def.abilities.w.channel).toBeUndefined();
      expect(def.abilities.e.channel).toBeUndefined();
      expect(def.abilities.r.channel ?? 0).toBeGreaterThan(0);
      expect(ENTITY_FX[id]).toBeDefined();
      expect(RECOMMENDED_ITEMS[id].length).toBeGreaterThan(0);
    }
  });
});
