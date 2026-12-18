/* =========================================================================
 * Abyss Survivor v7.2 (Web Edition) - js/core.js
 * - Core Constants, Enums, Math Utilities, Color Helper
 * - Entity Classes, SaveSystem (localStorage), SpriteBank (file:// safe tint)
 * ========================================================================= */
(function () {
  "use strict";

  const VW = 1600;
  const VH = 900;
  const MAX_BONUS_PROJECTILES = 3;

  const GameState = {
    MainMenu: 0,
    Shop: 1,
    Options: 2,
    Codex: 3,
    Playing: 4,
    LevelUp: 5,
    RelicSelect: 6,
    PerkSelect: 7,
    Paused: 8,
    VictoryPrompt: 9,
    GameOver: 10
  };

  const EnemyKind = {
    Ghoul: 0,
    Bat: 1,
    Skeleton: 2,
    Mage: 3,
    Bomber: 4,
    Elite: 5,
    Boss5: 6,
    Boss10: 7,
    Boss15: 8,
    Spider: 9,
    Wraith: 10,
    Gargoyle: 11,
    Golem: 12,
    Reaper: 13
  };

  // ==================== MATH & COLOR UTILITIES ====================
  function Sin(a) { return Math.sin(a); }
  function Cos(a) { return Math.cos(a); }
  function Sqrt(v) { return v <= 0 ? 0 : Math.sqrt(v); }
  function Atan2(y, x) { return Math.atan2(y, x); }
  function Clamp(v, mn, mx) { return v < mn ? mn : (v > mx ? mx : v); }
  function ClampInt(v, mn, mx) {
    const iv = v | 0;
    return iv < mn ? mn : (iv > mx ? mx : iv);
  }
  function DistSq(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return dx * dx + dy * dy;
  }
  function Dist(x1, y1, x2, y2) {
    return Sqrt(DistSq(x1, y1, x2, y2));
  }
  function Snap2(v) {
    return Math.floor(v * 0.5) * 2.0;
  }
  function MakeCellKey(cx, cy) {
    return cx + "," + cy;
  }
  function FormatTime(seconds) {
    const total = Math.max(0, seconds | 0);
    const hh = (total / 3600) | 0;
    const mm = ((total % 3600) / 60) | 0;
    const ss = total % 60;
    const p2 = (n) => (n < 10 ? "0" + n : "" + n);
    if (hh > 0) return p2(hh) + ":" + p2(mm) + ":" + p2(ss);
    return p2(mm) + ":" + p2(ss);
  }
  function AngleToDir16(rad, offsetRad) {
    let a = (rad + (offsetRad || 0)) % 6.2831853;
    if (a < 0) a += 6.2831853;
    return Math.round((a / 6.2831853) * 16.0) & 15;
  }

  class Color {
    constructor(a, r, g, b) {
      this.a = ClampInt(a, 0, 255);
      this.r = ClampInt(r, 0, 255);
      this.g = ClampInt(g, 0, 255);
      this.b = ClampInt(b, 0, 255);
    }
    static FromArgb(aOrR, rOrG, gOrB, bOpt) {
      if (arguments.length === 4) {
        return new Color(aOrR, rOrG, gOrB, bOpt);
      }
      if (arguments.length === 2 && aOrR !== undefined && rOrG instanceof Color) {
        return new Color(aOrR, rOrG.r, rOrG.g, rOrG.b);
      }
      return new Color(255, aOrR, rOrG, gOrB);
    }
    rgba(alphaOverride) {
      const a = alphaOverride !== undefined ? Clamp(alphaOverride, 0, 1) : (this.a / 255);
      return "rgba(" + this.r + "," + this.g + "," + this.b + "," + a.toFixed(3) + ")";
    }
    rgb() {
      return "rgb(" + this.r + "," + this.g + "," + this.b + ")";
    }
  }

  function SafeColor(a, r, g, b) {
    return new Color(a, r, g, b);
  }

  // ==================== DATA & ENTITY CLASSES ====================
  class BattleDecal {
    constructor() {
      this.Kind = 0; // 0:Blood, 1:Bones, 2:Scorch
      this.X = 0; this.Y = 0;
      this.Life = 0; this.MaxLife = 16;
    }
  }

  class DestructibleProp {
    constructor() {
      this.CellKey = "";
      this.Kind = 0; // 0:Brazier, 1:Urn, 2:Pillar
      this.X = 0; this.Y = 0;
      this.Radius = 18;
      this.Hp = 50; this.MaxHp = 50;
      this.HitFlash = 0;
    }
  }

  class SolidObstacle {
    constructor() {
      this.CellKey = "";
      this.Kind = 0; // 0..4:Rocks, 5..9:Trees
      this.X = 0; this.Y = 0;
      this.Radius = 28;
    }
  }

  class BlessingShrine {
    constructor() {
      this.X = 0; this.Y = 0;
      this.Radius = 236;
      this.ChargeProgress = 0;
      this.Activated = false;
      this.Pulse = 0;
    }
  }

  class WeaponState {
    constructor() {
      this.Id = 0;
      this.Name = "";
      this.AwakenedName = "";
      this.SynergyPassiveName = "";
      this.EvolvedEffectDesc = "";
      this.SynergyPassiveId = 0;
      this.Desc = "";
      this.ThemeColor = Color.FromArgb(200, 200, 200);
      this.Level = 0;
      this.Evolved = false;
      this.CooldownTimer = 0;
      this.TotalDamage = 0;
    }
  }

  class UpgradeCard {
    constructor() {
      this.IsWeapon = false;
      this.IsRelic = false;
      this.IsPerk = false;
      this.IsCurse = false;
      this.IsExtraSlot = false;
      this.Locked = false;
      this.PoolKey = "";
      this.TargetId = 0;
      this.Rarity = 0;
      this.Title = "";
      this.Subtitle = "";
      this.StatBadge = "";
      this.PreviewText = "";
      this.SynergyHint = "";
      this.Description = "";
      this.Value1 = 0;
      this.Value2 = 0;
      this.Accent = Color.FromArgb(158, 168, 184);
    }
  }

  class Enemy {
    constructor() {
      this.Kind = EnemyKind.Ghoul;
      this.Name = "";
      this.X = 0; this.Y = 0;
      this.Radius = 15;
      this.Hp = 30; this.MaxHp = 30;
      this.Speed = 100;
      this.Damage = 10;
      this.ExpValue = 6;
      this.BodyColor = Color.FromArgb(100, 120, 100);
      this.RimColor = Color.FromArgb(150, 170, 150);
      this.IsBoss = false;
      this.IsElite = false;
      this.Phase2Announced = false;
      this.Dead = false;
      this.FacingRight = true;
      this.AnimOffset = 0;
      this.HitFlash = 0;
      this.SlowTimer = 0;
      this.AttackTimer = 0;
      this.PatternTimer = 0;
      this.SubTimer = 0;
      this.PatternPhase = 0;
      this.Charging = false;
      this.ChargeDirX = 0;
      this.ChargeDirY = 0;
      this.TelegraphTimer = 0;
      this.SpiralAngle = 0;
    }
  }

  class Projectile {
    constructor() {
      this.FromEnemy = false;
      this.WeaponId = -1;
      this.Style = 0; // 0:HolySwordSlash, 1:ReaperScythe, 2:EnemyOrb, 3:FrostLance, 4:BloodDagger, 5:JudgmentFlail, 6:BowArrow, 7:CrossbowBolt
      this.X = 0; this.Y = 0;
      this.Vx = 0; this.Vy = 0;
      this.Angle = 0;
      this.Radius = 12;
      this.Damage = 10;
      this.Life = 1; this.MaxLife = 1;
      this.Pierce = 1;
      this.Awakened = false;
      this.Evolved = false;
      this.Returning = false;
      this.SpinAngle = 0;
      this.TrailTimer = 0;
      this.BonusCrit = 0;
      this.ShatterFrost = false;
      this.IsFrostShard = false;
      this.ShockwaveEvery = 0;
      this.HitCounter = 0;
      this.MainColor = Color.FromArgb(200, 220, 255);
      this.HitList = [];
      this.HitPropKeys = [];
    }
  }

  class HazardZone {
    constructor() {
      this.Hostile = false;
      this.Detonated = false;
      this.Awakened = false;
      this.Evolved = false;
      this.WeaponId = -1;
      this.Style = 0; // 0:Meteor/Hostile, 1:HolyWaterVial
      this.StartX = 0; this.StartY = 0;
      this.X = 0; this.Y = 0;
      this.Radius = 70;
      this.Timer = 0.5; this.MaxTimer = 0.5;
      this.Duration = 2.0; this.MaxDuration = 2.0;
      this.TickTimer = 0;
      this.Damage = 20;
      this.ZoneColor = Color.FromArgb(214, 122, 72);
    }
  }

  class LightningArc {
    constructor() {
      this.Points = [];
      this.SkyStrikeTarget = { X: 0, Y: 0 };
      this.HasSkyBolt = false;
      this.Evolved = false;
      this.Life = 0.22; this.MaxLife = 0.22;
      this.ArcColor = Color.FromArgb(222, 198, 112);
    }
  }

  class RingBurstFX {
    constructor() {
      this.Style = 0;
      this.X = 0; this.Y = 0;
      this.StartRadius = 10; this.EndRadius = 80;
      this.Angle = 0;
      this.Life = 0.2; this.MaxLife = 0.2;
      this.FxColor = Color.FromArgb(255, 220, 120);
    }
  }

  class Gem {
    constructor() {
      this.Kind = 0; // 0:XP, 1:Potion, 2:Magnet, 3:BossRelicChest, 4:SkyBlueDiamond, 5:RandomPerkChest, 6:SoulBomb
      this.X = 0; this.Y = 0;
      this.Value = 0;
      this.Magnetized = false;
      this.Pulse = 0;
    }
  }

  class FloatingText {
    constructor() {
      this.Text = "";
      this.X = 0; this.Y = 0;
      this.Vy = -36;
      this.Life = 0.65; this.MaxLife = 0.65;
      this.TextColor = Color.FromArgb(230, 230, 230);
      this.Big = false;
    }
  }

  class Particle {
    constructor() {
      this.X = 0; this.Y = 0;
      this.Vx = 0; this.Vy = 0;
      this.Size = 4;
      this.Life = 0.3; this.MaxLife = 0.3;
      this.PColor = Color.FromArgb(255, 255, 255);
    }
  }

  class AfterImage {
    constructor() {
      this.X = 0; this.Y = 0;
      this.FacingRight = true;
      this.FrameIdx = 0;
      this.Life = 0.22;
    }
  }

  // ==================== SAVE SYSTEM (localStorage) ====================
  const SAVE_KEY = "abyss_survivor_v72_save";

  function MakeClass(id, name, eng, wName, wId, passive, uKills, uDia, col) {
    return {
      Id: id,
      Name: name,
      EngTitle: eng,
      StartWeaponName: wName,
      StartWeaponId: wId,
      PassiveDesc: passive,
      UnlockKills: uKills,
      UnlockDiamonds: uDia,
      ThemeColor: col
    };
  }

  function MakeShopItem(id, name, cat, desc, unit, maxLv, baseC, stepC, val, acc) {
    return {
      Id: id,
      Name: name,
      Category: cat,
      Desc: desc,
      UnitLabel: unit,
      MaxLevel: maxLv,
      BaseCost: baseC,
      StepCost: stepC,
      PerLevelValue: val,
      AccentColor: acc
    };
  }

  const SaveSystem = {
    Diamonds: 0,
    BestSurvivalSec: 0,
    TotalKills: 0,
    BgmVolume: 7,
    SfxVolume: 8,
    StartFullscreen: false,
    WindowSizePreset: 1,
    SelectedClass: 0,
    ClassUnlocked: [true, true, false, false],
    Levels: [0, 0, 0, 0, 0, 0, 0, 0],
    Classes: [
      MakeClass(0, "성기사", "PALADIN", "성검 검기", 0, "최대체력 +22, 방어력 +2.2. 균형 잡힌 공수 밸런스.", 0, 0, Color.FromArgb(132, 194, 232)),
      MakeClass(1, "광전사", "BERSERKER", "환영 성검", 1, "잃은 체력 비례 공격력/공속 최대 +40% 폭증 + 처치 흡혈 4.5%.", 0, 0, Color.FromArgb(218, 96, 98)),
      MakeClass(2, "암흑기사", "DARK KNIGHT", "사신의 대낫", 3, "HP 12% 이하 일반적 즉사 처형(EXECUTE) 기본 탑재 + 저주 보상 강화.", 100, 5, Color.FromArgb(182, 126, 228)),
      MakeClass(3, "뇌신 마검사", "STORMBLADE", "뇌전 심판", 2, "치명타 확률 +10%, 초치명타(Overcrit) 배율 2.15x, 이동속도 +6%.", 300, 10, Color.FromArgb(236, 206, 104))
    ],
    Catalog: [
      MakeShopItem(0, "강인한 성혈", "SURVIVAL", "영웅의 시작 최대 체력이 영구적으로 증가합니다.", "+10 HP", 10, 3, 2, 10, Color.FromArgb(218, 92, 106)),
      MakeShopItem(1, "왕립 성검 연마", "OFFENSE", "모든 무기의 기본 공격력 배율이 영구 상승합니다.", "+2.5% 공격력", 10, 4, 3, 0.025, Color.FromArgb(234, 186, 88)),
      MakeShopItem(2, "바람의 미스릴 각반", "MOBILITY", "기본 이동 속도와 기동력이 영구적으로 빨라집니다.", "+1.5% 이동속도", 8, 3, 2, 0.015, Color.FromArgb(118, 212, 182)),
      MakeShopItem(3, "신속의 비전 문장", "HASTE", "모든 무기의 재사용 대기시간 가속이 증가합니다.", "+2.0% 공격속도", 8, 4, 3, 0.02, Color.FromArgb(124, 192, 242)),
      MakeShopItem(4, "심안의 처형술", "CRITICAL", "치명타 확률(+1.0%)과 치명타 피해(+2.5%)가 함께 상승합니다.", "+1.0% 치명율", 8, 4, 3, 0.01, Color.FromArgb(228, 138, 82)),
      MakeShopItem(5, "축복받은 성전사 갑주", "DEFENSE", "받는 피해 감소(+0.6)와 초당 체력 재생(+0.15)이 증가합니다.", "+0.6 방어/재생", 8, 3, 2, 0.6, Color.FromArgb(148, 172, 214)),
      MakeShopItem(6, "천공의 자력 성물", "UTILITY", "아이템 흡수 반경(+12)과 경험치 획득량(+2.5%)이 증가합니다.", "+2.5% 경험치", 8, 3, 2, 0.025, Color.FromArgb(178, 134, 232)),
      MakeShopItem(7, "황금 운명의 주사위", "FORTUNE", "매 출정 시 기본 보유하는 카드 리롤/제외/잠금 횟수가 증가합니다.", "+1 리롤/제외", 5, 6, 5, 1, Color.FromArgb(238, 206, 112))
    ],

    CheckKillUnlocks: function () {
      let changed = false;
      for (let i = 0; i < this.Classes.length; i++) {
        if (!this.ClassUnlocked[i] && this.Classes[i].UnlockKills > 0 && this.TotalKills >= this.Classes[i].UnlockKills) {
          this.ClassUnlocked[i] = true;
          changed = true;
        }
      }
      if (changed) this.Save();
    },

    TryUnlockClassWithDiamonds: function (id) {
      if (id < 0 || id >= this.Classes.length) return false;
      if (this.ClassUnlocked[id]) return true;
      const cost = this.Classes[id].UnlockDiamonds;
      if (this.Diamonds < cost) return false;
      this.Diamonds -= cost;
      this.ClassUnlocked[id] = true;
      this.SelectedClass = id;
      this.Save();
      return true;
    },

    GetCost: function (id) {
      const d = this.Catalog[id];
      const lv = this.Levels[id];
      if (lv >= d.MaxLevel) return 0;
      return d.BaseCost + lv * d.StepCost;
    },

    GetTotalSpentDiamonds: function () {
      let total = 0;
      for (let id = 0; id < this.Catalog.length; id++) {
        const d = this.Catalog[id];
        const lv = this.Levels[id];
        for (let k = 0; k < lv; k++) total += d.BaseCost + k * d.StepCost;
      }
      return total;
    },

    RefundAll: function () {
      const refund = this.GetTotalSpentDiamonds();
      if (refund <= 0) return 0;
      this.Diamonds += refund;
      for (let i = 0; i < this.Levels.length; i++) this.Levels[i] = 0;
      this.Save();
      return refund;
    },

    TryUpgrade: function (id) {
      if (id < 0 || id >= this.Catalog.length) return false;
      const d = this.Catalog[id];
      if (this.Levels[id] >= d.MaxLevel) return false;
      const cost = this.GetCost(id);
      if (this.Diamonds < cost) return false;
      this.Diamonds -= cost;
      this.Levels[id]++;
      this.Save();
      return true;
    },

    AddDiamonds: function (amount) {
      if (amount <= 0) return;
      this.Diamonds += amount;
      this.Save();
    },

    RecordRun: function (sec, runKills) {
      if (sec > this.BestSurvivalSec) this.BestSurvivalSec = sec;
      this.TotalKills += Math.max(0, runKills | 0);
      this.CheckKillUnlocks();
      this.Save();
    },

    Load: function () {
      try {
        const raw = window.localStorage.getItem(SAVE_KEY);
        if (!raw) return;
        const data = JSON.parse(raw);
        if (!data || typeof data !== "object") return;
        this.Diamonds = Math.max(0, data.Diamonds | 0);
        this.BestSurvivalSec = Math.max(0, data.BestSurvivalSec | 0);
        this.TotalKills = Math.max(0, data.TotalKills | 0);
        if (typeof data.BgmVolume === "number") this.BgmVolume = ClampInt(data.BgmVolume, 0, 10);
        if (typeof data.SfxVolume === "number") this.SfxVolume = ClampInt(data.SfxVolume, 0, 10);
        this.StartFullscreen = !!data.StartFullscreen;
        if (typeof data.WindowSizePreset === "number") this.WindowSizePreset = ClampInt(data.WindowSizePreset, 0, 2);
        if (typeof data.SelectedClass === "number") this.SelectedClass = ClampInt(data.SelectedClass, 0, 3);
        if (Array.isArray(data.ClassUnlocked)) {
          for (let i = 0; i < 4; i++) if (data.ClassUnlocked[i]) this.ClassUnlocked[i] = true;
        }
        if (Array.isArray(data.Levels)) {
          for (let i = 0; i < this.Levels.length; i++) {
            this.Levels[i] = ClampInt(data.Levels[i] | 0, 0, this.Catalog[i].MaxLevel);
          }
        }
        this.ClassUnlocked[0] = true;
        this.ClassUnlocked[1] = true;
        this.CheckKillUnlocks();
        if (!this.ClassUnlocked[this.SelectedClass]) this.SelectedClass = 0;
      } catch (e) { /* localStorage unavailable */ }
    },

    Save: function () {
      try {
        const payload = {
          Diamonds: this.Diamonds,
          BestSurvivalSec: this.BestSurvivalSec,
          TotalKills: this.TotalKills,
          BgmVolume: this.BgmVolume,
          SfxVolume: this.SfxVolume,
          StartFullscreen: this.StartFullscreen,
          WindowSizePreset: this.WindowSizePreset,
          SelectedClass: this.SelectedClass,
          ClassUnlocked: this.ClassUnlocked,
          Levels: this.Levels
        };
        window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      } catch (e) { /* ignore quota / private mode */ }
    }
  };

  // ==================== SPRITE BANK (file:// SAFE COMPOSITE TINTING) ====================
  function makeFlippedCanvas(img) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.translate(c.width, 0);
    g.scale(-1, 1);
    g.drawImage(img, 0, 0);
    return c;
  }

  function makeTintedCanvas(src, r, gCol, b, alphaScale) {
    const c = document.createElement("canvas");
    c.width = src.naturalWidth || src.width;
    c.height = src.naturalHeight || src.height;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "rgba(" + r + "," + gCol + "," + b + "," + alphaScale + ")";
    g.fillRect(0, 0, c.width, c.height);
    if (alphaScale < 1.0) {
      const c2 = document.createElement("canvas");
      c2.width = c.width;
      c2.height = c.height;
      const g2 = c2.getContext("2d");
      g2.globalAlpha = alphaScale;
      g2.drawImage(c, 0, 0);
      return c2;
    }
    return c;
  }

  function makeBlendedTintCanvas(src, r, gCol, b, strength) {
    const c = document.createElement("canvas");
    c.width = src.naturalWidth || src.width;
    c.height = src.naturalHeight || src.height;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "rgba(" + r + "," + gCol + "," + b + "," + strength + ")";
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  const SpriteBank = {
    BgDungeon: null,
    UiTitleLogo: null,
    PropBrazier: [null, null],
    PropUrn: null,
    PropPillar: null,
    PropBones: null,
    PropShrine: null,
    ObsRocks: [null, null, null, null, null],
    ObsTrees: [null, null, null, null, null],
    PropFlashBrazier: null,
    PropFlashUrn: null,
    PropFlashPillar: null,

    DecalBlood: null,
    DecalBones: null,
    DecalScorch: null,

    Gems: [null, null, null],
    ItemDiamond: null,
    ItemPotion: null,
    ItemMagnet: null,
    ItemBomb: null,
    ItemChest: null,
    ItemPerkChest: null,

    FxSword: new Array(16).fill(null),
    FxSwordEvo: new Array(16).fill(null),
    FxSlash: new Array(16).fill(null),
    FxSlashEvo: new Array(16).fill(null),
    FxScythe: new Array(8).fill(null),
    FxScytheEvo: new Array(8).fill(null),
    FxMeteor: null,
    FxMeteorEvo: null,
    FxCrater: null,
    FxCraterEvo: null,
    FxLance: new Array(16).fill(null),
    FxLanceEvo: new Array(16).fill(null),
    FxDagger: new Array(16).fill(null),
    FxDaggerEvo: new Array(16).fill(null),
    FxFlail: new Array(8).fill(null),
    FxFlailEvo: new Array(8).fill(null),
    FxArrow: new Array(16).fill(null),
    FxArrowEvo: new Array(16).fill(null),
    FxBolt: new Array(16).fill(null),
    FxBoltEvo: new Array(16).fill(null),
    FxVial: null,
    FxVialEvo: null,
    FxHolyPool: null,
    FxHolyPoolEvo: null,

    HeroClasses: [[], [], [], []],
    Ghoul: [null, null],
    Bat: [null, null],
    Skel: [null, null],
    Mage: [null, null],
    Bomber: [null, null],
    Elite: [null, null],
    Boss5: [null, null],
    Boss10: [null, null],
    Boss15: [null, null],
    Spider: [null, null],
    Wraith: [null, null],
    Gargoyle: [null, null],
    Golem: [null, null],
    Reaper: [null, null],

    loadedCount: 0,
    totalCount: 0,

    _loadImg: function (relPath, onDone) {
      this.totalCount++;
      const img = new Image();
      img.onload = () => {
        this.loadedCount++;
        if (onDone) onDone(img);
      };
      img.onerror = () => {
        this.loadedCount++;
      };
      img.src = "assets/" + relPath;
    },

    _loadPair: function (relPath, makeCyan, targetArr, idx) {
      const pair = {
        Right: null,
        Left: null,
        FlashRight: null,
        FlashLeft: null,
        CyanRight: null,
        CyanLeft: null
      };
      targetArr[idx] = pair;
      this._loadImg(relPath, (img) => {
        pair.Right = img;
        pair.Left = makeFlippedCanvas(img);
        pair.FlashRight = makeTintedCanvas(img, 255, 250, 235, 1.0);
        pair.FlashLeft = makeTintedCanvas(pair.Left, 255, 250, 235, 1.0);
        if (makeCyan) {
          pair.CyanRight = makeTintedCanvas(img, 120, 195, 225, 0.45);
          pair.CyanLeft = makeTintedCanvas(pair.Left, 120, 195, 225, 0.45);
        }
      });
    },

    LoadAll: function () {
      this._loadImg("bg_dungeon.png", (img) => { this.BgDungeon = img; });
      this._loadImg("ui_title_logo.png", (img) => { this.UiTitleLogo = img; });
      this._loadImg("prop_brazier_0.png", (img) => {
        this.PropBrazier[0] = img;
        this.PropFlashBrazier = makeTintedCanvas(img, 255, 250, 235, 1.0);
      });
      this._loadImg("prop_brazier_1.png", (img) => { this.PropBrazier[1] = img; });
      this._loadImg("prop_urn.png", (img) => {
        this.PropUrn = img;
        this.PropFlashUrn = makeTintedCanvas(img, 255, 250, 235, 1.0);
      });
      this._loadImg("prop_pillar.png", (img) => {
        this.PropPillar = img;
        this.PropFlashPillar = makeTintedCanvas(img, 255, 250, 235, 1.0);
      });
      this._loadImg("prop_bones.png", (img) => { this.PropBones = img; });
      this._loadImg("prop_shrine.png", (img) => { this.PropShrine = img; });
      for (let i = 0; i < 5; i++) {
        this._loadImg("obs_rock_" + i + ".png", (img) => { this.ObsRocks[i] = img; });
        this._loadImg("obs_tree_" + i + ".png", (img) => { this.ObsTrees[i] = img; });
      }

      this._loadImg("decal_blood.png", (img) => { this.DecalBlood = img; });
      this._loadImg("decal_bones.png", (img) => { this.DecalBones = img; });
      this._loadImg("decal_scorch.png", (img) => { this.DecalScorch = img; });

      for (let i = 0; i < 3; i++) {
        this._loadImg("gem_" + i + ".png", (img) => { this.Gems[i] = img; });
      }
      this._loadImg("item_diamond.png", (img) => { this.ItemDiamond = img; });
      this._loadImg("item_potion.png", (img) => { this.ItemPotion = img; });
      this._loadImg("item_magnet.png", (img) => { this.ItemMagnet = img; });
      this._loadImg("item_bomb.png", (img) => { this.ItemBomb = img; });
      this._loadImg("item_chest.png", (img) => { this.ItemChest = img; });
      this._loadImg("item_perk_chest.png", (img) => { this.ItemPerkChest = img; });

      for (let i = 0; i < 16; i++) {
        this._loadImg("fx_sword_" + i + ".png", (img) => {
          this.FxSword[i] = img;
          this.FxSwordEvo[i] = makeBlendedTintCanvas(img, 255, 86, 112, 0.52);
        });
        this._loadImg("fx_slash_" + i + ".png", (img) => {
          this.FxSlash[i] = img;
          this.FxSlashEvo[i] = makeBlendedTintCanvas(img, 255, 206, 64, 0.62);
        });
        this._loadImg("fx_lance_" + i + ".png", (img) => {
          this.FxLance[i] = img;
          this.FxLanceEvo[i] = makeBlendedTintCanvas(img, 210, 248, 255, 0.52);
        });
        this._loadImg("fx_dagger_" + i + ".png", (img) => {
          this.FxDagger[i] = img;
          this.FxDaggerEvo[i] = makeBlendedTintCanvas(img, 255, 198, 74, 0.48);
        });
        this._loadImg("fx_arrow_" + i + ".png", (img) => {
          this.FxArrow[i] = img;
          this.FxArrowEvo[i] = makeBlendedTintCanvas(img, 255, 216, 78, 0.62);
        });
        this._loadImg("fx_bolt_" + i + ".png", (img) => {
          this.FxBolt[i] = img;
          this.FxBoltEvo[i] = makeBlendedTintCanvas(img, 255, 88, 72, 0.56);
        });
      }
      for (let i = 0; i < 8; i++) {
        this._loadImg("fx_scythe_" + i + ".png", (img) => {
          this.FxScythe[i] = img;
          this.FxScytheEvo[i] = makeBlendedTintCanvas(img, 242, 62, 118, 0.58);
        });
        this._loadImg("fx_flail_" + i + ".png", (img) => {
          this.FxFlail[i] = img;
          this.FxFlailEvo[i] = makeBlendedTintCanvas(img, 255, 204, 68, 0.58);
        });
      }
      this._loadImg("fx_meteor.png", (img) => {
        this.FxMeteor = img;
        this.FxMeteorEvo = makeBlendedTintCanvas(img, 255, 224, 108, 0.58);
      });
      this._loadImg("fx_crater.png", (img) => {
        this.FxCrater = img;
        this.FxCraterEvo = makeBlendedTintCanvas(img, 255, 186, 72, 0.45);
      });
      this._loadImg("fx_vial.png", (img) => {
        this.FxVial = img;
        this.FxVialEvo = makeBlendedTintCanvas(img, 255, 224, 118, 0.55);
      });
      this._loadImg("fx_holy_pool.png", (img) => {
        this.FxHolyPool = img;
        this.FxHolyPoolEvo = makeBlendedTintCanvas(img, 255, 214, 92, 0.56);
      });

      const classPrefixes = ["knight", "hero_berserker", "hero_dark", "hero_storm"];
      for (let c = 0; c < 4; c++) {
        this.HeroClasses[c] = new Array(4);
        for (let i = 0; i < 4; i++) {
          this._loadPair(classPrefixes[c] + "_" + i + ".png", true, this.HeroClasses[c], i);
        }
      }

      for (let i = 0; i < 2; i++) {
        this._loadPair("ghoul_" + i + ".png", false, this.Ghoul, i);
        this._loadPair("bat_" + i + ".png", false, this.Bat, i);
        this._loadPair("skel_" + i + ".png", false, this.Skel, i);
        this._loadPair("mage_" + i + ".png", false, this.Mage, i);
        this._loadPair("bomber_" + i + ".png", false, this.Bomber, i);
        this._loadPair("elite_" + i + ".png", false, this.Elite, i);
        this._loadPair("boss5_" + i + ".png", false, this.Boss5, i);
        this._loadPair("boss10_" + i + ".png", false, this.Boss10, i);
        this._loadPair("boss15_" + i + ".png", false, this.Boss15, i);
        this._loadPair("spider_" + i + ".png", false, this.Spider, i);
        this._loadPair("wraith_" + i + ".png", false, this.Wraith, i);
        this._loadPair("gargoyle_" + i + ".png", false, this.Gargoyle, i);
        this._loadPair("golem_" + i + ".png", false, this.Golem, i);
        this._loadPair("reaper_" + i + ".png", false, this.Reaper, i);
      }
    }
  };

  window.AbyssCore = {
    VW, VH, MAX_BONUS_PROJECTILES,
    GameState, EnemyKind,
    Sin, Cos, Sqrt, Atan2, Clamp, ClampInt, DistSq, Dist, Snap2,
    MakeCellKey, FormatTime, AngleToDir16,
    Color, SafeColor,
    BattleDecal, DestructibleProp, SolidObstacle, BlessingShrine,
    WeaponState, UpgradeCard, Enemy, Projectile, HazardZone,
    LightningArc, RingBurstFX, Gem, FloatingText, Particle, AfterImage
  };
  window.SaveSystem = SaveSystem;
  window.SpriteBank = SpriteBank;
})();
