/**
 * AI opponents for Quick Play.
 *
 * Bots are ordinary authoritative players: instead of receiving network input
 * commands they synthesise them every host tick, so movement, collision,
 * hitscan, ammo and scoring all run through exactly the same validated paths a
 * human goes through. Their aim is deliberately good — fast target acquisition,
 * short controlled bursts, weapon-appropriate engagement ranges — with a small
 * amount of noise so fights stay readable and winnable.
 */
import { MAP_HALF } from "@/shared/map";
import { eyeHeight, raycastMap } from "@/shared/physics";
import { WEAPONS, WEAPON_ORDER, fireIntervalMs } from "@/shared/weapons";
import {
  KEY_ADS,
  KEY_BACK,
  KEY_CROUCH,
  KEY_FWD,
  KEY_JUMP,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_SPRINT,
  type WeaponId,
} from "@/shared/types";

import type { GameRoom, ServerPlayer } from "./room";

export const BOT_NAMES = [
  "VEX",
  "NOMAD",
  "HALLOW",
  "RIPTIDE",
  "ONYX",
  "SABLE",
  "KESTREL",
  "DUSTOFF",
  "MIRAGE",
  "CINDER",
];

/** Roaming targets spread across the arena. */
const WAYPOINTS: [number, number][] = [
  [0, 0],
  [0, 9],
  [0, -9],
  [9, 0],
  [-9, 0],
  [-20, -6],
  [20, 6],
  [-20, 8],
  [20, -8],
  [-12, -20],
  [12, 20],
  [14, -18],
  [-14, 18],
  [24, 20],
  [-24, -20],
  [-26, 4],
  [26, -4],
  [8, -24],
  [-8, 24],
];

/** Preferred fighting distance per weapon. */
const IDEAL_RANGE: Record<WeaponId, number> = {
  rifle: 18,
  smg: 9,
  shotgun: 5,
  sniper: 32,
};

function randOf<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function wrapAngle(a: number): number {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export interface BotSkill {
  /** radians of aim error at medium range */
  aimError: number;
  /** rad/s the bot can swing its aim */
  turnRate: number;
  /** ms before reacting to a newly visible enemy */
  reactionMs: number;
}

const SKILL: BotSkill = { aimError: 0.014, turnRate: 7.5, reactionMs: 170 };

export class BotBrain {
  readonly player: ServerPlayer;
  private seq = 1;
  private targetId: string | null = null;
  private visibleSince = 0;
  private lostSightAt = 0;
  private lastSeenPos: [number, number, number] | null = null;
  private waypoint: [number, number];
  private repathAt = 0;
  private strafe: 1 | -1 = 1;
  private strafeUntil = 0;
  private jumpUntil = 0;
  private burstShots = 0;
  private burstPauseUntil = 0;
  private stuckCheckAt = 0;
  private stuckFrom: [number, number] = [0, 0];

  constructor(player: ServerPlayer) {
    this.player = player;
    this.waypoint = randOf(WAYPOINTS);
    this.pickLoadout();
  }

  /** Bots rotate through the whole arsenal, like a human re-picking on death. */
  pickLoadout() {
    this.player.loadout = randOf(WEAPON_ORDER);
  }

  think(room: GameRoom, now: number, dtMs: number) {
    const p = this.player;
    p.ping = 8 + Math.floor(Math.random() * 6);

    if (!p.alive) {
      // AI always re-picks a loadout and redeploys as soon as it is allowed
      if (p.wantsDeploy === false) this.pickLoadout();
      p.wantsDeploy = true;
      this.targetId = null;
      this.burstShots = 0;
      return;
    }
    if (room.matchState !== "playing") return;

    const cfg = WEAPONS[p.weapon];
    const eye = p.phys.y + eyeHeight(p.phys);
    const target = this.acquireTarget(room, eye);

    let keys = 0;
    let aimYaw = p.yaw;
    let aimPitch = p.pitch;

    if (target) {
      const tEye = target.phys.y + eyeHeight(target.phys) - 0.12;
      const dx = target.phys.x - p.phys.x;
      const dz = target.phys.z - p.phys.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      aimYaw = Math.atan2(-dx, -dz);
      aimPitch = Math.atan2(tEye - eye, dist);

      // hold the weapon's ideal range, strafing constantly
      const ideal = IDEAL_RANGE[p.weapon];
      if (dist > ideal + 3) keys |= KEY_FWD;
      else if (dist < ideal - 3) keys |= KEY_BACK;
      if (now > this.strafeUntil) {
        this.strafe = Math.random() < 0.5 ? 1 : -1;
        this.strafeUntil = now + 420 + Math.random() * 700;
      }
      keys |= this.strafe === 1 ? KEY_RIGHT : KEY_LEFT;
      if (dist > 22 && cfg.spreadAds < 1) keys |= KEY_ADS;
      if (dist > ideal + 10) keys |= KEY_SPRINT;
      if (dist < 14 && Math.random() < 0.012) this.jumpUntil = now + 120;
      if (dist > 30 && Math.random() < 0.01) keys |= KEY_CROUCH;
    } else {
      // roam toward waypoints (or the last known enemy position)
      const goal = this.lastSeenPos && now - this.lostSightAt < 3500
        ? ([this.lastSeenPos[0], this.lastSeenPos[2]] as [number, number])
        : this.waypoint;
      const dx = goal[0] - p.phys.x;
      const dz = goal[1] - p.phys.z;
      const dist = Math.hypot(dx, dz);
      aimYaw = Math.atan2(-dx, -dz);
      aimPitch = aimPitch * 0.9;
      keys |= KEY_FWD | KEY_SPRINT;
      if (dist < 3 || now > this.repathAt) {
        this.waypoint = randOf(WAYPOINTS);
        this.repathAt = now + 6000 + Math.random() * 5000;
      }
    }

    // unstick: if we have barely moved while trying to, hop and repath
    if (now > this.stuckCheckAt) {
      const moved = Math.hypot(p.phys.x - this.stuckFrom[0], p.phys.z - this.stuckFrom[1]);
      if (moved < 0.7 && (keys & (KEY_FWD | KEY_BACK | KEY_LEFT | KEY_RIGHT)) !== 0) {
        this.jumpUntil = now + 140;
        this.waypoint = randOf(WAYPOINTS);
        this.strafe = (this.strafe * -1) as 1 | -1;
      }
      this.stuckFrom = [p.phys.x, p.phys.z];
      this.stuckCheckAt = now + 900;
    }
    if (now < this.jumpUntil) keys |= KEY_JUMP;

    // keep bots inside the arena
    const edge = MAP_HALF - 3;
    if (Math.abs(p.phys.x) > edge || Math.abs(p.phys.z) > edge) {
      aimYaw = Math.atan2(p.phys.x, p.phys.z);
      keys = KEY_FWD | KEY_SPRINT;
    }

    // smooth aim toward the target angle
    const dt = dtMs / 1000;
    const maxTurn = SKILL.turnRate * dt * (target ? 1 : 0.55);
    p.yaw += Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(aimYaw - p.yaw)));
    p.pitch += Math.max(-maxTurn, Math.min(maxTurn, wrapAngle(aimPitch - p.pitch)));
    p.pitch = Math.max(-1.3, Math.min(1.3, p.pitch));

    p.pending.push({
      seq: this.seq++,
      k: keys,
      yaw: p.yaw,
      pitch: p.pitch,
      dt: Math.max(8, Math.min(50, Math.round(dtMs))),
    });

    // reload when dry
    const ammo = p.ammo[p.weapon];
    if (ammo.mag === 0) {
      room.handleReload(p);
      return;
    }
    if (!target) return;

    // fire once the aim has actually settled onto the target
    if (now - this.visibleSince < SKILL.reactionMs) return;
    if (now < this.burstPauseUntil) return;
    const aimOff = Math.abs(wrapAngle(aimYaw - p.yaw)) + Math.abs(wrapAngle(aimPitch - p.pitch));
    if (aimOff > 0.05) return;
    if (now - p.lastShotAt < fireIntervalMs(p.weapon)) return;

    const tEye = target.phys.y + eyeHeight(target.phys) - 0.1;
    let vx = target.phys.x - p.phys.x;
    let vy = tEye - eye;
    let vz = target.phys.z - p.phys.z;
    const len = Math.hypot(vx, vy, vz) || 1;
    const err = SKILL.aimError * (1 + len / 60);
    vx = vx / len + (Math.random() - 0.5) * err;
    vy = vy / len + (Math.random() - 0.5) * err * 0.7;
    vz = vz / len + (Math.random() - 0.5) * err;
    room.handleShoot(p, [p.phys.x, eye, p.phys.z], [vx, vy, vz], p.weapon);

    // burst discipline on automatics
    this.burstShots++;
    const burstLen = cfg.automatic ? (p.weapon === "smg" ? 7 : 5) : 1;
    if (this.burstShots >= burstLen) {
      this.burstShots = 0;
      this.burstPauseUntil = now + (cfg.automatic ? 190 + Math.random() * 160 : 90);
    }
  }

  /** Nearest enemy with a clear line of sight; sticky for a short while. */
  private acquireTarget(room: GameRoom, eye: number): ServerPlayer | null {
    const p = this.player;
    const now = Date.now();
    let best: ServerPlayer | null = null;
    let bestDist = Infinity;
    for (const other of room.players.values()) {
      if (other.id === p.id || !other.alive) continue;
      if (room.settings.mode === "tdm" && other.team === p.team) continue;
      const tEye = other.phys.y + eyeHeight(other.phys) - 0.1;
      const dx = other.phys.x - p.phys.x;
      const dy = tEye - eye;
      const dz = other.phys.z - p.phys.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      if (len > WEAPONS[p.weapon].range) continue;
      const wall = raycastMap(p.phys.x, eye, p.phys.z, dx / len, dy / len, dz / len, len);
      if (wall < len - 0.4) continue;
      if (len < bestDist) {
        bestDist = len;
        best = other;
      }
    }
    if (best) {
      if (this.targetId !== best.id) {
        this.targetId = best.id;
        this.visibleSince = now;
        this.burstShots = 0;
      }
      this.lastSeenPos = [best.phys.x, best.phys.y, best.phys.z];
      return best;
    }
    if (this.targetId !== null) {
      this.targetId = null;
      this.lostSightAt = now;
    }
    return null;
  }
}
