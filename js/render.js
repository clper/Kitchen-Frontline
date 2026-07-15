var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  let canvas, ctx, bgCache;

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  TD.render = {
    init(cv) {
      canvas = cv; ctx = cv.getContext('2d');
      cv.width = cfg.COLS * cfg.TILE; cv.height = cfg.ROWS * cfg.TILE;
      bgCache = document.createElement('canvas');
      bgCache.width = cv.width; bgCache.height = cv.height;
      this.drawBackground(bgCache.getContext('2d'));
    },

    // 木纹台面 + 砧板路径，只画一次进缓存
    drawBackground(b) {
      const W = canvas.width, H = canvas.height, T = cfg.TILE;
      const g = b.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#c8955c'); g.addColorStop(1, '#b07f4a');
      b.fillStyle = g; b.fillRect(0, 0, W, H);
      for (let r = 0; r < cfg.ROWS; r++) {
        b.fillStyle = r % 2 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
        b.fillRect(0, r * T, W, T);
        b.fillStyle = 'rgba(80,50,20,0.25)';
        b.fillRect(0, r * T, W, 2);
      }
      for (let i = 0; i < 240; i++) { // 木纹噪点
        b.fillStyle = 'rgba(90,60,30,' + (0.03 + Math.random() * 0.06) + ')';
        b.beginPath();
        b.ellipse(Math.random() * W, Math.random() * H, 8 + Math.random() * 30, 1.5, 0, 0, Math.PI * 2);
        b.fill();
      }
      // 路径：圆头粗线连接路径格中心，双层描出砧板质感
      const pts = cfg.PATH.map(([c, r]) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T }));
      b.lineCap = 'round'; b.lineJoin = 'round';
      const stroke = (w, color) => {
        b.strokeStyle = color; b.lineWidth = w;
        b.beginPath();
        b.moveTo(pts[0].x - T, pts[0].y);
        pts.forEach(p => b.lineTo(p.x, p.y));
        b.lineTo(pts[pts.length - 1].x + T, pts[pts.length - 1].y);
        b.stroke();
      };
      stroke(T * 0.92, '#8a5a2b');
      stroke(T * 0.84, '#e8c28e');
      // 行进方向箭头
      b.fillStyle = 'rgba(140,95,45,0.45)';
      for (let i = 4; i < pts.length - 1; i += 5) {
        const a = pts[i], nb = pts[i + 1];
        const ang = Math.atan2(nb.y - a.y, nb.x - a.x);
        b.save(); b.translate(a.x, a.y); b.rotate(ang);
        b.beginPath(); b.moveTo(8, 0); b.lineTo(-4, -7); b.lineTo(-4, 7); b.closePath(); b.fill();
        b.restore();
      }
    },

    draw(s, time) {
      const T = cfg.TILE;
      const off = TD.fx.shakeOffset();
      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.translate(off.x, off.y);
      ctx.drawImage(bgCache, 0, 0);

      // 勾芡黏糊区（呼吸感）
      for (const z of s.gooZones) {
        ctx.save();
        ctx.globalAlpha = 0.5 + Math.sin(time * 3) * 0.08;
        ctx.fillStyle = '#f5ebd7';
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = '#d9c49a'; ctx.lineWidth = 4; ctx.stroke();
        ctx.restore();
      }

      // 悬停摆放高亮 + 射程预览
      const ui = TD.uiState;
      if (ui && ui.hoverCell && ui.selectedType) {
        const { col, row } = ui.hoverCell;
        const ok = TD.grid.canPlace(s.towers, col, row);
        ctx.fillStyle = ok ? 'rgba(80,220,120,0.35)' : 'rgba(230,60,60,0.4)';
        roundRect(ctx, col * T + 4, row * T + 4, T - 8, T - 8, 10);
        ctx.fill();
        const d = cfg.TOWERS[ui.selectedType];
        const rng = d.attack ? d.attack.range : (d.aura ? d.aura.range : 0);
        if (ok && rng) {
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc((col + 0.5) * T, (row + 0.5) * T, rng * T, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 选中已摆的塔：金色描边 + 射程圈
      if (ui && ui.selectedTowerId) {
        const st = s.towers.find(t => t.id === ui.selectedTowerId);
        if (st) {
          const c = TD.grid.center(st.col, st.row);
          const d = cfg.TOWERS[st.type];
          const rng = d.attack ? d.attack.range : (d.aura ? d.aura.range : (d.knock ? d.knock.range : (d.decoy ? d.decoy.range : 0)));
          ctx.save();
          ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(c.x, c.y, T * 0.46, 0, Math.PI * 2); ctx.stroke();
          if (rng) {
            ctx.strokeStyle = 'rgba(255,209,102,0.6)';
            ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(c.x, c.y, rng * T, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.restore();
        }
      }

      // 配方成员光环（cakeBuff 类金色呼吸）
      for (const inst of s.reactions) {
        const r = cfg.RECIPES.find(rc => rc.id === inst.recipeId);
        if (r.type !== 'cakeBuff') continue;
        for (const id of inst.ids) {
          const t = s.towers.find(t => t.id === id);
          if (!t) continue;
          const c = TD.grid.center(t.col, t.row);
          ctx.save();
          ctx.globalAlpha = 0.25 + Math.sin(time * 4) * 0.1;
          ctx.fillStyle = '#ffd166';
          ctx.beginPath(); ctx.arc(c.x, c.y, T * 0.55, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }

      // 食材塔（卡牌底座 + emoji + 落地弹跳缩放）
      for (const t of s.towers) {
        const d = cfg.TOWERS[t.type];
        const c = TD.grid.center(t.col, t.row);
        const scale = t.spawnScale === undefined ? 1 : t.spawnScale;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(scale, scale);
        ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
        ctx.fillStyle = '#fffdf7';
        ctx.beginPath(); ctx.arc(0, 0, T * 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 3; ctx.strokeStyle = d.color; ctx.stroke();
        ctx.font = Math.floor(T * 0.5) + 'px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(d.emoji, 0, 2);
        ctx.restore();
        // 配方徽章：锚点塔右上角画配方 emoji
        const badges = s.reactions.filter(inst => inst.anchorId === t.id);
        badges.slice(0, 2).forEach((inst, bi) => {
          const r = cfg.RECIPES.find(rc => rc.id === inst.recipeId);
          ctx.font = '16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(r.emoji, c.x + T * 0.28, c.y - T * 0.28 + bi * 16);
        });
      }

      // 敌人（身体圆 + emoji 脸 + 摆动 + 受击闪白 + 血条）
      for (const e of s.enemies) {
        const d = cfg.ENEMIES[e.type];
        const wob = Math.sin(time * 10 + e.wobble) * 2.5;
        ctx.save();
        ctx.translate(e.x, e.y + wob);
        ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
        const BODY = { basic: '#f0a86e', fast: '#7fd8f0', tank: '#9aa5b1', burger: '#e5a13d',
                       bun: '#f5deb3', midboss: '#b76ef0', boss: '#e74c3c' };
        ctx.fillStyle = BODY[e.type] || '#f0a86e';
        ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.fill();
        ctx.shadowColor = 'transparent';
        if (e.flash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.beginPath(); ctx.arc(0, 0, e.radius, 0, Math.PI * 2); ctx.fill();
        }
        ctx.font = Math.floor(e.radius * 1.3) + 'px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(d.emoji, 0, 1);
        if (e.hp < e.maxHp) {
          ctx.fillStyle = 'rgba(0,0,0,0.4)';
          ctx.fillRect(-e.radius, -e.radius - 10, e.radius * 2, 5);
          ctx.fillStyle = '#5be36b';
          ctx.fillRect(-e.radius, -e.radius - 10, e.radius * 2 * (e.hp / e.maxHp), 5);
        }
        let mi = 0;
        const mark = (t) => { ctx.font = '13px sans-serif'; ctx.fillText(t, e.radius * 0.7, -e.radius * 0.7 + mi++ * 13); };
        if (e.burnTime > 0) mark('🔥');
        if (e.corrodeT > 0) mark('🍋');
        if (e.abT > 0) mark('💢');
        if (e.frozenT > 0) {
          ctx.globalAlpha = 0.55;
          ctx.fillStyle = '#aee6ff';
          ctx.beginPath(); ctx.arc(0, 0, e.radius + 3, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
          ctx.font = '14px sans-serif'; ctx.fillText('❄️', 0, -e.radius - 6);
        }
        ctx.restore();
      }

      // 子弹（发光小球）
      for (const p of s.projectiles) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.kind === 'chili' ? '#ff5232' : '#ffe27a';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.kind === 'chili' ? 6 : 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      TD.fx.draw(ctx);
      ctx.restore();
    },
  };
})();
