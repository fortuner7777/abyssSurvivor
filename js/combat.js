/* =========================================================================
 * Abyss Survivor v7.2 (Web Edition) - js/combat.js
 * - Main Game Object, State, 10-Weapon Catalog & Synergy Evolutions
 * - Input Handlers (Keyboard, Mouse, Responsive Canvas Scaling, Fullscreen)
 * - Main rAF Loop, Micro-Hitstop, Boss Slow-Mo, Dash & Just Dodge
 * - Solid Terrain Collisions, 10 Weapons, Projectiles, Hazards, Combat & FX
 * ========================================================================= */
(function () {
  "use strict";

  const {
    VW, VH, MAX_BONUS_PROJECTILES,
    GameState, EnemyKind,
    Sin, Cos, Sqrt, Atan2, Clamp, ClampInt, DistSq, Dist, Snap2, FormatTime,
    Color, BattleDecal, WeaponState, Projectile, HazardZone,
    LightningArc, RingBurstFX, Gem, FloatingText, Particle, AfterImage
  } = window.AbyssCore;

  const SaveSystem = window.SaveSystem;
  const AudioEngine = window.AudioEngine;
  const SpriteBank = window.SpriteBank;

  const EMBER_COUNT = 34;

  function Rect(x, y, w, h) {
    return {
      X: x, Y: y, Width: w, Height: h,
      Right: x + w, Bottom: y + h,
      Contains: function (px, py) {
        return px >= x && px <= x + w && py >= y && py <= y + h;
      }
    };
  }

  const Game = {
    VW: VW,
    VH: VH,
    EMBER_COUNT: EMBER_COUNT,
    canvas: null,
    ctx: null,
    startTimeSec: 0,
    lastFrameMs: 0,

    // Core UI & Display state
    state: GameState.MainMenu,
    optionsReturnState: GameState.MainMenu,
    isFullscreen: false,
    codexPage: 0,
    codexPageBtnHovered: -1,
    menuSelectedIndex: 0,
    menuFeedbackText: "",
    menuFeedbackTimer: 0,
    shopHoveredIndex: -1,
    shopBackHovered: false,
    shopRefundHovered: false,
    shopFeedbackText: "",
    shopFeedbackTimer: 0,
    optBackHovered: false,
    pauseTabIndex: 0,
    pauseBtnHovered: -1,
    pauseTabHovered: -1,
    codexBackHovered: false,

    // Embers
    emberX: new Float32Array(EMBER_COUNT),
    emberY: new Float32Array(EMBER_COUNT),
    emberVy: new Float32Array(EMBER_COUNT),
    emberVx: new Float32Array(EMBER_COUNT),
    emberSize: new Float32Array(EMBER_COUNT),

    // Input state
    keyW: false, keyA: false, keyS: false, keyD: false,
    keyUp: false, keyDown: false, keyLeft: false, keyRight: false,
    mouseLeftDown: false,
    manualAimToggle: false,
    mouseVirtualX: 800,
    mouseVirtualY: 450,
    hoveredCardIndex: -1,
    cardOpenAnim: 1,

    // Player & Combat stats
    activeClassId: 0,
    px: 0, py: 0,
    facingX: 1, facingY: 0,
    playerFacingRight: true,
    playerMoving: false,
    walkAnimTimer: 0,
    playerRadius: 16,
    hp: 120, maxHp: 120,
    hpRegen: 0.45,
    armor: 0,
    moveSpeed: 244,
    dmgMult: 1.0,
    cdrMult: 1.0,
    bonusProjectiles: 0,
    critChance: 0.08,
    critMult: 1.65,
    overcritMult: 1.85,
    executeThreshold: 0,
    areaMult: 1.0,
    bonusPierce: 0,
    pickupRadius: 128,
    expMult: 1.0,
    vampChance: 0,
    projSpeedMult: 1.0,
    thornsDmg: 0,
    durationMult: 1.0,
    knockbackMult: 1.0,
    bossDmgMult: 1.0,
    luckBonus: 0,
    invulnBonus: 0,
    curseEnemySpeedMult: 1.0,
    curseEnemyDmgMult: 1.0,

    // Progression & Meta
    maxWeaponSlots: 4,
    extraWeaponSlotOffered: false,
    extraWeaponSlotGranted: false,
    level: 1,
    exp: 0, expToNext: 24,
    rerolls: 3, banishes: 2, locks: 2,
    kills: 0,
    runDiamonds: 0,
    cardChoiceCount: 3,
    reviveTokens: 0,
    enemyDensityMult: 1.0,
    extraDiamondChance: 0,
    overtimeMode: false,
    runRecorded: false,

    passiveRanks: new Array(19).fill(0),
    banishedKeys: {},
    lockedCards: [],

    // Combo, Hitstop, Slow-mo
    comboCount: 0,
    maxCombo: 0,
    comboTimer: 0,
    comboMaxTime: 4.0,
    soulBombFlashTimer: 0,
    hitstopTimer: 0,
    hitstopCooldown: 0,
    slowMoTimer: 0,
    perfectDashBuffTimer: 0,
    bossPhase2Vignette: 0,

    // Modal queue & victory
    pendingModals: [],
    pendingVictoryPrompt: false,

    // Dash & invuln
    dashCooldown: 0,
    dashMaxCooldown: 2.2,
    dashTimer: 0,
    dashAfterImageAcc: 0,
    dashVx: 0, dashVy: 0,
    invulnTimer: 0,

    // Timers & Boss flags
    elapsedTime: 0,
    spawnAcc: 0,
    batSwarmTimer: 20,
    eliteTimer: 48,
    perkChestTimer: 30,
    shrineSpawnTimer: 44,
    overtimeBossTimer: 150,
    boss5Spawned: false, boss10Spawned: false, boss15Spawned: false,
    boss15DefeatedPromptShown: false,
    bossWarningTimer: 0,
    bossWarningText: "",
    screenShake: 0,

    // Weapon angles
    bladeOrbitAngle: 0,
    sanctuaryAngle: 0,
    auraTickTimer: 0,

    // Entity collections
    weapons: [],
    ownedRelics: [],
    activeProps: [],
    solidObstacles: [],
    spawnedObstacleCells: {},
    shrines: [],
    decals: [],
    spawnedPropCells: {},
    brokenPropCells: {},
    enemies: [],
    projectiles: [],
    hazards: [],
    arcs: [],
    ringBursts: [],
    gems: [],
    texts: [],
    particles: [],
    afterImages: [],
    currentCards: [],

    // ==================== HELPERS ====================
    GetAppSeconds: function () {
      return (performance.now() - this.startTimeSec) * 0.001;
    },

    RandRange: function (mn, mx) {
      return mn + Math.random() * (mx - mn);
    },

    RollTenth: function (mn, mx) {
      const iMin = Math.round(mn * 10);
      const iMax = Math.round(mx * 10);
      if (iMax <= iMin) return iMin / 10;
      return (iMin + Math.floor(Math.random() * (iMax - iMin + 1))) / 10;
    },

    CountOwnedWeapons: function () {
      let cnt = 0;
      for (let i = 0; i < this.weapons.length; i++) {
        if (this.weapons[i].Level > 0) cnt++;
      }
      return cnt;
    },

    // ==================== CANVAS & DISPLAY SCALING ====================
    ResizeCanvas: function () {
      if (!this.canvas) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const aspect = VW / VH;

      let maxW = vw;
      let maxH = vh;
      if (!this.isFullscreen) {
        const preset = SaveSystem.WindowSizePreset;
        const pW = preset === 0 ? 1280 : (preset === 1 ? 1600 : 1920);
        const pH = preset === 0 ? 720 : (preset === 1 ? 900 : 1080);
        maxW = Math.min(vw, pW);
        maxH = Math.min(vh, pH);
      }

      let w = maxW;
      let h = w / aspect;
      if (h > maxH) {
        h = maxH;
        w = h * aspect;
      }
      this.canvas.style.width = Math.floor(w) + "px";
      this.canvas.style.height = Math.floor(h) + "px";
    },

    ApplyWindowPreset: function (preset, save) {
      SaveSystem.WindowSizePreset = ClampInt(preset, 0, 2);
      if (save) SaveSystem.Save();
      this.ResizeCanvas();
    },

    SetDisplayMode: function (fullscreen, save) {
      this.isFullscreen = !!fullscreen;
      if (fullscreen) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } else {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      }
      if (save) {
        SaveSystem.StartFullscreen = this.isFullscreen;
        SaveSystem.Save();
      }
      this.ResizeCanvas();
    },

    ToggleFullscreen: function () {
      this.SetDisplayMode(!this.isFullscreen, true);
    },

    ToVirtualPoint: function (clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const cw = Math.max(1, rect.width);
      const ch = Math.max(1, rect.height);
      return {
        X: (clientX - rect.left) * (VW / cw),
        Y: (clientY - rect.top) * (VH / ch)
      };
    },

    // ==================== UI LAYOUT GEOMETRY (1600x900) ====================
    GetClassCardRect: function (idx) {
      const cw = 266, ch = 128, gap = 18;
      const totalW = cw * 4 + gap * 3;
      const startX = (VW - totalW) * 0.5;
      return Rect(startX + idx * (cw + gap), 252, cw, ch);
    },

    GetMenuButtonRect: function (idx) {
      const bw = 430, bh = 52, gap = 11;
      return Rect((VW - bw) * 0.5, 442 + idx * (bh + gap), bw, bh);
    },

    GetPauseTabRect: function (tabIdx) {
      const tw = 310, th = 46, gap = 18;
      const startX = VW * 0.5 - (tw * 2 + gap) * 0.5;
      return Rect(startX + tabIdx * (tw + gap), 118, tw, th);
    },

    GetPauseActionBtnRect: function (btnIdx) {
      const col = btnIdx % 2;
      const row = (btnIdx / 2) | 0;
      const bw = 304, bh = 54, gx = 16, gy = 14;
      return Rect(832 + col * (bw + gx), 584 + row * (bh + gy), bw, bh);
    },

    GetCodexBackRect: function () { return Rect(VW * 0.5 - 170, 796, 340, 54); },
    GetCodexPageBtnRect: function (dir) {
      return dir === 0 ? Rect(VW * 0.5 - 430, 798, 220, 50) : Rect(VW * 0.5 + 210, 798, 220, 50);
    },

    GetShopCardRect: function (idx) {
      const col = idx % 4;
      const row = (idx / 4) | 0;
      const cw = 342, ch = 248, gapX = 24, gapY = 24;
      const totalW = cw * 4 + gapX * 3;
      const startX = (VW - totalW) * 0.5;
      return Rect(startX + col * (cw + gapX), 210 + row * (ch + gapY), cw, ch);
    },

    GetShopRefundRect: function () { return Rect(VW * 0.5 - 310, 772, 280, 54); },
    GetShopBackRect: function () { return Rect(VW * 0.5 + 30, 772, 280, 54); },

    GetOptionModeBtnRect: function (modeIdx) { return Rect(VW * 0.5 - 40 + modeIdx * 195, 258, 180, 48); },
    GetOptionResBtnRect: function (resIdx) { return Rect(VW * 0.5 - 40 + resIdx * 130, 336, 120, 44); },
    GetVolumeMinusRect: function (row) { return Rect(VW * 0.5 - 105, row === 0 ? 452 : 552, 48, 46); },
    GetVolumePlusRect: function (row) { return Rect(VW * 0.5 + 315, row === 0 ? 452 : 552, 48, 46); },
    GetVolumeStepRect: function (row, stepIdx) { return Rect(VW * 0.5 - 46 + stepIdx * 32, row === 0 ? 454 : 554, 27, 42); },
    GetOptionBackRect: function () { return Rect(VW * 0.5 - 150, 690, 300, 54); },

    GetCardRect: function (idx) {
      const count = Math.max(1, this.currentCards.length);
      const cardW = count <= 3 ? 336 : (count === 4 ? 296 : 254);
      const cardH = 486;
      const gap = count <= 3 ? 36 : (count === 4 ? 26 : 18);
      const totalW = cardW * count + gap * (count - 1);
      const startX = (VW - totalW) * 0.5;
      return Rect(startX + idx * (cardW + gap), 178, cardW, cardH);
    },

    GetCardBanishBtnRect: function (idx) {
      const rc = this.GetCardRect(idx);
      const bw = (rc.Width - 36) * 0.5;
      return Rect(rc.X + 14, rc.Bottom - 40, bw, 28);
    },

    GetCardLockBtnRect: function (idx) {
      const rc = this.GetCardRect(idx);
      const bw = (rc.Width - 36) * 0.5;
      return Rect(rc.X + 22 + bw, rc.Bottom - 40, bw, 28);
    },

    GetRerollButtonRect: function () { return Rect(VW * 0.5 - 150, 706, 300, 52); },

    HitTestCard: function (vx, vy) {
      for (let i = 0; i < this.currentCards.length; i++) {
        if (this.GetCardRect(i).Contains(vx, vy)) return i;
      }
      return -1;
    },

    // ==================== EMBERS, WEAPONS & RUN INIT ====================
    InitMenuEmbers: function () {
      for (let i = 0; i < EMBER_COUNT; i++) {
        this.emberX[i] = this.RandRange(0, VW);
        this.emberY[i] = this.RandRange(0, VH);
        this.emberVy[i] = this.RandRange(24, 68);
        this.emberVx[i] = this.RandRange(-14, 14);
        this.emberSize[i] = (i % 3 === 0) ? 4 : 2.5;
      }
    },

    UpdateMenuEmbers: function (dt) {
      const nowS = this.GetAppSeconds();
      for (let i = 0; i < EMBER_COUNT; i++) {
        this.emberY[i] -= this.emberVy[i] * dt;
        this.emberX[i] += (this.emberVx[i] + Sin(nowS * 1.8 + i) * 10) * dt;
        if (this.emberY[i] < -12) {
          this.emberY[i] = VH + this.RandRange(8, 45);
          this.emberX[i] = this.RandRange(60, VW - 60);
        }
      }
    },

    MakeWeapon: function (id, name, awkName, synId, synName, desc, evoDesc, col) {
      const w = new WeaponState();
      w.Id = id;
      w.Name = name;
      w.AwakenedName = awkName;
      w.SynergyPassiveId = synId;
      w.SynergyPassiveName = synName;
      w.Desc = desc;
      w.EvolvedEffectDesc = evoDesc;
      w.ThemeColor = col;
      return w;
    },

    InitWeaponCatalog: function () {
      this.weapons = [
        this.MakeWeapon(0, "성검 검기", "참철검파", 3, "예리한 직감",
          "성검을 휘둘러 적과 사물을 베어내는 도트 초승달 검기를 날립니다.",
          "황금 참철 검기 · 관통력 +3 · 범위/공속 강화 · HP 12% 이하 일반적 즉사 처형 개방!",
          Color.FromArgb(130, 192, 224)),
        this.MakeWeapon(1, "환영 성검", "폭풍의 원탁검", 1, "신속의 각인",
          "고대 룬 성검들이 기사 주변 궤도를 돌며 접근하는 적들을 베어 넘깁니다.",
          "회전 속도 1.35배 증가 · 성검 크기 확대 · 외곽 홍련 검기 고리 광역 피해 강화!",
          Color.FromArgb(132, 198, 174)),
        this.MakeWeapon(2, "뇌전 심판", "뇌신의 천벌", 2, "다중 검기",
          "하늘에서 도트 낙뢰를 꽂고 주변 적들에게 연쇄 번개를 전이시킵니다.",
          "황금빛 대형 천벌 낙뢰 · 번개 굵기 대폭 강화 · 동시 낙뢰 추가 및 연쇄 피해 증폭!",
          Color.FromArgb(222, 198, 112)),
        this.MakeWeapon(3, "사신의 대낫", "영혼 수확자", 5, "성기사의 심장",
          "적진을 관통한 뒤 부메랑처럼 되돌아오는 거대한 해골 대낫을 던집니다.",
          "핏빛 영혼 대낫 · 범위/공속/피해량 강화 · 적 처치 시 체력 흡혈 +4% 영구 획득!",
          Color.FromArgb(174, 134, 208)),
        this.MakeWeapon(4, "홍련의 운석", "태양풍 대폭격", 7, "성역 증폭기",
          "상공에서 화염 운석을 낙하시켜 분화구와 지속 화염 지대를 남깁니다.",
          "태양풍 대폭발 · 폭발 반경 및 피해량 확대 · 용암 화염 지대 지속시간 +1.4초!",
          Color.FromArgb(214, 122, 72)),
        this.MakeWeapon(5, "성기사의 성역", "절대영도 성역", 6, "미스릴 판금갑옷",
          "발밑에 은은한 8각 성역 룬을 펼쳐 적들을 둔화시키고 지속 정화합니다.",
          "초광역 성역 확장 · 방어력(Armor) 비례 추가 피해 · 타격 시 체력 회복 확률 9%!",
          Color.FromArgb(124, 166, 214)),
        this.MakeWeapon(6, "혹한의 창", "영구동토의 창", 4, "질풍의 각반",
          "적을 꿰뚫고 둔화시키며 명중 시 얼음 파편으로 분열하는 냉기 창을 투척합니다.",
          "거대 빙결 창 · 빙결 둔화 2.4초 강화 · 명중할 때마다 5방향 서리 파편 사방 분열!",
          Color.FromArgb(148, 224, 248)),
        this.MakeWeapon(7, "핏빛 단검", "천개의 혈인", 0, "무력의 문장",
          "가까운 적을 추적해 빠르게 꽂히며 높은 추가 치명타를 지닌 암살 단검을 연사합니다.",
          "초고속 혈인 난사 · 추가 치명타 확률 +22% · 단검 치명타 적중 시 소량 체력 흡수!",
          Color.FromArgb(218, 76, 94)),
        this.MakeWeapon(8, "성수의 병", "정화의 성화", 8, "현자의 고서",
          "적 무리 위로 성수 병을 던져 깨뜨려 십자가 모양의 푸른 성화 지대를 만듭니다.",
          "황금빛 대형 십자가 성화 · 지속시간 +1.6초 · 성화 속 적 처치 경험치 +25%!",
          Color.FromArgb(108, 198, 242)),
        this.MakeWeapon(9, "심판의 대철퇴", "파멸의 성철퇴", 0, "무력의 문장",
          "강력한 넉백으로 적진을 돌파하며 주기적으로 지진 충격파를 일으키는 거대 철퇴를 던집니다.",
          "황금 파멸 철퇴 · 매 타격마다 광역 지진 충격파 발동 · 압도적인 넉백과 분쇄 피해!",
          Color.FromArgb(216, 184, 108)),
        this.MakeWeapon(10, "사냥꾼의 장궁", "성광의 천궁", 9, "매의 눈",
          "가장 가까운 적을 향해 빠르고 정밀한 은빛 화살을 부채꼴로 연사합니다.",
          "황금 성광 화살 난사 · 화살 명중 시 성광 폭발 · 높은 치명타 확률과 빠른 연사력!",
          Color.FromArgb(142, 228, 206)),
        this.MakeWeapon(11, "중장 석궁", "심판의 발리스타", 10, "관통의 화살촉",
          "적 대열을 일직선으로 꿰뚫는 묵직한 강철 볼트를 발사해 강한 넉백과 치명타를 입힙니다.",
          "진홍·황금 공성 발리스타 · 초고속 2연사 & 관통마다 폭발 충격파 · 막대한 관통 피해!",
          Color.FromArgb(228, 186, 112))
      ];
    },

    CheckWeaponEvolutions: function () {
      for (let i = 0; i < this.weapons.length; i++) {
        const w = this.weapons[i];
        if (w.Level >= 8 && !w.Evolved && this.passiveRanks[w.SynergyPassiveId] >= 1) {
          w.Evolved = true;
          AudioEngine.PlayJackpot();
          this.screenShake = 12;
          this.AddFloatingText("★ 궁극 진화! [" + w.AwakenedName + "] 각성! ★", this.px, this.py - 56, Color.FromArgb(248, 212, 108), true);
          this.AddRingBurst(0, this.px, this.py, 20, 220, 0, 0.35, w.ThemeColor);
          if (w.Id === 0) this.executeThreshold = Math.max(this.executeThreshold, 0.12);
          if (w.Id === 3) this.vampChance += 0.04;
          if (w.Id === 8) this.expMult += 0.08;
          if (w.Id === 10) this.critChance += 0.05;
          if (w.Id === 11) this.bonusPierce += 1;
        }
      }
    },

    ResetRun: function () {
      this.InitWeaponCatalog();
      this.activeClassId = ClampInt(SaveSystem.SelectedClass, 0, 3);
      const cls = SaveSystem.Classes[this.activeClassId];
      this.weapons[cls.StartWeaponId].Level = 1;

      this.px = 0; this.py = 0;
      this.facingX = 1; this.facingY = 0;
      this.playerFacingRight = true;
      this.playerMoving = false;
      this.walkAnimTimer = 0;

      const lvHp = SaveSystem.Levels[0];
      const lvAtk = SaveSystem.Levels[1];
      const lvSpd = SaveSystem.Levels[2];
      const lvCdr = SaveSystem.Levels[3];
      const lvCrit = SaveSystem.Levels[4];
      const lvDef = SaveSystem.Levels[5];
      const lvMag = SaveSystem.Levels[6];
      const lvFort = SaveSystem.Levels[7];

      this.maxHp = 120 + lvHp * 10;
      this.hpRegen = 0.45 + lvDef * 0.15;
      this.armor = lvDef * 0.6;
      this.moveSpeed = 244 * (1 + lvSpd * 0.015);
      this.dmgMult = 1.0 + lvAtk * 0.025;
      this.cdrMult = 1.0 + lvCdr * 0.020;
      this.bonusProjectiles = 0;
      this.critChance = 0.08 + lvCrit * 0.010;
      this.critMult = 1.65 + lvCrit * 0.025;
      this.overcritMult = 1.85;
      this.executeThreshold = 0;
      this.areaMult = 1.0;
      this.bonusPierce = 0;
      this.pickupRadius = 128 + lvMag * 12;
      this.expMult = 1.0 + lvMag * 0.025;
      this.vampChance = 0;
      this.projSpeedMult = 1.0;
      this.thornsDmg = 0;
      this.durationMult = 1.0;
      this.knockbackMult = 1.0;
      this.bossDmgMult = 1.0;
      this.luckBonus = 0;
      this.invulnBonus = 0;

      this.maxWeaponSlots = 4;
      this.extraWeaponSlotOffered = false;
      this.extraWeaponSlotGranted = false;
      this.codexPage = 0;

      if (this.activeClassId === 0) {
        this.maxHp += 22;
        this.armor += 2.2;
      } else if (this.activeClassId === 1) {
        this.vampChance += 0.045;
        this.dmgMult += 0.04;
      } else if (this.activeClassId === 2) {
        this.executeThreshold = 0.12;
        this.critMult += 0.10;
      } else if (this.activeClassId === 3) {
        this.critChance += 0.10;
        this.overcritMult = 2.15;
        this.moveSpeed *= 1.06;
      }
      this.hp = this.maxHp;

      this.curseEnemySpeedMult = 1.0;
      this.curseEnemyDmgMult = 1.0;

      this.level = 1;
      this.exp = 0;
      this.expToNext = 24;
      this.rerolls = 3 + lvFort;
      this.banishes = 2 + lvFort;
      this.locks = 2 + lvFort;
      this.kills = 0;
      this.runDiamonds = 0;
      this.cardChoiceCount = 3;
      this.reviveTokens = 0;
      this.enemyDensityMult = 1.0;
      this.extraDiamondChance = 0;
      this.overtimeMode = false;
      this.runRecorded = false;

      this.passiveRanks = new Array(19).fill(0);
      this.banishedKeys = {};
      this.lockedCards = [];

      this.comboCount = 0;
      this.maxCombo = 0;
      this.comboTimer = 0;
      this.comboMaxTime = 4.0;
      this.soulBombFlashTimer = 0;
      this.hitstopTimer = 0;
      this.hitstopCooldown = 0;
      this.slowMoTimer = 0;
      this.perfectDashBuffTimer = 0;
      this.bossPhase2Vignette = 0;

      this.pendingModals = [];
      this.pendingVictoryPrompt = false;

      this.dashMaxCooldown = 2.2;
      this.dashCooldown = 0;
      this.dashTimer = 0;
      this.dashAfterImageAcc = 0;
      this.invulnTimer = 0;

      this.elapsedTime = 0;
      this.spawnAcc = 0;
      this.batSwarmTimer = 20;
      this.eliteTimer = 48;
      this.perkChestTimer = 30;
      this.shrineSpawnTimer = 44;
      this.overtimeBossTimer = 150;
      this.boss5Spawned = false;
      this.boss10Spawned = false;
      this.boss15Spawned = false;
      this.boss15DefeatedPromptShown = false;
      this.bossWarningTimer = 0;
      this.bossWarningText = "";
      this.screenShake = 0;

      this.bladeOrbitAngle = 0;
      this.sanctuaryAngle = 0;
      this.auraTickTimer = 0;

      this.ownedRelics = [];
      this.activeProps = [];
      this.solidObstacles = [];
      this.spawnedObstacleCells = {};
      this.shrines = [];
      this.decals = [];
      this.spawnedPropCells = {};
      this.brokenPropCells = {};
      this.enemies = [];
      this.projectiles = [];
      this.hazards = [];
      this.arcs = [];
      this.ringBursts = [];
      this.gems = [];
      this.texts = [];
      this.particles = [];
      this.afterImages = [];
      this.currentCards = [];

      AudioEngine.SetBossMusic(false);
      if (this.SyncWorldPropsAroundPlayer) this.SyncWorldPropsAroundPlayer();
    },

    FinishAndRecordRun: function () {
      if (!this.runRecorded) {
        this.runRecorded = true;
        SaveSystem.RecordRun(this.elapsedTime | 0, this.kills);
      }
      AudioEngine.SetBossMusic(false);
    },

    // ==================== MENU & SHOP ACTIONS ====================
    TrySelectOrUnlockClass: function (cid) {
      if (SaveSystem.ClassUnlocked[cid]) {
        SaveSystem.SelectedClass = cid;
        SaveSystem.Save();
        AudioEngine.PlayClick();
        this.menuFeedbackText = "출정 영웅 변경: [" + SaveSystem.Classes[cid].Name + "] - " + SaveSystem.Classes[cid].PassiveDesc;
        this.menuFeedbackTimer = 3.5;
      } else {
        if (SaveSystem.TryUnlockClassWithDiamonds(cid)) {
          AudioEngine.PlayJackpot();
          this.menuFeedbackText = "★ 영웅 해금 완료! [" + SaveSystem.Classes[cid].Name + "]로 즉시 출정할 수 있습니다! ★";
          this.menuFeedbackTimer = 4.0;
        } else {
          const c = SaveSystem.Classes[cid];
          AudioEngine.PlayClick();
          this.menuFeedbackText = "[" + c.Name + "] 잠김: 누적 " + c.UnlockKills + "킬 달성 또는 수정 " + c.UnlockDiamonds + "개로 해금 가능!";
          this.menuFeedbackTimer = 3.5;
        }
      }
    },

    ExecuteMenuAction: function (idx) {
      AudioEngine.PlayClick();
      if (idx === 0) {
        this.ResetRun();
        this.state = GameState.Playing;
      } else if (idx === 1) {
        this.shopFeedbackText = "배경 오브젝트(화로·항아리·기둥)를 파괴해 얻은 수정으로 영구 강화하세요.";
        this.shopFeedbackTimer = 4.5;
        this.state = GameState.Shop;
      } else if (idx === 2) {
        this.state = GameState.Codex;
      } else if (idx === 3) {
        this.optionsReturnState = GameState.MainMenu;
        this.state = GameState.Options;
      } else if (idx === 4) {
        SaveSystem.Save();
        this.menuFeedbackText = "웹 에디션에서는 브라우저 탭을 닫아 종료할 수 있습니다. (진행 상황 자동 저장 완료!)";
        this.menuFeedbackTimer = 3.8;
      }
    },

    TryBuyShopUpgrade: function (id) {
      const d = SaveSystem.Catalog[id];
      if (SaveSystem.Levels[id] >= d.MaxLevel) {
        this.shopFeedbackText = "[" + d.Name + "] 이미 최고 단계(MAX)에 도달했습니다!";
        this.shopFeedbackTimer = 2.5;
        AudioEngine.PlayClick();
        return;
      }
      const cost = SaveSystem.GetCost(id);
      if (SaveSystem.Diamonds < cost) {
        this.shopFeedbackText = "수정이 부족합니다! (필요: " + cost + "개 / 보유: " + SaveSystem.Diamonds + "개)";
        this.shopFeedbackTimer = 2.5;
        AudioEngine.PlayClick();
        return;
      }
      if (SaveSystem.TryUpgrade(id)) {
        AudioEngine.PlayBuy();
        this.shopFeedbackText = "★ [" + d.Name + "] Lv." + SaveSystem.Levels[id] + " 강화 완료! (자동 저장됨)";
        this.shopFeedbackTimer = 3.0;
      }
    },

    HandleOptionsClick: function (vx, vy) {
      if (this.GetOptionModeBtnRect(0).Contains(vx, vy)) { this.SetDisplayMode(false, true); AudioEngine.PlayClick(); return; }
      if (this.GetOptionModeBtnRect(1).Contains(vx, vy)) { this.SetDisplayMode(true, true); AudioEngine.PlayClick(); return; }
      for (let r = 0; r < 3; r++) {
        if (this.GetOptionResBtnRect(r).Contains(vx, vy)) {
          if (this.isFullscreen) this.SetDisplayMode(false, true);
          this.ApplyWindowPreset(r, true);
          AudioEngine.PlayClick();
          return;
        }
      }
      if (this.GetVolumeMinusRect(0).Contains(vx, vy)) { AudioEngine.SetBgmVolume(SaveSystem.BgmVolume - 1); AudioEngine.PlayClick(); return; }
      if (this.GetVolumePlusRect(0).Contains(vx, vy)) { AudioEngine.SetBgmVolume(SaveSystem.BgmVolume + 1); AudioEngine.PlayClick(); return; }
      if (this.GetVolumeMinusRect(1).Contains(vx, vy)) { AudioEngine.SetSfxVolume(SaveSystem.SfxVolume - 1); AudioEngine.PlayHitSample(); return; }
      if (this.GetVolumePlusRect(1).Contains(vx, vy)) { AudioEngine.SetSfxVolume(SaveSystem.SfxVolume + 1); AudioEngine.PlayHitSample(); return; }

      for (let s = 0; s <= 10; s++) {
        if (this.GetVolumeStepRect(0, s).Contains(vx, vy)) { AudioEngine.SetBgmVolume(s); AudioEngine.PlayClick(); return; }
        if (this.GetVolumeStepRect(1, s).Contains(vx, vy)) { AudioEngine.SetSfxVolume(s); AudioEngine.PlayHitSample(); return; }
      }
      if (this.GetOptionBackRect().Contains(vx, vy)) {
        AudioEngine.PlayClick();
        this.state = this.optionsReturnState;
      }
    },

    AdvanceTimeDebug: function (deltaSec, label) {
      this.elapsedTime += deltaSec;
      AudioEngine.PlayClick();
      this.AddFloatingText(label + " -> " + FormatTime(this.elapsedTime), this.px, this.py - 44, Color.FromArgb(238, 206, 112), true);
    },

    // ==================== INPUT HANDLERS ====================
    BindInputEvents: function () {
      const c = this.canvas;
      c.addEventListener("contextmenu", (e) => e.preventDefault());

      c.addEventListener("mousemove", (e) => {
        const vp = this.ToVirtualPoint(e.clientX, e.clientY);
        this.mouseVirtualX = vp.X;
        this.mouseVirtualY = vp.Y;

        if (this.state === GameState.MainMenu) {
          for (let i = 0; i < 5; i++) {
            if (this.GetMenuButtonRect(i).Contains(vp.X, vp.Y)) {
              this.menuSelectedIndex = i;
              break;
            }
          }
        } else if (this.state === GameState.Codex) {
          this.codexBackHovered = this.GetCodexBackRect().Contains(vp.X, vp.Y);
          this.codexPageBtnHovered = this.GetCodexPageBtnRect(0).Contains(vp.X, vp.Y) ? 0
            : (this.GetCodexPageBtnRect(1).Contains(vp.X, vp.Y) ? 1 : -1);
        } else if (this.state === GameState.Paused) {
          this.pauseTabHovered = -1;
          for (let t = 0; t < 2; t++) {
            if (this.GetPauseTabRect(t).Contains(vp.X, vp.Y)) { this.pauseTabHovered = t; break; }
          }
          this.pauseBtnHovered = -1;
          if (this.pauseTabIndex === 0) {
            for (let b = 0; b < 4; b++) {
              if (this.GetPauseActionBtnRect(b).Contains(vp.X, vp.Y)) { this.pauseBtnHovered = b; break; }
            }
          } else {
            this.codexBackHovered = this.GetCodexBackRect().Contains(vp.X, vp.Y);
            this.codexPageBtnHovered = this.GetCodexPageBtnRect(0).Contains(vp.X, vp.Y) ? 0
              : (this.GetCodexPageBtnRect(1).Contains(vp.X, vp.Y) ? 1 : -1);
          }
        } else if (this.state === GameState.Shop) {
          this.shopHoveredIndex = -1;
          for (let i = 0; i < SaveSystem.Catalog.length; i++) {
            if (this.GetShopCardRect(i).Contains(vp.X, vp.Y)) { this.shopHoveredIndex = i; break; }
          }
          this.shopRefundHovered = this.GetShopRefundRect().Contains(vp.X, vp.Y);
          this.shopBackHovered = this.GetShopBackRect().Contains(vp.X, vp.Y);
        } else if (this.state === GameState.Options) {
          this.optBackHovered = this.GetOptionBackRect().Contains(vp.X, vp.Y);
        } else if (this.state === GameState.LevelUp || this.state === GameState.RelicSelect || this.state === GameState.PerkSelect) {
          this.hoveredCardIndex = this.HitTestCard(vp.X, vp.Y);
        } else {
          this.hoveredCardIndex = -1;
        }
      });

      c.addEventListener("mousedown", (e) => {
        AudioEngine.Unlock();
        const vp = this.ToVirtualPoint(e.clientX, e.clientY);
        this.mouseVirtualX = vp.X;
        this.mouseVirtualY = vp.Y;

        if (this.state === GameState.MainMenu) {
          if (e.button === 0) {
            for (let cid = 0; cid < 4; cid++) {
              if (this.GetClassCardRect(cid).Contains(vp.X, vp.Y)) {
                this.TrySelectOrUnlockClass(cid);
                return;
              }
            }
            for (let i = 0; i < 5; i++) {
              if (this.GetMenuButtonRect(i).Contains(vp.X, vp.Y)) {
                this.menuSelectedIndex = i;
                this.ExecuteMenuAction(i);
                return;
              }
            }
          }
          return;
        }

        if (this.state === GameState.Shop) {
          if (e.button === 0) {
            for (let i = 0; i < SaveSystem.Catalog.length; i++) {
              if (this.GetShopCardRect(i).Contains(vp.X, vp.Y)) {
                this.TryBuyShopUpgrade(i);
                return;
              }
            }
            if (this.GetShopRefundRect().Contains(vp.X, vp.Y)) {
              const refunded = SaveSystem.RefundAll();
              if (refunded > 0) {
                AudioEngine.PlayDiamond();
                this.shopFeedbackText = "모든 강화를 초기화하고 수정 " + refunded + "개를 100% 환급받았습니다!";
              } else {
                AudioEngine.PlayClick();
                this.shopFeedbackText = "초기화할 강화 내역이 없습니다.";
              }
              this.shopFeedbackTimer = 3.2;
              return;
            }
            if (this.GetShopBackRect().Contains(vp.X, vp.Y)) {
              AudioEngine.PlayClick();
              this.state = GameState.MainMenu;
              return;
            }
          }
          return;
        }

        if (this.state === GameState.Options) {
          if (e.button === 0) this.HandleOptionsClick(vp.X, vp.Y);
          return;
        }

        if (this.state === GameState.Codex) {
          if (e.button === 0) {
            if (this.GetCodexPageBtnRect(0).Contains(vp.X, vp.Y)) { this.codexPage = 0; AudioEngine.PlayClick(); return; }
            if (this.GetCodexPageBtnRect(1).Contains(vp.X, vp.Y)) { this.codexPage = 1; AudioEngine.PlayClick(); return; }
            if (this.GetCodexBackRect().Contains(vp.X, vp.Y)) { AudioEngine.PlayClick(); this.state = GameState.MainMenu; return; }
          }
          return;
        }

        if (this.state === GameState.Paused) {
          if (e.button === 0) {
            for (let t = 0; t < 2; t++) {
              if (this.GetPauseTabRect(t).Contains(vp.X, vp.Y)) {
                this.pauseTabIndex = t;
                AudioEngine.PlayClick();
                return;
              }
            }
            if (this.pauseTabIndex === 0) {
              for (let b = 0; b < 4; b++) {
                if (this.GetPauseActionBtnRect(b).Contains(vp.X, vp.Y)) {
                  AudioEngine.PlayClick();
                  if (b === 0) this.state = GameState.Playing;
                  else if (b === 1) { this.optionsReturnState = GameState.Paused; this.state = GameState.Options; }
                  else if (b === 2) { this.FinishAndRecordRun(); this.ResetRun(); this.state = GameState.Playing; }
                  else if (b === 3) { this.FinishAndRecordRun(); this.state = GameState.MainMenu; }
                  return;
                }
              }
            } else {
              if (this.GetCodexPageBtnRect(0).Contains(vp.X, vp.Y)) { this.codexPage = 0; AudioEngine.PlayClick(); return; }
              if (this.GetCodexPageBtnRect(1).Contains(vp.X, vp.Y)) { this.codexPage = 1; AudioEngine.PlayClick(); return; }
              if (this.GetCodexBackRect().Contains(vp.X, vp.Y)) { AudioEngine.PlayClick(); this.state = GameState.Playing; return; }
            }
          }
          return;
        }

        if (this.state === GameState.LevelUp || this.state === GameState.RelicSelect || this.state === GameState.PerkSelect) {
          if (e.button === 0) {
            if (this.state === GameState.LevelUp) {
              for (let i = 0; i < this.currentCards.length; i++) {
                if (this.GetCardBanishBtnRect(i).Contains(vp.X, vp.Y)) { this.DoBanishCard(i); return; }
                if (this.GetCardLockBtnRect(i).Contains(vp.X, vp.Y)) { this.DoToggleLockCard(i); return; }
              }
            }
            const idx = this.HitTestCard(vp.X, vp.Y);
            if (idx >= 0 && idx < this.currentCards.length) {
              this.SelectCard(idx);
              return;
            }
            if ((this.state === GameState.LevelUp || this.state === GameState.PerkSelect) &&
                this.rerolls > 0 && this.GetRerollButtonRect().Contains(vp.X, vp.Y)) {
              this.DoReroll();
              return;
            }
          }
          return;
        }

        if (this.state === GameState.Playing) {
          if (e.button === 0) this.mouseLeftDown = true;
          if (e.button === 2) this.TriggerDash();
        }
      });

      window.addEventListener("mouseup", (e) => {
        if (e.button === 0) this.mouseLeftDown = false;
      });

      window.addEventListener("keydown", (e) => {
        AudioEngine.Unlock();
        const code = e.code;

        if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", "F9", "F10"].indexOf(code) >= 0) {
          e.preventDefault();
        }

        if (code === "F11") { e.preventDefault(); this.ToggleFullscreen(); return; }
        if (code === "KeyB") {
          AudioEngine.ToggleBgm();
          if (this.state === GameState.Playing) {
            this.AddFloatingText("BGM 볼륨: " + SaveSystem.BgmVolume + "/10", this.px, this.py - 34, Color.FromArgb(211, 211, 211), false);
          }
          return;
        }
        if (code === "KeyM") {
          AudioEngine.ToggleSfx();
          if (this.state === GameState.Playing) {
            this.AddFloatingText("효과음 볼륨: " + SaveSystem.SfxVolume + "/10", this.px, this.py - 34, Color.FromArgb(211, 211, 211), false);
          }
          return;
        }

        if (code === "KeyW") this.keyW = true;
        if (code === "KeyS") this.keyS = true;
        if (code === "KeyA") this.keyA = true;
        if (code === "KeyD") this.keyD = true;
        if (code === "ArrowUp") this.keyUp = true;
        if (code === "ArrowDown") this.keyDown = true;
        if (code === "ArrowLeft") this.keyLeft = true;
        if (code === "ArrowRight") this.keyRight = true;

        if (this.state === GameState.MainMenu) {
          if (code === "ArrowUp" || code === "KeyW") { this.menuSelectedIndex = (this.menuSelectedIndex + 4) % 5; AudioEngine.PlayClick(); }
          else if (code === "ArrowDown" || code === "KeyS") { this.menuSelectedIndex = (this.menuSelectedIndex + 1) % 5; AudioEngine.PlayClick(); }
          else if (code === "ArrowLeft" || code === "KeyA") { this.TrySelectOrUnlockClass((SaveSystem.SelectedClass + 3) % 4); }
          else if (code === "ArrowRight" || code === "KeyD") { this.TrySelectOrUnlockClass((SaveSystem.SelectedClass + 1) % 4); }
          else if (code === "KeyG") { AudioEngine.PlayClick(); this.state = GameState.Codex; }
          else if (code === "Enter" || code === "Space") { this.ExecuteMenuAction(this.menuSelectedIndex); }
          return;
        }

        if (this.state === GameState.Codex) {
          if (code === "ArrowLeft" || code === "KeyA") { this.codexPage = 0; AudioEngine.PlayClick(); }
          else if (code === "ArrowRight" || code === "KeyD") { this.codexPage = 1; AudioEngine.PlayClick(); }
          else if (code === "Escape" || code === "Backspace" || code === "KeyG") { AudioEngine.PlayClick(); this.state = GameState.MainMenu; }
          return;
        }

        if (this.state === GameState.Shop) {
          if (code === "Escape" || code === "Backspace") { AudioEngine.PlayClick(); this.state = GameState.MainMenu; }
          else if (code >= "Digit1" && code <= "Digit8") this.TryBuyShopUpgrade(parseInt(code.charAt(5), 10) - 1);
          else if (code >= "Numpad1" && code <= "Numpad8") this.TryBuyShopUpgrade(parseInt(code.charAt(6), 10) - 1);
          return;
        }

        if (this.state === GameState.Options) {
          if (code === "Escape" || code === "Backspace") { AudioEngine.PlayClick(); this.state = this.optionsReturnState; }
          return;
        }

        if (this.state === GameState.LevelUp || this.state === GameState.RelicSelect || this.state === GameState.PerkSelect) {
          if (code === "Digit1" || code === "Numpad1") this.SelectCard(0);
          else if (code === "Digit2" || code === "Numpad2") this.SelectCard(1);
          else if (code === "Digit3" || code === "Numpad3") this.SelectCard(2);
          else if ((code === "Digit4" || code === "Numpad4") && this.currentCards.length >= 4) this.SelectCard(3);
          else if ((code === "Digit5" || code === "Numpad5") && this.currentCards.length >= 5) this.SelectCard(4);
          else if (code === "KeyR" && (this.state === GameState.LevelUp || this.state === GameState.PerkSelect) && this.rerolls > 0) this.DoReroll();
          return;
        }

        if (this.state === GameState.VictoryPrompt) {
          if (code === "KeyC" || code === "Enter" || code === "Space") { this.overtimeMode = true; this.state = GameState.Playing; }
          else if (code === "KeyR") { this.FinishAndRecordRun(); this.ResetRun(); this.state = GameState.Playing; }
          else if (code === "Escape") { this.FinishAndRecordRun(); this.state = GameState.MainMenu; }
          return;
        }

        if (this.state === GameState.GameOver) {
          if (code === "KeyR" || code === "Enter" || code === "Space") { this.ResetRun(); this.state = GameState.Playing; }
          else if (code === "Escape") { this.state = GameState.MainMenu; }
          return;
        }

        if (this.state === GameState.Paused) {
          if (code === "Escape" || code === "KeyP") this.state = GameState.Playing;
          else if (code === "Tab" || code === "KeyG") { this.pauseTabIndex = 1 - this.pauseTabIndex; AudioEngine.PlayClick(); }
          else if ((code === "ArrowLeft" || code === "KeyA") && this.pauseTabIndex === 1) { this.codexPage = 0; AudioEngine.PlayClick(); }
          else if ((code === "ArrowRight" || code === "KeyD") && this.pauseTabIndex === 1) { this.codexPage = 1; AudioEngine.PlayClick(); }
          else if (code === "KeyO") { AudioEngine.PlayClick(); this.optionsReturnState = GameState.Paused; this.state = GameState.Options; }
          else if (code === "KeyR") { this.FinishAndRecordRun(); this.ResetRun(); this.state = GameState.Playing; }
          else if (code === "KeyQ") { this.FinishAndRecordRun(); this.state = GameState.MainMenu; }
          else if (code === "F9") {
            if (e.shiftKey) this.AdvanceTimeDebug(300, "[Shift+F9] +5분 가속");
            else this.AdvanceTimeDebug(60, "[F9] +1분 시간 가속");
          } else if (code === "F10") this.AdvanceTimeDebug(3600, "[F10] +1시간 점프 테스트");
          return;
        }

        if (this.state === GameState.Playing) {
          if (code === "Space") this.TriggerDash();
          else if (code === "Tab") {
            this.manualAimToggle = !this.manualAimToggle;
            this.AddFloatingText(this.manualAimToggle ? "수동 마우스 조준" : "자동 타겟 조준", this.px, this.py - 34, Color.FromArgb(145, 210, 238), false);
          } else if (code === "Escape" || code === "KeyP") {
            this.pauseTabIndex = 0;
            AudioEngine.PlayClick();
            this.state = GameState.Paused;
          } else if (code === "KeyG") {
            this.pauseTabIndex = 1;
            AudioEngine.PlayClick();
            this.state = GameState.Paused;
          } else if (code === "F9") {
            if (e.shiftKey) this.AdvanceTimeDebug(300, "[Shift+F9] +5분 가속");
            else this.AdvanceTimeDebug(60, "[F9] +1분 시간 가속");
          } else if (code === "F10") this.AdvanceTimeDebug(3600, "[F10] +1시간 점프 테스트");
        }
      });

      window.addEventListener("keyup", (e) => {
        const code = e.code;
        if (code === "KeyW") this.keyW = false;
        if (code === "KeyS") this.keyS = false;
        if (code === "KeyA") this.keyA = false;
        if (code === "KeyD") this.keyD = false;
        if (code === "ArrowUp") this.keyUp = false;
        if (code === "ArrowDown") this.keyDown = false;
        if (code === "ArrowLeft") this.keyLeft = false;
        if (code === "ArrowRight") this.keyRight = false;
      });

      window.addEventListener("blur", () => {
        this.keyW = this.keyA = this.keyS = this.keyD = false;
        this.keyUp = this.keyDown = this.keyLeft = this.keyRight = false;
        this.mouseLeftDown = false;
      });

      window.addEventListener("resize", () => this.ResizeCanvas());
      document.addEventListener("fullscreenchange", () => {
        this.isFullscreen = !!document.fullscreenElement;
        this.ResizeCanvas();
      });
    },

    // ==================== MAIN LOOP, HITSTOP, DASH & COLLISIONS ====================
    TriggerMicroHitstop: function (dur) {
      if (this.hitstopCooldown > 0) return;
      this.hitstopTimer = dur;
      this.hitstopCooldown = 0.26;
    },

    IsDangerNearPlayer: function (margin) {
      for (let i = 0; i < this.projectiles.length; i++) {
        const p = this.projectiles[i];
        if (!p.FromEnemy) continue;
        const r = p.Radius + this.playerRadius + margin;
        if (DistSq(this.px, this.py, p.X, p.Y) <= r * r) return true;
      }
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.Dead) continue;
        const r = e.Radius + this.playerRadius + margin;
        if (DistSq(this.px, this.py, e.X, e.Y) <= r * r) return true;
      }
      return false;
    },

    TriggerDash: function () {
      if (this.dashCooldown > 0 || this.dashTimer > 0) return;
      const perfectDodge = this.IsDangerNearPlayer(56);

      let mx = 0, my = 0;
      if (this.keyA || this.keyLeft) mx -= 1;
      if (this.keyD || this.keyRight) mx += 1;
      if (this.keyW || this.keyUp) my -= 1;
      if (this.keyS || this.keyDown) my += 1;

      if (mx === 0 && my === 0) {
        mx = this.mouseVirtualX - VW * 0.5;
        my = this.mouseVirtualY - VH * 0.5;
      }

      let len = Sqrt(mx * mx + my * my);
      if (len < 0.001) { mx = this.facingX; my = this.facingY; len = 1; }
      this.dashVx = (mx / len) * 840;
      this.dashVy = (my / len) * 840;
      if (Math.abs(this.dashVx) > 10) this.playerFacingRight = this.dashVx >= 0;

      this.dashTimer = 0.19;
      this.dashAfterImageAcc = 0;
      this.invulnTimer = Math.max(this.invulnTimer, perfectDodge ? 0.55 : 0.34);

      if (perfectDodge) {
        this.dashCooldown = this.dashMaxCooldown * 0.30;
        this.perfectDashBuffTimer = 1.8;
        this.screenShake = Math.max(this.screenShake, 7);
        AudioEngine.PlayPerfectDash();
        this.AddFloatingText("★ JUST DODGE! 공속 +28% & 반격 충격파! ★", this.px, this.py - 46, Color.FromArgb(142, 232, 255), true);
        this.AddRingBurst(0, this.px, this.py, 16, 200, 0, 0.28, Color.FromArgb(142, 232, 255));

        for (let i = 0; i < this.enemies.length; i++) {
          const en = this.enemies[i];
          if (en.Dead) continue;
          const d = Dist(this.px, this.py, en.X, en.Y);
          if (d < 210) {
            const nx = d > 1 ? (en.X - this.px) / d : 1;
            const ny = d > 1 ? (en.Y - this.py) / d : 0;
            this.DamageEnemy(en, 45 * this.dmgMult, true, nx * 85, ny * 85, -1, 0, false);
          }
        }
      } else {
        this.dashCooldown = this.dashMaxCooldown;
        AudioEngine.PlayDash();
      }

      for (let i = 0; i < 8; i++) {
        this.SpawnParticle(this.px, this.py, this.RandRange(-130, 130), this.RandRange(-130, 130), 4, 0.26, Color.FromArgb(135, 198, 224));
      }
    },

    GetBerserkerRageBonus: function () {
      if (this.activeClassId !== 1 || this.maxHp <= 1) return 0;
      const missingPct = Clamp(1 - (this.hp / this.maxHp), 0, 0.90);
      return missingPct * 0.44;
    },

    GetEffectiveDmgMult: function () {
      return this.dmgMult * (1 + this.GetBerserkerRageBonus());
    },

    GetEffectiveHasteMult: function () {
      const comboBonus = this.comboCount >= 100 ? 1.12 : (this.comboCount >= 40 ? 1.06 : 1.0);
      const pdBonus = this.perfectDashBuffTimer > 0 ? 1.28 : 1.0;
      return this.cdrMult * comboBonus * pdBonus * (1 + this.GetBerserkerRageBonus());
    },

    GetComboSpeedBonus: function () {
      if (this.comboCount >= 100) return 1.15;
      if (this.comboCount >= 40) return 1.08;
      return 1.0;
    },

    AddBattleDecal: function (kind, x, y) {
      if (this.decals.length >= 150) this.decals.shift();
      const bd = new BattleDecal();
      bd.Kind = kind;
      bd.X = x; bd.Y = y;
      bd.Life = 16; bd.MaxLife = 16;
      this.decals.push(bd);
    },

    IsPointBlockedBySolid: function (x, y, clearance) {
      for (let i = 0; i < this.solidObstacles.length; i++) {
        const ob = this.solidObstacles[i];
        const r = ob.Radius + clearance;
        if (DistSq(x, y, ob.X, ob.Y) < r * r) return true;
      }
      for (let i = 0; i < this.shrines.length; i++) {
        const sh = this.shrines[i];
        if (sh.Activated) continue;
        const r = 48 + clearance;
        if (DistSq(x, y, sh.X, sh.Y) < r * r) return true;
      }
      return false;
    },

    ResolveSolidCollisions: function (x, y, entityRadius, includeShrines) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < this.solidObstacles.length; i++) {
          const ob = this.solidObstacles[i];
          const minR = ob.Radius + entityRadius;
          let dx = x - ob.X;
          let dy = y - ob.Y;
          const d2 = dx * dx + dy * dy;
          if (d2 < minR * minR) {
            let d = Sqrt(d2);
            if (d < 0.001) { dx = 1; dy = 0; d = 1; }
            const push = minR - d;
            x += (dx / d) * push;
            y += (dy / d) * push;
          }
        }
        if (includeShrines) {
          for (let i = 0; i < this.shrines.length; i++) {
            const sh = this.shrines[i];
            if (sh.Activated) continue;
            const minR = 44 + entityRadius;
            let dx = x - sh.X;
            let dy = y - sh.Y;
            const d2 = dx * dx + dy * dy;
            if (d2 < minR * minR) {
              let d = Sqrt(d2);
              if (d < 0.001) { dx = 1; dy = 0; d = 1; }
              const push = minR - d;
              x += (dx / d) * push;
              y += (dy / d) * push;
            }
          }
        }
      }
      return { x: x, y: y };
    },

    UpdateGame: function (dt) {
      this.elapsedTime += dt;
      this.sanctuaryAngle += dt * 0.65;
      if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 28);
      if (this.bossWarningTimer > 0) this.bossWarningTimer -= dt;
      if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.soulBombFlashTimer > 0) this.soulBombFlashTimer = Math.max(0, this.soulBombFlashTimer - dt);
      if (this.perfectDashBuffTimer > 0) this.perfectDashBuffTimer = Math.max(0, this.perfectDashBuffTimer - dt);

      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          if (this.comboCount >= 40) {
            this.AddFloatingText("콤보 종료 (버프 해제)", this.px, this.py - 40, Color.FromArgb(182, 166, 152), false);
          }
          this.comboTimer = 0;
          this.comboCount = 0;
          this.comboMaxTime = 4.0;
        }
      }

      if (this.hp < this.maxHp && this.hp > 0) {
        this.hp = Math.min(this.maxHp, this.hp + this.hpRegen * dt);
      }

      let anyBoss = false;
      let anyBossPhase2 = false;
      for (let i = 0; i < this.enemies.length; i++) {
        if (!this.enemies[i].Dead && this.enemies[i].IsBoss) {
          anyBoss = true;
          if (this.enemies[i].Hp < this.enemies[i].MaxHp * 0.5) anyBossPhase2 = true;
        }
      }
      AudioEngine.SetBossMusic(anyBoss);
      if (anyBossPhase2) this.bossPhase2Vignette = Math.min(1, this.bossPhase2Vignette + dt * 1.4);
      else this.bossPhase2Vignette = Math.max(0, this.bossPhase2Vignette - dt * 1.6);

      const effMoveSpeed = this.moveSpeed * this.GetComboSpeedBonus();

      if (this.dashTimer > 0) {
        this.dashTimer -= dt;
        this.px += this.dashVx * dt;
        this.py += this.dashVy * dt;
        this.playerMoving = true;
        this.walkAnimTimer += dt * 16;

        this.dashAfterImageAcc -= dt;
        if (this.dashAfterImageAcc <= 0) {
          this.dashAfterImageAcc = 0.036;
          const ai = new AfterImage();
          ai.X = this.px;
          ai.Y = this.py;
          ai.FacingRight = this.playerFacingRight;
          ai.FrameIdx = (this.walkAnimTimer | 0) & 3;
          ai.Life = 0.22;
          this.afterImages.push(ai);
        }
      } else {
        let ix = 0, iy = 0;
        if (this.keyA || this.keyLeft) ix -= 1;
        if (this.keyD || this.keyRight) ix += 1;
        if (this.keyW || this.keyUp) iy -= 1;
        if (this.keyS || this.keyDown) iy += 1;
        if (ix !== 0 || iy !== 0) {
          const len = Sqrt(ix * ix + iy * iy);
          ix /= len; iy /= len;
          this.facingX = ix; this.facingY = iy;
          if (Math.abs(ix) > 0.05) this.playerFacingRight = ix > 0;
          this.px += ix * effMoveSpeed * dt;
          this.py += iy * effMoveSpeed * dt;
          this.playerMoving = true;
          this.walkAnimTimer += dt * 10;
        } else {
          this.playerMoving = false;
        }
      }

      const pres = this.ResolveSolidCollisions(this.px, this.py, this.playerRadius, true);
      this.px = pres.x;
      this.py = pres.y;

      if (this.manualAimToggle || this.mouseLeftDown) {
        this.playerFacingRight = (this.mouseVirtualX >= VW * 0.5);
      }

      for (let i = this.afterImages.length - 1; i >= 0; i--) {
        this.afterImages[i].Life -= dt;
        if (this.afterImages[i].Life <= 0) this.afterImages.splice(i, 1);
      }
      for (let i = this.decals.length - 1; i >= 0; i--) {
        this.decals[i].Life -= dt;
        if (this.decals[i].Life <= 0) this.decals.splice(i, 1);
      }

      this.SyncWorldPropsAroundPlayer();
      this.UpdateProps(dt);
      this.UpdateShrines(dt);
      this.UpdateSpawning(dt);
      this.UpdateWeapons(dt);
      this.UpdateProjectiles(dt);
      this.UpdateHazards(dt);
      this.UpdateEnemies(dt);
      this.CleanupDeadEnemies();
      this.UpdateGems(dt);

      for (let i = this.arcs.length - 1; i >= 0; i--) {
        this.arcs[i].Life -= dt;
        if (this.arcs[i].Life <= 0) this.arcs.splice(i, 1);
      }
      for (let i = this.ringBursts.length - 1; i >= 0; i--) {
        this.ringBursts[i].Life -= dt;
        if (this.ringBursts[i].Life <= 0) this.ringBursts.splice(i, 1);
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.X += p.Vx * dt; p.Y += p.Vy * dt;
        p.Vx *= 0.92; p.Vy *= 0.92;
        p.Life -= dt;
        if (p.Life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.texts.length - 1; i >= 0; i--) {
        const ft = this.texts[i];
        ft.Y += ft.Vy * dt;
        ft.Vy *= 0.92;
        ft.Life -= dt;
        if (ft.Life <= 0) this.texts.splice(i, 1);
      }

      if (this.hp <= 0) {
        if (this.reviveTokens > 0) {
          this.reviveTokens--;
          this.hp = this.maxHp;
          this.invulnTimer = 3.2;
          this.screenShake = 16;
          AudioEngine.PlayRevive();
          this.AddFloatingText("★ 불사조의 성흔 발동! 완전 부활 (3초 무적) ★", this.px, this.py - 48, Color.FromArgb(245, 215, 110), true);
          this.AddRingBurst(0, this.px, this.py, 16, 280, 0, 0.38, Color.FromArgb(240, 210, 120));

          for (let i = 0; i < this.enemies.length; i++) {
            const en = this.enemies[i];
            if (en.Dead) continue;
            const d = Dist(this.px, this.py, en.X, en.Y);
            if (d < 340) {
              const nx = d > 1 ? (en.X - this.px) / d : 1;
              const ny = d > 1 ? (en.Y - this.py) / d : 0;
              this.DamageEnemy(en, 110 * this.GetEffectiveDmgMult(), true, nx * 130, ny * 130, -1, 0, false);
            }
          }
          this.CleanupDeadEnemies();
        } else {
          this.hp = 0;
          this.FinishAndRecordRun();
          this.state = GameState.GameOver;
          return;
        }
      }

      if (this.pendingVictoryPrompt && this.slowMoTimer <= 0.1) {
        this.pendingVictoryPrompt = false;
        this.FinishAndRecordRun();
        this.state = GameState.VictoryPrompt;
        return;
      }

      if (this.state === GameState.Playing && this.pendingModals.length > 0) {
        this.OpenNextQueuedModal();
      }
    },

    // ==================== WEAPONS, PROJECTILES & HAZARDS ====================
    FindNearestEnemy: function (fromX, fromY, maxRange, exclude) {
      let best = null;
      let bestD2 = maxRange * maxRange;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.Dead || e.Hp <= 0) continue;
        if (exclude && exclude.indexOf(e) >= 0) continue;
        const d2 = DistSq(fromX, fromY, e.X, e.Y);
        if (d2 < bestD2) { bestD2 = d2; best = e; }
      }
      return best;
    },

    RollWeaponDamage: function (baseDmg, extraCrit) {
      const d = baseDmg * this.GetEffectiveDmgMult();
      const effCrit = this.critChance + (extraCrit || 0);
      if (effCrit >= 1.0) {
        const overChance = Math.min(0.85, effCrit - 1.0);
        if (Math.random() < overChance) return { dmg: d * this.critMult * this.overcritMult, critTier: 2 };
        return { dmg: d * this.critMult, critTier: 1 };
      }
      if (Math.random() < effCrit) return { dmg: d * this.critMult, critTier: 1 };
      return { dmg: d, critTier: 0 };
    },

    AddRingBurst: function (style, x, y, rStart, rEnd, angle, life, col) {
      if (this.ringBursts.length > 75) return;
      const fx = new RingBurstFX();
      fx.Style = style;
      fx.X = x; fx.Y = y;
      fx.StartRadius = rStart; fx.EndRadius = rEnd;
      fx.Angle = angle;
      fx.Life = life; fx.MaxLife = life;
      fx.FxColor = col;
      this.ringBursts.push(fx);
    },

    UpdateWeapons: function (dt) {
      const effHaste = this.GetEffectiveHasteMult();
      const cappedBonus = Math.min(MAX_BONUS_PROJECTILES, this.bonusProjectiles);

      // 0: Holy Sword Slash
      const w0 = this.weapons[0];
      if (w0.Level > 0) {
        w0.CooldownTimer -= dt * effHaste;
        if (w0.CooldownTimer <= 0) {
          const evo = w0.Evolved;
          const awk = w0.Level >= 8;
          w0.CooldownTimer = Math.max(0.24, 0.74 - w0.Level * 0.052) * (evo ? 0.76 : (awk ? 0.85 : 1));

          const count = Math.min(8, 1 + ((w0.Level / 2) | 0) + cappedBonus);
          const baseDmg = 21 + w0.Level * 9.5 + (awk ? 22 : 0) + (evo ? 24 : 0);
          const pierce = 2 + ((w0.Level / 2) | 0) + this.bonusPierce + (evo ? 3 : 0);

          let aimAng;
          const useMouse = this.manualAimToggle || this.mouseLeftDown;
          const target = this.FindNearestEnemy(this.px, this.py, 860, null);
          if (useMouse) aimAng = Atan2(this.mouseVirtualY - VH * 0.5, this.mouseVirtualX - VW * 0.5);
          else if (target) aimAng = Atan2(target.Y - this.py, target.X - this.px);
          else aimAng = Atan2(this.facingY, this.facingX);

          this.AddRingBurst(1, this.px, this.py, 28 * this.areaMult, 46 * this.areaMult, aimAng, 0.14,
            evo ? Color.FromArgb(245, 206, 98) : Color.FromArgb(148, 204, 232));

          const spread = Math.min(0.84, (count - 1) * 0.11);
          for (let i = 0; i < count; i++) {
            const offset = count === 1 ? 0 : (-spread * 0.5 + spread * (i / (count - 1)));
            const a = aimAng + offset;
            const p = new Projectile();
            p.FromEnemy = false; p.WeaponId = 0; p.Style = 0; p.Angle = a;
            p.X = this.px + Cos(a) * 20; p.Y = this.py + Sin(a) * 20;
            p.Vx = Cos(a) * 660 * this.projSpeedMult; p.Vy = Sin(a) * 660 * this.projSpeedMult;
            p.Radius = (16 + (awk ? 5 : 0) + (evo ? 6 : 0)) * this.areaMult;
            p.Damage = baseDmg;
            p.Life = 1.45; p.MaxLife = 1.45;
            p.Pierce = pierce; p.Awakened = awk || evo; p.Evolved = evo;
            p.MainColor = evo ? Color.FromArgb(245, 206, 98) : w0.ThemeColor;
            this.projectiles.push(p);
          }
        }
      }

      // 1: Orbiting Rune Swords
      const w1 = this.weapons[1];
      if (w1.Level > 0) {
        const evo = w1.Evolved;
        const awk = w1.Level >= 8;
        const rotSpd = (2.9 + w1.Level * 0.34) * (evo ? 1.40 : (awk ? 1.20 : 1));
        this.bladeOrbitAngle += rotSpd * dt;
        if (this.bladeOrbitAngle > 62.83) this.bladeOrbitAngle -= 62.83;

        w1.CooldownTimer -= dt;
        if (w1.CooldownTimer <= 0) {
          w1.CooldownTimer = 0.14;
          const bladeCount = Math.min(8, 2 + (((w1.Level * 2) / 3) | 0) + cappedBonus);
          const orbitR = (94 + w1.Level * 7) * this.areaMult;
          const bladeR = (20 + w1.Level * 1.6) * this.areaMult;
          const baseDmg = 15 + w1.Level * 7.0 + (awk ? 16 : 0) + (evo ? 18 : 0);

          for (let b = 0; b < bladeCount; b++) {
            const a = this.bladeOrbitAngle + (6.283185 * b) / bladeCount;
            const bx = this.px + Cos(a) * orbitR;
            const by = this.py + Sin(a) * orbitR;
            this.DamagePropsInRadius(bx, by, bladeR, baseDmg * 0.7);

            for (let i = 0; i < this.enemies.length; i++) {
              const e = this.enemies[i];
              if (e.Dead) continue;
              const hitR = bladeR + e.Radius;
              if (DistSq(bx, by, e.X, e.Y) <= hitR * hitR) {
                const roll = this.RollWeaponDamage(baseDmg, 0);
                this.DamageEnemy(e, roll.dmg, roll.critTier > 0, Cos(a) * 18 * this.knockbackMult, Sin(a) * 18 * this.knockbackMult, 1, 0, roll.critTier === 2);
                this.AddRingBurst(2, e.X, e.Y, 5, 18, a + 0.78, 0.12, evo ? Color.FromArgb(255, 118, 134) : Color.FromArgb(148, 214, 188));
              }
            }
          }

          if (awk || evo) {
            const outerR = orbitR * 1.44;
            for (let i = 0; i < this.enemies.length; i++) {
              const e = this.enemies[i];
              if (e.Dead) continue;
              const d = Dist(this.px, this.py, e.X, e.Y);
              if (Math.abs(d - outerR) <= e.Radius + 18) {
                const roll = this.RollWeaponDamage(baseDmg * (evo ? 0.85 : 0.65), 0);
                this.DamageEnemy(e, roll.dmg, roll.critTier > 0, 0, 0, 1, 0, roll.critTier === 2);
              }
            }
          }
        }
      }

      // 2: Thunder Judgment
      const w2 = this.weapons[2];
      if (w2.Level > 0) {
        w2.CooldownTimer -= dt * effHaste;
        if (w2.CooldownTimer <= 0) {
          const evo = w2.Evolved;
          const awk = w2.Level >= 8;
          w2.CooldownTimer = Math.max(0.45, 1.42 - w2.Level * 0.10) * (evo ? 0.82 : 1);
          const strikes = Math.min(3, 1 + (w2.Level >= 5 ? 1 : 0) + (evo ? 1 : ((cappedBonus / 2) | 0)));
          const chains = Math.min(11, 3 + w2.Level + cappedBonus);
          const baseDmg = 28 + w2.Level * 12.5 + (awk ? 28 : 0) + (evo ? 32 : 0);

          for (let s = 0; s < strikes; s++) {
            const hit = [];
            let cur = this.FindNearestEnemy(this.px, this.py, 680, hit);
            if (!cur) break;

            const arc = new LightningArc();
            arc.Life = evo ? 0.28 : 0.22; arc.MaxLife = arc.Life;
            arc.Evolved = evo;
            arc.ArcColor = evo ? Color.FromArgb(255, 212, 62) : w2.ThemeColor;
            arc.HasSkyBolt = true;
            arc.SkyStrikeTarget = { X: cur.X, Y: cur.Y };
            arc.Points.push({ X: cur.X, Y: cur.Y });

            this.DamagePropsInRadius(cur.X, cur.Y, 58, baseDmg);

            let cx = cur.X, cy = cur.Y;
            for (let c = 0; c < chains && cur; c++) {
              hit.push(cur);
              if (c > 0) {
                arc.Points.push({ X: Snap2(cx + (cur.X - cx) * 0.35 + this.RandRange(-16, 16)), Y: Snap2(cy + (cur.Y - cy) * 0.35 + this.RandRange(-16, 16)) });
                arc.Points.push({ X: Snap2(cx + (cur.X - cx) * 0.70 + this.RandRange(-16, 16)), Y: Snap2(cy + (cur.Y - cy) * 0.70 + this.RandRange(-16, 16)) });
                arc.Points.push({ X: cur.X, Y: cur.Y });
              }
              const roll = this.RollWeaponDamage(baseDmg * (1 - c * 0.04), 0);
              this.DamageEnemy(cur, Math.max(8, roll.dmg), roll.critTier > 0, 0, 0, 2, 1, roll.critTier === 2);
              this.SpawnBurst(cur.X, cur.Y, arc.ArcColor, evo ? 6 : 3);
              cx = cur.X; cy = cur.Y;
              cur = this.FindNearestEnemy(cx, cy, 270 * this.areaMult, hit);
            }
            this.arcs.push(arc);
          }
        }
      }

      // 3: Reaper's Bone Scythe
      const w3 = this.weapons[3];
      if (w3.Level > 0) {
        w3.CooldownTimer -= dt * effHaste;
        if (w3.CooldownTimer <= 0) {
          const evo = w3.Evolved;
          const awk = w3.Level >= 8;
          w3.CooldownTimer = Math.max(0.65, 1.65 - w3.Level * 0.11) * (evo ? 0.85 : 1);
          const count = Math.min(6, 1 + ((w3.Level / 3) | 0) + cappedBonus);
          const baseDmg = (32 + w3.Level * 13 + (awk ? 32 : 0) + (evo ? 36 : 0)) * (awk ? 1.20 : 1);

          const nearest = this.FindNearestEnemy(this.px, this.py, 820, null);
          const baseAng = nearest ? Atan2(nearest.Y - this.py, nearest.X - this.px) : Atan2(this.facingY, this.facingX);
          for (let i = 0; i < count; i++) {
            const a = baseAng + (6.283185 * i) / count;
            const p = new Projectile();
            p.FromEnemy = false; p.WeaponId = 3; p.Style = 1;
            p.X = this.px; p.Y = this.py;
            p.Vx = Cos(a) * 470 * this.projSpeedMult; p.Vy = Sin(a) * 470 * this.projSpeedMult;
            p.Radius = (24 + w3.Level * 2.0 + (awk ? 6 : 0) + (evo ? 8 : 0)) * this.areaMult;
            p.Damage = baseDmg;
            p.Life = 2.25; p.MaxLife = 2.25;
            p.Pierce = 999; p.Awakened = awk || evo; p.Evolved = evo;
            p.MainColor = evo ? Color.FromArgb(245, 76, 128) : w3.ThemeColor;
            this.projectiles.push(p);
          }
        }
      }

      // 4: Inferno Meteor
      const w4 = this.weapons[4];
      if (w4.Level > 0) {
        w4.CooldownTimer -= dt * effHaste;
        if (w4.CooldownTimer <= 0) {
          const evo = w4.Evolved;
          const awk = w4.Level >= 8;
          w4.CooldownTimer = Math.max(0.85, 2.35 - w4.Level * 0.16) * (evo ? 0.84 : 1);
          const count = Math.min(5, 1 + ((w4.Level / 3) | 0) + cappedBonus);
          const rad = (74 + w4.Level * 8 + (awk ? 22 : 0) + (evo ? 28 : 0)) * this.areaMult;
          const baseDmg = 44 + w4.Level * 18 + (awk ? 42 : 0) + (evo ? 48 : 0);

          for (let i = 0; i < count; i++) {
            let tx = 0, ty = 0, found = false;
            if (this.enemies.length > 0) {
              const pick = this.enemies[(Math.random() * this.enemies.length) | 0];
              if (!pick.Dead) { tx = pick.X + this.RandRange(-28, 28); ty = pick.Y + this.RandRange(-28, 28); found = true; }
            }
            if (!found) {
              const rp = this.GetSpawnRingPos(this.RandRange(140, 340));
              tx = rp.X; ty = rp.Y;
            }
            const hz = new HazardZone();
            hz.Hostile = false; hz.WeaponId = 4; hz.Style = 0; hz.Detonated = false; hz.Awakened = awk || evo; hz.Evolved = evo;
            hz.X = tx; hz.Y = ty; hz.Radius = rad;
            hz.Timer = 0.50; hz.MaxTimer = 0.50;
            hz.Duration = (2.3 + (evo ? 1.4 : (awk ? 0.9 : 0))) * this.durationMult; hz.MaxDuration = hz.Duration;
            hz.Damage = baseDmg;
            hz.ZoneColor = evo ? Color.FromArgb(255, 206, 94) : w4.ThemeColor;
            this.hazards.push(hz);
          }
        }
      }

      // 5: Paladin's Sanctuary
      const w5 = this.weapons[5];
      if (w5.Level > 0) {
        this.auraTickTimer -= dt * effHaste;
        if (this.auraTickTimer <= 0) {
          const evo = w5.Evolved;
          const awk = w5.Level >= 8;
          this.auraTickTimer = 0.27;
          const rad = (112 + w5.Level * 14 + (awk ? 28 : 0) + (evo ? 32 : 0)) * this.areaMult;
          const baseDmg = 11 + w5.Level * 5.0 + (awk ? 12 : 0) + (evo ? this.armor * 2.2 : 0);

          this.DamagePropsInRadius(this.px, this.py, rad, baseDmg * 0.6);

          for (let i = 0; i < this.enemies.length; i++) {
            const e = this.enemies[i];
            if (e.Dead) continue;
            const hr = rad + e.Radius;
            if (DistSq(this.px, this.py, e.X, e.Y) <= hr * hr) {
              e.SlowTimer = (evo ? 0.85 : (awk ? 0.65 : 0.48)) * this.durationMult;
              const roll = this.RollWeaponDamage(baseDmg, 0);
              this.DamageEnemy(e, roll.dmg, roll.critTier > 0, 0, 0, 5, 0, roll.critTier === 2);
              if ((awk || evo) && this.hp < this.maxHp && Math.random() < (evo ? 0.09 : 0.05)) {
                this.hp = Math.min(this.maxHp, this.hp + 1.4);
              }
            }
          }
        }
      }

      // 6: Frost Lance
      const w6 = this.weapons[6];
      if (w6.Level > 0) {
        w6.CooldownTimer -= dt * effHaste;
        if (w6.CooldownTimer <= 0) {
          const evo = w6.Evolved;
          const awk = w6.Level >= 8;
          w6.CooldownTimer = Math.max(0.45, 1.32 - w6.Level * 0.085) * (evo ? 0.84 : 1);
          const count = Math.min(5, 1 + ((w6.Level / 3) | 0) + cappedBonus);
          const baseDmg = 24 + w6.Level * 9.5 + (awk ? 22 : 0) + (evo ? 26 : 0);
          const pierce = 3 + ((w6.Level / 2) | 0) + this.bonusPierce + (evo ? 3 : 0);

          const target = this.FindNearestEnemy(this.px, this.py, 880, null);
          const baseAng = target ? Atan2(target.Y - this.py, target.X - this.px) : Atan2(this.facingY, this.facingX);
          const spread = Math.min(0.65, (count - 1) * 0.13);
          for (let i = 0; i < count; i++) {
            const a = baseAng + (count === 1 ? 0 : (-spread * 0.5 + spread * (i / (count - 1))));
            const p = new Projectile();
            p.FromEnemy = false; p.WeaponId = 6; p.Style = 3; p.Angle = a;
            p.X = this.px + Cos(a) * 18; p.Y = this.py + Sin(a) * 18;
            p.Vx = Cos(a) * 780 * this.projSpeedMult; p.Vy = Sin(a) * 780 * this.projSpeedMult;
            p.Radius = (14 + (evo ? 5 : 0)) * this.areaMult;
            p.Damage = baseDmg;
            p.Life = 1.25; p.MaxLife = 1.25;
            p.Pierce = pierce; p.Awakened = awk || evo; p.Evolved = evo;
            p.ShatterFrost = true;
            p.MainColor = evo ? Color.FromArgb(204, 248, 255) : w6.ThemeColor;
            this.projectiles.push(p);
          }
        }
      }

      // 7: Blood Daggers
      const w7 = this.weapons[7];
      if (w7.Level > 0) {
        w7.CooldownTimer -= dt * effHaste;
        if (w7.CooldownTimer <= 0) {
          const evo = w7.Evolved;
          const awk = w7.Level >= 8;
          w7.CooldownTimer = Math.max(0.18, 0.54 - w7.Level * 0.036) * (evo ? 0.78 : 1);
          const count = Math.min(6, 1 + ((w7.Level / 3) | 0) + cappedBonus);
          const baseDmg = 13 + w7.Level * 5.2 + (awk ? 12 : 0) + (evo ? 14 : 0);

          const chosen = [];
          for (let i = 0; i < count; i++) {
            let t = this.FindNearestEnemy(this.px, this.py, 820, chosen);
            if (!t) t = this.FindNearestEnemy(this.px, this.py, 820, null);
            if (t) chosen.push(t);
            const a = t ? Atan2(t.Y - this.py, t.X - this.px) + this.RandRange(-0.08, 0.08)
                        : Atan2(this.facingY, this.facingX) + this.RandRange(-0.2, 0.2);

            const p = new Projectile();
            p.FromEnemy = false; p.WeaponId = 7; p.Style = 4; p.Angle = a;
            p.X = this.px + Cos(a) * 14; p.Y = this.py + Sin(a) * 14;
            p.Vx = Cos(a) * 720 * this.projSpeedMult; p.Vy = Sin(a) * 720 * this.projSpeedMult;
            p.Radius = (11 + (evo ? 3 : 0)) * this.areaMult;
            p.Damage = baseDmg;
            p.Life = 1.15; p.MaxLife = 1.15;
            p.Pierce = 1 + (evo ? 2 : (w7.Level >= 5 ? 1 : 0)) + this.bonusPierce;
            p.BonusCrit = evo ? 0.22 : 0.12;
            p.Awakened = awk || evo; p.Evolved = evo;
            p.MainColor = evo ? Color.FromArgb(255, 198, 86) : w7.ThemeColor;
            this.projectiles.push(p);
          }
        }
      }

      // 8: Holy Water Vial
      const w8 = this.weapons[8];
      if (w8.Level > 0) {
        w8.CooldownTimer -= dt * effHaste;
        if (w8.CooldownTimer <= 0) {
          const evo = w8.Evolved;
          const awk = w8.Level >= 8;
          w8.CooldownTimer = Math.max(0.95, 2.55 - w8.Level * 0.16) * (evo ? 0.85 : 1);
          const count = Math.min(4, 1 + ((w8.Level / 3) | 0) + cappedBonus);
          const rad = (68 + w8.Level * 7 + (awk ? 18 : 0) + (evo ? 24 : 0)) * this.areaMult;
          const baseDmg = 18 + w8.Level * 7.5 + (awk ? 16 : 0) + (evo ? 20 : 0);

          for (let i = 0; i < count; i++) {
            let tx, ty;
            if (this.enemies.length > 0 && Math.random() < 0.75) {
              const pick = this.enemies[(Math.random() * this.enemies.length) | 0];
              tx = pick.X + this.RandRange(-45, 45);
              ty = pick.Y + this.RandRange(-45, 45);
            } else {
              const rp = this.GetSpawnRingPos(this.RandRange(150, 340));
              tx = rp.X; ty = rp.Y;
            }
            const hz = new HazardZone();
            hz.Hostile = false; hz.WeaponId = 8; hz.Style = 1;
            hz.Detonated = false; hz.Awakened = awk || evo; hz.Evolved = evo;
            hz.StartX = this.px; hz.StartY = this.py;
            hz.X = tx; hz.Y = ty; hz.Radius = rad;
            hz.Timer = 0.44; hz.MaxTimer = 0.44;
            hz.Duration = (3.2 + (evo ? 1.6 : (awk ? 0.8 : 0))) * this.durationMult; hz.MaxDuration = hz.Duration;
            hz.Damage = baseDmg;
            hz.ZoneColor = evo ? Color.FromArgb(255, 218, 98) : w8.ThemeColor;
            this.hazards.push(hz);
          }
        }
      }

      // 9: Judgment Flail
      const w9 = this.weapons[9];
      if (w9.Level > 0) {
        w9.CooldownTimer -= dt * effHaste;
        if (w9.CooldownTimer <= 0) {
          const evo = w9.Evolved;
          const awk = w9.Level >= 8;
          w9.CooldownTimer = Math.max(0.85, 2.15 - w9.Level * 0.13) * (evo ? 0.84 : 1);
          const count = Math.min(4, 1 + ((w9.Level / 4) | 0) + ((cappedBonus / 2) | 0));
          const baseDmg = 34 + w9.Level * 13.5 + (awk ? 30 : 0) + (evo ? 38 : 0);

          const near = this.FindNearestEnemy(this.px, this.py, 760, null);
          const baseAng = near ? Atan2(near.Y - this.py, near.X - this.px) : Atan2(this.facingY, this.facingX);
          for (let i = 0; i < count; i++) {
            const a = baseAng + (6.283185 * i) / count;
            const p = new Projectile();
            p.FromEnemy = false; p.WeaponId = 9; p.Style = 5; p.Angle = a;
            p.X = this.px + Cos(a) * 18; p.Y = this.py + Sin(a) * 18;
            p.Vx = Cos(a) * 390 * this.projSpeedMult; p.Vy = Sin(a) * 390 * this.projSpeedMult;
            p.Radius = (25 + w9.Level * 1.8 + (evo ? 8 : 0)) * this.areaMult;
            p.Damage = baseDmg;
            p.Life = 1.65; p.MaxLife = 1.65;
            p.Pierce = 6 + w9.Level + this.bonusPierce;
            p.ShockwaveEvery = evo ? 1 : 2;
            p.Awakened = awk || evo; p.Evolved = evo;
            p.MainColor = evo ? Color.FromArgb(255, 212, 82) : w9.ThemeColor;
            this.projectiles.push(p);
          }
        }
      }

      // 10: Hunter's Longbow (활)
      const w10 = this.weapons[10];
      if (w10 && w10.Level > 0) {
        w10.CooldownTimer -= dt * effHaste;
        if (w10.CooldownTimer <= 0) {
          const evo = w10.Evolved;
          const awk = w10.Level >= 8;
          w10.CooldownTimer = Math.max(0.20, 0.66 - w10.Level * 0.044) * (evo ? 0.76 : (awk ? 0.88 : 1));
          const count = Math.min(7, 1 + ((w10.Level / 2) | 0) + cappedBonus);
          const baseDmg = 18 + w10.Level * 7.8 + (awk ? 18 : 0) + (evo ? 24 : 0);
          const pierce = 1 + ((w10.Level / 3) | 0) + this.bonusPierce + (evo ? 2 : 0);

          const useMouse = this.manualAimToggle || this.mouseLeftDown;
          const target = this.FindNearestEnemy(this.px, this.py, 920, null);
          const baseAng = useMouse ? Atan2(this.mouseVirtualY - VH * 0.5, this.mouseVirtualX - VW * 0.5)
                        : (target ? Atan2(target.Y - this.py, target.X - this.px) : Atan2(this.facingY, this.facingX));
          const spread = Math.min(0.68, (count - 1) * 0.095);
          const spd = (evo ? 940 : 820) * this.projSpeedMult;
          for (let i = 0; i < count; i++) {
            const a = baseAng + (count === 1 ? 0 : (-spread * 0.5 + spread * (i / (count - 1))));
            const p = new Projectile();
            p.FromEnemy = false; p.WeaponId = 10; p.Style = 6; p.Angle = a;
            p.X = this.px + Cos(a) * 18; p.Y = this.py + Sin(a) * 18;
            p.Vx = Cos(a) * spd; p.Vy = Sin(a) * spd;
            p.Radius = (11 + (evo ? 4 : 0)) * this.areaMult;
            p.Damage = baseDmg;
            p.Life = 1.25; p.MaxLife = 1.25;
            p.Pierce = pierce; p.BonusCrit = evo ? 0.22 : 0.10;
            p.Awakened = awk || evo; p.Evolved = evo;
            p.MainColor = evo ? Color.FromArgb(255, 224, 102) : w10.ThemeColor;
            this.projectiles.push(p);
          }
        }
      }

      // 11: Heavy Crossbow (석궁)
      const w11 = this.weapons[11];
      if (w11 && w11.Level > 0) {
        w11.CooldownTimer -= dt * effHaste;
        if (w11.CooldownTimer <= 0) {
          const evo = w11.Evolved;
          const awk = w11.Level >= 8;
          w11.CooldownTimer = Math.max(0.42, 1.24 - w11.Level * 0.082) * (evo ? 0.78 : (awk ? 0.88 : 1));
          const count = Math.min(5, 1 + ((w11.Level / 3) | 0) + (evo ? 1 : 0) + cappedBonus);
          const baseDmg = 34 + w11.Level * 14.5 + (awk ? 32 : 0) + (evo ? 42 : 0);
          const pierce = 4 + ((w11.Level / 2) | 0) + this.bonusPierce + (evo ? 4 : 0);

          const useMouse = this.manualAimToggle || this.mouseLeftDown;
          const target = this.FindNearestEnemy(this.px, this.py, 940, null);
          const baseAng = useMouse ? Atan2(this.mouseVirtualY - VH * 0.5, this.mouseVirtualX - VW * 0.5)
                        : (target ? Atan2(target.Y - this.py, target.X - this.px) : Atan2(this.facingY, this.facingX));
          const spread = Math.min(0.46, (count - 1) * 0.085);
          const spd = (evo ? 980 : 860) * this.projSpeedMult;
          for (let i = 0; i < count; i++) {
            const a = baseAng + (count === 1 ? 0 : (-spread * 0.5 + spread * (i / (count - 1))));
            const p = new Projectile();
            p.FromEnemy = false; p.WeaponId = 11; p.Style = 7; p.Angle = a;
            p.X = this.px + Cos(a) * 20; p.Y = this.py + Sin(a) * 20;
            p.Vx = Cos(a) * spd; p.Vy = Sin(a) * spd;
            p.Radius = (14 + (evo ? 5 : 0)) * this.areaMult;
            p.Damage = baseDmg;
            p.Life = 1.35; p.MaxLife = 1.35;
            p.Pierce = pierce; p.BonusCrit = evo ? 0.25 : 0.14;
            p.ShockwaveEvery = evo ? 1 : 0;
            p.Awakened = awk || evo; p.Evolved = evo;
            p.MainColor = evo ? Color.FromArgb(255, 108, 78) : w11.ThemeColor;
            this.projectiles.push(p);
          }
        }
      }
    },

    UpdateProjectiles: function (dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.Life -= dt;
        if (p.Life <= 0) { this.projectiles.splice(i, 1); continue; }

        p.TrailTimer -= dt;
        if (!p.FromEnemy && p.TrailTimer <= 0) {
          p.TrailTimer = 0.055;
          if (p.Style === 0)
            this.SpawnParticle(p.X + this.RandRange(-5, 5), p.Y + this.RandRange(-5, 5), -p.Vx * 0.08, -p.Vy * 0.08, 4, 0.18, p.MainColor);
          else if (p.Style === 1)
            this.SpawnParticle(p.X + Cos(p.SpinAngle) * p.Radius * 0.6, p.Y + Sin(p.SpinAngle) * p.Radius * 0.6, this.RandRange(-24, 24), this.RandRange(-24, 24), 4, 0.20, p.MainColor);
          else if (p.Style === 3 || p.Style === 4 || p.Style === 6 || p.Style === 7)
            this.SpawnParticle(p.X, p.Y, -p.Vx * 0.07, -p.Vy * 0.07, p.Style === 7 ? 4.2 : 3.5, 0.16, p.MainColor);
          else if (p.Style === 5)
            this.SpawnParticle(p.X + this.RandRange(-8, 8), p.Y + this.RandRange(-8, 8), this.RandRange(-30, 30), this.RandRange(-30, 30), 4.5, 0.22, p.MainColor);
        }

        if (p.Style === 1) {
          p.SpinAngle += 15 * dt;
          if (!p.Returning && p.Life < p.MaxLife * 0.58) {
            p.Returning = true;
            p.HitList.length = 0;
            p.HitPropKeys.length = 0;
          }
          if (p.Returning) {
            const dx = this.px - p.X, dy = this.py - p.Y, d = Sqrt(dx * dx + dy * dy);
            if (d < 26 && p.Life < p.MaxLife * 0.45) { this.projectiles.splice(i, 1); continue; }
            if (d > 1) {
              p.Vx += (dx / d) * 1550 * dt;
              p.Vy += (dy / d) * 1550 * dt;
              const spd = Sqrt(p.Vx * p.Vx + p.Vy * p.Vy);
              if (spd > 660) { p.Vx = (p.Vx / spd) * 660; p.Vy = (p.Vy / spd) * 660; }
            }
          }
        }

        if (!p.FromEnemy && p.Style === 4) {
          const ht = this.FindNearestEnemy(p.X, p.Y, 340, p.HitList);
          if (ht) {
            const hdx = ht.X - p.X, hdy = ht.Y - p.Y, hd = Sqrt(hdx * hdx + hdy * hdy);
            if (hd > 1) {
              p.Vx += (hdx / hd) * 1450 * dt;
              p.Vy += (hdy / hd) * 1450 * dt;
              const sp = Sqrt(p.Vx * p.Vx + p.Vy * p.Vy);
              if (sp > 760) { p.Vx = (p.Vx / sp) * 760; p.Vy = (p.Vy / sp) * 760; }
              p.Angle = Atan2(p.Vy, p.Vx);
            }
          }
        } else if (!p.FromEnemy && p.Style === 5) {
          p.SpinAngle += 14 * dt;
        }

        p.X += p.Vx * dt;
        p.Y += p.Vy * dt;

        if (p.FromEnemy) {
          const hitR = p.Radius + this.playerRadius * 0.8;
          if (DistSq(p.X, p.Y, this.px, this.py) <= hitR * hitR) {
            this.DamagePlayer(p.Damage);
            this.SpawnBurst(p.X, p.Y, p.MainColor, 5);
            this.projectiles.splice(i, 1);
          }
        } else {
          for (let pr = this.activeProps.length - 1; pr >= 0; pr--) {
            const dp = this.activeProps[pr];
            if (p.HitPropKeys.indexOf(dp.CellKey) >= 0) continue;
            const prHit = p.Radius + dp.Radius;
            if (DistSq(p.X, p.Y, dp.X, dp.Y) <= prHit * prHit) {
              p.HitPropKeys.push(dp.CellKey);
              this.DamageProp(dp, p.Damage);
            }
          }

          let removed = false;
          const enemyCount = this.enemies.length;
          for (let j = 0; j < enemyCount; j++) {
            const e = this.enemies[j];
            if (e.Dead || e.Hp <= 0) continue;
            if (p.HitList.indexOf(e) >= 0) continue;

            const hitR = p.Radius + e.Radius;
            if (DistSq(p.X, p.Y, e.X, e.Y) <= hitR * hitR) {
              p.HitList.push(e);
              const roll = this.RollWeaponDamage(p.Damage, p.BonusCrit);
              const baseKb = p.Style === 5 ? 42 : (p.Style === 7 ? 32 : (p.Style === 1 ? 22 : (p.Style === 4 ? 8 : (p.Style === 6 ? 12 : 14))));
              const kb = baseKb * this.knockbackMult;
              const plen = Math.max(1, Sqrt(p.Vx * p.Vx + p.Vy * p.Vy));
              const sfxKind = p.Style === 5 ? 2 : 0;
              this.DamageEnemy(e, roll.dmg, roll.critTier > 0, (p.Vx / plen) * kb, (p.Vy / plen) * kb, p.WeaponId, sfxKind, roll.critTier === 2);

              if (p.Style === 3) {
                e.SlowTimer = Math.max(e.SlowTimer, (p.Awakened ? 2.4 : 1.5) * this.durationMult);
                if (p.ShatterFrost && !p.IsFrostShard && this.projectiles.length < 220) {
                  const shards = p.Awakened ? 5 : 3;
                  for (let sh = 0; sh < shards; sh++) {
                    const sa = p.Angle + (6.283185 * sh) / shards + 0.35;
                    const sp = new Projectile();
                    sp.FromEnemy = false; sp.WeaponId = 6; sp.Style = 3; sp.Angle = sa;
                    sp.IsFrostShard = true; sp.ShatterFrost = false; sp.Evolved = p.Evolved;
                    sp.X = e.X; sp.Y = e.Y;
                    sp.Vx = Cos(sa) * 520; sp.Vy = Sin(sa) * 520;
                    sp.Radius = 9 * this.areaMult; sp.Damage = p.Damage * 0.42;
                    sp.Life = 0.34; sp.MaxLife = 0.34; sp.Pierce = 2;
                    sp.MainColor = p.MainColor;
                    sp.HitList.push(e);
                    this.projectiles.push(sp);
                  }
                }
              } else if (p.Style === 4 && p.Awakened && roll.critTier > 0 && this.hp < this.maxHp && Math.random() < 0.20) {
                this.hp = Math.min(this.maxHp, this.hp + 1.2);
              } else if ((p.Style === 5 || p.Style === 7) && p.ShockwaveEvery > 0) {
                p.HitCounter++;
                if (p.HitCounter % p.ShockwaveEvery === 0) {
                  const swR = (p.Style === 7 ? 78 : (p.Awakened ? 115 : 86)) * this.areaMult;
                  this.AddRingBurst(0, e.X, e.Y, 10, swR, 0, 0.20, p.MainColor);
                  this.screenShake = Math.max(this.screenShake, p.Style === 7 ? 3.2 : 4.5);
                  for (let k = 0; k < enemyCount; k++) {
                    const ek = this.enemies[k];
                    if (ek.Dead || ek === e) continue;
                    if (DistSq(e.X, e.Y, ek.X, ek.Y) <= swR * swR) {
                      this.DamageEnemy(ek, roll.dmg * 0.48, false, 0, 0, p.WeaponId, 0, false);
                    }
                  }
                }
              } else if (p.Style === 6 && p.Evolved) {
                const burstR = 64 * this.areaMult;
                this.AddRingBurst(0, e.X, e.Y, 8, burstR, 0, 0.16, Color.FromArgb(255, 224, 102));
                for (let k = 0; k < enemyCount; k++) {
                  const ek = this.enemies[k];
                  if (ek.Dead || ek === e) continue;
                  if (DistSq(e.X, e.Y, ek.X, ek.Y) <= burstR * burstR) {
                    this.DamageEnemy(ek, roll.dmg * 0.42, false, 0, 0, 10, 0, false);
                  }
                }
              }

              this.AddRingBurst(2, e.X, e.Y, 5, 20, p.Angle, 0.13, p.MainColor);

              if (p.Awakened && p.Style === 0) {
                const splashR = 60 * this.areaMult;
                this.AddRingBurst(0, p.X, p.Y, 10, splashR, 0, 0.18, Color.FromArgb(228, 198, 112));
                for (let k = 0; k < enemyCount; k++) {
                  const ek = this.enemies[k];
                  if (ek.Dead || ek === e) continue;
                  if (DistSq(p.X, p.Y, ek.X, ek.Y) <= splashR * splashR) {
                    this.DamageEnemy(ek, roll.dmg * 0.45, false, 0, 0, p.WeaponId, 0, false);
                  }
                }
              }

              p.Pierce--;
              if (p.Pierce <= 0) { this.projectiles.splice(i, 1); removed = true; break; }
            }
          }
          if (removed) continue;
        }
      }
    },

    UpdateHazards: function (dt) {
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const hz = this.hazards[i];
        if (!hz.Detonated) {
          hz.Timer -= dt;
          if (!hz.Hostile && hz.Style === 0 && Math.random() < 0.55) {
            const fallH = Math.max(0, hz.Timer / Math.max(0.01, hz.MaxTimer));
            this.SpawnParticle(
              hz.X + fallH * 200 + this.RandRange(-8, 8),
              hz.Y - fallH * 430 + this.RandRange(-8, 8),
              this.RandRange(25, 75), this.RandRange(-100, -40), 4, 0.22, hz.ZoneColor
            );
          }

          if (hz.Timer <= 0) {
            hz.Detonated = true;
            this.SpawnBurst(hz.X, hz.Y, hz.ZoneColor, 14);
            this.AddRingBurst(0, hz.X, hz.Y, 12, hz.Radius * 1.15, 0, 0.24, hz.ZoneColor);
            if (hz.Style === 0) this.AddBattleDecal(2, hz.X, hz.Y);
            this.screenShake = Math.max(this.screenShake, hz.Hostile ? 8 : (hz.Style === 1 ? 3 : 5.5));
            if (!hz.Hostile) {
              if (hz.Style === 1) AudioEngine.PlayBreak();
              else AudioEngine.PlayWeaponHit(true, 2);
            }

            if (hz.Hostile) {
              const hr = hz.Radius + this.playerRadius * 0.7;
              if (DistSq(hz.X, hz.Y, this.px, this.py) <= hr * hr) this.DamagePlayer(hz.Damage);
              this.hazards.splice(i, 1);
              continue;
            } else {
              this.DamagePropsInRadius(hz.X, hz.Y, hz.Radius, hz.Damage);
              for (let j = 0; j < this.enemies.length; j++) {
                const e = this.enemies[j];
                if (e.Dead) continue;
                const hr = hz.Radius + e.Radius;
                if (DistSq(hz.X, hz.Y, e.X, e.Y) <= hr * hr) {
                  const roll = this.RollWeaponDamage(hz.Damage, 0);
                  this.DamageEnemy(e, roll.dmg, roll.critTier > 0, 0, 0, hz.WeaponId, 2, roll.critTier === 2);
                }
              }
            }
          }
        } else {
          hz.Duration -= dt;
          if (hz.Duration <= 0) { this.hazards.splice(i, 1); continue; }
          if (hz.Style === 1 && hz.Awakened) {
            const ddx = this.px - hz.X, ddy = this.py - hz.Y, dd = Sqrt(ddx * ddx + ddy * ddy);
            if (dd > 65) { hz.X += (ddx / dd) * 42 * dt; hz.Y += (ddy / dd) * 42 * dt; }
          }
          if (Math.random() < 0.25) {
            const fa = this.RandRange(0, 6.283185), fr = this.RandRange(0, hz.Radius * 0.8);
            const pCol = hz.Style === 1 ? (hz.Evolved ? Color.FromArgb(255, 224, 118) : Color.FromArgb(136, 218, 250)) : Color.FromArgb(224, 154, 72);
            this.SpawnParticle(hz.X + Cos(fa) * fr, hz.Y + Sin(fa) * fr, this.RandRange(-14, 14), this.RandRange(-60, -28), 4, 0.28, pCol);
          }

          hz.TickTimer -= dt;
          if (hz.TickTimer <= 0) {
            hz.TickTimer = hz.Style === 1 ? 0.26 : 0.35;
            for (let j = 0; j < this.enemies.length; j++) {
              const e = this.enemies[j];
              if (e.Dead) continue;
              const hr = hz.Radius + e.Radius;
              if (DistSq(hz.X, hz.Y, e.X, e.Y) <= hr * hr) {
                const roll = this.RollWeaponDamage(hz.Damage * 0.28, 0);
                this.DamageEnemy(e, roll.dmg, roll.critTier > 0, 0, 0, hz.WeaponId, 0, roll.critTier === 2);
              }
            }
          }
        }
      }
    },

    CleanupDeadEnemies: function () {
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        if (this.enemies[i].Dead || this.enemies[i].Hp <= 0) this.enemies.splice(i, 1);
      }
    },

    FireEnemyBullet: function (x, y, vx, vy, rad, dmg, life, col) {
      const p = new Projectile();
      p.FromEnemy = true; p.WeaponId = -1; p.Style = 2;
      p.X = x; p.Y = y; p.Vx = vx; p.Vy = vy;
      p.Radius = rad; p.Damage = dmg; p.Life = life; p.MaxLife = life;
      p.Pierce = 1; p.MainColor = col;
      this.projectiles.push(p);
    },

    DamagePlayer: function (rawDmg) {
      if (this.invulnTimer > 0 || this.state !== GameState.Playing) return;
      const finalDmg = Math.max(3, rawDmg - this.armor);
      this.hp -= finalDmg;
      this.invulnTimer = 0.45 + this.invulnBonus;
      this.screenShake = Math.max(this.screenShake, 9);
      AudioEngine.PlayWeaponHit(true, 0);
      this.AddFloatingText("-" + Math.round(finalDmg), this.px, this.py - 30, Color.FromArgb(232, 96, 102), true);
      this.SpawnBurst(this.px, this.py, Color.FromArgb(216, 82, 92), 8);

      if (this.thornsDmg > 0) {
        const retDmg = (this.thornsDmg + this.armor * 4.5) * this.GetEffectiveDmgMult();
        const rad = 165 * this.areaMult;
        this.AddRingBurst(0, this.px, this.py, 16, rad, 0, 0.22, Color.FromArgb(228, 178, 108));
        for (let i = 0; i < this.enemies.length; i++) {
          const en = this.enemies[i];
          if (en.Dead) continue;
          if (DistSq(this.px, this.py, en.X, en.Y) <= rad * rad) {
            this.DamageEnemy(en, retDmg, false, 0, 0, -1, 0, false);
          }
        }
      }
    },

    DamageEnemy: function (e, dmg, crit, knockX, knockY, weaponId, weaponSfxKind, overcrit) {
      if (e.Dead || e.Hp <= 0) return;
      if (this.bossDmgMult > 1.0 && (e.IsBoss || e.IsElite || e.Kind === EnemyKind.Golem || e.Kind === EnemyKind.Reaper)) {
        dmg *= this.bossDmgMult;
      }
      e.Hp -= dmg;
      e.HitFlash = 0.10;

      if (weaponId >= 0 && weaponId < this.weapons.length) {
        this.weapons[weaponId].TotalDamage += dmg;
      }

      let executed = false;
      if (!e.IsBoss && e.Hp > 0 && this.executeThreshold > 0 && (e.Hp / Math.max(1, e.MaxHp)) <= this.executeThreshold) {
        e.Hp = 0;
        executed = true;
        AudioEngine.PlayExecute();
        this.TriggerMicroHitstop(0.024);
      } else {
        AudioEngine.PlayWeaponHit(crit || overcrit, weaponSfxKind);
        if (overcrit) this.TriggerMicroHitstop(0.022);
      }

      if (!e.IsBoss) {
        const kbResist = (e.IsElite || e.Kind === EnemyKind.Golem || e.Kind === EnemyKind.Reaper) ? 0.25 : (e.Kind === EnemyKind.Skeleton || e.Kind === EnemyKind.Gargoyle ? 0.5 : 1.0);
        e.X += knockX * kbResist;
        e.Y += knockY * kbResist;
      }

      if (this.texts.length < 90) {
        const shown = Math.max(1, Math.round(dmg));
        if (executed)
          this.AddFloatingText("EXEC! " + shown, e.X, e.Y - e.Radius - 14, Color.FromArgb(218, 126, 255), true);
        else if (overcrit)
          this.AddFloatingText(shown + "!!", e.X + this.RandRange(-10, 10), e.Y - e.Radius - 14, Color.FromArgb(255, 146, 56), true);
        else if (crit)
          this.AddFloatingText(shown + "!", e.X + this.RandRange(-10, 10), e.Y - e.Radius - 10, Color.FromArgb(238, 204, 104), true);
        else
          this.AddFloatingText("" + shown, e.X + this.RandRange(-10, 10), e.Y - e.Radius - 10, Color.FromArgb(218, 224, 234), false);
      }

      if (e.Hp <= 0 && !e.Dead) {
        e.Dead = true;
        this.OnEnemyKilled(e);
      }
    },

    OnEnemyKilled: function (e) {
      this.kills++;
      this.comboCount++;
      this.comboMaxTime = this.comboCount >= 100 ? 2.6 : (this.comboCount >= 40 ? 3.2 : 4.0);
      this.comboTimer = this.comboMaxTime;
      if (this.comboCount > this.maxCombo) this.maxCombo = this.comboCount;
      if (this.comboCount === 40)
        this.AddFloatingText("★ 40 COMBO! 공속 +6% · 이속 +8% ★", this.px, this.py - 50, Color.FromArgb(242, 206, 108), true);
      else if (this.comboCount === 100)
        this.AddFloatingText("★ 100 FEVER! 공속 +12% · 이속 +15% ★", this.px, this.py - 56, Color.FromArgb(255, 148, 62), true);

      if (e.Kind === EnemyKind.Skeleton) this.AddBattleDecal(1, e.X, e.Y);
      else if (e.IsBoss || e.IsElite || Math.random() < 0.45) this.AddBattleDecal(0, e.X, e.Y);

      this.SpawnBurst(e.X, e.Y, e.RimColor, e.IsBoss ? 36 : (e.IsElite ? 16 : 5));

      if (this.vampChance > 0 && this.hp < this.maxHp && Math.random() < this.vampChance) {
        this.hp = Math.min(this.maxHp, this.hp + 2.5);
      }

      const g = new Gem();
      g.Kind = 0; g.X = e.X; g.Y = e.Y; g.Value = e.ExpValue;
      this.gems.push(g);

      if (e.IsElite) {
        this.TriggerMicroHitstop(0.030);
        this.rerolls++;
        this.SpawnDiamondDrop(e.X - 16, e.Y);
        const bonus = new Gem();
        const r = Math.random();
        bonus.Kind = r < 0.25 ? 6 : (r < 0.62 ? 2 : 1);
        bonus.X = e.X + 16; bonus.Y = e.Y; bonus.Value = 45;
        this.gems.push(bonus);

        if (Math.random() < 0.35) {
          const pChest = new Gem();
          pChest.Kind = 5; pChest.X = e.X; pChest.Y = e.Y + 20;
          this.gems.push(pChest);
        }
        this.AddFloatingText("정예 처치! 수정 & 리롤 +1", e.X, e.Y - 28, Color.FromArgb(228, 198, 108), true);
      } else if (!e.IsBoss && Math.random() < 0.008) {
        const heal = new Gem();
        heal.Kind = 1; heal.X = e.X; heal.Y = e.Y; heal.Value = 28;
        this.gems.push(heal);
      }

      if (e.IsBoss) {
        this.slowMoTimer = 0.85;
        this.screenShake = 18;
        this.rerolls += 2;
        this.banishes += 1;
        AudioEngine.PlayJackpot();
        for (let d = 0; d < 4; d++) this.SpawnDiamondDrop(e.X - 30 + d * 20, e.Y + 20);

        const chest = new Gem();
        chest.Kind = 3; chest.X = e.X; chest.Y = e.Y;
        this.gems.push(chest);

        this.AddFloatingText("★ 보스 토벌! 성유물 상자 & 수정 4개 드랍! ★", e.X, e.Y - 48, Color.FromArgb(242, 208, 108), true);

        if (e.Kind === EnemyKind.Boss15 && !this.boss15DefeatedPromptShown) {
          this.boss15DefeatedPromptShown = true;
          this.hp = this.maxHp;
          this.pendingVictoryPrompt = true;
        }
      }
    },

    TriggerSoulNovaBomb: function () {
      AudioEngine.PlayBomb();
      this.screenShake = 16;
      this.soulBombFlashTimer = 0.28;
      this.AddRingBurst(0, this.px, this.py, 24, 880, 0, 0.36, Color.FromArgb(242, 210, 124));
      this.AddFloatingText("★ 신성 심판 폭탄 발동! 화면 내 적 소멸! ★", this.px, this.py - 48, Color.FromArgb(246, 218, 128), true);

      let wiped = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        const en = this.enemies[i];
        if (en.Dead) continue;
        if (Dist(this.px, this.py, en.X, en.Y) <= 950) {
          if (en.IsBoss) this.DamageEnemy(en, en.MaxHp * 0.14, true, 0, 0, -1, 2, false);
          else { wiped++; this.DamageEnemy(en, en.Hp + 999, true, 0, 0, -1, 2, false); }
        }
      }
      this.CleanupDeadEnemies();
      if (wiped > 0) this.AddFloatingText(wiped + "체 정화 완료!", this.px, this.py - 74, Color.FromArgb(238, 226, 178), true);
    },

    AddFloatingText: function (txt, x, y, col, big) {
      const ft = new FloatingText();
      ft.Text = txt; ft.X = x; ft.Y = y;
      ft.Vy = big ? -52 : -36;
      ft.Life = big ? 0.96 : 0.65; ft.MaxLife = ft.Life;
      ft.TextColor = col; ft.Big = !!big;
      this.texts.push(ft);
    },

    SpawnParticle: function (x, y, vx, vy, size, life, col) {
      if (this.particles.length > 340) return;
      const p = new Particle();
      p.X = x; p.Y = y; p.Vx = vx; p.Vy = vy;
      p.Size = size; p.Life = life; p.MaxLife = life; p.PColor = col;
      this.particles.push(p);
    },

    SpawnBurst: function (x, y, col, count) {
      for (let i = 0; i < count; i++) {
        const a = this.RandRange(0, 6.283185);
        const spd = this.RandRange(45, 185);
        this.SpawnParticle(x, y, Cos(a) * spd, Sin(a) * spd, (i % 2 === 0) ? 4 : 6, this.RandRange(0.20, 0.44), col);
      }
    },

    // ==================== BOOTSTRAP & rAF LOOP ====================
    Tick: function (nowMs) {
      let dt = (nowMs - this.lastFrameMs) * 0.001;
      this.lastFrameMs = nowMs;
      if (dt > 0.05) dt = 0.05;
      if (dt < 0.0001) dt = 0.0001;

      if (this.shopFeedbackTimer > 0) this.shopFeedbackTimer = Math.max(0, this.shopFeedbackTimer - dt);
      if (this.menuFeedbackTimer > 0) this.menuFeedbackTimer = Math.max(0, this.menuFeedbackTimer - dt);
      if (this.cardOpenAnim < 1) this.cardOpenAnim = Math.min(1, this.cardOpenAnim + dt * 6.5);
      if (this.state !== GameState.Playing) this.UpdateMenuEmbers(dt);

      if (this.state === GameState.Playing) {
        if (this.hitstopCooldown > 0) this.hitstopCooldown = Math.max(0, this.hitstopCooldown - dt);
        if (this.hitstopTimer > 0) {
          this.hitstopTimer -= dt;
        } else {
          let simDt = dt;
          if (this.slowMoTimer > 0) {
            this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
            simDt = dt * 0.28;
          }
          this.UpdateGame(simDt);
        }
      }

      if (this.Render) this.Render(this.ctx);
      requestAnimationFrame((t) => this.Tick(t));
    },

    Start: function () {
      SaveSystem.Load();
      AudioEngine.Init();
      SpriteBank.LoadAll();

      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas.getContext("2d", { alpha: false });
      this.ctx.imageSmoothingEnabled = false;

      this.startTimeSec = performance.now();
      this.lastFrameMs = this.startTimeSec;

      this.ResizeCanvas();
      this.InitMenuEmbers();
      this.InitWeaponCatalog();
      this.ResetRun();
      this.state = GameState.MainMenu;
      this.BindInputEvents();

      requestAnimationFrame((t) => this.Tick(t));
    }
  };

  window.Game = Game;
})();
