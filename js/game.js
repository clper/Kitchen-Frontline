var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const recipeById = id => cfg.RECIPES.find(r => r.id === id);

  TD.game = {
    rng: Math.random, // 游戏逻辑内随机统一入口（测试可注入）

    create() {
      return {
        gold: cfg.START_GOLD, leaks: 0, phase: 'PREP', prepLeft: cfg.PREP_TIME,
        waveIndex: -1, wavesCleared: 0, time: 0, nextId: 1,
        towers: [], enemies: [], projectiles: [], gooZones: [],
        reactions: [], timers: {}, discovered: {},
        spawnQueue: [], events: [],
        unlocked: this.rollOpening(),
        upgrades: { killGold: 0, priceMult: 1, reactionIntervalMult: 1, reactionPowerMult: 1,
                    ctrlDurationMult: 1, leakBonus: 0, towerStats: [] },
        draftOptions: null, slowWave: null,
        seenTypes: {},
        waypoints: TD.enemies.buildWaypoints(),
      };
    },
    emit(s, ev) { s.events.push(ev); },

    // 敌人入场统一入口：每种敌人每局首次登场发 seen 事件（图鉴消费）
    addEnemy(s, e) {
      s.enemies.push(e);
      if (!s.seenTypes[e.type]) {
        s.seenTypes[e.type] = true;
        this.emit(s, { type: 'seen', enemy: e.type });
      }
    },

    // 起手：输出 1 + 燃料/基底 1 + 任意 1，互不重复
    rollOpening() {
      const keys = Object.keys(cfg.TOWERS);
      const of = cls => keys.filter(k => cfg.TOWERS[k].cls === cls);
      const pick = arr => arr[Math.floor(this.rng() * arr.length) % arr.length];
      const hand = [pick(of('output')), pick(of('fuel').concat(of('base')))];
      let third, guard = 0;
      do { third = pick(keys); } while (hand.includes(third) && guard++ < 50);
      hand.push(third);
      return hand;
    },
    costOf(s, type) { return Math.floor(cfg.TOWERS[type].cost * s.upgrades.priceMult); },

    buyTower(s, type, col, row) {
      const d = cfg.TOWERS[type];
      if (!d || s.phase === 'WON' || s.phase === 'LOST') return false;
      if (!s.unlocked.includes(type)) return false;
      const cost = this.costOf(s, type);
      if (s.gold < cost || !TD.grid.canPlace(s.towers, col, row)) return false;
      s.gold -= cost;
      const t = TD.towers.make(type, col, row, s.nextId++);
      s.towers.push(t);
      this.recomputeReactions(s);
      this.emit(s, { type: 'place', tower: t });
      return true;
    },

    sellTower(s, id) {
      if (s.phase === 'WON' || s.phase === 'LOST') return false;
      const i = s.towers.findIndex(t => t.id === id);
      if (i < 0) return false;
      const t = s.towers[i];
      const refund = Math.floor(cfg.TOWERS[t.type].cost * cfg.SELL_RATE);
      s.gold += refund;
      s.towers.splice(i, 1);
      this.recomputeReactions(s);
      const c = TD.grid.center(t.col, t.row);
      this.emit(s, { type: 'sell', x: c.x, y: c.y, refund });
      return true;
    },

    // 传说卡：免费摆一套随机双塔配方（无处可摆则折现 80 金币）
    placeFreeRecipe(s) {
      const doubles = cfg.RECIPES.filter(r => r.combo.length === 2);
      const r = doubles[Math.floor(this.rng() * doubles.length) % doubles.length];
      for (let row = 0; row < cfg.ROWS; row++) {
        for (let col = 0; col < cfg.COLS - 1; col++) {
          if (!TD.grid.canPlace(s.towers, col, row) || !TD.grid.canPlace(s.towers, col + 1, row)) continue;
          const a = TD.towers.make(r.combo[0], col, row, s.nextId++);
          const b = TD.towers.make(r.combo[1], col + 1, row, s.nextId++);
          s.towers.push(a, b);
          for (const ty of r.combo) if (!s.unlocked.includes(ty)) s.unlocked.push(ty);
          this.recomputeReactions(s);
          this.emit(s, { type: 'place', tower: a });
          this.emit(s, { type: 'place', tower: b });
          return true;
        }
      }
      s.gold += 80;
      return false;
    },

    recomputeReactions(s) {
      s.reactions = TD.towers.detectReactions(s.towers);
      this.computeEff(s);
      // 勾芡区（zone 类配方）
      s.gooZones = [];
      for (const inst of s.reactions) {
        const r = recipeById(inst.recipeId);
        if (r.type !== 'zone') continue;
        const t = s.towers.find(t => t.id === inst.anchorId);
        const c = TD.grid.center(t.col, t.row);
        s.gooZones.push({ x: c.x, y: c.y, radius: r.params.radius * cfg.TILE, slowMult: r.params.slowMult });
      }
      // 配方发现事件（每配方一次）
      for (const inst of s.reactions) {
        if (s.discovered[inst.recipeId]) continue;
        s.discovered[inst.recipeId] = true;
        const r = recipeById(inst.recipeId);
        this.emit(s, { type: 'discover', recipe: r.id, name: r.name, emoji: r.emoji,
                       hidden: !!r.hidden, legend: !!r.legend });
      }
    },

    // 有效属性：基础定义克隆 → 修饰配方（Task 3 扩展）→ 光环/蛋糕
    computeEff(s) {
      for (const t of s.towers) {
        const d = cfg.TOWERS[t.type];
        t.eff = {
          attack: d.attack ? JSON.parse(JSON.stringify(d.attack)) : null,
          decoy: d.decoy ? { ...d.decoy } : null,
          knock: d.knock ? { ...d.knock } : null,
          income: d.income ? { ...d.income } : null,
          heal: d.heal ? { ...d.heal } : null,
          rateMult: 1, dmgMult: 1,
        };
      }
      this.applyModifiers(s);   // Task 3 实现，本任务为空壳
      // 升级词条：towerStat（在修饰配方与盐光环之后；盐作用于 dmgMult，与此处 attack 数值互不依赖，顺序无碍）
      for (const t of s.towers) {
        if (!t.eff.attack) continue;
        const d = cfg.TOWERS[t.type];
        for (const st of s.upgrades.towerStats) {
          const hit = st.match.type ? st.match.type === t.type : st.match.cls === d.cls;
          if (!hit) continue;
          if (st.mult) t.eff.attack[st.stat] *= st.mult;
          if (st.add) t.eff.attack[st.stat] += st.add;
        }
      }
      // 控制时长词条：诱饵持有
      for (const t of s.towers)
        if (t.eff.decoy) t.eff.decoy.hold *= s.upgrades.ctrlDurationMult;
      // 蛋糕类 buff（成员除外，多蛋糕取最大值）
      for (const inst of s.reactions) {
        const r = recipeById(inst.recipeId);
        if (r.type !== 'cakeBuff') continue;
        const members = inst.ids.map(id => s.towers.find(t => t.id === id));
        for (const t of s.towers) {
          if (inst.ids.includes(t.id)) continue;
          const c = TD.grid.center(t.col, t.row);
          const near = members.some(m => {
            const mc = TD.grid.center(m.col, m.row);
            return Math.hypot(mc.x - c.x, mc.y - c.y) <= r.params.buffRadius * cfg.TILE;
          });
          if (near) t.eff.rateMult = Math.max(t.eff.rateMult, r.params.rateMult);
        }
      }
    },
    applyModifiers(s) {
      const recipeOf = id => cfg.RECIPES.find(r => r.id === id);
      for (const inst of s.reactions) {
        const r = recipeOf(inst.recipeId);
        if (r.type !== 'modifier') continue;
        for (const mod of r.params.mods) {
          for (const id of inst.ids) {
            const t = s.towers.find(t => t.id === id);
            if (!t || t.type !== mod.target) continue;
            if (mod.set) for (const [k, v] of Object.entries(mod.set)) this.applyModKey(t.eff, k, v, 'set');
            if (mod.add) for (const [k, v] of Object.entries(mod.add)) this.applyModKey(t.eff, k, v, 'add');
            if (mod.onHit) t.eff.attack.onHitExtra = Object.assign(t.eff.attack.onHitExtra || {}, mod.onHit);
          }
        }
      }
      // 盐光环：范围内其他塔伤害倍率
      for (const t of s.towers) {
        const d = cfg.TOWERS[t.type];
        if (!d.aura || !d.aura.dmgBoost) continue;
        const c = TD.grid.center(t.col, t.row);
        for (const o of s.towers) {
          if (o.id === t.id) continue;
          const oc = TD.grid.center(o.col, o.row);
          if (Math.hypot(oc.x - c.x, oc.y - c.y) <= d.aura.range * cfg.TILE)
            o.eff.dmgMult *= d.aura.dmgBoost;
        }
      }
    },
    // 修饰键 → eff 落位路由表（新增修饰键时在此登记）
    applyModKey(eff, key, v, op) {
      switch (key) {
        case 'splash': eff.attack.splash = op === 'add' ? (eff.attack.splash || 0) + v : v; break;
        case 'splashMult': eff.attack.splashMult = v; break;
        case 'bounce': eff.attack.bounce = op === 'add' ? (eff.attack.bounce || 0) + v : v; break;
        case 'hitSlow': eff.attack.hitSlow = v; break;
        case 'holdMult': eff.decoy.holdMult = v; break;
        case 'holdCorrode': eff.decoy.holdCorrode = v; break;
        case 'incomeMult': eff.income.incomeMult = v; break;
        case 'goldDoubleMult': eff.goldDoubleMult = v; break;
        case 'healEvery': eff.heal.every = v; break;
        case 'knockDamage': eff.knock.damage = v; break;
      }
    },

    skipPrep(s) { if (s.phase === 'PREP') this.startWave(s); },
    pickCard(s, i) {
      if (s.phase !== 'DRAFT' || !s.draftOptions || !s.draftOptions[i]) return false;
      const c = s.draftOptions[i];
      TD.cards.apply(s, c);
      s.draftOptions = null;
      s.phase = 'PREP'; s.prepLeft = cfg.PREP_TIME;
      this.emit(s, { type: 'pick', card: c });
      this.emit(s, { type: 'prep', next: s.waveIndex + 2 });
      return true;
    },
    skipDraft(s) {
      if (s.phase !== 'DRAFT') return false;
      s.gold += cfg.DRAFT.skipGold;
      s.draftOptions = null;
      s.phase = 'PREP'; s.prepLeft = cfg.PREP_TIME;
      this.emit(s, { type: 'pick', skipped: true, gold: cfg.DRAFT.skipGold });
      this.emit(s, { type: 'prep', next: s.waveIndex + 2 });
      return true;
    },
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

    // 周期计时器：到点返回 true 并重置；startFull=true 表示首个周期也要等满
    tick(s, key, interval, dt, startFull) {
      if (s.timers[key] === undefined) s.timers[key] = startFull ? interval : 0;
      s.timers[key] -= dt;
      if (s.timers[key] > 0) return false;
      s.timers[key] = interval;
      return true;
    },

    // 伤害统一入口（Task 4 加入护甲/破防）；opts.pierce 无视护甲
    dealDamage(s, e, dmg, opts) {
      if (e.dead || e.leaked) return false;
      const d = cfg.ENEMIES[e.type];
      let x = dmg;
      if (d.armor && !(opts && opts.pierce)) x *= d.armor;
      if (e.abT > 0) x *= e.abMult;
      const died = TD.enemies.hit(e, x);
      if (died) this.onKill(s, e);
      return died;
    },
    // 命中附加效果：list = [{kind:'armorBreak'|'corrode'|'slow', ...}]
    applyOnHit(s, e, list) {
      for (const fx of list) {
        if (fx.kind === 'armorBreak') { e.abT = fx.time; e.abMult = fx.mult; }
        else if (fx.kind === 'corrode') { e.corrodeT = fx.time; e.corrodeDps = fx.dps; }
        else if (fx.kind === 'slow') { e.hitSlowT = fx.time; e.hitSlowMult = fx.mult; }
      }
    },
    // 把 eff.attack 的 onHit 配置规范化为 applyOnHit 的列表
    onHitList(atk) {
      const list = [];
      const src = Object.assign({}, atk.onHit || {}, atk.onHitExtra || {});
      if (src.armorBreak) list.push({ kind: 'armorBreak', mult: src.armorBreak.mult, time: src.armorBreak.time });
      if (src.corrode) list.push({ kind: 'corrode', dps: src.corrode.dps, time: src.corrode.time });
      if (atk.hitSlow) list.push({ kind: 'slow', mult: atk.hitSlow.mult, time: atk.hitSlow.time });
      return list;
    },

    onKill(s, e) {
      let gold = e.gold;
      for (const t of s.towers) {
        const d = cfg.TOWERS[t.type];
        if (!d.aura || !d.aura.goldDouble) continue;
        const c = TD.grid.center(t.col, t.row);
        if (Math.hypot(e.x - c.x, e.y - c.y) > d.aura.range * cfg.TILE) continue;
        const chance = Math.min(0.9, d.aura.goldDouble * (t.eff && t.eff.goldDoubleMult || 1));
        if (this.rng() < chance) { gold *= 2; break; }
      }
      s.gold += gold + s.upgrades.killGold;
      const d = cfg.ENEMIES[e.type];
      if (d.split) {
        for (let i = 0; i < d.split.count; i++) {
          const child = TD.enemies.make(d.split.type, s.nextId++);
          child.x = e.x; child.y = e.y; child.wp = e.wp; child.traveled = e.traveled;
          this.addEnemy(s, child);
        }
        this.emit(s, { type: 'split', x: e.x, y: e.y, count: d.split.count });
      }
      this.emit(s, { type: 'kill', x: e.x, y: e.y, gold, enemyType: e.type });
    },

    update(s, dt) {
      if (s.phase === 'WON' || s.phase === 'LOST') return s.events;
      if (s.phase === 'DRAFT') return s.events;   // 抽卡中：整局冻结（time 也不推进）
      s.time += dt;
      if (s.phase === 'PREP') {
        s.prepLeft -= dt;
        if (s.prepLeft <= 0) this.startWave(s);
        return s.events;
      }
      while (s.spawnQueue.length && s.spawnQueue[0].at <= s.time) {
        const q = s.spawnQueue.shift();
        const e = TD.enemies.make(q.type, s.nextId++);
        e.x = s.waypoints[0].x; e.y = s.waypoints[0].y;
        this.addEnemy(s, e);
      }
      this.updateStatuses(s, dt);
      this.updateEnemies(s, dt);
      if (s.phase === 'LOST') return s.events;
      this.updateTowers(s, dt);
      this.updateKnocks(s, dt);
      this.updateReactions(s, dt);
      this.updateProjectiles(s, dt);
      s.enemies = s.enemies.filter(e => !e.dead && !e.leaked);
      this.checkWaveEnd(s);
      return s.events;
    },

    // 每帧重算减速；持续时间类状态在此衰减（Task 4/5 扩展）
    updateStatuses(s, dt) {
      for (const e of s.enemies) {
        e.slow = 1;
        if (s.slowWave && s.slowWave.wave === s.waveIndex) e.slow = Math.min(e.slow, s.slowWave.mult);
        for (const z of s.gooZones)
          if (Math.hypot(e.x - z.x, e.y - z.y) <= z.radius) e.slow = Math.min(e.slow, z.slowMult);
        for (const t of s.towers) {
          const d = cfg.TOWERS[t.type];
          if (!d.aura || !d.aura.slowMult) continue;
          const c = TD.grid.center(t.col, t.row);
          if (Math.hypot(e.x - c.x, e.y - c.y) <= d.aura.range * cfg.TILE)
            e.slow = Math.min(e.slow, d.aura.slowMult);
        }
        if (e.hitSlowT > 0) { e.hitSlowT -= dt; e.slow = Math.min(e.slow, e.hitSlowMult); }
        if (e.abT > 0) e.abT -= dt;
        // 诱饵（糖）：每敌人每塔一次
        if (!TD.enemies.isImmune(e, 'decoy') && e.holdT <= 0) {
          for (const t of s.towers) {
            if (!t.eff || !t.eff.decoy || e.eaten[t.id]) continue;
            const c = TD.grid.center(t.col, t.row);
            if (Math.hypot(e.x - c.x, e.y - c.y) > t.eff.decoy.range * cfg.TILE) continue;
            e.eaten[t.id] = true;
            e.holdT = t.eff.decoy.hold * (t.eff.decoy.holdMult || 1);
            if (t.eff.decoy.holdCorrode)
              this.applyOnHit(s, e, [{ kind: 'corrode', dps: t.eff.decoy.holdCorrode.dps, time: t.eff.decoy.holdCorrode.time }]);
            this.emit(s, { type: 'decoy', x: e.x, y: e.y });
            break;
          }
        }
        e.flash = Math.max(0, e.flash - dt);
      }
    },

    updateEnemies(s, dt) {
      for (const e of s.enemies) {
        if (e.dead || e.leaked) continue;
        const def = cfg.ENEMIES[e.type];
        if (def.summon) {
          while (e.summonIdx < def.summon.thresholds.length &&
                 e.hp / e.maxHp <= def.summon.thresholds[e.summonIdx]) {
            for (let i = 0; i < def.summon.count; i++) {
              const m = TD.enemies.make(def.summon.type, s.nextId++);
              m.x = e.x; m.y = e.y; m.wp = e.wp; m.traveled = e.traveled;
              this.addEnemy(s, m);
            }
            e.summonIdx++;
            this.emit(s, { type: 'summon', x: e.x, y: e.y, count: def.summon.count });
          }
        }
        if (e.burnTime > 0) {
          e.burnTime -= dt;
          if (this.dealDamage(s, e, e.burnDps * dt, { pierce: true })) continue;
        }
        if (e.corrodeT > 0) {
          e.corrodeT -= dt;
          if (this.dealDamage(s, e, e.corrodeDps * dt, { pierce: true })) continue;
        }
        if (e.frozenT > 0 || e.holdT > 0) {   // 冻结/诱饵持有：不移动
          e.frozenT = Math.max(0, e.frozenT - dt);
          e.holdT = Math.max(0, e.holdT - dt);
          continue;
        }
        TD.enemies.advance(e, dt, s.waypoints);
        if (e.leaked) {
          s.leaks++;
          this.emit(s, { type: 'leak', leaks: s.leaks });
          if (s.leaks >= cfg.LEAK_LIMIT + s.upgrades.leakBonus) { s.phase = 'LOST'; this.emit(s, { type: 'lost' }); return; }
        }
      }
    },

    updateTowers(s, dt) {
      for (const t of s.towers) {
        const atk = t.eff && t.eff.attack;
        if (!atk || !atk.rate || !atk.damage) continue;
        t.cooldown -= dt;
        if (t.cooldown > 0) continue;
        const c = TD.grid.center(t.col, t.row);
        const target = TD.towers.acquireTarget(t, s.enemies, atk.range * cfg.TILE, c.x, c.y);
        if (!target) continue;
        t.cooldown = 1 / (atk.rate * t.eff.rateMult);
        s.projectiles.push(this.makeProjectile(s, t, c, target));
        this.emit(s, { type: 'shot', x: c.x, y: c.y, kind: t.type });
      }
    },
    // Task 4 扩展 splash/bounce/onHit 的填充
    makeProjectile(s, t, c, target) {
      const atk = t.eff.attack;
      return { x: c.x, y: c.y, targetId: target.id, speed: 420, kind: t.type,
               damage: atk.damage * t.eff.dmgMult,
               splashPx: (atk.splash || 0) * (atk.splashMult || 1) * cfg.TILE,
               bounce: atk.bounce || 0, bounceDecay: atk.bounceDecay || 0.7,
               onHit: this.onHitList(atk), hitIds: [] };
    },

    updateKnocks(s, dt) {
      for (const t of s.towers) {
        if (!t.eff || !t.eff.knock) continue;
        if (!this.tick(s, 'knock:' + t.id, t.eff.knock.interval, dt, false)) continue;
        const c = TD.grid.center(t.col, t.row);
        let any = false;
        for (const e of s.enemies) {
          if (e.dead || e.leaked || TD.enemies.isImmune(e, 'knock')) continue;
          if (Math.hypot(e.x - c.x, e.y - c.y) > t.eff.knock.range * cfg.TILE) continue;
          TD.enemies.moveBack(e, t.eff.knock.dist, s.waypoints);
          if (t.eff.knock.damage) this.dealDamage(s, e, t.eff.knock.damage, {});
          any = true;
        }
        if (any) this.emit(s, { type: 'knock', x: c.x, y: c.y });
      }
    },

    updateReactions(s, dt) {
      const IM = s.upgrades.reactionIntervalMult, P = s.upgrades.reactionPowerMult, CD = s.upgrades.ctrlDurationMult;
      for (const inst of s.reactions) {
        const r = recipeById(inst.recipeId), p = r.params;
        const key = r.id + ':' + inst.anchorId;
        const anchor = s.towers.find(t => t.id === inst.anchorId);
        if (!anchor) continue;
        const c = TD.grid.center(anchor.col, anchor.row);
        switch (r.type) {
          case 'flame': {
            s.timers[key] = (s.timers[key] || 0) - dt * anchor.eff.rateMult;
            if (s.timers[key] > 0) break;
            const target = TD.towers.acquireTarget(anchor, s.enemies, p.range * cfg.TILE, c.x, c.y);
            if (!target) break;
            s.timers[key] = p.interval * IM;
            for (const e of s.enemies) {
              if (e.dead || e.leaked) continue;
              if (Math.hypot(e.x - target.x, e.y - target.y) <= p.radius * cfg.TILE) {
                e.burnTime = p.burnTime; e.burnDps = p.burnDps * P;
                this.dealDamage(s, e, p.burst * P, {});
              }
            }
            this.emit(s, { type: 'flame', x: c.x, y: c.y, tx: target.x, ty: target.y });
            break;
          }
          case 'cakeBuff': {
            if (this.tick(s, key, p.goldInterval * IM, dt, true)) {
              const amount = Math.round(p.goldAmount * P);
              s.gold += amount;
              this.emit(s, { type: 'cakeGold', x: c.x, y: c.y, amount });
            }
            break;
          }
          case 'volley': {   // 爆米花：对射程内 traveled 前 count 名各来一发小溅射
            if (!this.tick(s, key, p.interval * IM, dt, false)) break;
            const targets = s.enemies
              .filter(e => !e.dead && !e.leaked &&
                Math.hypot(e.x - c.x, e.y - c.y) <= p.range * cfg.TILE)
              .sort((a, b) => b.traveled - a.traveled)
              .slice(0, p.count);
            if (!targets.length) { s.timers[key] = 0; break; }   // 无目标不空转周期
            for (const e of targets) {
              for (const v of s.enemies) {
                if (v.dead || v.leaked) continue;
                if (Math.hypot(v.x - e.x, v.y - e.y) <= p.radius * cfg.TILE)
                  this.dealDamage(s, v, p.damage * P, {});
              }
            }
            this.emit(s, { type: 'volley', x: c.x, y: c.y,
                           targets: targets.map(e => ({ x: e.x, y: e.y })) });
            break;
          }
          case 'freeze': {   // 冰糖葫芦：冻结范围内所有敌人
            if (!this.tick(s, key, p.interval * IM, dt, false)) break;
            const victims = s.enemies.filter(e => !e.dead && !e.leaked &&
              Math.hypot(e.x - c.x, e.y - c.y) <= p.range * cfg.TILE);
            if (!victims.length) { s.timers[key] = 0; break; }
            for (const e of victims) e.frozenT = Math.max(e.frozenT, p.duration * CD);
            this.emit(s, { type: 'freeze', x: c.x, y: c.y, radius: p.range * cfg.TILE });
            break;
          }
          case 'pizza': {    // 披萨：全路径，traveled 前 count 名各吃一片
            if (!this.tick(s, key, p.interval * IM, dt, false)) break;
            const targets = s.enemies
              .filter(e => !e.dead && !e.leaked)
              .sort((a, b) => b.traveled - a.traveled)
              .slice(0, p.count);
            if (!targets.length) { s.timers[key] = 0; break; }
            for (const e of targets) {
              for (const v of s.enemies) {
                if (v.dead || v.leaked) continue;
                if (Math.hypot(v.x - e.x, v.y - e.y) <= p.radius * cfg.TILE)
                  this.dealDamage(s, v, p.damage * P, {});
              }
            }
            this.emit(s, { type: 'pizza', targets: targets.map(e => ({ x: e.x, y: e.y })) });
            break;
          }
          case 'hotpot': {   // 鸳鸯火锅：全场冰/火交替
            if (!this.tick(s, key, p.interval * IM, dt, false)) break;
            if (!s.enemies.some(e => !e.dead && !e.leaked)) { s.timers[key] = 0; break; }
            const modeKey = 'mode:' + key;
            const mode = s.timers[modeKey] ? 'fire' : 'ice';
            s.timers[modeKey] = s.timers[modeKey] ? 0 : 1;
            for (const e of s.enemies) {
              if (e.dead || e.leaked) continue;
              if (mode === 'ice') e.frozenT = Math.max(e.frozenT, p.freezeDuration * CD);
              else { e.burnTime = p.burnTime; e.burnDps = Math.max(e.burnDps, p.burnDps * P); }
            }
            this.emit(s, { type: 'hotpot', mode });
            break;
          }
        }
      }
    },

    updateProjectiles(s, dt) {
      for (const p of s.projectiles) {
        const target = s.enemies.find(e => e.id === p.targetId);
        if (!target || target.dead || target.leaked) { p.done = true; continue; }
        const dx = target.x - p.x, dy = target.y - p.y, len = Math.hypot(dx, dy);
        const step = p.speed * dt;
        if (len <= step + target.radius) {
          p.done = true;
          this.impact(s, p, target);
        } else { p.x += dx / len * step; p.y += dy / len * step; }
      }
      s.projectiles = s.projectiles.filter(p => !p.done);
    },
    // Task 4 扩展溅射/弹跳/onHit
    impact(s, p, target) {
      this.emit(s, { type: 'hit', x: target.x, y: target.y, kind: p.kind });
      const victims = p.splashPx > 0
        ? s.enemies.filter(e => !e.dead && !e.leaked &&
            Math.hypot(e.x - target.x, e.y - target.y) <= p.splashPx &&
            !p.hitIds.includes(e.id))
        : [target];
      for (const e of victims) {
        this.applyOnHit(s, e, p.onHit);
        this.dealDamage(s, e, p.damage, {});
      }
      if (p.bounce > 0) {
        const hitIds = [...p.hitIds, target.id];
        let next = null, best = Infinity;
        for (const e of s.enemies) {
          if (e.dead || e.leaked || hitIds.includes(e.id)) continue;
          const dist = Math.hypot(e.x - target.x, e.y - target.y);
          if (dist <= 1.5 * cfg.TILE && dist < best) { best = dist; next = e; }
        }
        if (next) s.projectiles.push({
          x: target.x, y: target.y, targetId: next.id, speed: 420, kind: p.kind,
          damage: p.damage * p.bounceDecay, splashPx: p.splashPx,
          bounce: p.bounce - 1, bounceDecay: p.bounceDecay, onHit: p.onHit, hitIds,
        });
      }
    },

    checkWaveEnd(s) {
      if (s.phase !== 'COMBAT' || s.spawnQueue.length || s.enemies.length) return;
      s.wavesCleared++;
      this.onWaveCleared(s);   // Task 5 实现产金/回血
      if (s.waveIndex >= cfg.WAVES.length - 1) { s.phase = 'WON'; this.emit(s, { type: 'won' }); }
      else {
        s.phase = 'DRAFT';
        s.draftOptions = TD.cards.rollOptions(s);
        this.emit(s, { type: 'draft', options: s.draftOptions });
      }
    },
    onWaveCleared(s) {
      for (const t of s.towers) {
        if (t.eff && t.eff.income) {
          const amt = t.eff.income.perWave * (t.eff.income.incomeMult || 1);
          s.gold += amt;
          const c = TD.grid.center(t.col, t.row);
          this.emit(s, { type: 'income', x: c.x, y: c.y, amount: amt });
        }
      }
      // 回血：多个牛奶不叠加，取最短周期与最大量各一次
      const milks = s.towers.filter(t => t.eff && t.eff.heal);
      if (milks.length) {
        const every = Math.min(...milks.map(t => t.eff.heal.every));
        const amount = Math.max(...milks.map(t => t.eff.heal.amount));
        if (s.wavesCleared % every === 0 && s.leaks > 0) {
          s.leaks = Math.max(0, s.leaks - amount);
          this.emit(s, { type: 'heal', amount });
        }
      }
    },
  };
})();
