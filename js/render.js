/* =========================================================================
 * Abyss Survivor v7.2 (Web Edition) - js/render.js
 * - Diablo Gothic Main Menu, Royal Armory Shop, Options, 2-Page Weapon Codex
 * - Gothic Pause & Weapon DPS Report, Tarot Cards (Banish/Lock/Reroll/Preview)
 * - 2.5D Depth-Sorted Battle World, Gossamer Paladin Sanctuary
 * - Live Draining Combo/Fever HUD, Giant Rotating Directional Arrows + Distance(m)
 * - Gothic Carved Serif Combat Damage Numbers & Auto-Bootstrap
 * ========================================================================= */
(function () {
  "use strict";

  const {
    VW, VH, MAX_BONUS_PROJECTILES,
    GameState, EnemyKind,
    Sin, Cos, Sqrt, Atan2, Clamp, ClampInt, Snap2, FormatTime, AngleToDir16,
    Color, SafeColor, RarityLabel
  } = window.AbyssCore;

  const Game = window.Game;
  const SaveSystem = window.SaveSystem;
  const SpriteBank = window.SpriteBank;

  // ==================== FONT DEFINITIONS (1600x900 Logical Space) ====================
  const F_TITLE = '700 48px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_HEADER = '700 28px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_SUBHEADER = '700 18px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_CARD_TITLE = '700 18px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_BODY = '400 14px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_BODY_BOLD = '700 14px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_SMALL = '700 12.5px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_TINY = '700 11px "Malgun Gothic", "Noto Sans KR", sans-serif';
  const F_DMG = '700 16px Georgia, "Times New Roman", serif';
  const F_DMG_CRIT = '700 22px Georgia, "Times New Roman", serif';
  const F_TIMER = '700 30px Georgia, "Times New Roman", serif';
  const F_GOTHIC_TITLE = '700 34px Batang, "Nanum Myeongjo", Georgia, serif';
  const F_GOTHIC_HEADER = '700 26px Batang, "Nanum Myeongjo", Georgia, serif';
  const F_GOTHIC_SUB = '700 19px Batang, "Nanum Myeongjo", Georgia, serif';
  const F_GOTHIC_BTN = '700 18px Batang, "Nanum Myeongjo", Georgia, serif';
  const F_GOTHIC_SMALL = '700 13.5px Batang, "Nanum Myeongjo", Georgia, serif';
  const F_ENG_SERIF = '700 13.5px Georgia, "Times New Roman", serif';

  function fontLineHeight(fontStr) {
    const m = /(\d+(?:\.\d+)?)px/.exec(fontStr);
    return m ? parseFloat(m[1]) * 1.28 : 18;
  }

  function formatNumber(n) {
    return Math.floor(n).toLocaleString("en-US");
  }

  // ==================== CANVAS DRAWING PRIMITIVES ====================
  function pathChamferBox(g, x, y, w, h, c) {
    g.beginPath();
    g.moveTo(x + c, y);
    g.lineTo(x + w - c, y);
    g.lineTo(x + w, y + c);
    g.lineTo(x + w, y + h - c);
    g.lineTo(x + w - c, y + h);
    g.lineTo(x + c, y + h);
    g.lineTo(x, y + h - c);
    g.lineTo(x, y + c);
    g.closePath();
  }

  function pathPolygon(g, cx, cy, r, sides, rot) {
    g.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (6.283185 * i) / sides;
      const px = Snap2(cx + Cos(a) * r);
      const py = Snap2(cy + Sin(a) * r);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  }

  function drawSpriteCentered(g, bmp, cx, cy) {
    if (!bmp) return;
    const w = bmp.naturalWidth || bmp.width;
    const h = bmp.naturalHeight || bmp.height;
    if (!w || !h) return;
    g.drawImage(bmp, Math.floor(cx - w * 0.5), Math.floor(cy - h * 0.5), w, h);
  }

  function drawSpriteScaled(g, bmp, cx, cy, scale) {
    if (!bmp) return;
    const bw = bmp.naturalWidth || bmp.width;
    const bh = bmp.naturalHeight || bmp.height;
    if (!bw || !bh) return;
    const w = Math.max(4, Math.floor(bw * scale));
    const h = Math.max(4, Math.floor(bh * scale));
    g.drawImage(bmp, Math.floor(cx - w * 0.5), Math.floor(cy - h * 0.5), w, h);
  }

  function drawText(g, text, font, col, x, y) {
    g.font = font;
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillStyle = (col instanceof Color) ? col.rgba() : col;
    g.fillText(text, x, y);
  }

  function drawTextCenteredInRect(g, text, font, col, x, y, w, h) {
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = (col instanceof Color) ? col.rgba() : col;
    g.fillText(text, x + w * 0.5, y + h * 0.5 + 1);
  }

  function drawWrappedText(g, text, font, col, x, y, maxW, maxH) {
    if (!text) return;
    g.font = font;
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillStyle = (col instanceof Color) ? col.rgba() : col;
    const lh = fontLineHeight(font);
    const paragraphs = String(text).split("\n");
    let curY = y;

    for (let p = 0; p < paragraphs.length; p++) {
      const para = paragraphs[p];
      let line = "";
      for (let i = 0; i < para.length; i++) {
        const ch = para[i];
        const test = line + ch;
        if (g.measureText(test).width > maxW && line.length > 0) {
          g.fillText(line, x, curY);
          curY += lh;
          if (curY + lh > y + maxH + 4) return;
          line = ch === " " ? "" : ch;
        } else {
          line = test;
        }
      }
      if (line.length > 0) {
        g.fillText(line, x, curY);
        curY += lh;
      }
      if (curY + lh > y + maxH + 4) return;
    }
  }

  function drawOrnamentalPanel(g, x, y, w, h, bgTop, bgBot, borderCol, borderW) {
    // Shadow
    pathChamferBox(g, x + 3, y + 4, w, h, 9);
    g.fillStyle = "rgba(4,3,7,0.50)";
    g.fill();

    // Main metallic fill
    pathChamferBox(g, x, y, w, h, 9);
    const grad = g.createLinearGradient(x, y, x, y + Math.max(10, h));
    grad.addColorStop(0, bgTop.rgba());
    grad.addColorStop(1, bgBot.rgba());
    g.fillStyle = grad;
    g.fill();

    // Dark outer bevel + main border
    g.lineWidth = borderW + 1.6;
    g.strokeStyle = "rgba(12,10,14,0.86)";
    g.stroke();
    g.lineWidth = borderW;
    g.strokeStyle = borderCol.rgba();
    g.stroke();

    // Inner hairline trim
    pathChamferBox(g, x + 4, y + 4, w - 8, h - 8, 6);
    g.lineWidth = 1;
    g.strokeStyle = SafeColor(78, borderCol.r, borderCol.g, borderCol.b).rgba();
    g.stroke();

    // Corner forged diamond studs
    g.fillStyle = SafeColor(195, borderCol.r, borderCol.g, borderCol.b).rgba();
    const rx = [x + 8, x + w - 8, x + 8, x + w - 8];
    const ry = [y + 8, y + 8, y + h - 8, y + h - 8];
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.moveTo(rx[k], ry[k] - 2.6);
      g.lineTo(rx[k] + 2.6, ry[k]);
      g.lineTo(rx[k], ry[k] + 2.6);
      g.lineTo(rx[k] - 2.6, ry[k]);
      g.closePath();
      g.fill();
    }
  }

  function drawCenteredText(g, text, font, col, y) {
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "top";
    g.fillStyle = "rgba(6,6,10,0.78)";
    g.fillText(text, VW * 0.5 + 2, y + 2);
    g.fillStyle = (col instanceof Color) ? col.rgba() : col;
    g.fillText(text, VW * 0.5, y);
  }

  function drawMetallicSerifText(g, text, font, topCol, botCol, cx, y) {
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "top";
    const lh = fontLineHeight(font);
    g.fillStyle = "rgba(76,18,22,0.58)";
    g.fillText(text, cx, y + 3.5);
    g.fillStyle = "rgba(6,5,10,0.90)";
    g.fillText(text, cx + 2, y + 2);
    g.fillText(text, cx - 1, y + 1);

    const grad = g.createLinearGradient(cx, y, cx, y + lh);
    grad.addColorStop(0, topCol.rgba());
    grad.addColorStop(1, botCol.rgba());
    g.fillStyle = grad;
    g.fillText(text, cx, y);
  }

  function drawGothicDivider(g, cx, y, halfW, goldCol, rubyCol) {
    g.lineWidth = 1.6;
    g.strokeStyle = SafeColor(190, goldCol.r, goldCol.g, goldCol.b).rgba();
    g.beginPath();
    g.moveTo(cx - halfW, y);
    g.lineTo(cx + halfW, y);
    g.stroke();

    g.lineWidth = 1;
    g.strokeStyle = "rgba(96,34,38,0.60)";
    g.beginPath();
    g.moveTo(cx - halfW * 0.72, y + 3.5);
    g.lineTo(cx + halfW * 0.72, y + 3.5);
    g.stroke();

    // Center ruby gem
    g.beginPath();
    g.moveTo(cx, y - 7);
    g.lineTo(cx + 9, y);
    g.lineTo(cx, y + 7);
    g.lineTo(cx - 9, y);
    g.closePath();
    g.fillStyle = rubyCol.rgba();
    g.fill();
    g.lineWidth = 1.4;
    g.strokeStyle = goldCol.rgba();
    g.stroke();

    // Wing lozenges
    const wing = halfW * 0.52;
    g.fillStyle = goldCol.rgba();
    for (let side = -1; side <= 1; side += 2) {
      const wx = cx + side * wing;
      g.beginPath();
      g.moveTo(wx, y - 4);
      g.lineTo(wx + 6, y);
      g.lineTo(wx, y + 4);
      g.lineTo(wx - 6, y);
      g.closePath();
      g.fill();
    }
  }

  function drawGothicVignette(g, strength) {
    g.lineWidth = 140;
    g.strokeStyle = SafeColor(strength / 2, 26, 8, 12).rgba();
    g.strokeRect(0, 0, VW, VH);
    g.lineWidth = 76;
    g.strokeStyle = SafeColor(strength, 6, 5, 10).rgba();
    g.strokeRect(0, 0, VW, VH);
  }

  function drawGothicPlaque(g, x, y, w, h, highlighted, accent) {
    const bgTop = highlighted ? Color.FromArgb(246, 54, 24, 30) : Color.FromArgb(236, 26, 24, 32);
    const bgBot = highlighted ? Color.FromArgb(246, 26, 13, 18) : Color.FromArgb(236, 14, 13, 19);
    const rim = highlighted ? Color.FromArgb(238, 196, 98) : accent;

    if (highlighted) {
      pathChamferBox(g, x - 4, y - 4, w + 8, h + 8, 11);
      g.fillStyle = "rgba(212,72,54,0.22)";
      g.fill();
    }

    drawOrnamentalPanel(g, x, y, w, h, bgTop, bgBot, rim, highlighted ? 2.4 : 1.5);

    g.lineWidth = 1;
    g.strokeStyle = SafeColor(highlighted ? 95 : 42, 248, 224, 168).rgba();
    g.beginPath();
    g.moveTo(x + 14, y + 6);
    g.lineTo(x + w - 14, y + 6);
    g.stroke();
  }

  // ==================== ATTACH RENDERER TO window.Game ====================
  Object.assign(Game, {
    CountEvolvedWeapons: function () {
      let cnt = 0;
      for (let i = 0; i < this.weapons.length; i++) {
        if (this.weapons[i].Evolved) cnt++;
      }
      return cnt;
    },

    DrawFloatingEmbers: function (g) {
      const tNow = this.GetAppSeconds();
      for (let i = 0; i < this.EMBER_COUNT; i++) {
        const alphaF = Clamp(this.emberY[i] / (VH * 0.85), 0.15, 1);
        const a = ClampInt(((135 + Sin(tNow * 6 + i) * 55) * alphaF) | 0, 25, 220);
        const col = (i % 3 === 0) ? SafeColor(a, 248, 186, 82) : SafeColor(a, 224, 96, 46);
        const sz = this.emberSize[i];
        g.fillStyle = col.rgba();
        g.fillRect(this.emberX[i], this.emberY[i], sz, sz);
      }
    },

    DrawWeaponPixelIcon: function (g, wid, cx, cy, scale) {
      g.imageSmoothingEnabled = false;
      if (wid === 0 && SpriteBank.FxSlash[0]) drawSpriteScaled(g, SpriteBank.FxSlash[0], cx, cy, scale);
      else if (wid === 1 && SpriteBank.FxSword[0]) drawSpriteScaled(g, SpriteBank.FxSword[0], cx, cy, scale);
      else if (wid === 3 && SpriteBank.FxScythe[0]) drawSpriteScaled(g, SpriteBank.FxScythe[0], cx, cy, scale * 0.88);
      else if (wid === 4 && SpriteBank.FxMeteor) drawSpriteScaled(g, SpriteBank.FxMeteor, cx, cy, scale);
      else if (wid === 6 && SpriteBank.FxLance[0]) drawSpriteScaled(g, SpriteBank.FxLance[0], cx, cy, scale * 0.88);
      else if (wid === 7 && SpriteBank.FxDagger[0]) drawSpriteScaled(g, SpriteBank.FxDagger[0], cx, cy, scale);
      else if (wid === 8 && SpriteBank.FxVial) drawSpriteScaled(g, SpriteBank.FxVial, cx, cy, scale);
      else if (wid === 9 && SpriteBank.FxFlail[0]) drawSpriteScaled(g, SpriteBank.FxFlail[0], cx, cy, scale * 0.88);
      else if (wid === 10 && SpriteBank.FxArrow[0]) drawSpriteScaled(g, SpriteBank.FxArrow[0], cx, cy, scale * 0.92);
      else if (wid === 11 && SpriteBank.FxBolt[0]) drawSpriteScaled(g, SpriteBank.FxBolt[0], cx, cy, scale * 0.90);
      else {
        const c = (wid >= 0 && wid < this.weapons.length) ? this.weapons[wid].ThemeColor : Color.FromArgb(245, 206, 98);
        pathPolygon(g, cx, cy, 13 * scale, wid === 2 ? 3 : 6, 0);
        g.lineWidth = 2.2;
        g.strokeStyle = c.rgba();
        g.stroke();
      }
    },

    DrawPassivePixelIcon: function (g, pid, cx, cy) {
      g.imageSmoothingEnabled = false;
      if (pid === 5 && SpriteBank.ItemPotion) drawSpriteCentered(g, SpriteBank.ItemPotion, cx, cy);
      else if (pid === 8 && SpriteBank.ItemMagnet) drawSpriteCentered(g, SpriteBank.ItemMagnet, cx, cy);
      else if (pid === 16 && SpriteBank.ItemDiamond) drawSpriteCentered(g, SpriteBank.ItemDiamond, cx, cy);
      else {
        const tier = (pid === 2 || pid === 3 || pid === 9 || pid === 15 || pid === 18) ? 2 : ((pid === 1 || pid === 7 || pid === 10 || pid === 13 || pid === 17) ? 1 : 0);
        if (SpriteBank.Gems[tier]) drawSpriteScaled(g, SpriteBank.Gems[tier], cx, cy, 1.15);
      }
    },

    // ==================== MASTER RENDER PIPELINE ====================
    Render: function (g) {
      if (!g) return;
      g.imageSmoothingEnabled = false;

      if (this.state === GameState.MainMenu) { this.DrawMainMenuScreen(g); return; }
      if (this.state === GameState.Shop) { this.DrawShopScreen(g); return; }
      if (this.state === GameState.Options) { this.DrawOptionsScreen(g); return; }
      if (this.state === GameState.Codex) { this.DrawCodexScreen(g); return; }

      const shakeX = this.screenShake > 0.2 ? Snap2(this.RandRange(-this.screenShake, this.screenShake)) : 0;
      const shakeY = this.screenShake > 0.2 ? Snap2(this.RandRange(-this.screenShake, this.screenShake)) : 0;
      const camX = Snap2(this.px - VW * 0.5 + shakeX);
      const camY = Snap2(this.py - VH * 0.5 + shakeY);

      this.DrawArenaFloor(g, camX, camY);
      this.DrawWorld(g, camX, camY);
      this.DrawAtmosphericOverlays(g);
      this.DrawHUD(g);

      if (this.state === GameState.LevelUp || this.state === GameState.RelicSelect || this.state === GameState.PerkSelect) {
        this.DrawCardOverlay(g);
      } else if (this.state === GameState.Paused) {
        this.DrawPauseOverlay(g);
      } else if (this.state === GameState.VictoryPrompt) {
        this.DrawVictoryOverlay(g);
      } else if (this.state === GameState.GameOver) {
        this.DrawGameOverOverlay(g);
      }
    },

    // ==================== ARENA FLOOR & 2.5D BATTLE WORLD ====================
    DrawArenaFloor: function (g, camX, camY) {
      g.imageSmoothingEnabled = false;
      if (SpriteBank.BgDungeon) {
        const tile = 512;
        const startGX = Math.floor(camX / tile);
        const endGX = Math.floor((camX + VW) / tile) + 1;
        const startGY = Math.floor(camY / tile);
        const endGY = Math.floor((camY + VH) / tile) + 1;
        for (let gx = startGX; gx <= endGX; gx++) {
          for (let gy = startGY; gy <= endGY; gy++) {
            g.drawImage(SpriteBank.BgDungeon, Math.floor(gx * tile - camX), Math.floor(gy * tile - camY), tile, tile);
          }
        }
      } else {
        g.fillStyle = "#1a1b22";
        g.fillRect(0, 0, VW, VH);
      }

      // Ambient floor bones
      const cell = 440;
      const cStartX = Math.floor(camX / cell) - 1;
      const cEndX = Math.floor((camX + VW) / cell) + 1;
      const cStartY = Math.floor(camY / cell) - 1;
      const cEndY = Math.floor((camY + VH) / cell) + 1;
      for (let cx = cStartX; cx <= cEndX; cx++) {
        for (let cy = cStartY; cy <= cEndY; cy++) {
          const h = (Math.imul(cx, 92837111) ^ Math.imul(cy, 36447981)) & 0x7FFFFFFF;
          if (h % 6 !== 0 || !SpriteBank.PropBones) continue;
          const sx = cx * cell + (h % 260) + 80 - camX;
          const sy = cy * cell + ((h >> 5) % 260) + 80 - camY;
          if (sx < -80 || sx > VW + 80 || sy < -80 || sy > VH + 80) continue;
          drawSpriteCentered(g, SpriteBank.PropBones, sx, sy);
        }
      }

      // Battlefield Remains Decals
      for (let i = 0; i < this.decals.length; i++) {
        const bd = this.decals[i];
        const sx = bd.X - camX;
        const sy = bd.Y - camY;
        if (sx < -60 || sx > VW + 60 || sy < -60 || sy > VH + 60) continue;
        const bmp = bd.Kind === 0 ? SpriteBank.DecalBlood : (bd.Kind === 1 ? SpriteBank.DecalBones : SpriteBank.DecalScorch);
        drawSpriteCentered(g, bmp, sx, sy);
      }
    },

    DrawPaladinSanctuaryRetro: function (g, sx, sy, rad, evo) {
      const cFill = evo ? SafeColor(16, 152, 224, 255) : SafeColor(8, 118, 156, 196);
      const cRim = evo ? SafeColor(72, 214, 248, 255) : SafeColor(30, 138, 174, 212);
      const cRune = evo ? SafeColor(56, 252, 222, 128) : SafeColor(20, 156, 182, 206);

      g.save();
      g.beginPath();
      g.arc(sx, sy, rad, 0, 6.283185);
      g.fillStyle = cFill.rgba();
      g.fill();

      g.lineWidth = evo ? 2.0 : 1.0;
      g.strokeStyle = cRim.rgba();
      g.setLineDash(evo ? [12, 5] : [8, 6]);
      g.stroke();

      g.beginPath();
      g.arc(sx, sy, rad * 0.82, 0, 6.283185);
      g.strokeStyle = cRune.rgba();
      g.setLineDash(evo ? [4, 4] : [2, 5]);
      g.stroke();

      g.setLineDash([]);
      if (evo) {
        // Evolved Absolute Zero Sanctuary: rotating 12-point frost crystal polygon + inner hex star
        pathPolygon(g, sx, sy, rad * 0.94, 12, this.sanctuaryAngle * 0.5);
        g.lineWidth = 1.4;
        g.strokeStyle = "rgba(204,246,255,0.28)";
        g.stroke();

        pathPolygon(g, sx, sy, rad * 0.62, 6, -this.sanctuaryAngle * 0.7);
        g.strokeStyle = "rgba(255,224,132,0.25)";
        g.stroke();
      }
      g.beginPath();
      const spokes = evo ? 12 : 8;
      for (let k = 0; k < spokes; k++) {
        const a = this.sanctuaryAngle * (evo ? 0.55 : 0.35) + (6.283185 * k) / spokes;
        g.moveTo(sx + Cos(a) * (rad - (evo ? 14 : 7)), sy + Sin(a) * (rad - (evo ? 14 : 7)));
        g.lineTo(sx + Cos(a) * rad, sy + Sin(a) * rad);
      }
      g.strokeStyle = cRim.rgba();
      g.stroke();
      g.restore();
    },

    DrawSolidObstaclesPass: function (g, camX, camY, backPass) {
      const rockOffY = [-6, -6, -4, -18, -8];
      const treeOffY = [-30, -32, -16, -44, -48];
      for (let i = 0; i < this.solidObstacles.length; i++) {
        const ob = this.solidObstacles[i];
        const isBack = (ob.Y <= this.py);
        if (isBack !== backPass) continue;

        const sx = ob.X - camX;
        const sy = ob.Y - camY;
        if (sx < -160 || sx > VW + 160 || sy < -180 || sy > VH + 160) continue;

        if (ob.Kind <= 4) {
          const idx = ob.Kind % 5;
          drawSpriteCentered(g, SpriteBank.ObsRocks[idx], sx, sy + rockOffY[idx]);
        } else {
          const idx = (ob.Kind - 5) % 5;
          drawSpriteCentered(g, SpriteBank.ObsTrees[idx], sx, sy + treeOffY[idx]);
        }
      }
    },

    GetEnemySprite: function (en) {
      const spd = (en.Kind === EnemyKind.Bat || en.Kind === EnemyKind.Spider) ? 9 : 5.2;
      const f = (((this.elapsedTime + en.AnimOffset) * spd) | 0) & 1;
      if (en.Kind === EnemyKind.Ghoul) return SpriteBank.Ghoul[f];
      if (en.Kind === EnemyKind.Bat) return SpriteBank.Bat[f];
      if (en.Kind === EnemyKind.Skeleton) return SpriteBank.Skel[f];
      if (en.Kind === EnemyKind.Mage) return SpriteBank.Mage[f];
      if (en.Kind === EnemyKind.Bomber) return SpriteBank.Bomber[f];
      if (en.Kind === EnemyKind.Spider) return SpriteBank.Spider[f];
      if (en.Kind === EnemyKind.Wraith) return SpriteBank.Wraith[f];
      if (en.Kind === EnemyKind.Gargoyle) return SpriteBank.Gargoyle[f];
      if (en.Kind === EnemyKind.Golem) return SpriteBank.Golem[f];
      if (en.Kind === EnemyKind.Reaper) return SpriteBank.Reaper[f];
      if (en.Kind === EnemyKind.Elite) return SpriteBank.Elite[f];
      if (en.Kind === EnemyKind.Boss5) return SpriteBank.Boss5[f];
      if (en.Kind === EnemyKind.Boss10) return SpriteBank.Boss10[f];
      return SpriteBank.Boss15[f];
    },

    DrawWorld: function (g, camX, camY) {
      // 1. Paladin's Sanctuary (Weapon 5)
      const w5 = this.weapons[5];
      if (w5 && w5.Level > 0) {
        const evo = w5.Evolved;
        const rad = (112 + w5.Level * 14 + (w5.Level >= 8 ? 28 : 0) + (w5.Evolved ? 32 : 0)) * this.areaMult;
        this.DrawPaladinSanctuaryRetro(g, this.px - camX, this.py - camY, rad, evo);
      }

      // 2. Ancient Blessing Shrines (2x size!)
      for (let i = 0; i < this.shrines.length; i++) {
        const sh = this.shrines[i];
        const sx = sh.X - camX;
        const sy = sh.Y - camY;
        if (sx < -260 || sx > VW + 260 || sy < -260 || sy > VH + 260) {
          this.DrawDirectionalPointer(g, sh.X, sh.Y, Color.FromArgb(118, 228, 186), "성소", SpriteBank.PropShrine);
          continue;
        }
        const pulseR = sh.Radius + Sin(sh.Pulse) * 6;
        pathPolygon(g, sx, sy, pulseR, 20, this.elapsedTime * 0.35);
        g.fillStyle = "rgba(92,214,174,0.13)";
        g.fill();
        g.lineWidth = 2.6;
        g.strokeStyle = "rgba(124,232,194,0.92)";
        g.stroke();

        if (sh.ChargeProgress > 0.01) {
          g.beginPath();
          g.arc(sx, sy, sh.Radius * 0.94, -Math.PI * 0.5, -Math.PI * 0.5 + 6.283185 * sh.ChargeProgress);
          g.lineWidth = 6;
          g.strokeStyle = "rgb(242,216,114)";
          g.stroke();
        }
        drawSpriteScaled(g, SpriteBank.PropShrine, sx, sy - 20, 2.0);

        const shLabel = sh.ChargeProgress > 0.01
          ? ("성소 정화 중 " + ((sh.ChargeProgress * 100) | 0) + "%")
          : "축복의 성소 (안에서 3초 대기)";
        g.font = F_SUBHEADER;
        g.textAlign = "center";
        g.textBaseline = "top";
        g.fillStyle = "rgb(156,244,212)";
        g.fillText(shLabel, sx, sy + 76);
      }

      // 3. Hazards & Meteor Craters & Holy Water Cross Pools
      for (let i = 0; i < this.hazards.length; i++) {
        const hz = this.hazards[i];
        const sx = hz.X - camX;
        const sy = hz.Y - camY;
        if (sx < -320 || sx > VW + 320 || sy < -520 || sy > VH + 320) continue;

        if (!hz.Detonated) {
          const ratio = Clamp(1 - (hz.Timer / Math.max(0.01, hz.MaxTimer)), 0.12, 1);
          const fill = hz.Hostile ? "rgba(214,72,92,0.15)" : (hz.Evolved ? "rgba(255,212,86,0.14)" : "rgba(212,132,68,0.11)");
          const rim = hz.Hostile ? "rgba(228,96,114,0.68)" : (hz.Evolved ? "rgba(255,222,110,0.72)" : "rgba(226,168,92,0.56)");
          pathPolygon(g, sx, sy, hz.Radius, 12, 0);
          g.fillStyle = fill;
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = rim;
          g.stroke();
          pathPolygon(g, sx, sy, hz.Radius * ratio, 12, 0);
          g.stroke();

          if (!hz.Hostile && hz.Style === 1 && SpriteBank.FxVial) {
            const prog = Clamp(1 - (hz.Timer / Math.max(0.01, hz.MaxTimer)), 0, 1);
            const vx = (hz.StartX + (hz.X - hz.StartX) * prog) - camX;
            const vy = (hz.StartY + (hz.Y - hz.StartY) * prog) - Sin(prog * Math.PI) * 145 - camY;
            const vialBmp = (hz.Evolved && SpriteBank.FxVialEvo) ? SpriteBank.FxVialEvo : SpriteBank.FxVial;
            drawSpriteScaled(g, vialBmp, vx, vy, hz.Evolved ? 1.25 : 1.0);
          } else if (!hz.Hostile && hz.Style === 0 && SpriteBank.FxMeteor) {
            const fall = Math.max(0, hz.Timer / Math.max(0.01, hz.MaxTimer));
            const metBmp = (hz.Evolved && SpriteBank.FxMeteorEvo) ? SpriteBank.FxMeteorEvo : SpriteBank.FxMeteor;
            drawSpriteScaled(g, metBmp, sx + fall * 200, sy - fall * 430, Clamp(hz.Radius / 64, 0.9, 1.9));
          }
        } else if (hz.Style === 1 && SpriteBank.FxHolyPool) {
          const poolBmp = (hz.Evolved && SpriteBank.FxHolyPoolEvo) ? SpriteBank.FxHolyPoolEvo : SpriteBank.FxHolyPool;
          const sc = (hz.Radius * 2) / Math.max(1, poolBmp.width);
          drawSpriteScaled(g, poolBmp, sx, sy, sc);
          if (hz.Evolved) {
            // Radiant golden cross outline & halo for evolved Holy Water
            const armL = hz.Radius * 0.86;
            const armW = hz.Radius * 0.24;
            g.save();
            g.strokeStyle = "rgba(255,228,118,0.68)";
            g.lineWidth = 2.4;
            g.strokeRect(sx - armW * 0.5, sy - armL, armW, armL * 2);
            g.strokeRect(sx - armL, sy - armW * 0.5, armL * 2, armW);
            pathPolygon(g, sx, sy, hz.Radius * 0.96, 8, this.elapsedTime * 1.1);
            g.lineWidth = 1.6;
            g.strokeStyle = "rgba(255,214,96,0.42)";
            g.stroke();
            g.restore();
          }
        } else if (SpriteBank.FxCrater) {
          const crBmp = (hz.Evolved && SpriteBank.FxCraterEvo) ? SpriteBank.FxCraterEvo : SpriteBank.FxCrater;
          const sc = (hz.Radius * 2) / Math.max(1, crBmp.width);
          drawSpriteScaled(g, crBmp, sx, sy, sc);
          if (hz.Evolved) {
            const pulse = hz.Radius * (0.92 + 0.08 * Sin(this.elapsedTime * 8));
            pathPolygon(g, sx, sy, pulse, 16, this.elapsedTime * 0.8);
            g.lineWidth = 2.5;
            g.strokeStyle = "rgba(255,214,88,0.62)";
            g.stroke();
          }
        }
      }

      // 3.5. Solid Obstacles Back Pass (Y <= Player Y)
      this.DrawSolidObstaclesPass(g, camX, camY, true);

      // 4. Destructible Props
      const brazierFrame = ((this.elapsedTime * 6) | 0) & 1;
      for (let i = 0; i < this.activeProps.length; i++) {
        const dp = this.activeProps[i];
        const sx = dp.X - camX;
        const sy = dp.Y - camY;
        if (sx < -100 || sx > VW + 100 || sy < -100 || sy > VH + 100) continue;

        const flash = dp.HitFlash > 0;
        if (dp.Kind === 0) {
          g.beginPath();
          g.arc(sx, sy, 68, 0, 6.283185);
          g.fillStyle = "rgba(232,152,74,0.09)";
          g.fill();
          drawSpriteCentered(g, flash ? SpriteBank.PropFlashBrazier : SpriteBank.PropBrazier[brazierFrame], sx, sy);
        } else if (dp.Kind === 1) {
          drawSpriteCentered(g, flash ? SpriteBank.PropFlashUrn : SpriteBank.PropUrn, sx, sy);
        } else {
          drawSpriteCentered(g, flash ? SpriteBank.PropFlashPillar : SpriteBank.PropPillar, sx, sy);
        }

        if (dp.Hp < dp.MaxHp) {
          const bw = 34, pct = Clamp(dp.Hp / dp.MaxHp, 0, 1);
          g.fillStyle = "rgba(16,18,24,0.72)";
          g.fillRect(sx - bw * 0.5, sy - dp.Radius - 14, bw, 4);
          g.fillStyle = "rgb(126,208,244)";
          g.fillRect(sx - bw * 0.5, sy - dp.Radius - 14, bw * pct, 4);
        }
      }

      // 5. Pickups & Giant Offscreen Directional Arrows
      for (let i = 0; i < this.gems.length; i++) {
        const gm = this.gems[i];
        const sx = gm.X - camX;
        const sy = gm.Y - camY;
        if (sx < -40 || sx > VW + 40 || sy < -40 || sy > VH + 40) {
          if (gm.Kind === 3) this.DrawDirectionalPointer(g, gm.X, gm.Y, Color.FromArgb(242, 198, 92), "성유물", SpriteBank.ItemChest);
          else if (gm.Kind === 5) this.DrawDirectionalPointer(g, gm.X, gm.Y, Color.FromArgb(118, 214, 255), "보물상자", SpriteBank.ItemPerkChest);
          continue;
        }

        const bob = Snap2(Sin(gm.Pulse) * 2.5);
        if (gm.Kind === 0) drawSpriteCentered(g, SpriteBank.Gems[gm.Value >= 40 ? 2 : (gm.Value >= 12 ? 1 : 0)], sx, sy);
        else if (gm.Kind === 1) drawSpriteCentered(g, SpriteBank.ItemPotion, sx, sy + bob);
        else if (gm.Kind === 2) drawSpriteCentered(g, SpriteBank.ItemMagnet, sx, sy + bob);
        else if (gm.Kind === 4) {
          g.fillStyle = "rgba(125,215,255,0.16)";
          g.fillRect(sx - 12, sy - 12 + bob, 24, 24);
          drawSpriteCentered(g, SpriteBank.ItemDiamond, sx, sy + bob);
        } else if (gm.Kind === 6) {
          g.beginPath();
          g.arc(sx, sy + bob, 18, 0, 6.283185);
          g.fillStyle = "rgba(236,172,82,0.20)";
          g.fill();
          drawSpriteCentered(g, SpriteBank.ItemBomb, sx, sy + bob);
        } else if (gm.Kind === 3) {
          g.beginPath();
          g.ellipse(sx, sy, 28, 22, 0, 0, 6.283185);
          g.fillStyle = "rgba(238,196,92,0.22)";
          g.fill();
          drawSpriteCentered(g, SpriteBank.ItemChest, sx, sy);
        } else if (gm.Kind === 5) {
          g.beginPath();
          g.ellipse(sx, sy, 28, 22, 0, 0, 6.283185);
          g.fillStyle = "rgba(118,214,252,0.24)";
          g.fill();
          drawSpriteCentered(g, SpriteBank.ItemPerkChest, sx, sy + bob * 0.5);
        }
      }

      // 6. Hero Dash Afterimages
      for (let i = 0; i < this.afterImages.length; i++) {
        const ai = this.afterImages[i];
        const kp = SpriteBank.HeroClasses[this.activeClassId][ai.FrameIdx & 3];
        if (kp) drawSpriteCentered(g, ai.FacingRight ? kp.CyanRight : kp.CyanLeft, ai.X - camX, ai.Y - camY - 6);
      }

      // 7. Enemies & Bosses
      for (let i = 0; i < this.enemies.length; i++) {
        const en = this.enemies[i];
        if (en.Dead) continue;
        const sx = en.X - camX;
        const sy = en.Y - camY;
        if (sx < -160 || sx > VW + 160 || sy < -160 || sy > VH + 160) {
          if (en.IsBoss) this.DrawDirectionalPointer(g, en.X, en.Y, Color.FromArgb(238, 86, 98), "BOSS", null);
          continue;
        }

        if (en.IsBoss && en.Hp < en.MaxHp * 0.5) {
          const auraR = en.Radius * 1.48 + Sin(this.elapsedTime * 12) * 6;
          pathPolygon(g, sx, sy, auraR, 12, this.elapsedTime * 2.5);
          g.fillStyle = "rgba(224,42,58,0.19)";
          g.fill();
          g.lineWidth = 2.5;
          g.strokeStyle = "rgba(245,86,96,0.70)";
          g.stroke();
        }

        if (en.IsBoss && en.TelegraphTimer > 0) {
          const tx = sx + en.ChargeDirX * 560;
          const ty = sy + en.ChargeDirY * 560;
          g.lineWidth = 22;
          g.strokeStyle = "rgba(224,72,84,0.50)";
          g.beginPath(); g.moveTo(sx, sy); g.lineTo(tx, ty); g.stroke();
          g.lineWidth = 2;
          g.strokeStyle = "rgba(248,206,206,0.82)";
          g.beginPath(); g.moveTo(sx, sy); g.lineTo(tx, ty); g.stroke();
        }

        if (en.Kind === EnemyKind.Bomber && en.TelegraphTimer > 0) {
          pathPolygon(g, sx, sy, 94, 12, 0);
          g.fillStyle = "rgba(218,96,48,0.22)";
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = "rgb(224,128,66)";
          g.stroke();
        }

        if (en.SlowTimer > 0) {
          g.lineWidth = 2;
          g.strokeStyle = "rgba(134,196,232,0.55)";
          g.strokeRect(sx - en.Radius * 0.8, sy + en.Radius * 0.4, en.Radius * 1.6, 5);
        }

        const sp = this.GetEnemySprite(en);
        if (sp) {
          const flash = en.HitFlash > 0 || (en.Kind === EnemyKind.Bomber && en.TelegraphTimer > 0 && (((en.TelegraphTimer * 20) | 0) % 2 === 0));
          const bmp = flash ? (en.FacingRight ? sp.FlashRight : sp.FlashLeft) : (en.FacingRight ? sp.Right : sp.Left);
          if (en.Kind === EnemyKind.Elite) {
            drawSpriteScaled(g, bmp, sx, sy - 8, 1.35);
          } else {
            drawSpriteCentered(g, bmp, sx, sy - 4);
          }
        }

        if ((en.IsElite || en.Kind === EnemyKind.Golem || en.Kind === EnemyKind.Reaper) && en.Hp < en.MaxHp) {
          const bw = en.IsElite ? 54 : 46, pct = Clamp(en.Hp / en.MaxHp, 0, 1);
          g.fillStyle = "rgba(18,20,26,0.76)";
          g.fillRect(sx - bw * 0.5, sy - en.Radius - 18, bw, 5);
          g.fillStyle = en.IsElite ? "rgb(218,186,94)" : "rgb(232,126,74)";
          g.fillRect(sx - bw * 0.5, sy - en.Radius - 18, bw * pct, 5);
        }
      }

      // 8. Hero Player Sprite
      this.DrawPlayer(g, this.px - camX, this.py - camY);

      // 8.5. Solid Obstacles Front Pass (Y > Player Y for 2.5D depth)
      this.DrawSolidObstaclesPass(g, camX, camY, false);

      // 9. Orbiting Rune Swords (Weapon 1)
      const w1 = this.weapons[1];
      if (w1 && w1.Level > 0) {
        const evo = w1.Evolved;
        const awk = w1.Level >= 8;
        const cappedBonus = Math.min(MAX_BONUS_PROJECTILES, this.bonusProjectiles);
        const bladeCount = Math.min(8, 2 + (((w1.Level * 2) / 3) | 0) + cappedBonus);
        const orbitR = (94 + w1.Level * 7) * this.areaMult;
        const scale = Clamp((0.92 + w1.Level * 0.04 + (evo ? 0.24 : 0)) * this.areaMult, 0.85, 1.75);
        const psx = this.px - camX, psy = this.py - camY;

        if (awk || evo) {
          pathPolygon(g, psx, psy, orbitR * 1.44, 16, -this.bladeOrbitAngle * 0.9);
          g.lineWidth = evo ? 3.5 : 2;
          g.strokeStyle = evo ? "rgba(255,96,122,0.72)" : "rgba(218,102,128,0.48)";
          g.stroke();
          if (evo) {
            pathPolygon(g, psx, psy, orbitR * 1.36, 16, this.bladeOrbitAngle * 0.6);
            g.lineWidth = 1.6;
            g.strokeStyle = "rgba(255,214,96,0.55)";
            g.stroke();
          }
        }

        g.fillStyle = evo ? "rgba(255,108,128,0.52)" : "rgba(138,204,182,0.38)";
        for (let b = 0; b < bladeCount; b++) {
          const a = this.bladeOrbitAngle + (6.283185 * b) / bladeCount;
          for (let t = 1; t <= (evo ? 4 : 3); t++) {
            const ta = a - t * 0.13;
            const tx = Snap2(psx + Cos(ta) * orbitR);
            const ty = Snap2(psy + Sin(ta) * orbitR);
            const ds = (evo ? 7.5 : 6) - t * 1.4;
            g.fillRect(tx - ds * 0.5, ty - ds * 0.5, ds, ds);
          }
          const dir16 = AngleToDir16(a + 1.5708, 1.5708);
          const swordBmp = (evo && SpriteBank.FxSwordEvo[dir16]) ? SpriteBank.FxSwordEvo[dir16] : SpriteBank.FxSword[dir16];
          drawSpriteScaled(g, swordBmp, psx + Cos(a) * orbitR, psy + Sin(a) * orbitR, scale);
        }
      }

      // 10. Projectiles (Evolved vs Base visually differentiated!)
      for (let i = 0; i < this.projectiles.length; i++) {
        const p = this.projectiles[i];
        const sx = p.X - camX, sy = p.Y - camY;
        if (sx < -80 || sx > VW + 80 || sy < -80 || sy > VH + 80) continue;

        if (!p.FromEnemy && p.Style === 0) {
          const d16 = AngleToDir16(p.Angle, 0);
          const sc = Clamp(p.Radius / 17, 0.85, 1.95);
          if (p.Evolved) {
            g.beginPath();
            g.arc(sx, sy, p.Radius * 1.15, p.Angle - 0.9, p.Angle + 0.9);
            g.lineWidth = 4;
            g.strokeStyle = "rgba(255,214,76,0.65)";
            g.stroke();
          }
          const bmp = (p.Evolved && SpriteBank.FxSlashEvo[d16]) ? SpriteBank.FxSlashEvo[d16] : SpriteBank.FxSlash[d16];
          drawSpriteScaled(g, bmp, sx, sy, sc);
        } else if (!p.FromEnemy && p.Style === 1) {
          const f8 = ((p.SpinAngle * 2.5) | 0) & 7;
          const sc = Clamp(p.Radius / 24, 0.9, 1.95);
          if (p.Evolved) {
            pathPolygon(g, sx, sy, p.Radius * 1.08, 8, p.SpinAngle);
            g.lineWidth = 2.4;
            g.strokeStyle = "rgba(255,76,128,0.62)";
            g.stroke();
          }
          const bmp = (p.Evolved && SpriteBank.FxScytheEvo[f8]) ? SpriteBank.FxScytheEvo[f8] : SpriteBank.FxScythe[f8];
          drawSpriteScaled(g, bmp, sx, sy, sc);
        } else if (!p.FromEnemy && p.Style === 3) {
          const d16 = AngleToDir16(p.Angle, 0);
          const sc = p.IsFrostShard ? 0.58 : Clamp(p.Radius / 15, 0.85, 1.75);
          if (p.Evolved && !p.IsFrostShard) {
            g.beginPath();
            g.moveTo(sx - Cos(p.Angle) * 28, sy - Sin(p.Angle) * 28);
            g.lineTo(sx + Cos(p.Angle) * 14, sy + Sin(p.Angle) * 14);
            g.lineWidth = 5;
            g.strokeStyle = "rgba(188,244,255,0.52)";
            g.stroke();
          }
          const bmp = (p.Evolved && SpriteBank.FxLanceEvo[d16]) ? SpriteBank.FxLanceEvo[d16] : SpriteBank.FxLance[d16];
          drawSpriteScaled(g, bmp, sx, sy, sc);
        } else if (!p.FromEnemy && p.Style === 4) {
          const d16 = AngleToDir16(p.Angle, 0);
          const sc = Clamp(p.Radius / 11, 0.85, 1.55);
          if (p.Evolved) {
            g.beginPath();
            g.moveTo(sx - Cos(p.Angle) * 22, sy - Sin(p.Angle) * 22);
            g.lineTo(sx, sy);
            g.lineWidth = 3;
            g.strokeStyle = "rgba(255,196,74,0.62)";
            g.stroke();
          }
          const bmp = (p.Evolved && SpriteBank.FxDaggerEvo[d16]) ? SpriteBank.FxDaggerEvo[d16] : SpriteBank.FxDagger[d16];
          drawSpriteScaled(g, bmp, sx, sy, sc);
        } else if (!p.FromEnemy && p.Style === 5) {
          const f8 = ((p.SpinAngle * 2.5) | 0) & 7;
          const sc = Clamp(p.Radius / 23, 0.95, 1.95);
          if (p.Evolved) {
            pathPolygon(g, sx, sy, p.Radius * 1.12, 10, -p.SpinAngle);
            g.lineWidth = 2.8;
            g.strokeStyle = "rgba(255,208,74,0.68)";
            g.stroke();
          }
          const bmp = (p.Evolved && SpriteBank.FxFlailEvo[f8]) ? SpriteBank.FxFlailEvo[f8] : SpriteBank.FxFlail[f8];
          drawSpriteScaled(g, bmp, sx, sy, sc);
        } else if (!p.FromEnemy && p.Style === 6) {
          const d16 = AngleToDir16(p.Angle, 0);
          const sc = Clamp(p.Radius / 11, 0.9, 1.55);
          if (p.Evolved) {
            g.beginPath();
            g.moveTo(sx - Cos(p.Angle) * 32, sy - Sin(p.Angle) * 32);
            g.lineTo(sx + Cos(p.Angle) * 10, sy + Sin(p.Angle) * 10);
            g.lineWidth = 4;
            g.strokeStyle = "rgba(255,224,96,0.68)";
            g.stroke();
          }
          const bmp = (p.Evolved && SpriteBank.FxArrowEvo[d16]) ? SpriteBank.FxArrowEvo[d16] : SpriteBank.FxArrow[d16];
          drawSpriteScaled(g, bmp, sx, sy, sc);
        } else if (!p.FromEnemy && p.Style === 7) {
          const d16 = AngleToDir16(p.Angle, 0);
          const sc = Clamp(p.Radius / 13, 0.95, 1.65);
          if (p.Evolved) {
            g.beginPath();
            g.moveTo(sx - Cos(p.Angle) * 34, sy - Sin(p.Angle) * 34);
            g.lineTo(sx + Cos(p.Angle) * 12, sy + Sin(p.Angle) * 12);
            g.lineWidth = 5.5;
            g.strokeStyle = "rgba(255,102,68,0.65)";
            g.stroke();
          }
          const bmp = (p.Evolved && SpriteBank.FxBoltEvo[d16]) ? SpriteBank.FxBoltEvo[d16] : SpriteBank.FxBolt[d16];
          drawSpriteScaled(g, bmp, sx, sy, sc);
        } else {
          // Enemy danger projectile: unmistakable crimson/fiery orb with dark warning rim
          const r = Snap2(p.Radius);
          g.beginPath();
          g.arc(sx, sy, r + 3, 0, 6.283185);
          g.fillStyle = "rgba(32,6,10,0.82)";
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = SafeColor(235, p.MainColor.r, p.MainColor.g, p.MainColor.b).rgba();
          g.stroke();

          g.beginPath();
          g.arc(sx, sy, r, 0, 6.283185);
          g.fillStyle = SafeColor(230, p.MainColor.r, p.MainColor.g, p.MainColor.b).rgba();
          g.fill();

          g.beginPath();
          g.arc(sx, sy, r * 0.45, 0, 6.283185);
          g.fillStyle = "rgb(255,244,210)";
          g.fill();
        }
      }

      // 11. Lightning Bolts (Evolved = Thicker & Golden!)
      for (let i = 0; i < this.arcs.length; i++) {
        const arc = this.arcs[i];
        const alpha = ClampInt(((arc.Life / arc.MaxLife) * 235) | 0, 0, 235);
        const evo = !!arc.Evolved;

        if (arc.HasSkyBolt) {
          const tx = Snap2(arc.SkyStrikeTarget.X - camX);
          const ty = Snap2(arc.SkyStrikeTarget.Y - camY);
          const bolt = [
            [tx + 14, ty - 420], [tx - 10, ty - 270], [tx + 12, ty - 140], [tx - 6, ty - 52], [tx, ty]
          ];
          g.beginPath();
          g.moveTo(bolt[0][0], bolt[0][1]);
          for (let k = 1; k < bolt.length; k++) g.lineTo(bolt[k][0], bolt[k][1]);
          if (evo) {
            g.lineWidth = 18;
            g.strokeStyle = SafeColor((alpha * 0.42) | 0, 255, 194, 36).rgba();
            g.stroke();
            g.lineWidth = 9.5;
            g.strokeStyle = SafeColor((alpha * 0.85) | 0, 255, 218, 72).rgba();
            g.stroke();
            g.lineWidth = 3.8;
            g.strokeStyle = SafeColor(alpha, 255, 252, 220).rgba();
            g.stroke();

            // Golden impact glow circle
            g.beginPath();
            g.arc(tx, ty, 24, 0, 6.283185);
            g.fillStyle = SafeColor((alpha * 0.55) | 0, 255, 214, 72).rgba();
            g.fill();
          } else {
            g.lineWidth = 7;
            g.strokeStyle = SafeColor(alpha / 2, arc.ArcColor.r, arc.ArcColor.g, arc.ArcColor.b).rgba();
            g.stroke();
            g.lineWidth = 2.2;
            g.strokeStyle = SafeColor(alpha, 248, 244, 220).rgba();
            g.stroke();
          }
        }

        if (arc.Points.length >= 2) {
          g.beginPath();
          g.moveTo(Snap2(arc.Points[0].X - camX), Snap2(arc.Points[0].Y - camY));
          for (let k = 1; k < arc.Points.length; k++) {
            g.lineTo(Snap2(arc.Points[k].X - camX), Snap2(arc.Points[k].Y - camY));
          }
          if (evo) {
            g.lineWidth = 11;
            g.strokeStyle = SafeColor((alpha * 0.45) | 0, 255, 198, 42).rgba();
            g.stroke();
            g.lineWidth = 5.5;
            g.strokeStyle = SafeColor((alpha * 0.90) | 0, 255, 220, 78).rgba();
            g.stroke();
            g.lineWidth = 2.6;
            g.strokeStyle = SafeColor(alpha, 255, 252, 228).rgba();
            g.stroke();
          } else {
            g.lineWidth = 4.5;
            g.strokeStyle = SafeColor(alpha / 2, arc.ArcColor.r, arc.ArcColor.g, arc.ArcColor.b).rgba();
            g.stroke();
            g.lineWidth = 2;
            g.strokeStyle = SafeColor(alpha, 248, 244, 224).rgba();
            g.stroke();
          }
        }
      }

      // 12. Ring Bursts & Sparks
      for (let i = 0; i < this.ringBursts.length; i++) {
        const fx = this.ringBursts[i];
        const sx = Snap2(fx.X - camX), sy = Snap2(fx.Y - camY);
        const t = 1 - Clamp(fx.Life / Math.max(0.01, fx.MaxLife), 0, 1);
        const curR = fx.StartRadius + (fx.EndRadius - fx.StartRadius) * t;
        const alpha = ClampInt(((1 - t) * 185) | 0, 0, 185);

        if (fx.Style === 0) {
          pathPolygon(g, sx, sy, curR, 14, 0);
          g.lineWidth = 2.2;
          g.strokeStyle = SafeColor(alpha, fx.FxColor.r, fx.FxColor.g, fx.FxColor.b).rgba();
          g.stroke();
        } else if (fx.Style === 1) {
          g.beginPath();
          g.arc(sx, sy, curR, fx.Angle - 0.84, fx.Angle + 0.84);
          g.lineWidth = 4.5;
          g.strokeStyle = SafeColor(alpha, fx.FxColor.r, fx.FxColor.g, fx.FxColor.b).rgba();
          g.stroke();
          g.beginPath();
          g.arc(sx, sy, curR, fx.Angle - 0.73, fx.Angle + 0.73);
          g.lineWidth = 2;
          g.strokeStyle = SafeColor(alpha, 244, 246, 250).rgba();
          g.stroke();
        } else if (fx.Style === 2) {
          const a1 = fx.Angle + 0.785, a2 = a1 + 1.5708;
          g.lineWidth = 2;
          g.strokeStyle = SafeColor(alpha, 246, 242, 226).rgba();
          g.beginPath();
          g.moveTo(sx - Cos(a1) * curR, sy - Sin(a1) * curR);
          g.lineTo(sx + Cos(a1) * curR, sy + Sin(a1) * curR);
          g.moveTo(sx - Cos(a2) * curR * 0.65, sy - Sin(a2) * curR * 0.65);
          g.lineTo(sx + Cos(a2) * curR * 0.65, sy + Sin(a2) * curR * 0.65);
          g.stroke();
        }
      }

      // 13. Square Pixel Particles
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const sx = Snap2(pt.X - camX), sy = Snap2(pt.Y - camY);
        if (sx < -20 || sx > VW + 20 || sy < -20 || sy > VH + 20) continue;
        const a = ClampInt(((pt.Life / pt.MaxLife) * 210) | 0, 0, 210);
        g.fillStyle = SafeColor(a, pt.PColor.r, pt.PColor.g, pt.PColor.b).rgba();
        g.fillRect(sx - pt.Size * 0.5, sy - pt.Size * 0.5, pt.Size, pt.Size);
      }

      // 14. Gothic Carved Serif Combat Damage Numbers
      g.textAlign = "left";
      g.textBaseline = "top";
      for (let i = 0; i < this.texts.length; i++) {
        const ft = this.texts[i];
        const sx = ft.X - camX, sy = ft.Y - camY;
        if (sx < -160 || sx > VW + 160 || sy < -60 || sy > VH + 60) continue;
        const a = ClampInt(((ft.Life / ft.MaxLife) * 255) | 0, 0, 255);
        g.font = ft.Big ? F_DMG_CRIT : F_DMG;
        if (ft.Big) {
          g.fillStyle = SafeColor((a * 0.65) | 0, 54, 14, 16).rgba();
          g.fillText(ft.Text, sx + 2.2, sy + 2.6);
        }
        g.fillStyle = SafeColor(a, 10, 8, 12).rgba();
        g.fillText(ft.Text, sx - 1.2, sy);
        g.fillText(ft.Text, sx + 1.4, sy);
        g.fillText(ft.Text, sx, sy - 1.2);
        g.fillText(ft.Text, sx, sy + 1.5);
        g.fillStyle = SafeColor(a, ft.TextColor.r, ft.TextColor.g, ft.TextColor.b).rgba();
        g.fillText(ft.Text, sx, sy);
      }
    },

    DrawPlayer: function (g, sx, sy) {
      const blink = this.invulnTimer > 0 && (((this.invulnTimer * 24) | 0) % 2 === 0);
      const frameIdx = this.playerMoving ? ((this.walkAnimTimer | 0) & 3) : ((((this.elapsedTime * 2.5) | 0) & 1) * 2);

      if (this.perfectDashBuffTimer > 0) {
        pathPolygon(g, sx, sy - 4, 28, 8, this.elapsedTime * 4);
        g.lineWidth = 2.5;
        g.strokeStyle = "rgba(138,228,255,0.70)";
        g.stroke();
      } else if (this.activeClassId === 1 && this.GetBerserkerRageBonus() > 0.25) {
        pathPolygon(g, sx, sy - 4, 26, 6, -this.elapsedTime * 3);
        g.lineWidth = 2.2;
        g.strokeStyle = "rgba(224,72,78,0.60)";
        g.stroke();
      }

      const kp = SpriteBank.HeroClasses[this.activeClassId][frameIdx];
      if (kp) {
        const bmp = blink
          ? (this.playerFacingRight ? kp.FlashRight : kp.FlashLeft)
          : (this.playerFacingRight ? kp.Right : kp.Left);
        drawSpriteCentered(g, bmp, sx, sy - 6);
      }

      const bw = 48;
      const hpPct = Clamp(this.hp / Math.max(1, this.maxHp), 0, 1);
      g.fillStyle = "rgba(16,18,24,0.82)";
      g.fillRect(sx - bw * 0.5, sy + 24, bw, 5);
      g.fillStyle = hpPct > 0.35 ? "rgb(104,198,128)" : "rgb(218,86,92)";
      g.fillRect(sx - bw * 0.5, sy + 24, bw * hpPct, 5);

      const dashPct = this.dashMaxCooldown <= 0.01 ? 1 : Clamp(1 - (this.dashCooldown / this.dashMaxCooldown), 0, 1);
      g.fillStyle = "rgba(16,18,24,0.82)";
      g.fillRect(sx - bw * 0.5, sy + 31, bw, 3);
      g.fillStyle = "rgb(132,196,226)";
      g.fillRect(sx - bw * 0.5, sy + 31, bw * dashPct, 3);

      if (this.manualAimToggle || this.mouseLeftDown) {
        g.lineWidth = 1.5;
        g.strokeStyle = "rgba(148,212,236,0.70)";
        g.strokeRect(this.mouseVirtualX - 9, this.mouseVirtualY - 9, 18, 18);
        g.beginPath();
        g.moveTo(this.mouseVirtualX - 14, this.mouseVirtualY);
        g.lineTo(this.mouseVirtualX + 14, this.mouseVirtualY);
        g.moveTo(this.mouseVirtualX, this.mouseVirtualY - 14);
        g.lineTo(this.mouseVirtualX, this.mouseVirtualY + 14);
        g.stroke();
      }
    },

    // ==================== GIANT ROTATED DIRECTIONAL ARROW + DISTANCE (m) ====================
    DrawDirectionalPointer: function (g, worldX, worldY, col, label, icon) {
      const dx = worldX - this.px;
      const dy = worldY - this.py;
      const distPx = Sqrt(dx * dx + dy * dy);
      if (distPx < 1) return;

      const ang = Atan2(dy, dx);
      const ca = Cos(ang), sa = Sin(ang);

      const halfW = VW * 0.5 - 78;
      const halfH = VH * 0.5 - 88;
      const tx = Math.abs(ca) > 0.001 ? halfW / Math.abs(ca) : 9999;
      const ty = Math.abs(sa) > 0.001 ? halfH / Math.abs(sa) : 9999;
      const t = Math.min(tx, ty);

      const cx = VW * 0.5 + ca * t;
      const cy = Clamp(VH * 0.5 + sa * t, 96, VH - 76);

      const pulse = Sin(this.elapsedTime * 8) * 5;
      const arrowDist = 38 + pulse;

      // 1. Giant sharp rotating arrowhead
      const tipX = cx + ca * (arrowDist + 24);
      const tipY = cy + sa * (arrowDist + 24);
      const baseX = cx + ca * (arrowDist - 2);
      const baseY = cy + sa * (arrowDist - 2);
      const perpX = -sa, perpY = ca;

      g.beginPath();
      g.moveTo(tipX, tipY);
      g.lineTo(baseX + perpX * 19, baseY + perpY * 19);
      g.lineTo(baseX + ca * 7, baseY + sa * 7);
      g.lineTo(baseX - perpX * 19, baseY - perpY * 19);
      g.closePath();
      g.fillStyle = col.rgba();
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = "rgba(248,250,255,0.96)";
      g.stroke();

      // 2. Ornate badge with Icon + Label + Distance (m)
      const bw = 82, bh = 74;
      pathChamferBox(g, cx - bw * 0.5, cy - bh * 0.5, bw, bh, 9);
      g.fillStyle = "rgba(18,21,32,0.92)";
      g.fill();
      g.lineWidth = 2.6;
      g.strokeStyle = col.rgba();
      g.stroke();

      if (icon) {
        g.imageSmoothingEnabled = false;
        drawSpriteScaled(g, icon, cx, cy - 12, 0.72);
      } else {
        drawTextCenteredInRect(g, "★", F_SUBHEADER, col, cx - 20, cy - 26, 40, 24);
      }

      const meters = Math.max(1, (distPx / 45) | 0);
      const distLabel = label + " " + meters + "m";
      g.font = F_TINY;
      g.textAlign = "center";
      g.textBaseline = "top";
      g.fillStyle = "rgb(244,242,232)";
      g.fillText(distLabel, cx, cy + 16);
    },

    DrawAtmosphericOverlays: function (g) {
      if (this.bossPhase2Vignette > 0.02) {
        const a = ClampInt((this.bossPhase2Vignette * (58 + Sin(this.elapsedTime * 6) * 18)) | 0, 0, 110);
        g.lineWidth = 38;
        g.strokeStyle = SafeColor(a, 196, 22, 34).rgba();
        g.strokeRect(0, 0, VW, VH);
      }
      if (this.soulBombFlashTimer > 0) {
        const a = ClampInt(((this.soulBombFlashTimer / 0.28) * 140) | 0, 0, 150);
        g.fillStyle = SafeColor(a, 248, 234, 182).rgba();
        g.fillRect(0, 0, VW, VH);
      }
    },

    // ==================== MAIN MENU (DIABLO GOTHIC) ====================
    DrawMainMenuScreen: function (g) {
      this.DrawArenaFloor(g, -VW * 0.5, -VH * 0.5);
      g.fillStyle = "rgba(10,9,14,0.68)";
      g.fillRect(0, 0, VW, VH);

      const tSec = this.GetAppSeconds();
      const kf = ((tSec * 4.5) | 0) & 3;
      const ef = ((tSec * 5.2) | 0) & 1;
      const torchR = 230 + Sin(tSec * 9) * 14;

      const drawTorch = (tx, ty) => {
        g.beginPath(); g.arc(tx, ty, torchR, 0, 6.283185);
        g.fillStyle = "rgba(212,92,34,0.12)"; g.fill();
        g.beginPath(); g.arc(tx, ty, torchR * 0.55, 0, 6.283185);
        g.fillStyle = "rgba(242,152,54,0.08)"; g.fill();
      };
      drawTorch(165, 415);
      drawTorch(VW - 165, 415);

      g.imageSmoothingEnabled = false;
      if (SpriteBank.PropPillar) {
        drawSpriteScaled(g, SpriteBank.PropPillar, 110, 340, 1.4);
        drawSpriteScaled(g, SpriteBank.PropPillar, VW - 110, 340, 1.4);
      }
      if (SpriteBank.PropBrazier[ef]) {
        drawSpriteScaled(g, SpriteBank.PropBrazier[ef], 165, 415, 1.25);
        drawSpriteScaled(g, SpriteBank.PropBrazier[ef], VW - 165, 415, 1.25);
      }

      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 195);

      // Top-Left Wallet & Chronicle Plaque
      drawOrnamentalPanel(g, 28, 22, 398, 64, Color.FromArgb(236, 26, 22, 30), Color.FromArgb(236, 14, 12, 18), Color.FromArgb(172, 134, 72), 1.8);
      if (SpriteBank.ItemDiamond) drawSpriteCentered(g, SpriteBank.ItemDiamond, 58, 54);
      drawText(g, "보유 수정 :  " + SaveSystem.Diamonds + "개", F_GOTHIC_SMALL, Color.FromArgb(162, 224, 252), 84, 30);
      drawText(g, "최고 생존 " + FormatTime(SaveSystem.BestSurvivalSec) + "  ·  누적 토벌 " + SaveSystem.TotalKills + "체", F_SMALL, Color.FromArgb(182, 174, 162), 84, 56);

      // Top-Right Edition & Audio Status
      drawOrnamentalPanel(g, VW - 332, 22, 304, 64, Color.FromArgb(232, 24, 20, 28), Color.FromArgb(232, 14, 12, 18), Color.FromArgb(132, 104, 66), 1.5);
      drawText(g, "DIABLO GOTHIC · V7.2 WEB", F_ENG_SERIF, Color.FromArgb(218, 184, 108), VW - 306, 31);
      drawText(g, "BGM " + SaveSystem.BgmVolume + "/10  ·  SFX " + SaveSystem.SfxVolume + "/10  [B/M]", F_TINY, Color.FromArgb(176, 170, 164), VW - 306, 57);

      // Top-Center Title Logo
      if (SpriteBank.UiTitleLogo) {
        g.imageSmoothingEnabled = true;
        g.drawImage(SpriteBank.UiTitleLogo, Math.floor(VW * 0.5 - 410), 14, 820, 173);
        g.imageSmoothingEnabled = false;
      } else {
        drawMetallicSerifText(g, "ABYSS SURVIVOR", F_TITLE, Color.FromArgb(250, 226, 164), Color.FromArgb(156, 62, 46), VW * 0.5, 44);
      }

      drawMetallicSerifText(g, "어비스 서바이버  :  심연의 성기사단", F_GOTHIC_SUB, Color.FromArgb(244, 224, 168), Color.FromArgb(184, 128, 66), VW * 0.5, 182);

      // 4 Hero Class Pedestals
      drawCenteredText(g, "──  출정 영웅 선택  (클릭 또는 ← / →)  ──", F_GOTHIC_SMALL, Color.FromArgb(196, 166, 114), 222);

      for (let c = 0; c < 4; c++) {
        const cls = SaveSystem.Classes[c];
        const unlocked = SaveSystem.ClassUnlocked[c];
        const selected = (SaveSystem.SelectedClass === c);
        const rc = this.GetClassCardRect(c);

        const border = selected ? Color.FromArgb(236, 190, 92)
                     : (unlocked ? Color.FromArgb(116, 102, 86) : Color.FromArgb(74, 58, 66));
        drawGothicPlaque(g, rc.X, rc.Y, rc.Width, rc.Height, selected, border);

        g.fillStyle = "rgba(14,12,18,0.74)";
        g.fillRect(rc.X + 12, rc.Y + 14, 64, 66);
        g.lineWidth = 1.2;
        g.strokeStyle = SafeColor(135, cls.ThemeColor.r, cls.ThemeColor.g, cls.ThemeColor.b).rgba();
        g.strokeRect(rc.X + 12, rc.Y + 14, 64, 66);

        const sp = SpriteBank.HeroClasses[c][kf];
        if (sp && sp.Right) drawSpriteCentered(g, sp.Right, rc.X + 44, rc.Y + 49);

        drawText(g, cls.Name, F_GOTHIC_SUB, selected ? Color.FromArgb(248, 228, 168) : (unlocked ? Color.FromArgb(228, 222, 212) : "gray"), rc.X + 86, rc.Y + 13);
        drawText(g, "시작 무기: " + cls.StartWeaponName, F_TINY, cls.ThemeColor, rc.X + 86, rc.Y + 41);

        const statusLine = unlocked
          ? (selected ? "❖ 출정 준비 완료" : "클릭하여 선택")
          : ("잠김: " + cls.UnlockKills + "킬 / ◆" + cls.UnlockDiamonds);
        drawText(g, statusLine, F_TINY, unlocked ? (selected ? Color.FromArgb(244, 206, 108) : Color.FromArgb(148, 212, 174)) : Color.FromArgb(224, 124, 118), rc.X + 86, rc.Y + 61);
        drawWrappedText(g, cls.PassiveDesc, F_TINY, Color.FromArgb(184, 180, 174), rc.X + 13, rc.Y + 88, rc.Width - 26, 36);
      }

      if (this.menuFeedbackTimer > 0 && this.menuFeedbackText.length > 0) {
        drawCenteredText(g, this.menuFeedbackText, F_BODY_BOLD, Color.FromArgb(244, 212, 126), 394);
      } else {
        drawGothicDivider(g, VW * 0.5, 408, 310, Color.FromArgb(182, 142, 74), Color.FromArgb(162, 34, 44));
      }

      const krTitles = ["출 정 하 기", "왕립 무기고 상점", "무기 진화 도감", "환 경 설 정", "저 장  &  안 내"];
      const enSub = ["ENTER THE ABYSS", "ROYAL ARMORY", "EVOLUTION CODEX", "OPTIONS", "SAVE & EXIT INFO"];

      for (let i = 0; i < 5; i++) {
        const rc = this.GetMenuButtonRect(i);
        const sel = (this.menuSelectedIndex === i);
        drawGothicPlaque(g, rc.X, rc.Y, rc.Width, rc.Height, sel, Color.FromArgb(118, 98, 76));

        if (sel) {
          drawMetallicSerifText(g, "❖   " + krTitles[i] + "   ❖", F_GOTHIC_BTN, Color.FromArgb(252, 236, 182), Color.FromArgb(218, 152, 68), rc.X + rc.Width * 0.5, rc.Y + 7);
        } else {
          drawTextCenteredInRect(g, krTitles[i], F_GOTHIC_BTN, Color.FromArgb(212, 204, 190), rc.X, rc.Y + 4, rc.Width, 24);
        }
        drawTextCenteredInRect(g, enSub[i], F_TINY, sel ? Color.FromArgb(228, 138, 114) : Color.FromArgb(124, 118, 112), rc.X, rc.Y + 29, rc.Width, 16);
      }

      drawOrnamentalPanel(g, VW * 0.5 - 540, 790, 1080, 52, Color.FromArgb(215, 20, 17, 24), Color.FromArgb(215, 12, 11, 16), Color.FromArgb(108, 88, 64), 1.3);
      drawCenteredText(g, "WASD 이동  ·  Space/우클릭 대시(JUST DODGE 반격)  ·  [G] 무기 조합 도감  ·  배경 오브젝트 파괴 → 수정 영구 누적", F_SMALL, Color.FromArgb(192, 184, 170), 808);
    },

    // ==================== 2-PAGE WEAPON EVOLUTION CODEX (12 WEAPONS) ====================
    DrawCodexScreen: function (g) {
      this.DrawArenaFloor(g, -VW * 0.5, -VH * 0.5);
      g.fillStyle = "rgba(10,9,15,0.82)";
      g.fillRect(0, 0, VW, VH);

      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 185);

      drawMetallicSerifText(g, "고대 무기 진화 도감", F_GOTHIC_TITLE, Color.FromArgb(250, 228, 168), Color.FromArgb(198, 138, 66), VW * 0.5, 34);
      drawCenteredText(g, "GRIMOIRE OF ULTIMATE WEAPON EVOLUTIONS  (12종 무기 Lv.8 + 대응 보조 카드 1회 이상 획득 시 자동 진화)", F_SMALL, Color.FromArgb(196, 182, 156), 88);
      drawGothicDivider(g, VW * 0.5, 122, 440, Color.FromArgb(204, 162, 82), Color.FromArgb(172, 38, 48));

      this.DrawCodexGrid(g, 148, false);
      this.DrawCodexPageButtons(g);

      const backR = this.GetCodexBackRect();
      drawGothicPlaque(g, backR.X, backR.Y, backR.Width, backR.Height, this.codexBackHovered, Color.FromArgb(148, 124, 88));
      drawTextCenteredInRect(g, "◀  메인 메뉴로 돌아가기  (ESC)", F_GOTHIC_BTN, this.codexBackHovered ? Color.FromArgb(252, 232, 174) : Color.FromArgb(224, 216, 202), backR.X, backR.Y, backR.Width, backR.Height);
    },

    DrawCodexGrid: function (g, topY, inRun) {
      const cw = 468, ch = 266, gapX = 24, gapY = 20;
      const totalW = cw * 3 + gapX * 2;
      const startX = (VW - totalW) * 0.5;

      const startIdx = (this.codexPage === 0) ? 0 : 6;
      const endIdx = Math.min(this.weapons.length, startIdx + 6);
      for (let i = startIdx; i < endIdx; i++) {
        const ws = this.weapons[i];
        const slot = i - startIdx;
        const col = slot % 3;
        const row = (slot / 3) | 0;
        const x = startX + col * (cw + gapX);
        const y = topY + row * (ch + gapY);

        const hasW = inRun && ws.Level > 0;
        const hasSyn = inRun && this.passiveRanks[ws.SynergyPassiveId] >= 1;
        const evo = inRun && ws.Evolved;

        const border = evo ? Color.FromArgb(244, 198, 86)
                     : ((hasW || hasSyn) ? Color.FromArgb(128, 178, 216) : Color.FromArgb(122, 98, 74));

        drawOrnamentalPanel(g, x, y, cw, ch,
          evo ? Color.FromArgb(245, 48, 36, 22) : Color.FromArgb(240, 26, 23, 32),
          Color.FromArgb(240, 14, 13, 20), border, evo ? 2.4 : 1.6);

        pathChamferBox(g, x + 8, y + 8, cw - 16, 34, 5);
        g.fillStyle = SafeColor(evo ? 62 : 36, border.r, border.g, border.b).rgba();
        g.fill();

        drawText(g, "조합식 #" + (i + 1), F_GOTHIC_SMALL, Color.FromArgb(228, 208, 162), x + 18, y + 16);

        let statusTag, stCol;
        if (!inRun) { statusTag = "Lv.8 + 보조 카드 조합"; stCol = Color.FromArgb(196, 186, 164); }
        else if (evo) { statusTag = "★ 궁극 진화 완료!"; stCol = Color.FromArgb(250, 218, 108); }
        else if (hasW && hasSyn) { statusTag = "시너지 완료 · 진화까지 " + Math.max(0, 8 - ws.Level) + "Lv"; stCol = Color.FromArgb(144, 228, 186); }
        else if (hasW || hasSyn) { statusTag = "조합 진행 중"; stCol = Color.FromArgb(148, 208, 242); }
        else { statusTag = "미보유"; stCol = Color.FromArgb(132, 128, 136); }

        g.font = F_SMALL; g.textAlign = "right"; g.textBaseline = "top";
        g.fillStyle = stCol.rgba();
        g.fillText(statusTag, x + cw - 18, y + 17);

        // Recipe Row: Base Weapon + Synergy Passive -> Evolved Ultimate
        const rowY = y + 54;
        const b1x = x + 14, b1w = 122, bh = 94;
        g.fillStyle = "rgba(16,15,22,0.78)"; g.fillRect(b1x, rowY, b1w, bh);
        g.lineWidth = hasW ? 1.8 : 1.1;
        g.strokeStyle = (hasW ? ws.ThemeColor : Color.FromArgb(84, 76, 72)).rgba();
        g.strokeRect(b1x, rowY, b1w, bh);
        this.DrawWeaponPixelIcon(g, ws.Id, b1x + b1w * 0.5, rowY + 30, 0.9);
        drawTextCenteredInRect(g, ws.Name, F_SMALL, "#f5f5f5", b1x, rowY + 52, b1w, 18);
        drawTextCenteredInRect(g, inRun ? ("Lv." + ws.Level + " / 8") : "Lv.8 달성", F_TINY, ws.Level >= 8 ? Color.FromArgb(246, 212, 102) : ws.ThemeColor, b1x, rowY + 72, b1w, 16);

        drawText(g, "+", F_HEADER, Color.FromArgb(228, 192, 114), b1x + b1w + 4, rowY + 30);

        const b2x = b1x + b1w + 26, b2w = 122;
        g.fillStyle = "rgba(16,15,22,0.78)"; g.fillRect(b2x, rowY, b2w, bh);
        g.lineWidth = hasSyn ? 1.8 : 1.1;
        g.strokeStyle = (hasSyn ? Color.FromArgb(134, 224, 178) : Color.FromArgb(84, 76, 72)).rgba();
        g.strokeRect(b2x, rowY, b2w, bh);
        this.DrawPassivePixelIcon(g, ws.SynergyPassiveId, b2x + b2w * 0.5, rowY + 28);
        drawTextCenteredInRect(g, ws.SynergyPassiveName, F_TINY, "#f5f5f5", b2x, rowY + 52, b2w, 18);
        drawTextCenteredInRect(g, inRun ? (hasSyn ? "보유 중 ✓" : "미보유") : "1회 이상", F_TINY, hasSyn ? Color.FromArgb(138, 228, 178) : Color.FromArgb(164, 160, 156), b2x, rowY + 72, b2w, 16);

        drawText(g, "▶", F_SUBHEADER, Color.FromArgb(242, 196, 92), b2x + b2w + 5, rowY + 36);

        const b3x = b2x + b2w + 28, b3w = cw - (b3x - x) - 14;
        g.fillStyle = evo ? "rgba(62,44,22,0.88)" : "rgba(32,22,26,0.82)";
        g.fillRect(b3x, rowY, b3w, bh);
        g.lineWidth = evo ? 2.2 : 1.4;
        g.strokeStyle = (evo ? Color.FromArgb(250, 214, 96) : Color.FromArgb(182, 134, 68)).rgba();
        g.strokeRect(b3x, rowY, b3w, bh);
        drawTextCenteredInRect(g, "★ 궁극 진화 ★", F_TINY, Color.FromArgb(246, 206, 98), b3x, rowY + 12, b3w, 16);
        drawTextCenteredInRect(g, ws.AwakenedName, F_GOTHIC_SUB, Color.FromArgb(252, 232, 158), b3x, rowY + 38, b3w, 30);

        // Evolved Description Box
        const dx = x + 14, dy = y + 160, dw = cw - 28, dh = 92;
        g.fillStyle = "rgba(14,13,20,0.68)"; g.fillRect(dx, dy, dw, dh);
        g.lineWidth = 1; g.strokeStyle = "rgb(78,68,62)"; g.strokeRect(dx, dy, dw, dh);
        drawWrappedText(g, ws.EvolvedEffectDesc, F_BODY, Color.FromArgb(226, 218, 198), dx + 12, dy + 12, dw - 24, dh - 18);
      }

      const tipY = topY + ch * 2 + gapY + 18;
      drawOrnamentalPanel(g, startX, tipY, totalW, 50, Color.FromArgb(228, 26, 20, 26), Color.FromArgb(228, 15, 13, 18), Color.FromArgb(158, 122, 68), 1.4);
      drawCenteredText(g, "❖ 도감 페이지 (" + (this.codexPage + 1) + " / 2)   ·   [← / →] 키 또는 하단 버튼으로 12종 무기 조합식을 모두 확인하세요! (기본 4슬롯 · 초희귀 5슬롯 해방)", F_SMALL, Color.FromArgb(232, 212, 156), tipY + 17);
    },

    DrawCodexPageButtons: function (g) {
      const labels = ["◀  1페이지 (무기 1~6)", "2페이지 (무기 7~12)  ▶"];
      for (let d = 0; d < 2; d++) {
        const rc = this.GetCodexPageBtnRect(d);
        const active = (this.codexPage === d);
        const hov = (this.codexPageBtnHovered === d);
        drawGothicPlaque(g, rc.X, rc.Y, rc.Width, rc.Height, active || hov, active ? Color.FromArgb(238, 194, 96) : Color.FromArgb(124, 108, 86));
        drawTextCenteredInRect(g, labels[d], F_GOTHIC_SMALL, active ? Color.FromArgb(252, 234, 174) : Color.FromArgb(204, 198, 186), rc.X, rc.Y, rc.Width, rc.Height);
      }
    },

    // ==================== ROYAL ARMORY SHOP ====================
    DrawShopScreen: function (g) {
      this.DrawArenaFloor(g, -VW * 0.5, -VH * 0.5);
      g.fillStyle = "rgba(11,13,20,0.80)";
      g.fillRect(0, 0, VW, VH);

      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 185);

      drawOrnamentalPanel(g, 80, 22, VW - 160, 128, Color.FromArgb(244, 34, 24, 30), Color.FromArgb(244, 16, 13, 20), Color.FromArgb(212, 172, 88), 2.4);
      drawMetallicSerifText(g, "왕립 성기사단 무기고", F_GOTHIC_TITLE, Color.FromArgb(252, 232, 170), Color.FromArgb(196, 132, 62), VW * 0.5, 34);
      drawGothicDivider(g, VW * 0.5, 94, 340, Color.FromArgb(192, 152, 78), Color.FromArgb(168, 36, 46));

      drawOrnamentalPanel(g, VW - 430, 44, 322, 52, Color.FromArgb(240, 22, 34, 52), Color.FromArgb(240, 14, 22, 34), Color.FromArgb(124, 212, 248), 2);
      if (SpriteBank.ItemDiamond) drawSpriteCentered(g, SpriteBank.ItemDiamond, VW - 396, 70);
      drawText(g, "보유 수정:  " + SaveSystem.Diamonds + " 개", F_SUBHEADER, Color.FromArgb(174, 234, 255), VW - 368, 59);

      const sumTxt = "현재 영구 강화 합계  |  체력 +" + (SaveSystem.Levels[0] * 10)
        + "   공격력 +" + (SaveSystem.Levels[1] * 2.5).toFixed(1) + "%"
        + "   이속 +" + (SaveSystem.Levels[2] * 1.5).toFixed(1) + "%"
        + "   공속 +" + (SaveSystem.Levels[3] * 2.0).toFixed(1) + "%"
        + "   치명율 +" + (SaveSystem.Levels[4] * 1.0).toFixed(1) + "%"
        + "   방어 +" + (SaveSystem.Levels[5] * 0.6).toFixed(1)
        + "   경험치 +" + (SaveSystem.Levels[6] * 2.5).toFixed(1) + "%"
        + "   리롤/제외 +" + SaveSystem.Levels[7];
      drawCenteredText(g, sumTxt, F_SMALL, Color.FromArgb(186, 208, 232), 114);

      if (this.shopFeedbackTimer > 0 && this.shopFeedbackText.length > 0) {
        drawCenteredText(g, this.shopFeedbackText, F_BODY_BOLD, Color.FromArgb(242, 214, 134), 168);
      }

      for (let i = 0; i < SaveSystem.Catalog.length; i++) {
        const d = SaveSystem.Catalog[i];
        const lv = SaveSystem.Levels[i];
        const isMax = lv >= d.MaxLevel;
        const cost = SaveSystem.GetCost(i);
        const canAfford = !isMax && SaveSystem.Diamonds >= cost;
        const hov = (this.shopHoveredIndex === i);

        const rc = this.GetShopCardRect(i);
        const ry = rc.Y - (hov ? 6 : 0);

        const border = isMax ? Color.FromArgb(234, 196, 98)
                     : (canAfford ? (hov ? Color.FromArgb(156, 232, 255) : d.AccentColor) : Color.FromArgb(72, 78, 94));

        if (hov || isMax) {
          pathChamferBox(g, rc.X - 3, ry - 3, rc.Width + 6, rc.Height + 6, 11);
          g.fillStyle = SafeColor(hov ? 44 : 24, border.r, border.g, border.b).rgba();
          g.fill();
        }

        drawOrnamentalPanel(g, rc.X, ry, rc.Width, rc.Height,
          hov ? Color.FromArgb(248, 36, 40, 56) : Color.FromArgb(242, 24, 27, 38),
          Color.FromArgb(242, 15, 17, 25), border, hov ? 2.6 : 1.7);

        pathChamferBox(g, rc.X + 8, ry + 8, rc.Width - 16, 34, 5);
        g.fillStyle = SafeColor(44, d.AccentColor.r, d.AccentColor.g, d.AccentColor.b).rgba();
        g.fill();

        g.fillStyle = d.AccentColor.rgba();
        g.fillRect(rc.X + 16, ry + 13, 24, 24);
        drawTextCenteredInRect(g, "" + (i + 1), F_SMALL, "#000", rc.X + 16, ry + 13, 24, 24);
        drawText(g, d.Category, F_TINY, d.AccentColor, rc.X + 48, ry + 19);

        g.font = F_SMALL; g.textAlign = "right"; g.textBaseline = "top";
        g.fillStyle = isMax ? "rgb(244,210,108)" : "#f5f5f5";
        g.fillText("LV. " + lv + " / " + d.MaxLevel, rc.Right - 18, ry + 18);

        drawText(g, d.Name, F_CARD_TITLE, Color.FromArgb(244, 238, 224), rc.X + 18, ry + 52);
        drawText(g, "단계당 " + d.UnitLabel, F_SMALL, Color.FromArgb(156, 218, 244), rc.X + 18, ry + 82);

        const pipW = (rc.Width - 36 - (d.MaxLevel - 1) * 4) / d.MaxLevel;
        for (let p = 0; p < d.MaxLevel; p++) {
          const pc = (p < lv) ? (isMax ? Color.FromArgb(238, 198, 96) : d.AccentColor) : Color.FromArgb(42, 46, 60);
          g.fillStyle = pc.rgba();
          g.fillRect(rc.X + 18 + p * (pipW + 4), ry + 108, pipW, 9);
        }

        drawWrappedText(g, d.Desc, F_BODY, Color.FromArgb(190, 196, 210), rc.X + 18, ry + 128, rc.Width - 36, 58);

        const bx = rc.X + 16, by = ry + rc.Height - 48, bw = rc.Width - 32, bh = 34;
        pathChamferBox(g, bx, by, bw, bh, 5);
        g.fillStyle = (isMax ? Color.FromArgb(74, 62, 34) : (canAfford ? Color.FromArgb(36, 72, 108) : Color.FromArgb(34, 36, 46))).rgba();
        g.fill();
        g.lineWidth = 1.4; g.strokeStyle = border.rgba(); g.stroke();

        const costStr = isMax ? "★ MAX 강화 완료 ★" : ("◆ 수정 " + cost + "개  강화");
        const cCol = isMax ? Color.FromArgb(244, 210, 112) : (canAfford ? Color.FromArgb(192, 240, 255) : Color.FromArgb(132, 136, 150));
        drawTextCenteredInRect(g, costStr, F_SMALL, cCol, bx, by, bw, bh);
      }

      const refR = this.GetShopRefundRect();
      const spent = SaveSystem.GetTotalSpentDiamonds();
      drawGothicPlaque(g, refR.X, refR.Y, refR.Width, refR.Height, this.shopRefundHovered && spent > 0, spent > 0 ? Color.FromArgb(204, 88, 98) : Color.FromArgb(82, 76, 84));
      drawTextCenteredInRect(g, "↺  강화 초기화  (◆" + spent + " 환급)", F_GOTHIC_SMALL, spent > 0 ? Color.FromArgb(246, 198, 204) : "gray", refR.X, refR.Y, refR.Width, refR.Height);

      const backR = this.GetShopBackRect();
      drawGothicPlaque(g, backR.X, backR.Y, backR.Width, backR.Height, this.shopBackHovered, Color.FromArgb(156, 128, 86));
      drawTextCenteredInRect(g, "◀  메인 메뉴로 돌아가기  (ESC)", F_GOTHIC_SMALL, this.shopBackHovered ? Color.FromArgb(252, 232, 174) : Color.FromArgb(228, 220, 206), backR.X, backR.Y, backR.Width, backR.Height);
    },

    // ==================== OPTIONS SCREEN ====================
    DrawOptionsScreen: function (g) {
      this.DrawArenaFloor(g, -VW * 0.5, -VH * 0.5);
      g.fillStyle = "rgba(10,12,18,0.80)";
      g.fillRect(0, 0, VW, VH);

      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 190);

      const pw = 940, ph = 680;
      const px0 = (VW - pw) * 0.5, py0 = 110;
      drawOrnamentalPanel(g, px0, py0, pw, ph, Color.FromArgb(246, 30, 24, 32), Color.FromArgb(246, 14, 12, 19), Color.FromArgb(208, 168, 86), 2.5);

      drawMetallicSerifText(g, "환 경  설 정", F_GOTHIC_TITLE, Color.FromArgb(252, 232, 170), Color.FromArgb(194, 128, 62), VW * 0.5, py0 + 22);
      drawGothicDivider(g, VW * 0.5, py0 + 84, 310, Color.FromArgb(192, 152, 78), Color.FromArgb(168, 36, 46));
      drawCenteredText(g, "SANCTUARY OPTIONS  ·  모든 설정은 변경 즉시 자동 저장됩니다", F_SMALL, Color.FromArgb(182, 174, 158), py0 + 100);

      drawText(g, "화면 모드", F_SUBHEADER, "#f5f5f5", px0 + 74, 272);
      const modeNames = ["창모드 (Windowed)", "전체화면 (Fullscreen)"];
      for (let m = 0; m < 2; m++) {
        const rc = this.GetOptionModeBtnRect(m);
        const active = ((m === 1) === this.isFullscreen);
        drawOrnamentalPanel(g, rc.X, rc.Y, rc.Width, rc.Height,
          active ? Color.FromArgb(245, 52, 82, 118) : Color.FromArgb(230, 26, 29, 40),
          Color.FromArgb(230, 18, 22, 32),
          active ? Color.FromArgb(138, 218, 252) : Color.FromArgb(88, 96, 114), active ? 2.4 : 1.4);
        drawTextCenteredInRect(g, modeNames[m], F_BODY_BOLD, active ? "#fff" : "#d3d3d3", rc.X, rc.Y, rc.Width, rc.Height);
      }

      drawText(g, "창 해상도", F_SUBHEADER, "#f5f5f5", px0 + 74, 348);
      const resNames = ["1280×720", "1600×900", "1920×1080"];
      for (let r = 0; r < 3; r++) {
        const rc = this.GetOptionResBtnRect(r);
        const active = !this.isFullscreen && (SaveSystem.WindowSizePreset === r);
        drawOrnamentalPanel(g, rc.X, rc.Y, rc.Width, rc.Height,
          active ? Color.FromArgb(245, 58, 72, 102) : Color.FromArgb(230, 24, 27, 38),
          Color.FromArgb(230, 16, 18, 26),
          active ? Color.FromArgb(234, 198, 102) : Color.FromArgb(84, 92, 110), active ? 2.2 : 1.3);
        drawTextCenteredInRect(g, resNames[r], F_SMALL, active ? Color.FromArgb(248, 232, 174) : "#d3d3d3", rc.X, rc.Y, rc.Width, rc.Height);
      }

      this.DrawVolumeControlRow(g, 0, "배경음악 (BGM)", SaveSystem.BgmVolume, Color.FromArgb(118, 202, 242), px0 + 74);
      this.DrawVolumeControlRow(g, 1, "효과음 (SFX)", SaveSystem.SfxVolume, Color.FromArgb(234, 192, 96), px0 + 74);

      drawCenteredText(g, "※ 0~10 숫자 칸이나 [-] / [+] 버튼을 클릭해 조절하세요. 효과음 조절 시 타격음이 미리 재생됩니다.", F_SMALL, Color.FromArgb(164, 182, 208), 634);

      const backR = this.GetOptionBackRect();
      drawGothicPlaque(g, backR.X, backR.Y, backR.Width, backR.Height, this.optBackHovered, Color.FromArgb(156, 128, 86));
      const bk = this.optionsReturnState === GameState.Paused ? "◀  일시정지로 돌아가기  (ESC)" : "◀  메인 메뉴로 돌아가기  (ESC)";
      drawTextCenteredInRect(g, bk, F_GOTHIC_SMALL, this.optBackHovered ? Color.FromArgb(252, 232, 174) : Color.FromArgb(228, 220, 206), backR.X, backR.Y, backR.Width, backR.Height);
    },

    DrawVolumeControlRow: function (g, row, label, currentVal, fillCol, labelX) {
      const y = row === 0 ? 452 : 552;
      drawText(g, label, F_SUBHEADER, "#f5f5f5", labelX, y + 12);

      const mR = this.GetVolumeMinusRect(row);
      drawOrnamentalPanel(g, mR.X, mR.Y, mR.Width, mR.Height, Color.FromArgb(235, 36, 40, 56), Color.FromArgb(235, 22, 24, 34), Color.FromArgb(124, 138, 166), 1.6);
      drawTextCenteredInRect(g, "-", F_HEADER, "#fff", mR.X, mR.Y, mR.Width, mR.Height);

      for (let s = 0; s <= 10; s++) {
        const sr = this.GetVolumeStepRect(row, s);
        const active = (s === 0) ? (currentVal === 0) : (s <= currentVal);
        const bg = (s === 0)
          ? (currentVal === 0 ? Color.FromArgb(182, 64, 74) : Color.FromArgb(44, 46, 58))
          : (active ? fillCol : Color.FromArgb(38, 42, 54));
        g.fillStyle = bg.rgba();
        g.fillRect(sr.X, sr.Y, sr.Width, sr.Height);
        g.lineWidth = s === currentVal ? 2 : 1;
        g.strokeStyle = s === currentVal ? "#fff" : "rgb(72,78,96)";
        g.strokeRect(sr.X, sr.Y, sr.Width, sr.Height);
        drawTextCenteredInRect(g, "" + s, F_TINY, (active && s > 0) ? "#000" : "#f5f5f5", sr.X, sr.Y, sr.Width, sr.Height);
      }

      const pR = this.GetVolumePlusRect(row);
      drawOrnamentalPanel(g, pR.X, pR.Y, pR.Width, pR.Height, Color.FromArgb(235, 36, 40, 56), Color.FromArgb(235, 22, 24, 34), Color.FromArgb(124, 138, 166), 1.6);
      drawTextCenteredInRect(g, "+", F_HEADER, "#fff", pR.X, pR.Y, pR.Width, pR.Height);

      const valStr = currentVal === 0 ? "음소거" : (currentVal + " / 10");
      drawText(g, valStr, F_SUBHEADER, currentVal === 0 ? Color.FromArgb(228, 108, 116) : fillCol, pR.Right + 18, y + 12);
    },

    // ==================== COMBAT HUD + DRAINING COMBO/FEVER GAUGE ====================
    DrawHUD: function (g) {
      const expPct = Clamp(this.exp / Math.max(1, this.expToNext), 0, 1);
      g.fillStyle = "rgba(16,14,20,0.92)";
      g.fillRect(0, 0, VW, 24);
      if (expPct > 0.002) {
        const fg = g.createLinearGradient(0, 0, 0, 24);
        fg.addColorStop(0, "rgb(212,172,78)");
        fg.addColorStop(1, "rgb(138,92,36)");
        g.fillStyle = fg;
        g.fillRect(0, 0, VW * expPct, 24);
      }
      g.lineWidth = 1.4; g.strokeStyle = "rgb(148,118,66)";
      g.beginPath(); g.moveTo(0, 24); g.lineTo(VW, 24); g.stroke();

      const clsName = SaveSystem.Classes[this.activeClassId].Name;
      const lvStr = "❖ " + clsName + "   LV." + this.level + "  (" + ((expPct * 100) | 0) + "%)   ·   카드선택 " + this.cardChoiceCount + "장   ·   발사체 +" + this.bonusProjectiles + "/" + MAX_BONUS_PROJECTILES;
      drawText(g, lvStr, F_GOTHIC_SMALL, "rgba(10,8,12,0.85)", 17, 6);
      drawText(g, lvStr, F_GOTHIC_SMALL, Color.FromArgb(246, 236, 208), 16, 5);

      // Top-Center Clock Plaque
      const timeStr = FormatTime(this.elapsedTime);
      const nextBossStr = this.elapsedTime < 300 ? "1차 보스 출현  05:00"
                        : (this.elapsedTime < 600 ? "2차 보스 출현  10:00"
                        : (this.elapsedTime < 900 ? "최종 보스 출현  15:00" : "무한 연장전 (OVERTIME)"));
      drawOrnamentalPanel(g, VW * 0.5 - 142, 30, 284, 68, Color.FromArgb(234, 28, 22, 30), Color.FromArgb(234, 14, 12, 18), Color.FromArgb(182, 144, 78), 1.8);
      drawMetallicSerifText(g, timeStr, F_TIMER, Color.FromArgb(250, 234, 188), Color.FromArgb(196, 152, 82), VW * 0.5, 36);
      drawCenteredText(g, nextBossStr, F_TINY, Color.FromArgb(218, 174, 102), 74);

      // Top-Left Weapon Slots
      let wx = 16, wy = 34;
      const slotHdr = "⚔ 무장 슬롯  " + this.CountOwnedWeapons() + " / " + this.maxWeaponSlots + (this.maxWeaponSlots >= 5 ? " ★확장" : "");
      drawOrnamentalPanel(g, wx, wy, 198, 26,
        this.maxWeaponSlots >= 5 ? Color.FromArgb(232, 58, 26, 46) : Color.FromArgb(228, 28, 22, 30),
        Color.FromArgb(228, 14, 12, 18),
        this.maxWeaponSlots >= 5 ? Color.FromArgb(255, 198, 238) : Color.FromArgb(164, 132, 76), 1.5);
      drawText(g, slotHdr, F_TINY, this.maxWeaponSlots >= 5 ? Color.FromArgb(255, 214, 244) : Color.FromArgb(236, 210, 148), wx + 12, wy + 7);
      wy += 30;

      for (let i = 0; i < this.weapons.length; i++) {
        const ws = this.weapons[i];
        if (ws.Level <= 0) continue;
        const evo = ws.Evolved, awk = ws.Level >= 8;
        drawOrnamentalPanel(g, wx, wy, 198, 32,
          evo ? Color.FromArgb(235, 52, 36, 20) : Color.FromArgb(228, 24, 21, 29),
          Color.FromArgb(228, 14, 12, 18),
          evo ? Color.FromArgb(244, 198, 86) : (awk ? Color.FromArgb(212, 176, 98) : Color.FromArgb(128, 108, 84)), evo ? 2.2 : 1.4);
        this.DrawWeaponPixelIcon(g, ws.Id, wx + 22, wy + 16, 0.48);
        const wLabel = (evo ? "★" + ws.AwakenedName : ws.Name) + " Lv." + ws.Level;
        drawText(g, wLabel, F_SMALL, evo ? Color.FromArgb(252, 226, 136) : Color.FromArgb(234, 226, 210), wx + 40, wy + 9);
        wy += 35;
      }

      // Top-Right Crimson HP & Diamond Plaque
      const rx = VW - 332;
      drawOrnamentalPanel(g, rx, 30, 316, 118, Color.FromArgb(234, 28, 22, 30), Color.FromArgb(234, 14, 12, 18), Color.FromArgb(172, 136, 76), 1.8);

      const hpRatio = Clamp(this.hp / Math.max(1, this.maxHp), 0, 1);
      const hpx = rx + 14, hpy = 41, hpw = 288, hph = 22;
      g.fillStyle = "rgb(22,14,18)";
      g.fillRect(hpx, hpy, hpw, hph);
      if (hpRatio > 0.002) {
        const hfg = g.createLinearGradient(hpx, hpy, hpx, hpy + hph);
        hfg.addColorStop(0, hpRatio > 0.35 ? "rgb(204,42,54)" : "rgb(238,62,68)");
        hfg.addColorStop(1, "rgb(108,18,26)");
        g.fillStyle = hfg;
        g.fillRect(hpx, hpy, hpw * hpRatio, hph);
      }
      g.lineWidth = 1.4; g.strokeStyle = "rgb(182,144,82)";
      g.strokeRect(hpx, hpy, hpw, hph);
      drawTextCenteredInRect(g, "HP  " + Math.ceil(this.hp) + " / " + (this.maxHp | 0), F_SMALL, "#fff", hpx, hpy, hpw, hph);

      drawText(g, "◆ 수정: " + SaveSystem.Diamonds + " (+" + this.runDiamonds + ")   |   부활권: " + this.reviveTokens, F_SMALL, Color.FromArgb(158, 224, 252), rx + 14, 71);
      drawText(g, "토벌: " + this.kills + "  |  리롤:" + this.rerolls + " 제외:" + this.banishes + " 잠금:" + this.locks, F_SMALL, Color.FromArgb(218, 208, 192), rx + 14, 94);
      drawText(g, "[Space] 대시  [G] 조합도감  [F9] +1분  [ESC] 메뉴", F_TINY, Color.FromArgb(158, 152, 146), rx + 14, 118);

      // Live Draining Combo & Fever Gauge
      let buffY = 156;
      if (this.comboCount >= 2 && this.comboTimer > 0) {
        const ratio = Clamp(this.comboTimer / Math.max(0.1, this.comboMaxTime), 0, 1);
        const fever = this.comboCount >= 100;
        const rage = this.comboCount >= 40;
        const urgent = ratio < 0.30;

        let borderC = fever ? Color.FromArgb(248, 142, 56) : (rage ? Color.FromArgb(234, 196, 94) : Color.FromArgb(164, 142, 108));
        if (urgent && (((this.elapsedTime * 14) | 0) % 2 === 0)) borderC = Color.FromArgb(232, 76, 86);

        const cw = 286, ch = 54, cx = VW - cw - 16;
        drawOrnamentalPanel(g, cx, buffY, cw, ch,
          fever ? Color.FromArgb(234, 54, 22, 18) : Color.FromArgb(228, 28, 22, 28),
          Color.FromArgb(228, 14, 12, 18), borderC, fever ? 2.2 : 1.6);

        const tierTag = fever ? "FEVER! 공속+12%·이속+15%" : (rage ? "RAGE! 공속+6%·이속+8%" : "연속 처치 중");
        drawText(g, this.comboCount + " COMBO", F_GOTHIC_SMALL, fever ? Color.FromArgb(255, 178, 86) : (rage ? Color.FromArgb(246, 216, 124) : Color.FromArgb(228, 218, 196)), cx + 12, buffY + 8);
        g.font = F_TINY; g.textAlign = "right"; g.textBaseline = "top";
        g.fillStyle = (fever ? Color.FromArgb(255, 196, 134) : Color.FromArgb(196, 186, 168)).rgba();
        g.fillText(tierTag, cx + cw - 12, buffY + 10);

        const gx = cx + 12, gy = buffY + 31, gw = cw - 60, gh = 11;
        g.fillStyle = "rgb(24,18,22)"; g.fillRect(gx, gy, gw, gh);
        g.fillStyle = (urgent ? Color.FromArgb(224, 72, 76) : borderC).rgba();
        g.fillRect(gx, gy, gw * ratio, gh);
        g.lineWidth = 1; g.strokeStyle = "rgb(118,96,72)"; g.strokeRect(gx, gy, gw, gh);
        drawText(g, this.comboTimer.toFixed(1) + "s", F_TINY, urgent ? Color.FromArgb(244, 124, 128) : Color.FromArgb(206, 198, 184), gx + gw + 6, gy);
        buffY += 60;
      }

      if (this.perfectDashBuffTimer > 0) {
        const cw = 286, cx = VW - cw - 16;
        drawOrnamentalPanel(g, cx, buffY, cw, 34, Color.FromArgb(228, 24, 42, 56), Color.FromArgb(228, 14, 22, 32), Color.FromArgb(142, 224, 250), 1.6);
        drawText(g, "★ JUST DODGE 공속 +28% (" + this.perfectDashBuffTimer.toFixed(1) + "s)", F_SMALL, Color.FromArgb(164, 236, 255), cx + 14, buffY + 10);
        buffY += 40;
      }
      if (this.activeClassId === 1 && this.GetBerserkerRageBonus() > 0.08) {
        const rPct = Math.round(this.GetBerserkerRageBonus() * 100);
        const cw = 286, cx = VW - cw - 16;
        drawOrnamentalPanel(g, cx, buffY, cw, 34, Color.FromArgb(228, 52, 20, 24), Color.FromArgb(228, 24, 12, 16), Color.FromArgb(224, 88, 94), 1.6);
        drawText(g, "광전사 광기: 공/속 +" + rPct + "%", F_SMALL, Color.FromArgb(246, 152, 156), cx + 14, buffY + 10);
      }

      // Boss Vitality Bar
      let activeBoss = null;
      for (let i = 0; i < this.enemies.length; i++) {
        if (!this.enemies[i].Dead && this.enemies[i].IsBoss) { activeBoss = this.enemies[i]; break; }
      }
      if (activeBoss) {
        const bw = 660, bx = (VW - bw) * 0.5, by = 106;
        const bpct = Clamp(activeBoss.Hp / Math.max(1, activeBoss.MaxHp), 0, 1);
        const p2 = bpct < 0.5;
        g.fillStyle = "rgba(20,12,16,0.92)"; g.fillRect(bx, by, bw, 28);
        if (bpct > 0.001) {
          const fg = g.createLinearGradient(bx, by, bx, by + 28);
          fg.addColorStop(0, p2 ? "rgb(228,52,64)" : "rgb(182,46,56)");
          fg.addColorStop(1, "rgb(88,16,24)");
          g.fillStyle = fg;
          g.fillRect(bx, by, bw * bpct, 28);
        }
        g.lineWidth = 2.2; g.strokeStyle = p2 ? "rgb(248,124,124)" : "rgb(218,180,96)";
        g.strokeRect(bx, by, bw, 28);
        const bStr = (p2 ? "[PHASE 2 광폭화]  " : "") + activeBoss.Name + "  (" + formatNumber(Math.ceil(activeBoss.Hp)) + " / " + formatNumber(activeBoss.MaxHp) + ")";
        drawTextCenteredInRect(g, bStr, F_GOTHIC_SMALL, "#f5f5f5", bx, by, bw, 28);
      }

      if (this.bossWarningTimer > 0) {
        const pulse = ClampInt((155 + Sin(this.elapsedTime * 12) * 60) | 0, 75, 225);
        g.fillStyle = SafeColor(pulse, 122, 22, 34).rgba();
        g.fillRect(0, 144, VW, 46);
        g.lineWidth = 2; g.strokeStyle = "rgb(224,184,94)";
        g.beginPath(); g.moveTo(0, 144); g.lineTo(VW, 144); g.moveTo(0, 190); g.lineTo(VW, 190); g.stroke();
        drawMetallicSerifText(g, this.bossWarningText, F_GOTHIC_SUB, Color.FromArgb(252, 232, 178), Color.FromArgb(228, 152, 92), VW * 0.5, 156);
      }
    },

    // ==================== ENHANCED TAROT CARD OVERLAY ====================
    DrawCardOverlay: function (g) {
      g.fillStyle = "rgba(8,7,13,0.84)";
      g.fillRect(0, 0, VW, VH);
      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 195);

      let title, topC, botC;
      if (this.state === GameState.PerkSelect) {
        title = "사파이어 보물상자  개방";
        topC = Color.FromArgb(204, 240, 255); botC = Color.FromArgb(98, 174, 224);
      } else if (this.state === GameState.RelicSelect) {
        title = "고대 보스 성유물  개방";
        topC = Color.FromArgb(252, 206, 212); botC = Color.FromArgb(196, 74, 92);
      } else {
        title = "성기사  각성  (LV." + this.level + ")";
        topC = Color.FromArgb(252, 232, 170); botC = Color.FromArgb(196, 134, 62);
      }

      drawMetallicSerifText(g, title, F_GOTHIC_TITLE, topC, botC, VW * 0.5, 44);
      drawGothicDivider(g, VW * 0.5, 102, 380, Color.FromArgb(198, 158, 82), Color.FromArgb(168, 36, 46));
      const subHint = this.state === GameState.LevelUp
        ? ("클릭 또는 숫자키 [1]~[" + this.currentCards.length + "] 선택   ·   제외(" + this.banishes + ")  ·  잠금(" + this.locks + ")  ·  리롤(" + this.rerolls + ")")
        : ("클릭 또는 숫자키 [1]~[" + this.currentCards.length + "] 으로 고대 보상을 선택하세요");
      drawCenteredText(g, subHint, F_SMALL, Color.FromArgb(194, 186, 170), 124);

      const animOffset = (1 - this.cardOpenAnim) * 28;
      const nowS = this.GetAppSeconds();

      for (let i = 0; i < this.currentCards.length; i++) {
        const c = this.currentCards[i];
        const rc = this.GetCardRect(i);
        const hov = (this.hoveredCardIndex === i);
        const cy = rc.Y + animOffset + (hov ? -10 : 0);

        if (hov || c.Rarity >= 3 || c.Locked) {
          const pulse = 0.7 + 0.3 * Sin(nowS * 5 + i);
          const ga = ClampInt(((hov ? 68 : 42) * pulse) | 0, 18, 92);
          pathChamferBox(g, rc.X - 5, cy - 5, rc.Width + 10, rc.Height + 10, 13);
          g.fillStyle = SafeColor(ga, c.Accent.r, c.Accent.g, c.Accent.b).rgba();
          g.fill();
        }

        const topBg = c.IsCurse ? Color.FromArgb(248, 44, 22, 28) : (hov ? Color.FromArgb(248, 36, 40, 56) : Color.FromArgb(244, 24, 27, 38));
        const botBg = c.IsCurse ? Color.FromArgb(248, 22, 12, 16) : Color.FromArgb(244, 15, 17, 25);
        drawOrnamentalPanel(g, rc.X, cy, rc.Width, rc.Height, topBg, botBg, c.Accent, hov ? 3.0 : 2.0);

        pathChamferBox(g, rc.X + 8, cy + 8, rc.Width - 16, 38, 5);
        g.fillStyle = SafeColor(52, c.Accent.r, c.Accent.g, c.Accent.b).rgba();
        g.fill();

        g.beginPath();
        g.moveTo(rc.X + 27, cy + 13); g.lineTo(rc.X + 41, cy + 27);
        g.lineTo(rc.X + 27, cy + 41); g.lineTo(rc.X + 13, cy + 27);
        g.closePath();
        g.fillStyle = c.Accent.rgba(); g.fill();
        drawTextCenteredInRect(g, "" + (i + 1), F_SMALL, "#000", rc.X + 13, cy + 13, 28, 28);
        drawText(g, "[" + RarityLabel(c.Rarity) + "]", F_SMALL, c.Accent, rc.X + 49, cy + 20);

        if (c.Locked) {
          drawText(g, "★잠금", F_TINY, Color.FromArgb(246, 212, 102), rc.Right - 56, cy + 21);
        }

        const medCX = rc.X + rc.Width * 0.5, medCY = cy + 88;
        pathPolygon(g, medCX, medCY, 30, 8, 0.3927);
        g.fillStyle = "rgba(16,18,26,0.90)"; g.fill();
        g.lineWidth = 1.8; g.strokeStyle = SafeColor(165, c.Accent.r, c.Accent.g, c.Accent.b).rgba(); g.stroke();
        this.DrawCardEmblemIcon(g, c, medCX, medCY);

        drawTextCenteredInRect(g, c.Title, F_GOTHIC_SUB, Color.FromArgb(250, 238, 212), rc.X + 10, cy + 126, rc.Width - 20, 26);
        drawTextCenteredInRect(g, c.Subtitle, F_SMALL, Color.FromArgb(160, 168, 186), rc.X + 10, cy + 154, rc.Width - 20, 20);

        const px = rc.X + 14, py = cy + 184, pw = rc.Width - 28, ph = 34;
        pathChamferBox(g, px, py, pw, ph, 5);
        g.fillStyle = SafeColor(48, c.Accent.r, c.Accent.g, c.Accent.b).rgba(); g.fill();
        g.lineWidth = 1.3; g.strokeStyle = SafeColor(175, c.Accent.r, c.Accent.g, c.Accent.b).rgba(); g.stroke();
        drawTextCenteredInRect(g, c.StatBadge, F_SMALL, Color.FromArgb(248, 244, 226), px, py, pw, ph);

        if (c.PreviewText) {
          const pvCol = c.IsCurse ? Color.FromArgb(242, 132, 142) : Color.FromArgb(148, 232, 188);
          drawTextCenteredInRect(g, c.PreviewText, F_SMALL, pvCol, rc.X + 10, cy + 226, rc.Width - 20, 22);
        }

        if (c.SynergyHint) {
          g.fillStyle = "rgba(26,30,44,0.65)";
          g.fillRect(rc.X + 14, cy + 256, rc.Width - 28, 26);
          drawTextCenteredInRect(g, c.SynergyHint, F_TINY, Color.FromArgb(238, 208, 122), rc.X + 14, cy + 256, rc.Width - 28, 26);
        }

        const descTop = c.SynergyHint ? 292 : 262;
        drawWrappedText(g, c.Description, F_BODY, Color.FromArgb(198, 204, 218), rc.X + 18, cy + descTop, rc.Width - 36, 130);

        if (this.state === GameState.LevelUp) {
          const banR = this.GetCardBanishBtnRect(i);
          const by = banR.Y + animOffset + (hov ? -10 : 0);
          const canBan = this.banishes > 0;
          g.fillStyle = canBan ? "rgba(58,28,36,0.85)" : "rgba(28,28,34,0.60)";
          g.fillRect(banR.X, by, banR.Width, banR.Height);
          g.lineWidth = 1.2; g.strokeStyle = canBan ? "rgb(212,96,108)" : "gray";
          g.strokeRect(banR.X, by, banR.Width, banR.Height);
          drawTextCenteredInRect(g, "제외 (" + this.banishes + ")", F_TINY, canBan ? Color.FromArgb(244, 186, 192) : "gray", banR.X, by, banR.Width, banR.Height);

          const lckR = this.GetCardLockBtnRect(i);
          const ly = lckR.Y + animOffset + (hov ? -10 : 0);
          const canLck = c.Locked || this.locks > 0;
          g.fillStyle = c.Locked ? "rgba(92,74,28,0.88)" : (canLck ? "rgba(34,52,74,0.85)" : "rgba(28,28,34,0.60)");
          g.fillRect(lckR.X, ly, lckR.Width, lckR.Height);
          g.strokeStyle = c.Locked ? "rgb(244,206,98)" : (canLck ? "rgb(124,196,238)" : "gray");
          g.strokeRect(lckR.X, ly, lckR.Width, lckR.Height);
          drawTextCenteredInRect(g, c.Locked ? "잠금 해제" : ("잠금 (" + this.locks + ")"), F_TINY, c.Locked ? Color.FromArgb(248, 232, 152) : (canLck ? Color.FromArgb(184, 232, 255) : "gray"), lckR.X, ly, lckR.Width, lckR.Height);
        }
      }

      if (this.state === GameState.LevelUp || this.state === GameState.PerkSelect) {
        const rr = this.GetRerollButtonRect();
        const canReroll = this.rerolls > 0;
        drawGothicPlaque(g, rr.X, rr.Y, rr.Width, rr.Height, canReroll, canReroll ? Color.FromArgb(196, 158, 86) : Color.FromArgb(82, 76, 84));
        drawTextCenteredInRect(g, "↺  [R] 카드 다시 뽑기 (" + this.rerolls + "회)", F_GOTHIC_SMALL, canReroll ? Color.FromArgb(250, 234, 182) : "gray", rr.X, rr.Y, rr.Width, rr.Height);
      }
    },

    DrawCardEmblemIcon: function (g, c, cx, cy) {
      g.imageSmoothingEnabled = false;
      if (c.IsCurse) {
        pathPolygon(g, cx, cy, 14, 6, 0.52);
        g.fillStyle = "rgb(214,58,74)"; g.fill();
        g.lineWidth = 1.8; g.strokeStyle = "rgb(248,198,204)"; g.stroke();
      } else if (c.IsPerk) {
        if (c.TargetId === 4 && SpriteBank.ItemDiamond) drawSpriteCentered(g, SpriteBank.ItemDiamond, cx, cy);
        else if (SpriteBank.ItemPerkChest) drawSpriteScaled(g, SpriteBank.ItemPerkChest, cx, cy, 0.85);
      } else if (c.IsRelic) {
        if (SpriteBank.ItemChest) drawSpriteScaled(g, SpriteBank.ItemChest, cx, cy, 0.85);
      } else if (c.IsExtraSlot) {
        pathPolygon(g, cx, cy, 16, 5, -0.314);
        g.fillStyle = "rgb(255,198,238)"; g.fill();
        g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke();
      } else if (c.IsWeapon) {
        this.DrawWeaponPixelIcon(g, c.TargetId, cx, cy, 0.86);
      } else {
        const tier = ClampInt(c.Rarity, 0, 2);
        if (c.TargetId === 5 && SpriteBank.ItemPotion) drawSpriteCentered(g, SpriteBank.ItemPotion, cx, cy);
        else if (c.TargetId === 8 && SpriteBank.ItemMagnet) drawSpriteCentered(g, SpriteBank.ItemMagnet, cx, cy);
        else if (c.TargetId === 16 && SpriteBank.ItemDiamond) drawSpriteCentered(g, SpriteBank.ItemDiamond, cx, cy);
        else if (SpriteBank.Gems[tier]) drawSpriteScaled(g, SpriteBank.Gems[tier], cx, cy, 1.2);
      }
    },

    // ==================== DPS REPORT, PAUSE, VICTORY & GAME OVER ====================
    DrawDpsReportPanel: function (g, x, y, w, h) {
      drawOrnamentalPanel(g, x, y, w, h, Color.FromArgb(240, 26, 22, 30), Color.FromArgb(240, 14, 13, 20), Color.FromArgb(156, 124, 74), 1.8);
      drawText(g, "⚔  무기별 전투 결산 리포트  (누적 피해량 & DPS)", F_GOTHIC_SUB, Color.FromArgb(242, 210, 128), x + 20, y + 16);
      g.lineWidth = 1.2; g.strokeStyle = "rgb(108,86,56)";
      g.beginPath(); g.moveTo(x + 18, y + 46); g.lineTo(x + w - 18, y + 46); g.stroke();

      let totalDmg = 1;
      for (let i = 0; i < this.weapons.length; i++) totalDmg += this.weapons[i].TotalDamage;
      const runSec = Math.max(1, this.elapsedTime);

      let rowY = y + 58;
      const rowStep = Math.min(56, (h - 70) / 5);
      for (let i = 0; i < this.weapons.length; i++) {
        const ws = this.weapons[i];
        if (ws.Level <= 0 && ws.TotalDamage <= 0) continue;

        const share = ws.TotalDamage / totalDmg;
        const dps = ws.TotalDamage / runSec;
        const wName = (ws.Evolved ? "★" + ws.AwakenedName : ws.Name) + " Lv." + ws.Level;

        this.DrawWeaponPixelIcon(g, ws.Id, x + 32, rowY + 16, 0.56);
        drawText(g, wName, F_SMALL, ws.Evolved ? Color.FromArgb(248, 218, 108) : Color.FromArgb(232, 226, 214), x + 54, rowY + 2);

        const numStr = formatNumber(ws.TotalDamage) + "  (" + ((share * 100) | 0) + "% · " + formatNumber(dps) + " DPS)";
        g.font = F_SMALL; g.textAlign = "right"; g.textBaseline = "top";
        g.fillStyle = "rgb(198,206,220)";
        g.fillText(numStr, x + w - 20, rowY + 2);

        const barX = x + 54, barW = w - 74;
        g.fillStyle = "rgb(34,30,40)"; g.fillRect(barX, rowY + 21, barW, 10);
        g.fillStyle = (ws.Evolved ? Color.FromArgb(238, 192, 82) : ws.ThemeColor).rgba();
        g.fillRect(barX, rowY + 21, barW * share, 10);
        g.lineWidth = 1; g.strokeStyle = "rgb(74,66,62)"; g.strokeRect(barX, rowY + 21, barW, 10);

        rowY += rowStep;
      }
    },

    DrawPauseOverlay: function (g) {
      g.fillStyle = "rgba(9,8,14,0.84)";
      g.fillRect(0, 0, VW, VH);
      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 190);

      drawMetallicSerifText(g, "전 장  일 시 정 지", F_GOTHIC_TITLE, Color.FromArgb(250, 228, 168), Color.FromArgb(192, 128, 62), VW * 0.5, 34);
      drawCenteredText(g, "SANCTUARY PAUSE   ·   [Tab / G] 전투 현황 ↔ 무기 진화 도감 전환", F_SMALL, Color.FromArgb(182, 174, 158), 86);

      const tabLabels = ["⚔  전투 현황 & 딜량 결산", "📖  무기 진화 도감 (CODEX)"];
      for (let t = 0; t < 2; t++) {
        const tr = this.GetPauseTabRect(t);
        const active = (this.pauseTabIndex === t);
        const hov = (this.pauseTabHovered === t);
        drawGothicPlaque(g, tr.X, tr.Y, tr.Width, tr.Height, active || hov, active ? Color.FromArgb(238, 194, 96) : Color.FromArgb(118, 98, 76));
        drawTextCenteredInRect(g, tabLabels[t], F_GOTHIC_BTN, active ? Color.FromArgb(252, 234, 174) : Color.FromArgb(186, 178, 166), tr.X, tr.Y, tr.Width, tr.Height);
      }

      if (this.pauseTabIndex === 1) {
        this.DrawCodexGrid(g, 184, true);
        this.DrawCodexPageButtons(g);
        const backR = this.GetCodexBackRect();
        drawGothicPlaque(g, backR.X, backR.Y, backR.Width, backR.Height, this.codexBackHovered, Color.FromArgb(156, 128, 86));
        drawTextCenteredInRect(g, "▶  전투로 돌아가기  (ESC)", F_GOTHIC_BTN, this.codexBackHovered ? Color.FromArgb(252, 232, 174) : Color.FromArgb(228, 220, 204), backR.X, backR.Y, backR.Width, backR.Height);
        return;
      }

      const lx = 114, ly = 186, lw = 682, lh = 566;
      drawOrnamentalPanel(g, lx, ly, lw, lh, Color.FromArgb(242, 26, 22, 30), Color.FromArgb(242, 14, 13, 20), Color.FromArgb(172, 136, 78), 2.0);

      const cls = SaveSystem.Classes[this.activeClassId];
      g.fillStyle = "rgba(16,14,22,0.82)"; g.fillRect(lx + 20, ly + 18, 84, 84);
      g.lineWidth = 1.8; g.strokeStyle = "rgb(196,158,86)"; g.strokeRect(lx + 20, ly + 18, 84, 84);
      const kf = ((this.GetAppSeconds() * 4.5) | 0) & 3;
      const heroSp = SpriteBank.HeroClasses[this.activeClassId][kf];
      if (heroSp && heroSp.Right) drawSpriteScaled(g, heroSp.Right, lx + 62, ly + 62, 1.15);

      drawText(g, cls.Name + "  (" + cls.EngTitle + ")", F_GOTHIC_HEADER, Color.FromArgb(248, 224, 158), lx + 120, ly + 20);
      drawText(g, "LV." + this.level + "   ·   생존 " + FormatTime(this.elapsedTime) + "   ·   토벌 " + this.kills + "체", F_BODY_BOLD, Color.FromArgb(196, 188, 174), lx + 122, ly + 56);
      drawText(g, "◆ 보유 수정: " + SaveSystem.Diamonds + "개 (이번 판 +" + this.runDiamonds + "개)   |   유물 " + this.ownedRelics.length + "개", F_SMALL, Color.FromArgb(154, 222, 250), lx + 122, ly + 82);

      drawGothicDivider(g, lx + lw * 0.5, ly + 116, lw * 0.44, Color.FromArgb(158, 124, 68), Color.FromArgb(156, 36, 46));

      const statRows = [
        ["공격력 배율", (this.GetEffectiveDmgMult() * 100).toFixed(1) + "%"],
        ["공격 속도", (this.GetEffectiveHasteMult() * 100).toFixed(1) + "%"],
        ["치명타 확률", (this.critChance * 100).toFixed(1) + "% (100%↑ 초치명)"],
        ["치명타 피해", (this.critMult * 100).toFixed(1) + "%"],
        ["최대 체력 / 재생", (this.maxHp | 0) + "  (+" + this.hpRegen.toFixed(1) + "/s)"],
        ["방어력 (피해감소)", this.armor.toFixed(1)],
        ["장착 무장 / 발사체", this.CountOwnedWeapons() + "/" + this.maxWeaponSlots + "칸  |  +" + this.bonusProjectiles + "/" + MAX_BONUS_PROJECTILES],
        ["공격 범위", (this.areaMult * 100).toFixed(1) + "%"],
        ["즉사 처형 임계치", this.executeThreshold > 0 ? ("HP " + (this.executeThreshold * 100).toFixed(1) + "% 이하") : "미활성"],
        ["경험치 / 적 밀도", (this.expMult * 100).toFixed(1) + "% / " + Math.round(this.enemyDensityMult * 100) + "%"]
      ];

      const cellW = (lw - 56) * 0.5, cellH = 54;
      for (let s = 0; s < 10; s++) {
        const sc = s % 2, sr = (s / 2) | 0;
        const cx = lx + 20 + sc * (cellW + 16);
        const cy = ly + 134 + sr * (cellH + 10);
        g.fillStyle = "rgba(18,16,24,0.75)"; g.fillRect(cx, cy, cellW, cellH);
        g.lineWidth = 1.2; g.strokeStyle = "rgb(88,76,66)"; g.strokeRect(cx, cy, cellW, cellH);
        drawText(g, statRows[s][0], F_TINY, Color.FromArgb(164, 158, 150), cx + 12, cy + 8);
        drawText(g, statRows[s][1], F_BODY_BOLD, Color.FromArgb(242, 224, 174), cx + 12, cy + 27);
      }

      const barY = ly + lh - 84;
      drawOrnamentalPanel(g, lx + 20, barY, lw - 40, 64, Color.FromArgb(215, 34, 22, 28), Color.FromArgb(215, 18, 14, 20), Color.FromArgb(136, 108, 68), 1.3);
      drawTextCenteredInRect(g, "카드 선택지: " + this.cardChoiceCount + "장   |   1회 부활권: " + this.reviveTokens + "개   |   리롤: " + this.rerolls + "   |   제외: " + this.banishes + "   |   잠금: " + this.locks, F_SMALL, Color.FromArgb(236, 214, 152), lx + 20, barY + 8, lw - 40, 22);
      drawTextCenteredInRect(g, "진화 완료 무기: " + this.CountEvolvedWeapons() + " / 12종   ·   [G] 키로 무기 진화 도감에서 조합식을 확인하세요", F_TINY, Color.FromArgb(164, 212, 238), lx + 20, barY + 34, lw - 40, 20);

      this.DrawDpsReportPanel(g, 816, 186, 670, 382);

      const actTitles = ["▶  전투 계속하기  (ESC)", "⚙  환경 설정  (O)", "↺  새 판 시작  (R)", "⛩  메인 메뉴로  (Q)"];
      const actAccents = [Color.FromArgb(196, 162, 86), Color.FromArgb(124, 178, 218), Color.FromArgb(176, 134, 88), Color.FromArgb(188, 86, 94)];
      for (let b = 0; b < 4; b++) {
        const br = this.GetPauseActionBtnRect(b);
        const hov = (this.pauseBtnHovered === b);
        drawGothicPlaque(g, br.X, br.Y, br.Width, br.Height, hov, actAccents[b]);
        drawTextCenteredInRect(g, actTitles[b], F_GOTHIC_SMALL, hov ? Color.FromArgb(252, 234, 178) : Color.FromArgb(228, 222, 210), br.X, br.Y, br.Width, br.Height);
      }

      drawText(g, "시간 가속 테스트 단축키:   [F9] +1분   |   [Shift+F9] +5분   |   [F10] +1시간 점프", F_TINY, Color.FromArgb(136, 140, 152), 938, 728);
    },

    DrawVictoryOverlay: function (g) {
      g.fillStyle = "rgba(9,8,14,0.86)";
      g.fillRect(0, 0, VW, VH);
      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 200);

      drawMetallicSerifText(g, "심 연  정 복  완 료", F_GOTHIC_TITLE, Color.FromArgb(252, 232, 162), Color.FromArgb(204, 142, 58), VW * 0.5, 58);
      drawGothicDivider(g, VW * 0.5, 118, 410, Color.FromArgb(224, 184, 92), Color.FromArgb(182, 42, 52));
      drawCenteredText(g, "최종 보스 [종말의 거신 아포칼립스]를 토벌했습니다!", F_GOTHIC_SUB, Color.FromArgb(238, 228, 206), 142);
      drawCenteredText(g, "달성 LV." + this.level + "   ·   토벌 " + this.kills + "체   ·   최대 " + this.maxCombo + " COMBO   ·   획득 수정 +" + this.runDiamonds + "개", F_BODY_BOLD, Color.FromArgb(158, 224, 252), 184);

      this.DrawDpsReportPanel(g, VW * 0.5 - 370, 236, 740, 360);

      drawGothicPlaque(g, VW * 0.5 - 360, 636, 720, 56, true, Color.FromArgb(224, 186, 94));
      drawCenteredText(g, "[ C / ENTER / SPACE ]   한계 돌파! 무한 연장전 (OVERTIME) 계속 플레이", F_GOTHIC_BTN, Color.FromArgb(252, 236, 178), 654);
      drawCenteredText(g, "[ R ]  새 판 시작     ·     [ ESC ]  메인 메뉴 & 왕립 무기고로 이동", F_GOTHIC_SMALL, Color.FromArgb(196, 188, 174), 716);
    },

    DrawGameOverOverlay: function (g) {
      g.fillStyle = "rgba(14,7,10,0.88)";
      g.fillRect(0, 0, VW, VH);
      this.DrawFloatingEmbers(g);
      drawGothicVignette(g, 215);

      drawMetallicSerifText(g, "전  사  (YOU HAVE FALLEN)", F_GOTHIC_TITLE, Color.FromArgb(244, 128, 134), Color.FromArgb(152, 28, 38), VW * 0.5, 58);
      drawGothicDivider(g, VW * 0.5, 118, 410, Color.FromArgb(188, 144, 78), Color.FromArgb(178, 32, 44));
      drawCenteredText(g, "생존 시간  " + FormatTime(this.elapsedTime) + "   ·   LV." + this.level + "   ·   토벌 " + this.kills + "체   ·   최대 " + this.maxCombo + " COMBO", F_GOTHIC_SUB, Color.FromArgb(232, 222, 206), 142);
      drawCenteredText(g, "이번 판 획득 수정: +" + this.runDiamonds + "개   (총 보유: " + SaveSystem.Diamonds + "개 · 자동 저장됨)", F_BODY_BOLD, Color.FromArgb(158, 224, 252), 184);

      this.DrawDpsReportPanel(g, VW * 0.5 - 370, 236, 740, 360);

      drawGothicPlaque(g, VW * 0.5 - 280, 636, 560, 56, true, Color.FromArgb(218, 176, 88));
      drawCenteredText(g, "[ R / ENTER / SPACE ]   즉시 재출정", F_GOTHIC_BTN, Color.FromArgb(252, 234, 176), 654);
      drawCenteredText(g, "[ ESC ]   메인 메뉴 & 왕립 무기고 상점으로 이동", F_GOTHIC_SMALL, Color.FromArgb(196, 188, 174), 716);
    }
  });

  // Auto-start when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { Game.Start(); });
  } else {
    Game.Start();
  }
})();
