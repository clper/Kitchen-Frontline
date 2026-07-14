var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  TD.game = {
    create() {
      return {
        gold: cfg.START_GOLD, leaks: 0, phase: 'PREP', prepLeft: cfg.PREP_TIME,
        waveIndex: -1, time: 0, nextId: 1,
        towers: [], enemies: [], projectiles: [], gooZones: [],
        reactions: { stirfries: [], goos: [], cakes: [] },
        stirfryTimers: {}, cakeGoldTimers: {},
        discovered: { stirfry: false, goo: false, cake: false },
        spawnQueue: [], events: [],
        waypoints: TD.enemies.buildWaypoints(),
      };
    },
    emit(s, ev) { s.events.push(ev); },

    buyTower(s, type, col, row) {
      const d = cfg.TOWERS[type];
      if (!d || s.phase === 'WON' || s.phase === 'LOST') return false;
      if (s.gold < d.cost || !TD.grid.canPlace(s.towers, col, row)) return false;
      s.gold -= d.cost;
      const t = TD.towers.make(type, col, row, s.nextId++);
      s.towers.push(t);
      this.recomputeReactions(s);
      this.emit(s, { type: 'place', tower: t });
      return true;
    },

    recomputeReactions(s) {
      s.reactions = TD.towers.detectReactions(s.towers);
      // 勾芡区（以面粉塔为圆心）
      s.gooZones = s.reactions.goos.map(g => {
        const t = s.towers.find(t => t.id === g.flourId);
        const c = TD.grid.center(t.col, t.row);
        return { x: c.x, y: c.y, radius: cfg.REACTIONS.goo.radius * cfg.TILE };
      });
      // 蛋糕攻速 buff（成员除外）
      for (const t of s.towers) t.rateMult = 1;
      for (const cake of s.reactions.cakes) {
        const members = cake.ids.map(id => s.towers.find(t => t.id === id));
        for (const t of s.towers) {
          if (cake.ids.includes(t.id)) continue;
          const c = TD.grid.center(t.col, t.row);
          const near = members.some(m => {
            const mc = TD.grid.center(m.col, m.row);
            return Math.hypot(mc.x - c.x, mc.y - c.y) <= cfg.REACTIONS.cake.buffRadius * cfg.TILE;
          });
          if (near) t.rateMult = cfg.REACTIONS.cake.rateMult;
        }
      }
      // 首次发现配方 → 事件（每种只发一次）
      const listName = { stirfry: 'stirfries', goo: 'goos', cake: 'cakes' };
      for (const key of ['stirfry', 'goo', 'cake']) {
        if (!s.discovered[key] && s.reactions[listName[key]].length > 0) {
          s.discovered[key] = true;
          this.emit(s, { type: 'discover', recipe: key });
        }
      }
    },

    skipPrep(s) { if (s.phase === 'PREP') this.startWave(s); },

    startWave(s) {
      s.waveIndex++;
      s.phase = 'COMBAT';
      s.spawnQueue = [];
      for (const en of cfg.WAVES[s.waveIndex].entries)
        for (let i = 0; i < en.count; i++)
          s.spawnQueue.push({ type: en.type, at: s.time + en.delay + i * en.interval });
      s.spawnQueue.sort((a, b) => a.at - b.at);
      this.emit(s, { type: 'wavestart', n: s.waveIndex + 1, total: cfg.WAVES.length });
    },

    onKill(s, e) {
      s.gold += e.gold;
      this.emit(s, { type: 'kill', x: e.x, y: e.y, gold: e.gold, enemyType: e.type });
    },

    update(s, dt) {
      s.events = [];
      if (s.phase === 'WON' || s.phase === 'LOST') return s.events;
      s.time += dt;

      if (s.phase === 'PREP') {
        s.prepLeft -= dt;
        if (s.prepLeft <= 0) this.startWave(s);
        return s.events;
      }

      // 出怪
      while (s.spawnQueue.length && s.spawnQueue[0].at <= s.time) {
        const q = s.spawnQueue.shift();
        const e = TD.enemies.make(q.type, s.nextId++);
        e.x = s.waypoints[0].x; e.y = s.waypoints[0].y;
        s.enemies.push(e);
      }

      // 减速场重算（勾芡区 + 冰塔光环）
      for (const e of s.enemies) {
        e.slow = 1;
        for (const z of s.gooZones)
          if (Math.hypot(e.x - z.x, e.y - z.y) <= z.radius)
            e.slow = Math.min(e.slow, cfg.REACTIONS.goo.slowMult);
        for (const t of s.towers) {
          if (t.type !== 'ice') continue;
          const d = cfg.TOWERS.ice, c = TD.grid.center(t.col, t.row);
          if (Math.hypot(e.x - c.x, e.y - c.y) <= d.range * cfg.TILE)
            e.slow = Math.min(e.slow, d.slowMult);
        }
      }

      // 敌人：灼烧 → 移动 → 漏怪
      for (const e of s.enemies) {
        if (e.dead || e.leaked) continue;
        if (e.burnTime > 0) {
          e.burnTime -= dt;
          if (TD.enemies.hit(e, e.burnDps * dt)) { this.onKill(s, e); continue; }
        }
        TD.enemies.advance(e, dt, s.waypoints);
        e.flash = Math.max(0, e.flash - dt);
        if (e.leaked) {
          s.leaks++;
          this.emit(s, { type: 'leak', leaks: s.leaks });
          if (s.leaks >= cfg.LEAK_LIMIT) {
            s.phase = 'LOST';
            this.emit(s, { type: 'lost' });
            return s.events;
          }
        }
      }

      // 普通塔攻击（辣椒/蛋 发射子弹）
      for (const t of s.towers) {
        const d = cfg.TOWERS[t.type];
        if (!d.fireRate || !d.damage) continue;
        t.cooldown -= dt;
        if (t.cooldown > 0) continue;
        const c = TD.grid.center(t.col, t.row);
        const target = TD.towers.acquireTarget(t, s.enemies, d.range * cfg.TILE, c.x, c.y);
        if (!target) continue;
        t.cooldown = 1 / (d.fireRate * t.rateMult);
        s.projectiles.push({ x: c.x, y: c.y, targetId: target.id, speed: 420, damage: d.damage, kind: t.type });
        this.emit(s, { type: 'shot', x: c.x, y: c.y, kind: t.type });
      }

      // 爆炒：火源油塔定期喷火（范围伤害 + 灼烧）
      const R = cfg.REACTIONS.stirfry;
      for (const sf of s.reactions.stirfries) {
        const oil = s.towers.find(t => t.id === sf.oilId);
        if (!oil) continue;
        s.stirfryTimers[oil.id] = (s.stirfryTimers[oil.id] || 0) - dt * oil.rateMult;
        if (s.stirfryTimers[oil.id] > 0) continue;
        const c = TD.grid.center(oil.col, oil.row);
        const target = TD.towers.acquireTarget(oil, s.enemies, R.range * cfg.TILE, c.x, c.y);
        if (!target) continue;
        s.stirfryTimers[oil.id] = R.interval;
        for (const e of s.enemies) {
          if (e.dead || e.leaked) continue;
          if (Math.hypot(e.x - target.x, e.y - target.y) <= R.radius * cfg.TILE) {
            e.burnTime = R.burnTime; e.burnDps = R.burnDps;
            if (TD.enemies.hit(e, R.burst)) this.onKill(s, e);
          }
        }
        this.emit(s, { type: 'flame', x: c.x, y: c.y, tx: target.x, ty: target.y });
      }

      // 蛋糕产金
      const CK = cfg.REACTIONS.cake;
      for (const cake of s.reactions.cakes) {
        const key = cake.ids.join('-');
        s.cakeGoldTimers[key] = (s.cakeGoldTimers[key] === undefined ? CK.goldInterval : s.cakeGoldTimers[key]) - dt;
        if (s.cakeGoldTimers[key] <= 0) {
          s.cakeGoldTimers[key] = CK.goldInterval;
          s.gold += CK.goldAmount;
          const t0 = s.towers.find(t => t.id === cake.ids[0]);
          const c = TD.grid.center(t0.col, t0.row);
          this.emit(s, { type: 'cakeGold', x: c.x, y: c.y, amount: CK.goldAmount });
        }
      }

      // 子弹追踪
      for (const p of s.projectiles) {
        const target = s.enemies.find(e => e.id === p.targetId);
        if (!target || target.dead || target.leaked) { p.done = true; continue; }
        const dx = target.x - p.x, dy = target.y - p.y, len = Math.hypot(dx, dy);
        const step = p.speed * dt;
        if (len <= step + target.radius) {
          p.done = true;
          this.emit(s, { type: 'hit', x: target.x, y: target.y, kind: p.kind });
          if (TD.enemies.hit(target, p.damage)) this.onKill(s, target);
        } else { p.x += dx / len * step; p.y += dy / len * step; }
      }
      s.projectiles = s.projectiles.filter(p => !p.done);

      // 清场 & 波次推进
      s.enemies = s.enemies.filter(e => !e.dead && !e.leaked);
      if (!s.spawnQueue.length && !s.enemies.length) {
        if (s.waveIndex >= cfg.WAVES.length - 1) {
          s.phase = 'WON'; this.emit(s, { type: 'won' });
        } else {
          s.phase = 'PREP'; s.prepLeft = cfg.PREP_TIME;
          this.emit(s, { type: 'prep', next: s.waveIndex + 2 });
        }
      }
      return s.events;
    },
  };
})();
