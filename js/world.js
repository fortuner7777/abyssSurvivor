/* =========================================================================
 * Abyss Survivor v7.2 (Web Edition) - js/world.js
 * - Procedural Solid Obstacles (Rocks 2, Trees 2) & Destructible Props (Diamonds)
 * - Ancient Blessing Shrines (Central Solid Altar + 3-Second Capture Ring)
 * - 2x Difficulty Spawning Curve, 1-Hour Safe Scaling, Bat Swarms & Elites
 * - 5 / 10 / 15-Min Bosses (Kronos, Valkar, Apocalypse) + Phase 2 Enrage AI
 * - Pickups, 12-Step Rising Pitch XP Gems, Modal Queue
 * - 0.1% Precision Passives, Stat Preview, Banish/Lock/Reroll, 5th Slot Mythic,
 *   3 High-Risk Curses, 6 Sapphire Perks & 6 Boss Relics
 * ========================================================================= */
(function () {
  "use strict";

  const {
    MAX_BONUS_PROJECTILES,
    GameState, EnemyKind,
    Sin, Cos, Sqrt, Atan2, ClampInt, DistSq, Dist, MakeCellKey,
    Color, DestructibleProp, SolidObstacle, BlessingShrine,
    UpgradeCard, Enemy, HazardZone, Gem
  } = window.AbyssCore;

  const Game = window.Game;
  const SaveSystem = window.SaveSystem;
  const AudioEngine = window.AudioEngine;

  function RarityLabel(rarity) {
    if (rarity === 7) return "신화 · 1회 한정";
    if (rarity === 6) return "심연의 저주";
    if (rarity === 5) return "보물상자 특전";
    if (rarity === 4) return "보스 성유물";
    if (rarity === 3) return "전설 등급";
    if (rarity === 2) return "영웅 등급";
    if (rarity === 1) return "희귀 등급";
    return "일반 등급";
  }

  function RarityColor(rarity) {
    if (rarity === 7) return Color.FromArgb(255, 198, 238); // Mythic Rose-Platinum (5th Weapon Slot)
    if (rarity === 6) return Color.FromArgb(228, 76, 94);
    if (rarity === 5) return Color.FromArgb(118, 206, 244);
    if (rarity === 4) return Color.FromArgb(232, 128, 140);
    if (rarity === 3) return Color.FromArgb(238, 194, 86);
    if (rarity === 2) return Color.FromArgb(182, 126, 228);
    if (rarity === 1) return Color.FromArgb(106, 176, 230);
    return Color.FromArgb(158, 168, 184);
  }

  window.AbyssCore.RarityLabel = RarityLabel;
  window.AbyssCore.RarityColor = RarityColor;

  Object.assign(Game, {
    RarityLabel: RarityLabel,
    RarityColor: RarityColor,

    // ==================== WORLD PROPS, SOLID TERRAIN & BLESSING SHRINES ====================
    SyncWorldPropsAroundPlayer: function () {
      // 1. Indestructible Solid Gothic Rocks & Trees (520px spacious grid so player is never trapped)
      const oCell = 520;
      const opcx = Math.floor(this.px / oCell);
      const opcy = Math.floor(this.py / oCell);

      for (let cx = opcx - 3; cx <= opcx + 3; cx++) {
        for (let cy = opcy - 2; cy <= opcy + 2; cy++) {
          const key = MakeCellKey(cx, cy);
          if (this.spawnedObstacleCells[key]) continue;
          this.spawnedObstacleCells[key] = true;

          const h = (Math.imul(cx, 83492791) ^ Math.imul(cy, 297121507)) & 0x7FFFFFFF;
          if (h % 5 >= 2) continue; // ~40% of cells get a solid rock or gothic tree

          const ox = cx * oCell + 120 + (h % 280);
          const oy = cy * oCell + 120 + ((h >> 5) % 280);

          // Keep initial player start area (0, 0) completely open
          if (DistSq(0, 0, ox, oy) < 270 * 270) continue;

          const ob = new SolidObstacle();
          ob.CellKey = key;
          ob.Kind = (h >> 8) % 10; // 0..4: Rocks (5 shapes/sizes), 5..9: Trees (5 shapes/sizes)
          ob.X = ox;
          ob.Y = oy;
          const obRadii = [30, 30, 22, 38, 40, 23, 23, 18, 31, 26];
          ob.Radius = obRadii[ob.Kind];
          this.solidObstacles.push(ob);
        }
      }

      for (let i = this.solidObstacles.length - 1; i >= 0; i--) {
        if (DistSq(this.px, this.py, this.solidObstacles[i].X, this.solidObstacles[i].Y) > 2500 * 2500) {
          delete this.spawnedObstacleCells[this.solidObstacles[i].CellKey];
          this.solidObstacles.splice(i, 1);
        }
      }

      // 2. Destructible Props (Braziers, Urns, Cracked Pillars -> drop Crystals)
      const cell = 380;
      const pcx = Math.floor(this.px / cell);
      const pcy = Math.floor(this.py / cell);

      for (let cx = pcx - 3; cx <= pcx + 3; cx++) {
        for (let cy = pcy - 2; cy <= pcy + 2; cy++) {
          if (cx === 0 && cy === 0) continue;
          const key = MakeCellKey(cx, cy);
          if (this.spawnedPropCells[key] || this.brokenPropCells[key]) continue;

          const h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & 0x7FFFFFFF;
          this.spawnedPropCells[key] = true;
          if (h % 3 !== 0) continue;

          const dx = cx * cell + (h % 210) + 75;
          const dy = cy * cell + ((h >> 6) % 210) + 75;
          if (this.IsPointBlockedBySolid(dx, dy, 54)) continue;

          const dp = new DestructibleProp();
          dp.CellKey = key;
          dp.Kind = (h >> 4) % 3; // 0:Brazier, 1:Urn, 2:Pillar
          dp.X = dx;
          dp.Y = dy;
          dp.Radius = dp.Kind === 2 ? 22 : 18;
          dp.MaxHp = dp.Kind === 2 ? 80 : (dp.Kind === 0 ? 55 : 38);
          dp.Hp = dp.MaxHp;
          this.activeProps.push(dp);
        }
      }

      for (let i = this.activeProps.length - 1; i >= 0; i--) {
        if (DistSq(this.px, this.py, this.activeProps[i].X, this.activeProps[i].Y) > 2200 * 2200) {
          delete this.spawnedPropCells[this.activeProps[i].CellKey];
          this.activeProps.splice(i, 1);
        }
      }
    },

    UpdateProps: function (dt) {
      for (let i = this.activeProps.length - 1; i >= 0; i--) {
        if (this.activeProps[i].HitFlash > 0) {
          this.activeProps[i].HitFlash = Math.max(0, this.activeProps[i].HitFlash - dt);
        }
      }
    },

    UpdateShrines: function (dt) {
      for (let i = this.shrines.length - 1; i >= 0; i--) {
        const sh = this.shrines[i];
        sh.Pulse += dt * 4;
        if (sh.Activated) {
          this.shrines.splice(i, 1);
          continue;
        }

        if (Dist(this.px, this.py, sh.X, sh.Y) <= sh.Radius) {
          sh.ChargeProgress = Math.min(1, sh.ChargeProgress + dt / 3.0);
          if (sh.ChargeProgress >= 1) {
            sh.Activated = true;
            AudioEngine.PlayShrine();
            this.hp = this.maxHp;
            this.invulnTimer = Math.max(this.invulnTimer, 1.5);
            this.screenShake = 12;
            this.AddRingBurst(0, sh.X, sh.Y, 20, 320, 0, 0.35, Color.FromArgb(124, 232, 192));
            this.SpawnBurst(sh.X, sh.Y, Color.FromArgb(124, 232, 192), 24);
            this.SpawnDiamondDrop(sh.X - 24, sh.Y + 18);
            this.SpawnDiamondDrop(sh.X + 24, sh.Y + 18);
            this.pendingModals.push(1);
            this.AddFloatingText("★ 고대 성소 정화! 체력 100% + 수정 2개 + 보너스 카드! ★", sh.X, sh.Y - 64, Color.FromArgb(132, 238, 198), true);
            this.shrines.splice(i, 1);
          }
        } else if (sh.ChargeProgress > 0) {
          sh.ChargeProgress = Math.max(0, sh.ChargeProgress - dt * 0.12);
        }
      }
    },

    DamageProp: function (dp, dmg) {
      if (dp.Hp <= 0) return;
      dp.Hp -= dmg;
      dp.HitFlash = 0.11;

      if (dp.Hp <= 0) {
        this.brokenPropCells[dp.CellKey] = true;
        AudioEngine.PlayBreak();

        const debrisCol = dp.Kind === 1 ? Color.FromArgb(164, 118, 88)
                        : (dp.Kind === 0 ? Color.FromArgb(216, 148, 76) : Color.FromArgb(128, 134, 150));
        this.SpawnBurst(dp.X, dp.Y, debrisCol, 10);
        this.SpawnBurst(dp.X, dp.Y, Color.FromArgb(130, 212, 246), 5);
        this.AddBattleDecal(2, dp.X, dp.Y);

        this.SpawnDiamondDrop(dp.X, dp.Y);
        if (this.extraDiamondChance > 0 && Math.random() < this.extraDiamondChance) {
          this.SpawnDiamondDrop(dp.X + 14, dp.Y - 6);
        }

        const bonusRoll = Math.random();
        if (bonusRoll < 0.05) {
          const bomb = new Gem();
          bomb.Kind = 6;
          bomb.X = dp.X - 16;
          bomb.Y = dp.Y + 6;
          this.gems.push(bomb);
        } else if (bonusRoll < 0.18) {
          const pot = new Gem();
          pot.Kind = 1;
          pot.X = dp.X - 14;
          pot.Y = dp.Y + 6;
          pot.Value = 28;
          this.gems.push(pot);
        }

        const idx = this.activeProps.indexOf(dp);
        if (idx >= 0) this.activeProps.splice(idx, 1);
      }
    },

    SpawnDiamondDrop: function (x, y) {
      const dia = new Gem();
      dia.Kind = 4;
      dia.X = x;
      dia.Y = y;
      dia.Value = 1;
      this.gems.push(dia);
    },

    DamagePropsInRadius: function (cx, cy, rad, dmg) {
      for (let i = this.activeProps.length - 1; i >= 0; i--) {
        const dp = this.activeProps[i];
        const r = rad + dp.Radius;
        if (DistSq(cx, cy, dp.X, dp.Y) <= r * r) {
          this.DamageProp(dp, dmg);
        }
      }
    },

    // ==================== 2X DIFFICULTY SPAWNING & 1-HOUR SAFE SCALING ====================
    UpdateSpawning: function (dt) {
      const tMin = this.elapsedTime / 60.0;
      const effMin = Math.min(90.0, tMin);

      if (!this.boss5Spawned && this.elapsedTime >= 300) { this.boss5Spawned = true; this.SpawnBoss(EnemyKind.Boss5); }
      if (!this.boss10Spawned && this.elapsedTime >= 600) { this.boss10Spawned = true; this.SpawnBoss(EnemyKind.Boss10); }
      if (!this.boss15Spawned && this.elapsedTime >= 900) { this.boss15Spawned = true; this.SpawnBoss(EnemyKind.Boss15); }

      if (this.overtimeMode || this.elapsedTime >= 960) {
        this.overtimeBossTimer -= dt;
        if (this.overtimeBossTimer <= 0) {
          this.overtimeBossTimer = 135;
          const pick = (Math.random() * 3) | 0;
          if (pick === 0) this.SpawnBoss(EnemyKind.Boss5);
          else if (pick === 1) this.SpawnBoss(EnemyKind.Boss10);
          else this.SpawnBoss(EnemyKind.Boss15);
        }
      }

      this.perkChestTimer -= dt;
      if (this.perkChestTimer <= 0) {
        this.perkChestTimer = this.RandRange(36, 48);
        const cp = this.GetSpawnRingPos(this.RandRange(480, 760));
        const pChest = new Gem();
        pChest.Kind = 5;
        pChest.X = cp.X;
        pChest.Y = cp.Y;
        this.gems.push(pChest);
        this.AddFloatingText("★ 사파이어 특전 보물상자 출현! 대형 화살표를 따라가세요! ★", this.px, this.py - 54, Color.FromArgb(135, 215, 250), true);
      }

      this.shrineSpawnTimer -= dt;
      if (this.shrineSpawnTimer <= 0) {
        this.shrineSpawnTimer = this.RandRange(55, 72);
        if (this.shrines.length < 2) {
          const sp = this.GetSpawnRingPos(this.RandRange(520, 800));
          const sh = new BlessingShrine();
          sh.X = sp.X;
          sh.Y = sp.Y;
          sh.Radius = 236;
          this.shrines.push(sh);
          this.AddFloatingText("★ 고대 축복의 성소 출현! 영역을 3초 지켜 보상을 받으세요! ★", this.px, this.py - 74, Color.FromArgb(128, 232, 194), true);
        }
      }

      this.batSwarmTimer -= dt;
      if (this.batSwarmTimer <= 0) {
        this.batSwarmTimer = Math.max(13, 26 - effMin * 0.8);
        this.SpawnBatSwarm(effMin);
      }

      this.eliteTimer -= dt;
      if (this.eliteTimer <= 0) {
        this.eliteTimer = Math.max(28, 52 - effMin * 1.4);
        this.SpawnRegularEnemy(EnemyKind.Elite, effMin);
      }

      const maxMobs = Math.min(420, ((54 + effMin * 22) * this.enemyDensityMult) | 0);
      let spawnsPerSec = (4.2 + effMin * 1.65 + (this.overtimeMode ? Math.max(0, effMin - 15) * 1.1 : 0)) * this.enemyDensityMult;
      if (spawnsPerSec > 45) spawnsPerSec = 45;

      if (this.enemies.length < maxMobs) {
        this.spawnAcc += spawnsPerSec * dt;
        let batchCap = 0;
        while (this.spawnAcc >= 1 && this.enemies.length < maxMobs && batchCap < 12) {
          this.spawnAcc -= 1;
          batchCap++;
          this.SpawnRegularEnemy(this.RollEnemyKind(effMin), effMin);
        }
      }
    },

    RollEnemyKind: function (tMin) {
      const r = Math.random();
      if (tMin >= 3.5 && r < 0.06) return EnemyKind.Reaper;
      if (tMin >= 2.4 && r < 0.13) return EnemyKind.Golem;
      if (tMin >= 3.0 && r < 0.22) return EnemyKind.Bomber;
      if (tMin >= 2.0 && r < 0.32) return EnemyKind.Gargoyle;
      if (tMin >= 1.6 && r < 0.44) return EnemyKind.Mage;
      if (tMin >= 1.0 && r < 0.56) return EnemyKind.Wraith;
      if (tMin >= 0.7 && r < 0.68) return EnemyKind.Skeleton;
      if (tMin >= 0.3 && r < 0.78) return EnemyKind.Spider;
      if (r < 0.88) return EnemyKind.Bat;
      return EnemyKind.Ghoul;
    },

    GetSpawnRingPos: function (dist) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const ang = this.RandRange(0, 6.283185);
        const rx = this.px + Cos(ang) * dist;
        const ry = this.py + Sin(ang) * dist;
        if (!this.IsPointBlockedBySolid(rx, ry, 42)) {
          return { X: rx, Y: ry };
        }
      }
      const fallback = this.RandRange(0, 6.283185);
      return { X: this.px + Cos(fallback) * dist, Y: this.py + Sin(fallback) * dist };
    },

    CalcEnemyHpScale: function (tMin) {
      const m = Math.min(65, tMin);
      let baseScale = 2.0 * (1 + m * 0.62 + m * m * 0.12);
      if (tMin > 15) baseScale *= (1 + Math.min(50, tMin - 15) * 0.22);
      return Math.min(12000, baseScale);
    },

    SpawnBatSwarm: function (tMin) {
      const center = this.GetSpawnRingPos(940);
      const count = Math.min(38, ((16 + tMin * 1.6) * this.enemyDensityMult) | 0);
      const scaleHp = this.CalcEnemyHpScale(tMin) * 0.85;
      const dmgScale = 1.9 * (1 + Math.min(60, tMin) * 0.26) * this.curseEnemyDmgMult;

      for (let i = 0; i < count; i++) {
        const e = new Enemy();
        e.Kind = EnemyKind.Bat;
        e.Name = "공허 박쥐";
        e.X = center.X + this.RandRange(-110, 110);
        e.Y = center.Y + this.RandRange(-110, 110);
        e.Radius = 12;
        e.MaxHp = 14 * scaleHp;
        e.Hp = e.MaxHp;
        e.Speed = (168 + Math.min(105, tMin * 5.0)) * this.curseEnemySpeedMult;
        e.Damage = 8 * dmgScale;
        e.ExpValue = 4.5 + Math.min(60, tMin) * 0.7;
        e.AnimOffset = this.RandRange(0, 5);
        e.BodyColor = Color.FromArgb(104, 68, 132);
        e.RimColor = Color.FromArgb(164, 124, 196);
        this.enemies.push(e);
      }
    },

    SpawnRegularEnemy: function (kind, tMin) {
      const pos = this.GetSpawnRingPos(this.RandRange(920, 1060));
      const hpScale = this.CalcEnemyHpScale(tMin);
      const spdBonus = Math.min(105, tMin * 4.4);
      const dmgScale = 1.9 * (1 + Math.min(60, tMin) * 0.26) * this.curseEnemyDmgMult;

      const e = new Enemy();
      e.Kind = kind;
      e.X = pos.X;
      e.Y = pos.Y;
      e.AnimOffset = this.RandRange(0, 5);

      if (kind === EnemyKind.Ghoul) {
        e.Name = "그림자 구울"; e.Radius = 15; e.MaxHp = 26 * hpScale;
        e.Speed = (122 + spdBonus) * this.curseEnemySpeedMult; e.Damage = 10 * dmgScale;
        e.ExpValue = 6.5 + Math.min(60, tMin) * 1.0;
        e.BodyColor = Color.FromArgb(88, 124, 92); e.RimColor = Color.FromArgb(136, 172, 138);
      } else if (kind === EnemyKind.Bat) {
        e.Name = "공허 박쥐"; e.Radius = 12; e.MaxHp = 16 * hpScale;
        e.Speed = (170 + spdBonus) * this.curseEnemySpeedMult; e.Damage = 8 * dmgScale;
        e.ExpValue = 5.5 + Math.min(60, tMin) * 0.8;
        e.BodyColor = Color.FromArgb(104, 68, 132); e.RimColor = Color.FromArgb(164, 124, 196);
      } else if (kind === EnemyKind.Skeleton) {
        e.Name = "강철 해골병"; e.Radius = 17; e.MaxHp = 62 * hpScale;
        e.Speed = (98 + spdBonus * 0.78) * this.curseEnemySpeedMult; e.Damage = 15 * dmgScale;
        e.ExpValue = 12 + Math.min(60, tMin) * 1.5;
        e.BodyColor = Color.FromArgb(132, 138, 152); e.RimColor = Color.FromArgb(196, 192, 178);
      } else if (kind === EnemyKind.Mage) {
        e.Name = "심연 마도사"; e.Radius = 16; e.MaxHp = 44 * hpScale;
        e.Speed = (92 + spdBonus * 0.65) * this.curseEnemySpeedMult; e.Damage = 13 * dmgScale;
        e.ExpValue = 14 + Math.min(60, tMin) * 1.6; e.AttackTimer = this.RandRange(0.9, 2.0);
        e.BodyColor = Color.FromArgb(142, 54, 78); e.RimColor = Color.FromArgb(204, 122, 168);
      } else if (kind === EnemyKind.Bomber) {
        e.Name = "균열 자폭충"; e.Radius = 14; e.MaxHp = 32 * hpScale;
        e.Speed = (186 + spdBonus) * this.curseEnemySpeedMult; e.Damage = 24 * dmgScale;
        e.ExpValue = 13 + Math.min(60, tMin) * 1.4;
        e.BodyColor = Color.FromArgb(192, 106, 52); e.RimColor = Color.FromArgb(232, 182, 96);
      } else if (kind === EnemyKind.Spider) {
        e.Name = "심연 거미"; e.Radius = 13; e.MaxHp = 22 * hpScale;
        e.Speed = (178 + spdBonus) * this.curseEnemySpeedMult; e.Damage = 11 * dmgScale;
        e.ExpValue = 7.5 + Math.min(60, tMin) * 1.0;
        e.BodyColor = Color.FromArgb(72, 50, 88); e.RimColor = Color.FromArgb(214, 78, 92);
      } else if (kind === EnemyKind.Wraith) {
        e.Name = "망령 기사"; e.Radius = 16; e.MaxHp = 48 * hpScale;
        e.Speed = (132 + spdBonus * 0.85) * this.curseEnemySpeedMult; e.Damage = 14 * dmgScale;
        e.ExpValue = 13 + Math.min(60, tMin) * 1.4;
        e.BodyColor = Color.FromArgb(66, 98, 146); e.RimColor = Color.FromArgb(142, 232, 250);
      } else if (kind === EnemyKind.Gargoyle) {
        e.Name = "흑요석 가고일"; e.Radius = 18; e.MaxHp = 88 * hpScale;
        e.Speed = (114 + spdBonus * 0.80) * this.curseEnemySpeedMult; e.Damage = 18 * dmgScale;
        e.ExpValue = 18 + Math.min(60, tMin) * 1.8;
        e.BodyColor = Color.FromArgb(92, 98, 114); e.RimColor = Color.FromArgb(242, 178, 78);
      } else if (kind === EnemyKind.Golem) {
        e.Name = "심연 강철 골렘"; e.Radius = 32; e.MaxHp = 230 * hpScale;
        e.Speed = (78 + spdBonus * 0.55) * this.curseEnemySpeedMult; e.Damage = 26 * dmgScale;
        e.ExpValue = 42 + Math.min(60, tMin) * 3.8;
        e.BodyColor = Color.FromArgb(92, 98, 116); e.RimColor = Color.FromArgb(255, 146, 56);
      } else if (kind === EnemyKind.Reaper) {
        e.Name = "어비스 처형자"; e.Radius = 30; e.MaxHp = 210 * hpScale;
        e.Speed = (104 + spdBonus * 0.68) * this.curseEnemySpeedMult; e.Damage = 28 * dmgScale;
        e.ExpValue = 48 + Math.min(60, tMin) * 4.2; e.AttackTimer = this.RandRange(1.6, 2.6);
        e.BodyColor = Color.FromArgb(68, 34, 46); e.RimColor = Color.FromArgb(236, 72, 86);
      } else if (kind === EnemyKind.Elite) {
        e.Name = "정예 암흑기사"; e.IsElite = true; e.Radius = 32; e.MaxHp = 400 * hpScale;
        e.Speed = (118 + spdBonus * 0.72) * this.curseEnemySpeedMult; e.Damage = 20 * dmgScale;
        e.ExpValue = 85 + Math.min(60, tMin) * 12; e.AttackTimer = 1.9;
        e.BodyColor = Color.FromArgb(176, 142, 68); e.RimColor = Color.FromArgb(224, 192, 108);
        this.AddFloatingText("정예 암흑기사 출현!", this.px, this.py - 58, Color.FromArgb(228, 196, 108), true);
      }

      e.Hp = e.MaxHp;
      this.enemies.push(e);
    },

    SpawnBoss: function (bossKind) {
      const pos = this.GetSpawnRingPos(720);
      const tMin = this.elapsedTime / 60.0;
      const otMult = (this.overtimeMode || tMin > 16) ? (1 + Math.min(60, Math.max(0, tMin - 15)) * 0.45) : 1.0;

      const b = new Enemy();
      b.Kind = bossKind;
      b.IsBoss = true;
      b.X = pos.X;
      b.Y = pos.Y;

      if (bossKind === EnemyKind.Boss5) {
        b.Name = "심연의 집행자 크로노스 (5분 보스)";
        b.Radius = 42; b.MaxHp = 13000 * otMult; b.Speed = 138; b.Damage = 48 * otMult * this.curseEnemyDmgMult;
        b.ExpValue = 450; b.PatternTimer = 2.0; b.SubTimer = 1.4;
        b.BodyColor = Color.FromArgb(148, 48, 58); b.RimColor = Color.FromArgb(214, 110, 118);
        this.bossWarningText = "WARNING! 5분 보스 [심연의 집행자 크로노스] 출현!";
      } else if (bossKind === EnemyKind.Boss10) {
        b.Name = "혈월의 군주 발카르 (10분 보스)";
        b.Radius = 46; b.MaxHp = 44000 * otMult; b.Speed = 144; b.Damage = 62 * otMult * this.curseEnemyDmgMult;
        b.ExpValue = 950; b.PatternTimer = 1.8; b.SubTimer = 2.8;
        b.BodyColor = Color.FromArgb(116, 44, 128); b.RimColor = Color.FromArgb(196, 118, 208);
        this.bossWarningText = "WARNING! 10분 보스 [혈월의 군주 발카르] 출현!";
      } else {
        b.Name = "종말의 거신 아포칼립스 (15분 최종 보스)";
        b.Radius = 54; b.MaxHp = 115000 * otMult; b.Speed = 150; b.Damage = 80 * otMult * this.curseEnemyDmgMult;
        b.ExpValue = 2500; b.PatternTimer = 1.6; b.SubTimer = 2.0;
        b.BodyColor = Color.FromArgb(182, 86, 46); b.RimColor = Color.FromArgb(232, 186, 98);
        this.bossWarningText = this.overtimeMode
          ? "WARNING! 초월 보스 [종말의 거신 아포칼립스] 강림!"
          : "FINAL WARNING! 15분 최종 보스 [종말의 거신 아포칼립스] 강림!";
      }

      b.Hp = b.MaxHp;
      this.enemies.push(b);
      this.bossWarningTimer = 4.2;
      this.screenShake = 15;
      AudioEngine.PlayBossWarn();
      AudioEngine.SetBossMusic(true);
    },

    // ==================== ENEMY & 2-PHASE BOSS AI ====================
    UpdateEnemies: function (dt) {
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.Dead) continue;

        if (e.HitFlash > 0) e.HitFlash = Math.max(0, e.HitFlash - dt);
        if (e.SlowTimer > 0) e.SlowTimer = Math.max(0, e.SlowTimer - dt);

        let distToPlayer = Dist(this.px, this.py, e.X, e.Y);
        if (!e.IsBoss && !e.IsElite && distToPlayer > 1750) {
          const np = this.GetSpawnRingPos(960);
          e.X = np.X; e.Y = np.Y;
          distToPlayer = 960;
        }

        const dx = this.px - e.X;
        const dy = this.py - e.Y;
        if (Math.abs(dx) > 4) e.FacingRight = dx >= 0;

        const d = Math.max(0.001, distToPlayer);
        const nx = dx / d;
        const ny = dy / d;
        const spd = e.Speed * (e.SlowTimer > 0 ? 0.54 : 1.0);

        if (e.IsBoss) {
          this.UpdateBossAI(e, dt, nx, ny, d, spd);
        } else if (e.Kind === EnemyKind.Mage) {
          if (d > 380) { e.X += nx * spd * dt; e.Y += ny * spd * dt; }
          else if (d < 220) { e.X -= nx * spd * 0.6 * dt; e.Y -= ny * spd * 0.6 * dt; }
          e.AttackTimer -= dt;
          if (e.AttackTimer <= 0 && d < 700) {
            e.AttackTimer = 1.95;
            this.FireEnemyBullet(e.X, e.Y, nx * 310, ny * 310, 8.0, e.Damage, 3.4, Color.FromArgb(255, 62, 74));
          }
        } else if (e.Kind === EnemyKind.Bomber) {
          if (e.TelegraphTimer > 0) {
            e.TelegraphTimer -= dt;
            if (e.TelegraphTimer <= 0) {
              this.SpawnBurst(e.X, e.Y, Color.FromArgb(218, 120, 58), 14);
              this.AddRingBurst(0, e.X, e.Y, 12, 98, 0, 0.22, Color.FromArgb(218, 120, 58));
              this.AddBattleDecal(2, e.X, e.Y);
              if (DistSq(e.X, e.Y, this.px, this.py) <= 98 * 98) {
                this.DamagePlayer(e.Damage * 1.4);
              }
              e.Dead = true;
              continue;
            }
          } else {
            e.X += nx * spd * dt; e.Y += ny * spd * dt;
            if (d < 58) e.TelegraphTimer = 0.48;
          }
        } else if (e.Kind === EnemyKind.Wraith) {
          const sway = Sin(this.elapsedTime * 3.8 + e.AnimOffset) * 0.45;
          e.X += (nx - ny * sway) * spd * dt;
          e.Y += (ny + nx * sway) * spd * dt;
        } else {
          e.X += nx * spd * dt; e.Y += ny * spd * dt;
          if (e.Kind === EnemyKind.Reaper) {
            e.AttackTimer -= dt;
            if (e.AttackTimer <= 0 && d < 620) {
              e.AttackTimer = 2.6;
              const baseA = Atan2(ny, nx);
              for (let k = -1; k <= 1; k++) {
                const a = baseA + k * 0.24;
                this.FireEnemyBullet(e.X, e.Y, Cos(a) * 290, Sin(a) * 290, 8.5, e.Damage * 0.78, 3.0, Color.FromArgb(255, 68, 72));
              }
            }
          } else if (e.IsElite) {
            e.AttackTimer -= dt;
            if (e.AttackTimer <= 0 && d < 660) {
              e.AttackTimer = 2.2;
              const baseA = Atan2(ny, nx);
              for (let k = -2; k <= 2; k++) {
                const a = baseA + k * 0.20;
                this.FireEnemyBullet(e.X, e.Y, Cos(a) * 315, Sin(a) * 315, 8, e.Damage * 0.85, 3.2, Color.FromArgb(255, 162, 54));
              }
            }
          }
        }

        // Neighbor separation
        if (!e.IsBoss && i > 0) {
          const prev = this.enemies[i - 1];
          if (!prev.Dead && !prev.IsBoss) {
            const sx = e.X - prev.X;
            const sy = e.Y - prev.Y;
            const minSep = (e.Radius + prev.Radius) * 0.85;
            const sd2 = sx * sx + sy * sy;
            if (sd2 > 0.01 && sd2 < minSep * minSep) {
              const sd = Sqrt(sd2);
              const push = (minSep - sd) * 0.35;
              e.X += (sx / sd) * push; e.Y += (sy / sd) * push;
              prev.X -= (sx / sd) * push; prev.Y -= (sy / sd) * push;
            }
          }
        }

        // Solid terrain & shrine altar collision + smooth tangent slide
        const preX = e.X;
        const preY = e.Y;
        const res1 = this.ResolveSolidCollisions(e.X, e.Y, e.Radius, true);
        e.X = res1.x;
        e.Y = res1.y;
        if (Math.abs(e.X - preX) > 0.05 || Math.abs(e.Y - preY) > 0.05) {
          const pushX = e.X - preX;
          const pushY = e.Y - preY;
          const plen = Sqrt(pushX * pushX + pushY * pushY);
          if (plen > 0.001) {
            const tx = -pushY / plen;
            const ty = pushX / plen;
            const side = (tx * nx + ty * ny) >= 0 ? 1 : -1;
            e.X += tx * side * spd * 0.48 * dt;
            e.Y += ty * side * spd * 0.48 * dt;
            const res2 = this.ResolveSolidCollisions(e.X, e.Y, e.Radius, true);
            e.X = res2.x;
            e.Y = res2.y;
          }
        }

        const contactR = e.Radius + this.playerRadius * 0.82;
        if (DistSq(e.X, e.Y, this.px, this.py) <= contactR * contactR) {
          this.DamagePlayer(e.Damage);
        }
      }
    },

    UpdateBossAI: function (b, dt, nx, ny, dist, spd) {
      const enraged = b.Hp < b.MaxHp * 0.5;
      if (enraged && !b.Phase2Announced) {
        b.Phase2Announced = true;
        this.screenShake = 14;
        AudioEngine.PlayBossWarn();
        this.bossWarningText = "★ PHASE 2 광폭화! [" + b.Name + "]의 공격이 격화됩니다! ★";
        this.bossWarningTimer = 3.5;
        this.AddRingBurst(0, b.X, b.Y, 30, 280, 0, 0.36, Color.FromArgb(238, 72, 86));
      }

      const rageMult = enraged ? 1.40 : 1.12;

      if (b.Kind === EnemyKind.Boss5) {
        if (b.TelegraphTimer > 0) {
          b.TelegraphTimer -= dt;
          if (b.TelegraphTimer <= 0) { b.Charging = true; b.SubTimer = 0.60; }
        } else if (b.Charging) {
          b.X += b.ChargeDirX * 640 * dt;
          b.Y += b.ChargeDirY * 640 * dt;
          b.SubTimer -= dt;
          if (b.SubTimer <= 0) {
            b.Charging = false;
            const bullets = enraged ? 20 : 14;
            for (let k = 0; k < bullets; k++) {
              const a = (6.283185 * k) / bullets;
              this.FireEnemyBullet(b.X, b.Y, Cos(a) * 320, Sin(a) * 320, 8.5, b.Damage * 0.85, 3.8, Color.FromArgb(218, 102, 114));
            }
            this.AddRingBurst(0, b.X, b.Y, 18, 130, 0, 0.24, Color.FromArgb(218, 102, 114));
            this.screenShake = 9;
          }
        } else {
          b.X += nx * spd * rageMult * dt;
          b.Y += ny * spd * rageMult * dt;
          b.PatternTimer -= dt * rageMult;
          if (b.PatternTimer <= 0) {
            b.PatternTimer = 2.8;
            b.ChargeDirX = nx; b.ChargeDirY = ny;
            b.TelegraphTimer = 0.65;
          }
        }
      } else if (b.Kind === EnemyKind.Boss10) {
        b.X += nx * spd * 0.88 * rageMult * dt;
        b.Y += ny * spd * 0.88 * rageMult * dt;
        b.PatternTimer -= dt * rageMult;
        if (b.PatternTimer <= 0) {
          b.PatternTimer = 0.19;
          b.PatternPhase = (b.PatternPhase + 1) % 24;
          if (b.PatternPhase < 15) {
            b.SpiralAngle += 0.42;
            const arms = enraged ? 5 : 4;
            for (let k = 0; k < arms; k++) {
              const a = b.SpiralAngle + (6.283185 * k) / arms;
              this.FireEnemyBullet(b.X, b.Y, Cos(a) * 300, Sin(a) * 300, 8.5, b.Damage * 0.82, 4.0, Color.FromArgb(255, 72, 92));
            }
          }
        }
        b.SubTimer -= dt;
        if (b.SubTimer <= 0) {
          b.SubTimer = enraged ? 2.6 : 3.6;
          const cnt = enraged ? 2 : 1;
          for (let z = 0; z < cnt; z++) {
            const hz = new HazardZone();
            hz.Hostile = true; hz.Detonated = false;
            hz.X = this.px + this.RandRange(-90, 90);
            hz.Y = this.py + this.RandRange(-90, 90);
            hz.Radius = 110;
            hz.Timer = 0.95 + z * 0.18; hz.MaxTimer = hz.Timer;
            hz.Damage = b.Damage * 1.15;
            hz.ZoneColor = Color.FromArgb(238, 68, 86);
            this.hazards.push(hz);
          }
        }
      } else {
        if (b.TelegraphTimer > 0) {
          b.TelegraphTimer -= dt;
          if (b.TelegraphTimer <= 0) { b.Charging = true; b.SubTimer = 0.62; }
        } else if (b.Charging) {
          b.X += b.ChargeDirX * 700 * dt;
          b.Y += b.ChargeDirY * 700 * dt;
          b.SubTimer -= dt;
          if (b.SubTimer <= 0) {
            b.Charging = false;
            const ring = enraged ? 24 : 18;
            for (let k = 0; k < ring; k++) {
              const a = (6.283185 * k) / ring;
              this.FireEnemyBullet(b.X, b.Y, Cos(a) * 340, Sin(a) * 340, 9.5, b.Damage * 0.9, 4.2, Color.FromArgb(226, 152, 74));
            }
            this.AddRingBurst(0, b.X, b.Y, 22, 165, 0, 0.26, Color.FromArgb(226, 152, 74));
            this.screenShake = 12;
          }
        } else {
          b.X += nx * spd * rageMult * dt;
          b.Y += ny * spd * rageMult * dt;
          b.PatternTimer -= dt * rageMult;
          if (b.PatternTimer <= 0) {
            b.PatternTimer = 2.15;
            b.PatternPhase++;
            if (b.PatternPhase % 2 === 0) {
              const zones = enraged ? 6 : 4;
              for (let z = 0; z < zones; z++) {
                const hz = new HazardZone();
                hz.Hostile = true; hz.Detonated = false;
                hz.X = this.px + (z === 0 ? 0 : this.RandRange(-260, 260));
                hz.Y = this.py + (z === 0 ? 0 : this.RandRange(-260, 260));
                hz.Radius = 100;
                hz.Timer = 0.92 + z * 0.12; hz.MaxTimer = hz.Timer;
                hz.Damage = b.Damage * 1.1;
                hz.ZoneColor = Color.FromArgb(214, 102, 58);
                this.hazards.push(hz);
              }
            } else {
              b.ChargeDirX = nx; b.ChargeDirY = ny;
              b.TelegraphTimer = 0.62;
            }
          }
        }
      }
    },

    // ==================== PICKUPS, LEVEL-UP & ADVANCED CARD SYSTEM ====================
    UpdateGems: function (dt) {
      if (this.gems.length > 400) {
        for (let i = 0; i < this.gems.length - 1; i++) {
          if (this.gems[i].Kind === 0 && DistSq(this.px, this.py, this.gems[i].X, this.gems[i].Y) > 850 * 850) {
            this.gems[this.gems.length - 1].Value += this.gems[i].Value;
            this.gems.splice(i, 1);
            break;
          }
        }
      }

      for (let i = this.gems.length - 1; i >= 0; i--) {
        const g = this.gems[i];
        g.Pulse += dt * 4;
        const d = Dist(this.px, this.py, g.X, g.Y);

        const isChest = (g.Kind === 3 || g.Kind === 5);
        const attractR = isChest ? 75 : this.pickupRadius;
        if (d <= attractR) g.Magnetized = true;

        if (g.Magnetized && !isChest) {
          const spd = 700;
          if (d > 1) {
            g.X += ((this.px - g.X) / d) * spd * dt;
            g.Y += ((this.py - g.Y) / d) * spd * dt;
          }
        }

        const collectR = isChest ? 36 : 24;
        if (d <= collectR) {
          this.gems.splice(i, 1);
          if (g.Kind === 0) {
            AudioEngine.PlayXpGemPickup();
            this.GainExp(g.Value * this.expMult);
          } else if (g.Kind === 1) {
            this.hp = Math.min(this.maxHp, this.hp + g.Value);
            this.AddFloatingText("+" + (g.Value | 0) + " HP", this.px, this.py - 28, Color.FromArgb(132, 214, 152), true);
          } else if (g.Kind === 2) {
            for (let k = 0; k < this.gems.length; k++) {
              if (this.gems[k].Kind === 0 || this.gems[k].Kind === 4) this.gems[k].Magnetized = true;
            }
            this.AddFloatingText("전체 마력석 & 수정 흡수!", this.px, this.py - 32, Color.FromArgb(142, 208, 238), true);
          } else if (g.Kind === 4) {
            this.runDiamonds++;
            SaveSystem.AddDiamonds(1);
            AudioEngine.PlayDiamond();
            this.AddFloatingText("◆ 수정 +1 (보유: " + SaveSystem.Diamonds + ")", this.px, this.py - 34, Color.FromArgb(138, 222, 255), true);
          } else if (g.Kind === 6) {
            this.TriggerSoulNovaBomb();
          } else if (g.Kind === 3) {
            this.hp = this.maxHp;
            this.pendingModals.push(2);
          } else if (g.Kind === 5) {
            this.pendingModals.push(3);
          }
        }
      }
    },

    GainExp: function (amount) {
      this.exp += amount;
      while (this.exp >= this.expToNext) {
        this.exp -= this.expToNext;
        this.level++;
        this.expToNext = 24 + this.level * 15 + (this.level * this.level) * 1.35;
        this.pendingModals.push(1);
      }
    },

    OpenNextQueuedModal: function () {
      if (this.pendingModals.length === 0) {
        this.state = GameState.Playing;
        return;
      }
      const nextType = this.pendingModals.shift();
      this.hoveredCardIndex = -1;
      this.cardOpenAnim = 0;

      if (nextType === 1) {
        this.state = GameState.LevelUp;
        this.RollUpgradeCards();
        let hasLeg = false, hasCurse = false;
        for (let i = 0; i < this.currentCards.length; i++) {
          if (this.currentCards[i].Rarity === 3 || this.currentCards[i].Rarity === 7) hasLeg = true;
          if (this.currentCards[i].IsCurse) hasCurse = true;
        }
        if (hasLeg) AudioEngine.PlayLegendaryOpen();
        else if (hasCurse) AudioEngine.PlayCurseOpen();
        else AudioEngine.PlayLevelUp();
      } else if (nextType === 2) {
        AudioEngine.PlayJackpot();
        this.state = GameState.RelicSelect;
        this.RollRelicCards();
      } else if (nextType === 3) {
        AudioEngine.PlayJackpot();
        this.state = GameState.PerkSelect;
        this.RollPerkCards();
      }
    },

    DoReroll: function () {
      if (this.rerolls <= 0) return;
      this.rerolls--;
      this.cardOpenAnim = 0;
      AudioEngine.PlayClick();
      if (this.state === GameState.PerkSelect) this.RollPerkCards();
      else this.RollUpgradeCards();
    },

    DoBanishCard: function (idx) {
      if (this.banishes <= 0 || idx < 0 || idx >= this.currentCards.length) return;
      const c = this.currentCards[idx];
      this.banishes--;
      if (c.PoolKey) this.banishedKeys[c.PoolKey] = true;
      if (c.Locked) {
        const li = this.lockedCards.indexOf(c);
        if (li >= 0) this.lockedCards.splice(li, 1);
      }
      AudioEngine.PlayClick();

      const used = [];
      for (let i = 0; i < this.currentCards.length; i++) {
        if (i !== idx && this.currentCards[i].PoolKey) used.push(this.currentCards[i].PoolKey);
      }
      const replacement = this.RollSingleUpgradeCard(used, false);
      if (replacement) this.currentCards[idx] = replacement;
      else this.currentCards.splice(idx, 1);
    },

    DoToggleLockCard: function (idx) {
      if (idx < 0 || idx >= this.currentCards.length) return;
      const c = this.currentCards[idx];
      if (c.Locked) {
        c.Locked = false;
        const li = this.lockedCards.indexOf(c);
        if (li >= 0) this.lockedCards.splice(li, 1);
        this.locks++;
        AudioEngine.PlayClick();
      } else if (this.locks > 0) {
        this.locks--;
        c.Locked = true;
        if (this.lockedCards.indexOf(c) < 0) this.lockedCards.push(c);
        AudioEngine.PlayClick();
      }
    },

    RollRarity: function () {
      const r = Math.random();
      const luck = Math.min(0.28, this.level * 0.004 + (this.luckBonus || 0));
      if (r < 0.055 + luck * 0.42) return 3;
      if (r < 0.21 + luck * 0.80) return 2;
      if (r < 0.50 + luck) return 1;
      return 0;
    },

    BuildExtraWeaponSlotCard: function () {
      const c = new UpgradeCard();
      c.IsExtraSlot = true;
      c.PoolKey = "SLOT5";
      c.Rarity = 7;
      c.Accent = RarityColor(7);
      c.Title = "금단의 무기고 해방";
      c.Subtitle = "초희귀 1회 한정 등장";
      c.StatBadge = "무기 슬롯 4칸 ▶ 5칸 영구 확장";
      c.PreviewText = "장착 가능 무기: " + this.maxWeaponSlots + "개 ▶ 5개";
      c.SynergyHint = "★ 이번 판 단 1회만 등장하는 초희귀 특전! ★";
      c.Description = "극악의 확률로 열리는 고대 무기고의 봉인을 풀어 5번째 무기 슬롯을 해방합니다!";
      return c;
    },

    RollUpgradeCards: function () {
      this.currentCards = [];
      const usedKeys = [];
      const wantCount = this.cardChoiceCount;

      for (let i = this.lockedCards.length - 1; i >= 0; i--) {
        const lc = this.lockedCards[i];
        if (this.currentCards.length >= wantCount) break;
        if (!lc.IsWeapon && !lc.IsCurse && !lc.IsExtraSlot) this.RefreshPassivePreview(lc);
        this.currentCards.push(lc);
        if (lc.PoolKey) usedKeys.push(lc.PoolKey);
      }

      if (!this.extraWeaponSlotOffered && !this.extraWeaponSlotGranted && this.CountOwnedWeapons() >= 3 &&
          this.currentCards.length < wantCount && usedKeys.indexOf("SLOT5") < 0 && Math.random() < 0.015) {
        this.extraWeaponSlotOffered = true;
        const slotCard = this.BuildExtraWeaponSlotCard();
        this.currentCards.push(slotCard);
        usedKeys.push("SLOT5");
      }

      let cursePlaced = false;
      let safety = 0;
      while (this.currentCards.length < wantCount && safety < 110) {
        safety++;
        const allowCurse = !cursePlaced && this.level >= 4 && this.currentCards.length === wantCount - 1 && Math.random() < 0.18;
        const card = this.RollSingleUpgradeCard(usedKeys, allowCurse);
        if (card) {
          if (card.IsCurse) cursePlaced = true;
          this.currentCards.push(card);
          if (card.PoolKey) usedKeys.push(card.PoolKey);
        }
      }
    },

    RollSingleUpgradeCard: function (usedKeys, allowCurse) {
      if (allowCurse) {
        const cid = (Math.random() * 3) | 0;
        const ck = "C" + cid;
        if (!this.banishedKeys[ck] && usedKeys.indexOf(ck) < 0) {
          return this.BuildCurseCard(cid);
        }
      }

      const slotsFull = this.CountOwnedWeapons() >= this.maxWeaponSlots;
      const tryWeapon = Math.random() < 0.42;
      if (tryWeapon) {
        const availW = [];
        for (let i = 0; i < this.weapons.length; i++) {
          const wk = "W" + i;
          if (this.weapons[i].Level >= 8) continue;
          if (slotsFull && this.weapons[i].Level === 0) continue;
          if (this.banishedKeys[wk] || usedKeys.indexOf(wk) >= 0) continue;
          availW.push(i);
        }
        if (availW.length > 0) {
          const wid = availW[(Math.random() * availW.length) | 0];
          return this.BuildWeaponCard(wid);
        }
      }

      for (let tries = 0; tries < 36; tries++) {
        const pid = (Math.random() * 19) | 0;
        if (pid === 2 && (this.bonusProjectiles >= MAX_BONUS_PROJECTILES || Math.random() < 0.55)) continue;

        const pk = "P" + pid;
        if (this.banishedKeys[pk]) continue;
        if (tries < 22 && usedKeys.indexOf(pk) >= 0) continue;

        let rarity = this.RollRarity();
        if (pid === 2 && rarity < 2) rarity = 2;
        return this.BuildPassiveCard(pid, rarity);
      }
      return this.BuildPassiveCard(0, this.RollRarity());
    },

    BuildWeaponCard: function (wid) {
      const ws = this.weapons[wid];
      const nextLv = ws.Level + 1;
      const c = new UpgradeCard();
      c.IsWeapon = true;
      c.TargetId = wid;
      c.PoolKey = "W" + wid;
      c.Rarity = nextLv === 8 ? 3 : (ws.Level === 0 ? 2 : 1);
      c.Accent = RarityColor(c.Rarity);

      const hasSyn = this.passiveRanks[ws.SynergyPassiveId] >= 1;
      const leftToMax = Math.max(0, 8 - nextLv);
      if (nextLv === 8 && hasSyn) {
        c.SynergyHint = "★ 시너지 완료! 즉시 [" + ws.AwakenedName + "] 궁극 진화!";
      } else if (hasSyn) {
        c.SynergyHint = "시너지 준비됨(" + ws.SynergyPassiveName + ") | 진화까지 " + leftToMax + "Lv";
      } else {
        c.SynergyHint = "진화 조합: Lv.8 + [" + ws.SynergyPassiveName + "]";
      }

      if (ws.Level === 0) {
        const owned = this.CountOwnedWeapons();
        c.Title = ws.Name;
        c.Subtitle = "신규 무장 해금 (슬롯 " + (owned + 1) + "/" + this.maxWeaponSlots + ")";
        c.StatBadge = "NEW 무기 Lv.1";
        c.PreviewText = "무장 슬롯 장착 (" + owned + " ▶ " + (owned + 1) + "/" + this.maxWeaponSlots + ")";
        c.Description = ws.Desc;
      } else if (nextLv === 8) {
        c.Title = hasSyn ? ws.AwakenedName : (ws.Name + " [각성]");
        c.Subtitle = hasSyn ? "궁극 진화 무기!" : "무기 Lv.8 MAX 각성";
        c.StatBadge = "Lv.7 ▶ Lv.8 MAX";
        c.PreviewText = hasSyn ? ("궁극 진화: " + ws.AwakenedName) : "각성 효과 개방 (시너지 시 진화)";
        c.Description = ws.Desc + "\n★ 8레벨 도달! 대응 시너지 패시브 보유 시 궁극 진화합니다.";
      } else {
        c.Title = ws.Name;
        c.Subtitle = "무장 단련 강화";
        c.StatBadge = "Lv." + ws.Level + " ▶ Lv." + nextLv;
        c.PreviewText = "위력·범위·공속 강화 (Lv." + nextLv + "/8)";
        c.Description = ws.Desc;
      }
      return c;
    },

    BuildCurseCard: function (cid) {
      const c = new UpgradeCard();
      c.IsCurse = true;
      c.TargetId = cid;
      c.PoolKey = "C" + cid;
      c.Rarity = 6;
      c.Accent = RarityColor(6);
      c.Subtitle = "하이리스크 저주 계약";
      const dkBonus = (this.activeClassId === 2) ? 1.20 : 1.0;

      if (cid === 0) {
        const atkPct = Math.round(7.5 * dkBonus * 10) / 10;
        c.Title = "피의 서약";
        c.Value1 = atkPct / 100.0;
        c.Value2 = 0.03 * dkBonus;
        c.StatBadge = "공격력 +" + atkPct.toFixed(1) + "% / 흡혈 +3.0%";
        c.PreviewText = "패널티: 적 이동속도 +12% 증가";
        c.SynergyHint = this.activeClassId === 2 ? "★ 암흑기사 특성: 저주 보상 +20% 적용!" : "고위험·고보상 화력 계약";
        c.Description = "적들의 이동 속도가 12% 빨라지는 대신, 공격력과 처치 흡혈을 얻습니다.";
      } else if (cid === 1) {
        const xpPct = Math.round(12.0 * dkBonus * 10) / 10;
        const ccPct = Math.round(4.5 * dkBonus * 10) / 10;
        c.Title = "광기의 성배";
        c.Value1 = xpPct / 100.0;
        c.Value2 = ccPct / 100.0;
        c.StatBadge = "경험치 +" + xpPct.toFixed(1) + "% / 치명율 +" + ccPct.toFixed(1) + "%";
        c.PreviewText = "패널티: 적 공격력 +15% 증가";
        c.SynergyHint = this.activeClassId === 2 ? "★ 암흑기사 특성: 저주 보상 +20% 적용!" : "초고속 성장·초치명타 계약";
        c.Description = "적의 공격력이 15% 강해지는 대신, 경험치 획득량과 치명타 확률이 상승합니다.";
      } else {
        const spdPct = Math.round(6.5 * dkBonus * 10) / 10;
        c.Title = "사신의 처형 계약";
        c.Value1 = spdPct / 100.0;
        c.Value2 = 0.12;
        c.StatBadge = "공속 +" + spdPct.toFixed(1) + "% / 처형(HP 12% 즉사)";
        c.PreviewText = "패널티: 최대 체력 -15% 감소";
        c.SynergyHint = this.activeClassId === 2 ? "★ 암흑기사 특성: 처형 임계치 16% 확장!" : "체력 12% 이하 일반적 즉사 처형";
        c.Description = "최대 체력이 15% 줄어드는 대신, 공격 속도가 상승하고 약해진 적을 즉사 처형합니다.";
      }
      return c;
    },

    BuildPassiveCard: function (pid, rarity) {
      const c = new UpgradeCard();
      c.TargetId = pid;
      c.PoolKey = "P" + pid;
      c.Rarity = rarity;
      c.Accent = RarityColor(rarity);
      c.Subtitle = RarityLabel(rarity) + " 보조 카드";

      const minPct = [0.5, 1.4, 2.8, 5.0];
      const maxPct = [0.9, 2.0, 3.8, 6.5];
      const rIdx = ClampInt(rarity, 0, 3);

      if (pid === 0) {
        const pct = this.RollTenth(minPct[rIdx], maxPct[rIdx]);
        c.Title = "무력의 문장";
        c.Value1 = pct / 100.0;
        c.StatBadge = "공격력 +" + pct.toFixed(1) + "%";
        c.SynergyHint = "진화 시너지: 핏빛 단검 / 심판의 대철퇴";
        c.Description = "모든 무기의 공격력이 +" + pct.toFixed(1) + "% 상승합니다. (일반 0.5~0.9% / 전설 최대 6.5%)";
      } else if (pid === 1) {
        const pct = this.RollTenth(minPct[rIdx] * 0.85, maxPct[rIdx] * 0.85);
        c.Title = "신속의 각인";
        c.Value1 = pct / 100.0;
        c.StatBadge = "공격속도 +" + pct.toFixed(1) + "%";
        c.SynergyHint = "진화 시너지: 환영 성검";
        c.Description = "모든 무기의 재사용 대기시간 가속이 +" + pct.toFixed(1) + "% 빨라집니다.";
      } else if (pid === 2) {
        c.Title = "다중 검기";
        c.Value1 = 1;
        c.StatBadge = "발사체 수 +1 (최대 +" + MAX_BONUS_PROJECTILES + ")";
        c.SynergyHint = "진화 시너지: 뇌전 심판";
        c.Description = "모든 무기의 투사체·성검·낙뢰 수가 +1 증가합니다. (밸런스 상한 +" + MAX_BONUS_PROJECTILES + ")";
      } else if (pid === 3) {
        const cc = this.RollTenth(minPct[rIdx] * 0.75, maxPct[rIdx] * 0.75);
        const cd = this.RollTenth(minPct[rIdx] * 1.6, maxPct[rIdx] * 1.6);
        c.Title = "예리한 직감";
        c.Value1 = cc / 100.0;
        c.Value2 = cd / 100.0;
        c.StatBadge = "치명율 +" + cc.toFixed(1) + "% / 치명피해 +" + cd.toFixed(1) + "%";
        c.SynergyHint = "진화 시너지: 성검 검기 (100%↑ 초치명타)";
        c.Description = "치명타 확률과 치명타 피해 배율이 정밀하게 상승합니다.";
      } else if (pid === 4) {
        const sp = this.RollTenth(minPct[rIdx] * 0.8, maxPct[rIdx] * 0.8);
        const dcd = this.RollTenth(minPct[rIdx] * 0.8, maxPct[rIdx] * 0.8);
        c.Title = "질풍의 각반";
        c.Value1 = sp / 100.0;
        c.Value2 = Math.min(0.15, dcd / 100.0);
        c.StatBadge = "이동속도 +" + sp.toFixed(1) + "% / 대시 -" + dcd.toFixed(1) + "%";
        c.SynergyHint = "진화 시너지: 혹한의 창";
        c.Description = "이동 속도가 빨라지고 회피 대시 재사용 대기시간이 단축됩니다.";
      } else if (pid === 5) {
        const hpMin = [4, 9, 16, 26];
        const hpMax = [6, 12, 20, 32];
        const rgVals = [0.1, 0.2, 0.3, 0.5];
        const hpAdd = hpMin[rIdx] + Math.floor(Math.random() * (hpMax[rIdx] - hpMin[rIdx] + 1));
        const rgAdd = rgVals[rIdx];
        c.Title = "성기사의 심장";
        c.Value1 = hpAdd;
        c.Value2 = rgAdd;
        c.StatBadge = "최대체력 +" + hpAdd + " / 재생 +" + rgAdd.toFixed(1);
        c.SynergyHint = "진화 시너지: 사신의 대낫";
        c.Description = "최대 체력이 증가(즉시 회복)하고 초당 체력 재생이 상승합니다.";
      } else if (pid === 6) {
        const ar = this.RollTenth(minPct[rIdx] * 0.6, maxPct[rIdx] * 0.6);
        c.Title = "미스릴 판금갑옷";
        c.Value1 = ar;
        c.StatBadge = "방어력 +" + ar.toFixed(1);
        c.SynergyHint = "진화 시너지: 성기사의 성역";
        c.Description = "방어력이 +" + ar.toFixed(1) + " 증가하여 적에게 받는 피해가 고정 감소합니다.";
      } else if (pid === 7) {
        const area = this.RollTenth(minPct[rIdx], maxPct[rIdx]);
        c.Title = "성역 증폭기";
        c.Value1 = area / 100.0;
        c.StatBadge = "공격범위 +" + area.toFixed(1) + "%";
        c.SynergyHint = "진화 시너지: 홍련의 운석";
        c.Description = "모든 무기의 공격 범위·크기가 +" + area.toFixed(1) + "% 커지고 흡수 반경이 +6 넓어집니다.";
      } else if (pid === 8) {
        const xp = this.RollTenth(minPct[rIdx] * 1.15, maxPct[rIdx] * 1.15);
        const magVals = [4, 9, 16, 26];
        const mag = magVals[rIdx];
        c.Title = "현자의 고서";
        c.Value1 = xp / 100.0;
        c.Value2 = mag;
        c.StatBadge = "경험치 +" + xp.toFixed(1) + "% / 자석 +" + mag;
        c.SynergyHint = "진화 시너지: 성수의 병";
        c.Description = "경험치 획득량이 +" + xp.toFixed(1) + "% 증가하고 보석·수정 흡수 범위가 넓어집니다.";
      } else if (pid === 9) {
        const pspd = this.RollTenth(minPct[rIdx] * 1.8, maxPct[rIdx] * 1.8);
        const cc = this.RollTenth(minPct[rIdx] * 0.45, maxPct[rIdx] * 0.45);
        c.Title = "매의 눈";
        c.Value1 = pspd / 100.0;
        c.Value2 = cc / 100.0;
        c.StatBadge = "탄속 +" + pspd.toFixed(1) + "% / 치명율 +" + cc.toFixed(1) + "%";
        c.SynergyHint = "진화 시너지: 사냥꾼의 장궁 (활)";
        c.Description = "모든 투사체의 비행 속도가 빨라지고 치명타 확률이 상승합니다.";
      } else if (pid === 10) {
        const prc = rIdx >= 2 ? 2 : 1;
        const cd = this.RollTenth(minPct[rIdx] * 1.4, maxPct[rIdx] * 1.4);
        c.Title = "관통의 화살촉";
        c.Value1 = prc;
        c.Value2 = cd / 100.0;
        c.StatBadge = "관통력 +" + prc + " / 치명피해 +" + cd.toFixed(1) + "%";
        c.SynergyHint = "진화 시너지: 중장 석궁 (석궁)";
        c.Description = "투사체의 적 관통 횟수가 증가하고 치명타 피해 배율이 상승합니다.";
      } else if (pid === 11) {
        const vamp = this.RollTenth(minPct[rIdx] * 0.45, maxPct[rIdx] * 0.45);
        c.Title = "흡혈의 반지";
        c.Value1 = vamp / 100.0;
        c.StatBadge = "처치 흡혈 확률 +" + vamp.toFixed(1) + "%";
        c.SynergyHint = "생존 보조 카드 · 장기전 회복";
        c.Description = "적을 처치할 때 체력을 회복하는 흡혈 확률이 +" + vamp.toFixed(1) + "% 상승합니다.";
      } else if (pid === 12) {
        const thVals = [18, 34, 58, 95];
        const ar = this.RollTenth(minPct[rIdx] * 0.35, maxPct[rIdx] * 0.35);
        c.Title = "철벽의 가시갑옷";
        c.Value1 = thVals[rIdx];
        c.Value2 = ar;
        c.StatBadge = "반격 피해 +" + thVals[rIdx] + " / 방어력 +" + ar.toFixed(1);
        c.SynergyHint = "피격 시 주변 적에게 가시 반격 폭발";
        c.Description = "피해를 입을 때 주변 적들에게 방어력 비례 가시 충격파로 반격합니다.";
      } else if (pid === 13) {
        const dur = this.RollTenth(minPct[rIdx] * 1.5, maxPct[rIdx] * 1.5);
        c.Title = "영혼의 등불";
        c.Value1 = dur / 100.0;
        c.StatBadge = "지속시간 +" + dur.toFixed(1) + "%";
        c.SynergyHint = "운석 화염·성수 십자가·빙결 둔화 연장";
        c.Description = "성수 지대, 운석 화염, 빙결 둔화 등 장판과 상태이상 지속시간이 늘어납니다.";
      } else if (pid === 14) {
        const kb = this.RollTenth(minPct[rIdx] * 2.0, maxPct[rIdx] * 2.0);
        const atk = this.RollTenth(minPct[rIdx] * 0.55, maxPct[rIdx] * 0.55);
        c.Title = "거인의 건틀릿";
        c.Value1 = kb / 100.0;
        c.Value2 = atk / 100.0;
        c.StatBadge = "넉백 +" + kb.toFixed(1) + "% / 공격력 +" + atk.toFixed(1) + "%";
        c.SynergyHint = "적 밀쳐내기 강화 · 포위 탈출";
        c.Description = "무기 타격 시 적을 밀쳐내는 넉백 힘과 공격력이 함께 상승합니다.";
      } else if (pid === 15) {
        const bd = this.RollTenth(minPct[rIdx] * 1.8, maxPct[rIdx] * 1.8);
        c.Title = "보스 학살자의 인장";
        c.Value1 = bd / 100.0;
        c.StatBadge = "강적·보스 피해 +" + bd.toFixed(1) + "%";
        c.SynergyHint = "보스·정예·골렘·처형자 특화 피해";
        c.Description = "보스, 정예 및 대형 강적에게 가하는 피해량이 크게 증가합니다.";
      } else if (pid === 16) {
        const lk = this.RollTenth(minPct[rIdx] * 0.7, maxPct[rIdx] * 0.7);
        const dia = this.RollTenth(minPct[rIdx] * 1.6, maxPct[rIdx] * 1.6);
        c.Title = "행운의 성배";
        c.Value1 = lk / 100.0;
        c.Value2 = dia / 100.0;
        c.StatBadge = "행운 +" + lk.toFixed(1) + "% / 수정 추가드랍 +" + dia.toFixed(1) + "%";
        c.SynergyHint = "전설·영웅 카드 출현율 & 수정 드랍 상승";
        c.Description = "상위 등급 카드가 등장할 확률과 오브젝트 파괴 시 수정 추가 드랍률이 상승합니다.";
      } else if (pid === 17) {
        const dcd = this.RollTenth(minPct[rIdx] * 1.2, maxPct[rIdx] * 1.2);
        const inv = [0.05, 0.09, 0.14, 0.22][rIdx];
        c.Title = "신속의 망토";
        c.Value1 = Math.min(0.18, dcd / 100.0);
        c.Value2 = inv;
        c.StatBadge = "대시 쿨 -" + dcd.toFixed(1) + "% / 무적 +" + inv.toFixed(2) + "초";
        c.SynergyHint = "회피 기동력 & 피격 후 무적시간 연장";
        c.Description = "대시 재사용 대기시간이 단축되고 피격 후 무적 시간이 길어집니다.";
      } else {
        const ex = [0.015, 0.025, 0.04, 0.06][rIdx];
        const oc = this.RollTenth(minPct[rIdx] * 2.2, maxPct[rIdx] * 2.2);
        c.Title = "처형인의 칼날";
        c.Value1 = ex;
        c.Value2 = oc / 100.0;
        c.StatBadge = "처형 임계치 +" + (ex * 100).toFixed(1) + "% / 초치명 +" + oc.toFixed(1) + "%";
        c.SynergyHint = "약해진 일반적 즉사 처형 & 초치명 강화";
        c.Description = "체력이 낮아진 일반 적을 즉사 처형하는 임계치와 초치명타 배율이 상승합니다.";
      }

      this.RefreshPassivePreview(c);
      return c;
    },

    RefreshPassivePreview: function (c) {
      const pid = c.TargetId;
      if (pid === 0) {
        c.PreviewText = "공격력 " + (this.dmgMult * 100).toFixed(1) + "% ▶ " + ((this.dmgMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 1) {
        c.PreviewText = "공격속도 " + (this.cdrMult * 100).toFixed(1) + "% ▶ " + ((this.cdrMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 2) {
        c.PreviewText = "추가 발사체 +" + this.bonusProjectiles + " ▶ +" + Math.min(MAX_BONUS_PROJECTILES, this.bonusProjectiles + (c.Value1 | 0)) + " (상한 " + MAX_BONUS_PROJECTILES + ")";
      } else if (pid === 3) {
        c.PreviewText = "치명율 " + (this.critChance * 100).toFixed(1) + "% ▶ " + ((this.critChance + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 4) {
        c.PreviewText = "이동속도 " + this.moveSpeed.toFixed(1) + " ▶ " + (this.moveSpeed * (1 + c.Value1)).toFixed(1);
      } else if (pid === 5) {
        c.PreviewText = "최대체력 " + (this.maxHp | 0) + " ▶ " + ((this.maxHp + c.Value1) | 0);
      } else if (pid === 6) {
        c.PreviewText = "방어력 " + this.armor.toFixed(1) + " ▶ " + (this.armor + c.Value1).toFixed(1);
      } else if (pid === 7) {
        c.PreviewText = "공격범위 " + (this.areaMult * 100).toFixed(1) + "% ▶ " + ((this.areaMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 8) {
        c.PreviewText = "경험치 " + (this.expMult * 100).toFixed(1) + "% ▶ " + ((this.expMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 9) {
        c.PreviewText = "투사체 속도 " + (this.projSpeedMult * 100).toFixed(1) + "% ▶ " + ((this.projSpeedMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 10) {
        c.PreviewText = "추가 관통 +" + this.bonusPierce + " ▶ +" + (this.bonusPierce + (c.Value1 | 0));
      } else if (pid === 11) {
        c.PreviewText = "처치 흡혈 " + (this.vampChance * 100).toFixed(1) + "% ▶ " + ((this.vampChance + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 12) {
        c.PreviewText = "가시 반격 " + (this.thornsDmg | 0) + " ▶ " + ((this.thornsDmg + c.Value1) | 0);
      } else if (pid === 13) {
        c.PreviewText = "지속시간 " + (this.durationMult * 100).toFixed(1) + "% ▶ " + ((this.durationMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 14) {
        c.PreviewText = "넉백 " + (this.knockbackMult * 100).toFixed(1) + "% ▶ " + ((this.knockbackMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 15) {
        c.PreviewText = "보스·강적 피해 " + (this.bossDmgMult * 100).toFixed(1) + "% ▶ " + ((this.bossDmgMult + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 16) {
        c.PreviewText = "행운 보너스 +" + (this.luckBonus * 100).toFixed(1) + "% ▶ +" + ((this.luckBonus + c.Value1) * 100).toFixed(1) + "%";
      } else if (pid === 17) {
        c.PreviewText = "대시 쿨 " + this.dashMaxCooldown.toFixed(2) + "s ▶ " + (this.dashMaxCooldown * (1 - c.Value1)).toFixed(2) + "s";
      } else {
        c.PreviewText = "처형 임계치 " + (this.executeThreshold * 100).toFixed(1) + "% ▶ " + (Math.min(0.28, this.executeThreshold + c.Value1) * 100).toFixed(1) + "%";
      }
    },

    RollPerkCards: function () {
      this.currentCards = [];
      const pool = [0, 1];
      if (this.cardChoiceCount < 5) pool.push(2);
      pool.push(3, 4, 5);

      if (!this.extraWeaponSlotOffered && !this.extraWeaponSlotGranted && this.CountOwnedWeapons() >= 3 && Math.random() < 0.035) {
        this.extraWeaponSlotOffered = true;
        this.currentCards.push(this.BuildExtraWeaponSlotCard());
      }

      const want = Math.min(pool.length + this.currentCards.length, this.cardChoiceCount);
      while (this.currentCards.length < want && pool.length > 0) {
        const pickIdx = (Math.random() * pool.length) | 0;
        const pid = pool[pickIdx];
        pool.splice(pickIdx, 1);

        const c = new UpgradeCard();
        c.IsPerk = true;
        c.TargetId = pid;
        c.Rarity = 5;
        c.Accent = RarityColor(5);
        c.Subtitle = "사파이어 보물상자 특전";

        if (pid === 0) {
          c.Title = "운명의 추가 뽑기권";
          c.StatBadge = "즉시 카드뽑기 2연속 + 리롤 +2";
          c.PreviewText = "보너스 능력 선택 2회 즉시 발동";
          c.Description = "보물상자 속 고대 두루마리를 사용해 즉시 추가 능력 카드 뽑기를 2회 연속 진행하고 리롤을 +2 획득합니다!";
        } else if (pid === 1) {
          const curPct = Math.round(this.enemyDensityMult * 100);
          const nextPct = Math.round((this.enemyDensityMult + 0.20) * 100);
          c.Title = "심연의 군세 소환";
          c.StatBadge = "적 출현 수 +20% 증가";
          c.PreviewText = "적 물량 " + curPct + "% ▶ " + nextPct + "%";
          c.Description = "몰려오는 적들의 최대 물량과 출현 속도가 20% 증가합니다! 더 많은 경험치와 콤보로 빠르게 성장합니다.";
        } else if (pid === 2) {
          const nextCnt = this.cardChoiceCount + 1;
          c.Title = "확장된 운명의 서";
          c.StatBadge = "카드 선택지 " + this.cardChoiceCount + "장 ▶ " + nextCnt + "장";
          c.PreviewText = "영구 카드 선택지 " + nextCnt + "장 확장";
          c.Description = "이번 판 동안 레벨업 및 상자 개봉 시 등장하는 카드 선택지가 " + nextCnt + "장으로 영구 증가합니다!";
        } else if (pid === 3) {
          c.Title = "불사조의 성흔";
          c.StatBadge = "1회 부활권 +1 획득";
          c.PreviewText = "부활권 " + this.reviveTokens + "개 ▶ " + (this.reviveTokens + 1) + "개";
          c.Description = "죽음에 이르는 피해를 입을 때 체력을 100% 회복하고 주변 적들을 날려버리며 3초 무적 상태로 즉시 부활합니다!";
        } else if (pid === 4) {
          c.Title = "보물 사냥꾼의 축복";
          c.StatBadge = "수정 +3 & 2배 드랍 +35%";
          c.PreviewText = "보유 수정 " + SaveSystem.Diamonds + " ▶ " + (SaveSystem.Diamonds + 3);
          c.Description = "상점용 수정 3개를 즉시 영구 획득하고, 배경 오브젝트 파괴 시 추가 수정 드랍 확률이 +35% 증가합니다.";
        } else {
          c.Title = "전략가의 서고";
          c.StatBadge = "리롤 +2 / 제외 +2 / 잠금 +2";
          c.PreviewText = "카드 제어권 전부 +2 충전 & 공속 +3.5%";
          c.Description = "카드 리롤·제외·잠금 횟수를 각각 2회씩 충전하고, 모든 무기의 공격 속도가 +3.5% 빨라집니다.";
        }
        this.currentCards.push(c);
      }
    },

    RollRelicCards: function () {
      this.currentCards = [];
      const pool = [];
      for (let i = 0; i < 6; i++) {
        if (i === 2 && this.bonusProjectiles >= MAX_BONUS_PROJECTILES) continue;
        pool.push(i);
      }

      const want = Math.min(pool.length, this.cardChoiceCount);
      while (this.currentCards.length < want && pool.length > 0) {
        const pickIdx = (Math.random() * pool.length) | 0;
        const rid = pool[pickIdx];
        pool.splice(pickIdx, 1);

        const c = new UpgradeCard();
        c.IsRelic = true;
        c.TargetId = rid;
        c.Rarity = 4;
        c.Accent = RarityColor(4);
        c.Subtitle = "보스 토벌 고대 성유물";

        if (rid === 0) {
          c.Title = "피의 성배";
          c.StatBadge = "공격력 +8.5% / 처치 흡혈 +4.0%";
          c.PreviewText = "공격력 " + (this.dmgMult * 100).toFixed(1) + "% ▶ " + ((this.dmgMult + 0.085) * 100).toFixed(1) + "%";
          c.Description = "전체 공격력이 +8.5% 상승하며, 적 처치 시 4.0% 확률로 체력을 회복합니다.";
        } else if (rid === 1) {
          c.Title = "크로노스의 모래시계";
          c.StatBadge = "공격속도 +7.5% / 대시 쿨 -15%";
          c.PreviewText = "공격속도 " + (this.cdrMult * 100).toFixed(1) + "% ▶ " + ((this.cdrMult + 0.075) * 100).toFixed(1) + "%";
          c.Description = "모든 무기의 공격 속도가 가속되고 회피 대시 재사용 대기시간이 15% 감소합니다.";
        } else if (rid === 2) {
          c.Title = "뇌제의 왕관";
          c.StatBadge = "발사체 +1 / 치명율 +5.0% / 치명피해 +10%";
          c.PreviewText = "발사체 +" + this.bonusProjectiles + " ▶ +" + Math.min(MAX_BONUS_PROJECTILES, this.bonusProjectiles + 1);
          c.Description = "투사체 수가 +1 증가하고 치명타 확률과 치명타 피해가 상승합니다.";
        } else if (rid === 3) {
          c.Title = "처형자의 흑인장";
          c.StatBadge = "공격범위 +8.0% / 처형(HP 12% 즉사)";
          c.PreviewText = "관통력 +1 & 일반적 즉사 처형 개방";
          c.Description = "공격 범위와 관통력이 증가하고, 체력 12% 이하 일반 몬스터를 즉사 처형합니다.";
        } else if (rid === 4) {
          c.Title = "불멸자의 성갑";
          c.StatBadge = "최대체력 +45 / 방어 +3.0 / 재생 +1.0";
          c.PreviewText = "최대체력 " + (this.maxHp | 0) + " ▶ " + ((this.maxHp + 45) | 0);
          c.Description = "최대 체력이 증가(전부 회복)하고 단단한 방어력과 체력 재생을 얻습니다.";
        } else {
          c.Title = "황금 탐욕의 핵";
          c.StatBadge = "경험치 +12.0% / 자석 +55 / 리롤 +2";
          c.PreviewText = "경험치 " + (this.expMult * 100).toFixed(1) + "% ▶ " + ((this.expMult + 0.12) * 100).toFixed(1) + "%";
          c.Description = "경험치 획득량과 흡수 반경이 증가하고 카드 리롤 횟수를 +2회 획득합니다.";
        }
        this.currentCards.push(c);
      }
    },

    SelectCard: function (index) {
      if (index < 0 || index >= this.currentCards.length) return;
      const c = this.currentCards[index];
      if (c.Locked) {
        c.Locked = false;
        const li = this.lockedCards.indexOf(c);
        if (li >= 0) this.lockedCards.splice(li, 1);
      }
      AudioEngine.PlayClick();

      if (c.IsExtraSlot) {
        this.maxWeaponSlots = 5;
        this.extraWeaponSlotGranted = true;
        this.extraWeaponSlotOffered = true;
        AudioEngine.PlayJackpot();
        this.screenShake = 12;
        this.AddRingBurst(0, this.px, this.py, 20, 240, 0, 0.35, c.Accent);
        this.AddFloatingText("★ 금단의 무기고 해방! 최대 무기 슬롯 5칸 확장! ★", this.px, this.py - 50, c.Accent, true);
      } else if (c.IsCurse) {
        const cid = c.TargetId;
        if (cid === 0) {
          this.curseEnemySpeedMult += 0.12;
          this.dmgMult += c.Value1;
          this.vampChance += c.Value2;
        } else if (cid === 1) {
          this.curseEnemyDmgMult += 0.15;
          this.expMult += c.Value1;
          this.critChance += c.Value2;
        } else {
          this.maxHp = Math.max(60, this.maxHp * 0.85);
          this.hp = Math.min(this.hp, this.maxHp);
          this.cdrMult += c.Value1;
          this.executeThreshold = Math.max(this.executeThreshold, this.activeClassId === 2 ? 0.16 : 0.12);
        }
        this.AddFloatingText("저주 계약 체결: " + c.Title, this.px, this.py - 42, c.Accent, true);
      } else if (c.IsPerk) {
        const pid = c.TargetId;
        if (pid === 0) {
          this.rerolls += 2;
          this.pendingModals.push(1);
          this.pendingModals.push(1);
          this.AddFloatingText("특전: 추가 카드뽑기 2회 발동!", this.px, this.py - 40, c.Accent, true);
        } else if (pid === 1) {
          this.enemyDensityMult += 0.20;
          this.AddFloatingText("특전: 적 출현 수 +20% 증가!", this.px, this.py - 40, c.Accent, true);
        } else if (pid === 2) {
          this.cardChoiceCount = Math.min(5, this.cardChoiceCount + 1);
          this.AddFloatingText("특전: 카드 선택지 " + this.cardChoiceCount + "장 확장!", this.px, this.py - 40, c.Accent, true);
        } else if (pid === 3) {
          this.reviveTokens++;
          this.AddFloatingText("특전: 1회 부활권 획득!", this.px, this.py - 40, Color.FromArgb(240, 206, 110), true);
        } else if (pid === 4) {
          this.runDiamonds += 3;
          SaveSystem.AddDiamonds(3);
          this.extraDiamondChance += 0.35;
          AudioEngine.PlayDiamond();
          this.AddFloatingText("특전: 수정 +3 영구 획득!", this.px, this.py - 40, c.Accent, true);
        } else {
          this.rerolls += 2;
          this.banishes += 2;
          this.locks += 2;
          this.cdrMult += 0.035;
          this.AddFloatingText("특전: 리롤/제외/잠금 +2 & 공속 +3.5%!", this.px, this.py - 40, c.Accent, true);
        }
      } else if (c.IsRelic) {
        this.ownedRelics.push(c.TargetId);
        const rid = c.TargetId;
        if (rid === 0) { this.dmgMult += 0.085; this.vampChance += 0.04; }
        else if (rid === 1) { this.cdrMult += 0.075; this.dashMaxCooldown *= 0.85; }
        else if (rid === 2) { this.bonusProjectiles = Math.min(MAX_BONUS_PROJECTILES, this.bonusProjectiles + 1); this.critChance += 0.05; this.critMult += 0.10; }
        else if (rid === 3) { this.areaMult += 0.08; this.bonusPierce += 1; this.executeThreshold = Math.max(this.executeThreshold, 0.12); }
        else if (rid === 4) { this.maxHp += 45; this.hp = this.maxHp; this.armor += 3.0; this.hpRegen += 1.0; }
        else { this.expMult += 0.12; this.pickupRadius += 55; this.rerolls += 2; }
        this.AddFloatingText("성유물: " + c.Title, this.px, this.py - 40, c.Accent, true);
      } else if (c.IsWeapon) {
        const ws = this.weapons[c.TargetId];
        ws.Level = Math.min(8, ws.Level + 1);
        ws.CooldownTimer = 0.05;
        this.AddFloatingText(ws.Name + " Lv." + ws.Level, this.px, this.py - 34, ws.ThemeColor, true);
        this.CheckWeaponEvolutions();
      } else {
        const pid = c.TargetId;
        if (pid >= 0 && pid < this.passiveRanks.length) this.passiveRanks[pid]++;
        if (pid === 0) this.dmgMult += c.Value1;
        else if (pid === 1) this.cdrMult += c.Value1;
        else if (pid === 2) this.bonusProjectiles = Math.min(MAX_BONUS_PROJECTILES, this.bonusProjectiles + (c.Value1 | 0));
        else if (pid === 3) { this.critChance += c.Value1; this.critMult += c.Value2; }
        else if (pid === 4) { this.moveSpeed *= (1 + c.Value1); this.dashMaxCooldown *= (1 - c.Value2); }
        else if (pid === 5) { this.maxHp += c.Value1; this.hp = Math.min(this.maxHp, this.hp + c.Value1); this.hpRegen += c.Value2; }
        else if (pid === 6) this.armor += c.Value1;
        else if (pid === 7) { this.areaMult += c.Value1; this.pickupRadius += 6; }
        else if (pid === 8) { this.expMult += c.Value1; this.pickupRadius += c.Value2; }
        else if (pid === 9) { this.projSpeedMult += c.Value1; this.critChance += c.Value2; }
        else if (pid === 10) { this.bonusPierce += (c.Value1 | 0); this.critMult += c.Value2; }
        else if (pid === 11) { this.vampChance += c.Value1; }
        else if (pid === 12) { this.thornsDmg += c.Value1; this.armor += c.Value2; }
        else if (pid === 13) { this.durationMult += c.Value1; }
        else if (pid === 14) { this.knockbackMult += c.Value1; this.dmgMult += c.Value2; }
        else if (pid === 15) { this.bossDmgMult += c.Value1; }
        else if (pid === 16) { this.luckBonus += c.Value1; this.extraDiamondChance += c.Value2; }
        else if (pid === 17) { this.dashMaxCooldown = Math.max(0.75, this.dashMaxCooldown * (1 - c.Value1)); this.invulnBonus += c.Value2; }
        else { this.executeThreshold = Math.min(0.28, this.executeThreshold + c.Value1); this.overcritMult += c.Value2; }
        this.CheckWeaponEvolutions();
      }

      if (this.pendingModals.length > 0) this.OpenNextQueuedModal();
      else this.state = GameState.Playing;
    }
  });
})();
