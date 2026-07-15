# 里程碑 2 Plan A：内容扩容与战斗引擎 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把游戏从 5 食材/3 配方/5 波扩到 20 食材/16 配方/6+1 敌人/10 波，配方检测与战斗引擎全面数据驱动化（所有塔直接可用；抽卡在 Plan B、音效在 Plan C）。

**Architecture:** 三层重构：① 配方从 `REACTIONS` 对象改为 `RECIPES` 数据数组，检测器通用化（返回配方实例列表）；② 每座塔在摆放时计算"有效属性" `t.eff`（基础定义 + 修饰类配方 + 光环/蛋糕 buff），战斗代码只读 `t.eff`；③ 伤害统一走 `dealDamage` 管线（护甲/破防/穿甲）。全部逻辑层改动 Node 可测。

**Tech Stack:** 原生 Canvas + 纯 JS 零构建（沿用现有工程）；测试 `node tests/run.js`。

**设计文档:** `docs/superpowers/specs/2026-07-15-roguelike-milestone2-design.md`（第 1/2/4 节）

## Global Constraints

- 零构建，file:// 双击可玩；逻辑层（config/grid/enemies/towers/effects/game）禁 window/document/canvas。
- 每个 js 文件第一行 `var TD = globalThis.TD = globalThis.TD || {};`；脚本加载顺序不变。
- **配方是数据**：新增配方 = RECIPES 加一行 + （若是新 type）runtime 加一个 case；modifier 类配方零代码。
- 事件消费时序沿用 C1 修复后的约定：**`update()` 不清空 `s.events`**，由 main.js 消费后清空。所有间帧（UI 触发）事件靠此机制存活。
- 网格 12×8、TILE 64、路径不变、START_GOLD 160、LEAK_LIMIT 10、PREP_TIME 8 不变；WAVES 扩到 **10 波**。
- 中文文案 UTF-8；本地 commit 每任务一次；**不 push**（由协调者最后统一处理）。
- 游戏逻辑内随机必须走 `TD.game.rng()`（默认 Math.random，测试可注入）；渲染特效随机不受限。

## 模块接口总览（跨任务契约）

```
TD.config.RECIPES: [{ id, name, emoji, combo:[type…], type:'flame'|'zone'|'volley'|'freeze'|'pizza'|'hotpot'|'cakeBuff'|'modifier', hidden?, legend?, params:{…} }]
TD.config.TOWERS[type]: { name, emoji, cost, cls, color,
    attack?:{damage,range,rate,splash?,bounce?,bounceDecay?,onHit?:{armorBreak?,corrode?}},
    aura?:{range, slowMult?|dmgBoost?|goldDouble?}, decoy?:{range,hold},
    knock?:{range,interval,dist}, income?:{perWave}, heal?:{every,amount} }
TD.config.ENEMIES[type]: { name,emoji,hp,speed,gold,radius, armor?, split?:{type,count}, immune?:['decoy','knock'], summon?:{thresholds:[…],type,count} }

TD.towers.detectReactions(towers) -> [{ recipeId, ids:[towerId…], anchorId }]   // anchorId = combo[0] 那座塔
TD.enemies.isImmune(e, tag) -> bool；TD.enemies.moveBack(e, distPx, wps)
enemy 新增字段（make 时初始化）: holdT,frozenT,corrodeT,corrodeDps,abT,abMult,hitSlowT,hitSlowMult,eaten:{},summonIdx

TD.game.rng()（可注入）；TD.game.dealDamage(s,e,dmg,opts{pierce?}) -> died
t.eff = { attack(克隆+修饰), decoy, knock, income, heal, rateMult, dmgMult, goldDoubleMult? }
新事件: {type:'volley',x,y,targets}, {type:'freeze',x,y,radius}, {type:'pizza',targets},
  {type:'hotpot',mode:'ice'|'fire'}, {type:'knock',x,y}, {type:'decoy',x,y}, {type:'split',x,y,count},
  {type:'summon',x,y,count}, {type:'income',x,y,amount}, {type:'heal',amount}
discover 事件扩展: {type:'discover', recipe, name, emoji, hidden, legend}
```

---

### Task 1: 引擎通用化重构（配方=数据、eff 骨架、旧内容等价迁移）

本任务结束时玩法与现在完全一致（3 配方、5 塔），但引擎已数据驱动。

**Files:**
- Modify: `js/config.js`（塔改 attack/aura 形态 + RECIPES 数组替换 REACTIONS）
- Modify: `js/towers.js`（重写 detectReactions）
- Modify: `js/game.js`（引擎化重写）
- Modify: `js/enemies.js`（新状态字段 + isImmune + moveBack）
- Modify: `js/render.js`（配方徽章/光环通用化、射程预览取 attack.range）
- Modify: `js/main.js`（discover 事件通用消费）
- Test: 更新 `tests/test-config.js`、`tests/test-towers.js`、`tests/test-game.js`；新增用例

**Interfaces:**
- Consumes: 现有全部模块
- Produces: 接口总览中的 RECIPES/detectReactions/t.eff/dealDamage/tick/moveBack/isImmune —— 后续所有任务的地基

- [ ] **Step 1: 更新测试（先红）**

`tests/test-config.js` 中删除断言 `'5 种塔、3 种反应、5 波都已定义'`，替换为：

```js
  test('RECIPES 为数组且旧三配方齐全', () => {
    assert(Array.isArray(cfg.RECIPES));
    const ids = cfg.RECIPES.map(r => r.id);
    for (const id of ['stirfry', 'goo', 'cake']) assert(ids.includes(id), id + ' 缺失');
    for (const r of cfg.RECIPES) {
      assert(r.name && r.emoji && Array.isArray(r.combo) && r.type, r.id + ' 字段不全');
      for (const ty of r.combo) assert(cfg.TOWERS[ty], r.id + ' 引用了不存在的塔 ' + ty);
    }
  });
  test('塔定义使用 attack 子对象', () => {
    assert(cfg.TOWERS.chili.attack && cfg.TOWERS.chili.attack.damage > 0);
    assert(cfg.TOWERS.ice.aura && cfg.TOWERS.ice.aura.slowMult < 1);
    assert(!cfg.TOWERS.oil.attack, '油不应有攻击');
  });
```

`tests/test-towers.js` 整文件替换为：

```js
(function () {
  const mk = (type, c, r, id) => TD.towers.make(type, c, r, id);
  const find = (list, id) => list.filter(i => i.recipeId === id);
  test('油+辣椒相邻 → 爆炒实例（锚点=油）', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 2, 2)]);
    assertEq(find(r, 'stirfry').length, 1);
    assertEq(find(r, 'stirfry')[0].anchorId, 1);
  });
  test('油+辣椒斜角 → 无实例', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 3, 2)]);
    assertEq(r, []);
  });
  test('一个油挨两个辣椒也只算一个爆炒', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 2, 2), mk('chili', 1, 2, 3)]);
    assertEq(find(r, 'stirfry').length, 1);
  });
  test('面粉+冰相邻 → 勾芡（锚点=面粉）', () => {
    const r = TD.towers.detectReactions([mk('flour', 5, 6, 1), mk('ice', 5, 7, 2)]);
    assertEq(find(r, 'goo')[0].anchorId, 1);
  });
  test('蛋糕：一字排开成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3)]);
    assertEq(find(r, 'cake').length, 1);
    assertEq(find(r, 'cake')[0].ids.slice().sort((a, b) => a - b), [1, 2, 3]);
  });
  test('蛋糕：L 形也成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 1, 7, 2), mk('chili', 2, 7, 3)]);
    assertEq(find(r, 'cake').length, 1);
  });
  test('蛋糕：三塔互不相邻不成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 3, 6, 2), mk('chili', 5, 6, 3)]);
    assertEq(find(r, 'cake'), []);
  });
  test('两套蛋糕材料 → 两个不相交实例', () => {
    const r = TD.towers.detectReactions([
      mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3),
      mk('egg', 1, 0, 4), mk('flour', 2, 0, 5), mk('chili', 3, 0, 6),
    ]);
    assertEq(find(r, 'cake').length, 2);
  });
  test('蛋糕与爆炒可以共存', () => {
    const r = TD.towers.detectReactions([
      mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3), mk('oil', 3, 7, 4),
    ]);
    assertEq(find(r, 'cake').length, 1);
    assertEq(find(r, 'stirfry')[0].anchorId, 4);
  });
  test('优先攻击走得最远的敌人，射程外忽略', () => {
    const e1 = { id: 1, x: 10, y: 0, traveled: 100, dead: false, leaked: false };
    const e2 = { id: 2, x: 20, y: 0, traveled: 300, dead: false, leaked: false };
    const e3 = { id: 3, x: 999, y: 0, traveled: 900, dead: false, leaked: false };
    assertEq(TD.towers.acquireTarget(null, [e1, e2, e3], 500, 0, 0).id, 2);
  });
})();
```

`tests/test-game.js` 中"勾芡区让敌人减速"用例：gooZones 手工构造行改为
`s.gooZones = [{ x: 100, y: 100, radius: 50, slowMult: 0.4 }];`，断言改为 `assertEq(e.slow, 0.4);`（该用例其余部分不动）。

新增 `tests/test-enemies.js` 末尾（`})();` 之前）：

```js
  test('moveBack 沿路径后退且不越过起点', () => {
    const wps = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    const e = TD.enemies.make('basic', 1);
    e.x = 100; e.y = 30; e.wp = 1; e.traveled = 130;
    TD.enemies.moveBack(e, 50, wps);      // 后退 50：30 回拐角 + 20 沿横段
    assertEq([Math.round(e.x), Math.round(e.y), e.wp], [80, 0, 0]);
    assertEq(e.traveled, 80);
    TD.enemies.moveBack(e, 999, wps);     // 超量后退钳制在起点
    assertEq([e.x, e.y, e.wp], [0, 0, 0]);
  });
  test('isImmune 读取敌人定义', () => {
    const e = TD.enemies.make('basic', 1);
    assert(!TD.enemies.isImmune(e, 'decoy'));
  });
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/run.js`
Expected: 多个失败（RECIPES 未定义、detectReactions 返回旧形状、moveBack 未定义）

- [ ] **Step 3: 改 config.js**

删除 `REACTIONS: {...}` 整块与 `TOWERS: {...}` 整块，替换为（其余字段不动）：

```js
  TOWERS: {
    chili: { name: '辣椒', emoji: '🌶️', cost: 50, cls: 'output', color: '#e74c3c',
             attack: { damage: 8, range: 1.6, rate: 1.0 } },
    oil:   { name: '油', emoji: '🛢️', cost: 40, cls: 'fuel', color: '#f39c12' },
    ice:   { name: '冰', emoji: '🧊', cost: 60, cls: 'control', color: '#5dade2',
             aura: { range: 1.6, slowMult: 0.6 } },
    egg:   { name: '蛋', emoji: '🥚', cost: 30, cls: 'output', color: '#f7dc6f',
             attack: { damage: 4, range: 1.6, rate: 0.8 } },
    flour: { name: '面粉', emoji: '🌾', cost: 30, cls: 'base', color: '#d5b895' },
  },
  RECIPES: [
    { id: 'stirfry', name: '爆炒', emoji: '🔥', combo: ['oil', 'chili'], type: 'flame',
      params: { interval: 2.2, range: 2.4, radius: 1.15, burst: 12, burnDps: 6, burnTime: 2 } },
    { id: 'goo', name: '勾芡', emoji: '🥣', combo: ['flour', 'ice'], type: 'zone',
      params: { radius: 1.5, slowMult: 0.4 } },
    { id: 'cake', name: '蛋糕', emoji: '🎂', combo: ['egg', 'flour', 'chili'], type: 'cakeBuff', hidden: true,
      params: { buffRadius: 2.2, rateMult: 1.35, goldInterval: 5, goldAmount: 5 } },
  ],
```

- [ ] **Step 4: 重写 js/towers.js（整文件替换）**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  TD.towers = {
    make(type, col, row, id) {
      return { id, type, col, row, cooldown: 0, eff: null };
    },
    adjacent(a, b) { return Math.abs(a.col - b.col) + Math.abs(a.row - b.row) === 1; },

    // 数据驱动检测：遍历 RECIPES，返回实例数组 [{recipeId, ids, anchorId}]
    detectReactions(towers) {
      const out = [];
      for (const r of TD.config.RECIPES) {
        if (r.combo.length === 2) {
          const [a, b] = r.combo;
          for (const t of towers) {
            if (t.type !== a) continue;
            const mate = towers.find(o => o.type === b && this.adjacent(t, o));
            if (mate) out.push({ recipeId: r.id, ids: [t.id, mate.id], anchorId: t.id });
          }
        } else {
          // 三塔：诱导子图连通（3 节点 ≥2 边），贪心取不相交组合
          const used = new Set();
          const cands = ty => towers.filter(t => t.type === ty && !used.has(t.id));
          let found = true;
          while (found) {
            found = false;
            outer:
            for (const t1 of cands(r.combo[0]))
              for (const t2 of cands(r.combo[1]))
                for (const t3 of cands(r.combo[2])) {
                  if (this.trioConnected([t1, t2, t3])) {
                    [t1, t2, t3].forEach(t => used.add(t.id));
                    out.push({ recipeId: r.id, ids: [t1.id, t2.id, t3.id], anchorId: t1.id });
                    found = true;
                    break outer;
                  }
                }
          }
        }
      }
      return out;
    },
    trioConnected(trio) {
      let edges = 0;
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
          if (this.adjacent(trio[i], trio[j])) edges++;
      return edges >= 2;
    },
    acquireTarget(tower, enemies, rangePx, cx, cy) {
      let best = null;
      for (const e of enemies) {
        if (e.dead || e.leaked) continue;
        if (Math.hypot(e.x - cx, e.y - cy) > rangePx) continue;
        if (!best || e.traveled > best.traveled) best = e;
      }
      return best;
    },
  };
})();
```

- [ ] **Step 5: 扩展 js/enemies.js**

`make()` 返回对象中，`wobble` 字段之前插入：

```js
        holdT: 0, frozenT: 0, corrodeT: 0, corrodeDps: 0,
        abT: 0, abMult: 1, hitSlowT: 0, hitSlowMult: 1,
        eaten: {}, summonIdx: 0,
```

`hit(e, dmg)` 方法之后追加两个方法（同层级）：

```js
    isImmune(e, tag) {
      const d = cfg.ENEMIES[e.type];
      return !!(d.immune && d.immune.includes(tag));
    },
    // 沿路径后退 dist 像素，钳制在起点；e.wp 恒为“当前段起点”下标
    moveBack(e, dist, wps) {
      while (dist > 0) {
        const back = wps[e.wp];
        const dx = back.x - e.x, dy = back.y - e.y;
        const len = Math.hypot(dx, dy);
        if (len === 0) {
          if (e.wp === 0) return;
          e.wp--;
          continue;
        }
        if (len >= dist) {
          e.x += dx / len * dist; e.y += dy / len * dist;
          e.traveled = Math.max(0, e.traveled - dist);
          return;
        }
        e.x = back.x; e.y = back.y;
        e.traveled = Math.max(0, e.traveled - len);
        dist -= len;
        if (e.wp === 0) return;
        e.wp--;
      }
    },
```

- [ ] **Step 6: 重写 js/game.js（整文件替换）**

```js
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
    applyModifiers(s) {},   // Task 3 实现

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
      const died = TD.enemies.hit(e, dmg);
      if (died) this.onKill(s, e);
      return died;
    },

    onKill(s, e) {
      s.gold += e.gold;
      this.emit(s, { type: 'kill', x: e.x, y: e.y, gold: e.gold, enemyType: e.type });
    },

    update(s, dt) {
      if (s.phase === 'WON' || s.phase === 'LOST') return s.events;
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
        s.enemies.push(e);
      }
      this.updateStatuses(s, dt);
      this.updateEnemies(s, dt);
      if (s.phase === 'LOST') return s.events;
      this.updateTowers(s, dt);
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
        for (const z of s.gooZones)
          if (Math.hypot(e.x - z.x, e.y - z.y) <= z.radius) e.slow = Math.min(e.slow, z.slowMult);
        for (const t of s.towers) {
          const d = cfg.TOWERS[t.type];
          if (!d.aura || !d.aura.slowMult) continue;
          const c = TD.grid.center(t.col, t.row);
          if (Math.hypot(e.x - c.x, e.y - c.y) <= d.aura.range * cfg.TILE)
            e.slow = Math.min(e.slow, d.aura.slowMult);
        }
        e.flash = Math.max(0, e.flash - dt);
      }
    },

    updateEnemies(s, dt) {
      for (const e of s.enemies) {
        if (e.dead || e.leaked) continue;
        if (e.burnTime > 0) {
          e.burnTime -= dt;
          if (this.dealDamage(s, e, e.burnDps * dt, { pierce: true })) continue;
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
          if (s.leaks >= cfg.LEAK_LIMIT) { s.phase = 'LOST'; this.emit(s, { type: 'lost' }); return; }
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
               splashPx: 0, bounce: 0, bounceDecay: 1, onHit: [], hitIds: [] };
    },

    updateReactions(s, dt) {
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
            s.timers[key] = p.interval;
            for (const e of s.enemies) {
              if (e.dead || e.leaked) continue;
              if (Math.hypot(e.x - target.x, e.y - target.y) <= p.radius * cfg.TILE) {
                e.burnTime = p.burnTime; e.burnDps = p.burnDps;
                this.dealDamage(s, e, p.burst, {});
              }
            }
            this.emit(s, { type: 'flame', x: c.x, y: c.y, tx: target.x, ty: target.y });
            break;
          }
          case 'cakeBuff': {
            if (this.tick(s, key, p.goldInterval, dt, true)) {
              s.gold += p.goldAmount;
              this.emit(s, { type: 'cakeGold', x: c.x, y: c.y, amount: p.goldAmount });
            }
            break;
          }
          // volley/freeze/pizza/hotpot 由 Task 6 加入；zone/modifier 无逐帧行为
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
      this.dealDamage(s, target, p.damage, {});
    },

    checkWaveEnd(s) {
      if (s.phase !== 'COMBAT' || s.spawnQueue.length || s.enemies.length) return;
      s.wavesCleared++;
      this.onWaveCleared(s);   // Task 5 实现产金/回血
      if (s.waveIndex >= cfg.WAVES.length - 1) { s.phase = 'WON'; this.emit(s, { type: 'won' }); }
      else { s.phase = 'PREP'; s.prepLeft = cfg.PREP_TIME; this.emit(s, { type: 'prep', next: s.waveIndex + 2 }); }
    },
    onWaveCleared(s) {},   // Task 5 实现
  };
})();
```

- [ ] **Step 7: 适配 js/render.js**

三处修改：

① 射程预览（`if (ok && d.range)` 一带）改为：

```js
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
```

② 删除"蛋糕光环"块（`for (const cake of s.reactions.cakes)`）替换为：

```js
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
```

③ 删除"火源油塔角标"块（`if (s.reactions.stirfries.some(...))`）替换为（放在塔绘制循环内同位置）：

```js
        // 配方徽章：锚点塔右上角画配方 emoji
        const badges = s.reactions.filter(inst => inst.anchorId === t.id);
        badges.slice(0, 2).forEach((inst, bi) => {
          const r = cfg.RECIPES.find(rc => rc.id === inst.recipeId);
          ctx.font = '16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(r.emoji, c.x + T * 0.28, c.y - T * 0.28 + bi * 16);
        });
```

- [ ] **Step 8: 适配 js/main.js**

删除 `RECIPE_INFO` 常量；`case 'discover'` 整块替换为：

```js
        case 'discover': {
          const text = ev.hidden
            ? `${ev.emoji} 隐藏配方达成：${ev.name}！`
            : `${ev.emoji} 发现新配方：${ev.name}！`;
          TD.ui.toast(text, ev.hidden ? 'gold' : '');
          if (ev.hidden) {
            const n = ev.legend ? 6 : 3;
            for (let i = 0; i < n; i++) TD.fx.burst(canvas.width / 2, canvas.height / 3, 'confetti', 40);
            TD.fx.addShake(ev.legend ? 7 : 4, 0.3);
          }
          break;
        }
```

- [ ] **Step 9: 运行测试确认通过**

Run: `node tests/run.js`
Expected: 0 失败（用例总数比重构前 +4 左右）

- [ ] **Step 10: Node 冒烟（临时脚本，跑完删除）**

按序 require config/grid/enemies/towers/effects/game，执行：create → 买 oil(0,0)+chili(1,0)（断言 discover 事件 recipe==='stirfry' 且带 name/emoji 字段）→ skipPrep → 循环 update(1/60) 3000 帧断言无异常且金币变化 → 打印 phase。随后浏览器行为不变性由协调者/用户在 Task 9 后统一确认。

- [ ] **Step 11: 提交**

```powershell
git add -A; git commit -m "refactor: 配方检测与战斗引擎数据驱动化（RECIPES/eff/dealDamage），玩法等价"
```

---

### Task 2: config 全量扩容（20 塔 / 16 配方 / 7 敌人 / 10 波）

**Files:**
- Modify: `js/config.js`
- Test: `tests/test-config.js`（追加完整性用例）

**Interfaces:**
- Consumes: Task 1 的 RECIPES/TOWERS 形态
- Produces: 后续任务全部依赖本任务的数据键名（塔 type 键、recipe id、敌人 type 键——必须与本步代码一致）

- [ ] **Step 1: 追加完整性测试（先红）**

`tests/test-config.js` 的 `})();` 之前追加：

```js
  test('20 种食材塔且字段齐全', () => {
    assertEq(Object.keys(cfg.TOWERS).length, 20);
    for (const [k, d] of Object.entries(cfg.TOWERS))
      assert(d.name && d.emoji && d.cost > 0 && d.cls && d.color, k + ' 字段不全');
  });
  test('16 个配方：id 唯一、4 隐藏、1 传说、combo 引用合法', () => {
    assertEq(cfg.RECIPES.length, 16);
    assertEq(new Set(cfg.RECIPES.map(r => r.id)).size, 16);
    assertEq(cfg.RECIPES.filter(r => r.hidden).length, 4);
    assertEq(cfg.RECIPES.filter(r => r.legend).length, 1);
  });
  test('每种食材至少参与 1 个配方', () => {
    const used = new Set(cfg.RECIPES.flatMap(r => r.combo));
    for (const k of Object.keys(cfg.TOWERS)) assert(used.has(k), k + ' 没有任何配方');
  });
  test('7 种敌人；波表 10 波且引用合法；小面包不直接出现在波表', () => {
    assertEq(Object.keys(cfg.ENEMIES).length, 7);
    assertEq(cfg.WAVES.length, 10);
    for (const w of cfg.WAVES) for (const e of w.entries) {
      assert(cfg.ENEMIES[e.type], e.type + ' 未定义');
      assert(e.type !== 'bun', '小面包只能由汉堡分裂产生');
    }
    assertEq(cfg.ENEMIES.burger.split.type, 'bun');
    assert(cfg.ENEMIES.boss.immune.includes('decoy') && cfg.ENEMIES.boss.immune.includes('knock'));
  });
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/run.js` → 新增 4 个失败

- [ ] **Step 3: 替换 config.js 的 TOWERS/RECIPES/ENEMIES/WAVES 四块**

```js
  TOWERS: {
    // —— 输出（红）——
    chili:   { name: '辣椒', emoji: '🌶️', cost: 50, cls: 'output', color: '#e74c3c',
               attack: { damage: 8, range: 1.6, rate: 1.0 } },
    egg:     { name: '蛋', emoji: '🥚', cost: 30, cls: 'output', color: '#f7dc6f',
               attack: { damage: 4, range: 1.6, rate: 0.8 } },
    corn:    { name: '玉米', emoji: '🌽', cost: 35, cls: 'output', color: '#f1c40f',
               attack: { damage: 3, range: 1.6, rate: 1.2 } },
    peanut:  { name: '花生', emoji: '🥜', cost: 70, cls: 'output', color: '#c8813a',
               attack: { damage: 40, range: 3.2, rate: 0.25 } },
    shrimp:  { name: '虾', emoji: '🍤', cost: 55, cls: 'output', color: '#ff8a5c',
               attack: { damage: 6, range: 1.8, rate: 0.9, bounce: 1, bounceDecay: 0.7 } },
    beef:    { name: '牛肉', emoji: '🥩', cost: 65, cls: 'output', color: '#b03a2e',
               attack: { damage: 30, range: 1.0, rate: 0.6 } },
    tomato:  { name: '番茄', emoji: '🍅', cost: 55, cls: 'output', color: '#e94f37',
               attack: { damage: 5, range: 1.6, rate: 0.8, splash: 0.8 } },
    garlic:  { name: '蒜', emoji: '🧄', cost: 45, cls: 'output', color: '#e8e3d3',
               attack: { damage: 3, range: 1.6, rate: 0.8, onHit: { armorBreak: { mult: 1.25, time: 3 } } } },
    lemon:   { name: '柠檬', emoji: '🍋', cost: 45, cls: 'output', color: '#f4d03f',
               attack: { damage: 2, range: 1.6, rate: 0.8, onHit: { corrode: { dps: 4, time: 3 } } } },
    // —— 燃料/基底/组合件（橙/米）——
    oil:     { name: '油', emoji: '🛢️', cost: 40, cls: 'fuel', color: '#f39c12' },
    flour:   { name: '面粉', emoji: '🌾', cost: 30, cls: 'base', color: '#d5b895' },
    honey:   { name: '蜂蜜', emoji: '🍯', cost: 45, cls: 'base', color: '#e6a817' },
    cheese:  { name: '奶酪', emoji: '🧀', cost: 40, cls: 'base', color: '#f5cb5c' },
    // —— 控制（蓝）——
    ice:     { name: '冰', emoji: '🧊', cost: 60, cls: 'control', color: '#5dade2',
               aura: { range: 1.6, slowMult: 0.6 } },
    sugar:   { name: '糖', emoji: '🍬', cost: 40, cls: 'control', color: '#f78fb3',
               decoy: { range: 0.7, hold: 1.0 } },
    onion:   { name: '洋葱', emoji: '🧅', cost: 55, cls: 'control', color: '#c39bd3',
               knock: { range: 1.4, interval: 3.0, dist: 64 } },
    // —— 经济（绿）——
    rice:    { name: '米', emoji: '🍚', cost: 50, cls: 'economy', color: '#a9dfbf',
               income: { perWave: 12 } },
    mushroom:{ name: '蘑菇', emoji: '🍄', cost: 45, cls: 'economy', color: '#d98880',
               aura: { range: 1.8, goldDouble: 0.3 } },
    // —— 光环（紫）——
    salt:    { name: '盐', emoji: '🧂', cost: 50, cls: 'aura', color: '#d7bde2',
               aura: { range: 1.4, dmgBoost: 1.15 } },
    milk:    { name: '牛奶', emoji: '🥛', cost: 55, cls: 'aura', color: '#fbfcfc',
               heal: { every: 2, amount: 1 } },
  },

  RECIPES: [
    // —— 双塔（12，明示）——
    { id: 'stirfry', name: '爆炒', emoji: '🔥', combo: ['oil', 'chili'], type: 'flame',
      params: { interval: 2.2, range: 2.4, radius: 1.15, burst: 12, burnDps: 6, burnTime: 2 } },
    { id: 'goo', name: '勾芡', emoji: '🥣', combo: ['flour', 'ice'], type: 'zone',
      params: { radius: 1.5, slowMult: 0.4 } },
    { id: 'popcorn', name: '爆米花', emoji: '🍿', combo: ['corn', 'oil'], type: 'volley',
      params: { interval: 1.6, range: 2.2, count: 6, damage: 4, radius: 0.5 } },
    { id: 'friedPeanut', name: '油炸花生', emoji: '💥', combo: ['peanut', 'oil'], type: 'modifier',
      params: { mods: [{ target: 'peanut', set: { splash: 0.9 } }] } },
    { id: 'icedHaw', name: '冰糖葫芦', emoji: '🍡', combo: ['sugar', 'ice'], type: 'freeze',
      params: { interval: 5, range: 1.8, duration: 1.5 } },
    { id: 'garlicChili', name: '蒜蓉辣酱', emoji: '🫙', combo: ['garlic', 'chili'], type: 'modifier',
      params: { mods: [{ target: 'garlic', set: { splash: 0.7 } }, { target: 'chili', set: { splash: 0.7 } }] } },
    { id: 'garlicShrimp', name: '蒜蓉虾', emoji: '🦐', combo: ['garlic', 'shrimp'], type: 'modifier',
      params: { mods: [{ target: 'shrimp', add: { bounce: 2 }, onHit: { armorBreak: { mult: 1.25, time: 3 } } }] } },
    { id: 'lemonCandy', name: '柠檬糖', emoji: '🍭', combo: ['lemon', 'sugar'], type: 'modifier',
      params: { mods: [{ target: 'sugar', set: { holdMult: 2, holdCorrode: { dps: 4, time: 2 } } }] } },
    { id: 'mushroomRice', name: '蘑菇焖饭', emoji: '🍲', combo: ['rice', 'mushroom'], type: 'modifier',
      params: { mods: [{ target: 'rice', set: { incomeMult: 2 } }, { target: 'mushroom', set: { goldDoubleMult: 2 } }] } },
    { id: 'honeyMilk', name: '蜂蜜牛奶', emoji: '🥤', combo: ['honey', 'milk'], type: 'modifier',
      params: { mods: [{ target: 'milk', set: { healEvery: 1 } }] } },
    { id: 'onionSteak', name: '洋葱牛排', emoji: '🍖', combo: ['onion', 'beef'], type: 'modifier',
      params: { mods: [{ target: 'onion', set: { knockDamage: 30 } }] } },
    { id: 'tomatoSoup', name: '茄汁浓汤', emoji: '🍅', combo: ['salt', 'tomato'], type: 'modifier',
      params: { mods: [{ target: 'tomato', set: { splashMult: 1.5, hitSlow: { mult: 0.6, time: 1 } } }] } },
    // —— 三塔隐藏（4）——
    { id: 'cake', name: '蛋糕', emoji: '🎂', combo: ['egg', 'flour', 'chili'], type: 'cakeBuff', hidden: true,
      params: { buffRadius: 2.2, rateMult: 1.35, goldInterval: 5, goldAmount: 5 } },
    { id: 'honeyCake', name: '蜂蜜蛋糕', emoji: '🍰', combo: ['honey', 'egg', 'flour'], type: 'cakeBuff', hidden: true,
      params: { buffRadius: 2.6, rateMult: 1.6, goldInterval: 4, goldAmount: 8 } },
    { id: 'pizza', name: '披萨', emoji: '🍕', combo: ['cheese', 'flour', 'tomato'], type: 'pizza', hidden: true,
      params: { interval: 6, count: 4, damage: 25, radius: 0.9 } },
    { id: 'hotpot', name: '鸳鸯火锅', emoji: '🍲', combo: ['beef', 'chili', 'ice'], type: 'hotpot', hidden: true, legend: true,
      params: { interval: 8, freezeDuration: 1.2, burnDps: 10, burnTime: 3 } },
  ],

  ENEMIES: {
    basic:   { name: '饿货', emoji: '😋', hp: 30, speed: 60, gold: 8, radius: 16 },
    fast:    { name: '急吼吼', emoji: '😜', hp: 20, speed: 105, gold: 10, radius: 13 },
    tank:    { name: '铁胃饿货', emoji: '🛡️', hp: 90, speed: 45, gold: 14, radius: 18, armor: 0.5 },
    burger:  { name: '汉堡怪', emoji: '🍔', hp: 50, speed: 55, gold: 12, radius: 18, split: { type: 'bun', count: 2 } },
    bun:     { name: '小面包', emoji: '🍞', hp: 12, speed: 110, gold: 3, radius: 10 },
    midboss: { name: '大胃王', emoji: '🤤', hp: 500, speed: 38, gold: 60, radius: 24 },
    boss:    { name: '暴食之王', emoji: '🫅', hp: 1600, speed: 30, gold: 200, radius: 28,
               immune: ['decoy', 'knock'], summon: { thresholds: [0.75, 0.5, 0.25], type: 'basic', count: 5 } },
  },

  WAVES: [
    { entries: [{ type: 'basic', count: 8,  interval: 1.2, delay: 0 }] },
    { entries: [{ type: 'basic', count: 12, interval: 1.0, delay: 0 }] },
    { entries: [{ type: 'basic', count: 8,  interval: 1.0, delay: 0 },
                { type: 'fast',  count: 6,  interval: 0.8, delay: 4 }] },
    { entries: [{ type: 'basic', count: 8,  interval: 1.0, delay: 0 },
                { type: 'tank',  count: 4,  interval: 2.0, delay: 3 }] },
    { entries: [{ type: 'basic', count: 10, interval: 0.9, delay: 0 },
                { type: 'fast',  count: 4,  interval: 0.8, delay: 5 },
                { type: 'midboss', count: 1, interval: 1, delay: 8 }] },
    { entries: [{ type: 'burger', count: 6, interval: 1.6, delay: 0 },
                { type: 'fast',  count: 6,  interval: 0.8, delay: 5 }] },
    { entries: [{ type: 'tank',  count: 6,  interval: 1.6, delay: 0 },
                { type: 'basic', count: 14, interval: 0.7, delay: 2 },
                { type: 'fast',  count: 6,  interval: 0.7, delay: 8 }] },
    { entries: [{ type: 'burger', count: 8, interval: 1.2, delay: 0 },
                { type: 'tank',  count: 5,  interval: 1.8, delay: 4 },
                { type: 'fast',  count: 10, interval: 0.6, delay: 8 }] },
    { entries: [{ type: 'basic', count: 20, interval: 0.5, delay: 0 },
                { type: 'fast',  count: 12, interval: 0.5, delay: 5 },
                { type: 'burger', count: 6, interval: 1.0, delay: 8 },
                { type: 'tank',  count: 6,  interval: 1.2, delay: 10 }] },
    { entries: [{ type: 'boss',  count: 1,  interval: 1, delay: 5 },
                { type: 'fast',  count: 8,  interval: 0.8, delay: 15 },
                { type: 'basic', count: 10, interval: 0.7, delay: 25 }] },
  ],
```

- [ ] **Step 4: 运行确认全部通过**

Run: `node tests/run.js` → 0 失败。（新塔/新配方此时已可放置、可被检测，未实现的 runtime 类型在 switch 中静默跳过，不报错——这是 Task 1 引擎的设计保证。）

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 内容扩容——20 食材/16 配方/7 敌人/10 波全量数据"
```

---

### Task 3: eff 修饰系统（modifier 配方 ×8 + 盐光环）

**Files:**
- Modify: `js/game.js`（实现 `applyModifiers`，扩展 `computeEff` 的盐光环）
- Test: `tests/test-eff.js`（新建）

**Interfaces:**
- Consumes: Task 1 的 computeEff/applyModifiers 空壳、Task 2 的 modifier 配方数据
- Produces: `t.eff.attack.{splash,splashMult,bounce,hitSlow,onHitExtra}`、`t.eff.decoy.{holdMult,holdCorrode}`、`t.eff.income.incomeMult`、`t.eff.goldDoubleMult`、`t.eff.heal.every`、`t.eff.knock.damage`、`t.eff.dmgMult`（盐）——Task 4/5 直接读取

- [ ] **Step 1: 写失败测试 tests/test-eff.js**

```js
(function () {
  function setup(list) {
    const s = TD.game.create();
    s.gold = 99999;
    for (const [type, c, r] of list) TD.game.buyTower(s, type, c, r);
    return s;
  }
  const towerAt = (s, c, r) => s.towers.find(t => t.col === c && t.row === r);
  test('蒜蓉辣酱：蒜与辣椒都获得溅射', () => {
    const s = setup([['garlic', 0, 0], ['chili', 1, 0]]);
    assertEq(towerAt(s, 0, 0).eff.attack.splash, 0.7);
    assertEq(towerAt(s, 1, 0).eff.attack.splash, 0.7);
  });
  test('蒜蓉虾：弹跳 1+2=3 且附加破防', () => {
    const s = setup([['garlic', 0, 0], ['shrimp', 1, 0]]);
    const sh = towerAt(s, 1, 0);
    assertEq(sh.eff.attack.bounce, 3);
    assert(sh.eff.attack.onHitExtra.armorBreak);
  });
  test('盐光环：范围内塔 dmgMult=1.15，范围外不受影响', () => {
    const s = setup([['salt', 0, 0], ['chili', 1, 0], ['egg', 5, 5]]);
    assertEq(towerAt(s, 1, 0).eff.dmgMult, 1.15);
    assertEq(towerAt(s, 5, 5).eff.dmgMult, 1);
  });
  test('蜂蜜牛奶：牛奶 heal.every 变 1', () => {
    const s = setup([['honey', 0, 0], ['milk', 1, 0]]);
    assertEq(towerAt(s, 1, 0).eff.heal.every, 1);
  });
  test('茄汁浓汤：番茄 splashMult 与 hitSlow', () => {
    const s = setup([['salt', 0, 0], ['tomato', 0, 2]]);
    // (0,0) 与 (0,2) 不相邻 → 无配方；先验证不相邻不触发
    assert(!towerAt(s, 0, 2).eff.attack.splashMult);
    const s2 = setup([['salt', 0, 0], ['tomato', 1, 0]]);
    assertEq(towerAt(s2, 1, 0).eff.attack.splashMult, 1.5);
    assertEq(towerAt(s2, 1, 0).eff.attack.hitSlow.mult, 0.6);
  });
  test('蘑菇焖饭：产金与双倍金倍率', () => {
    const s = setup([['rice', 0, 0], ['mushroom', 1, 0]]);
    assertEq(towerAt(s, 0, 0).eff.income.incomeMult, 2);
    assertEq(towerAt(s, 1, 0).eff.goldDoubleMult, 2);
  });
  test('洋葱牛排：洋葱击退附带伤害', () => {
    const s = setup([['onion', 0, 0], ['beef', 1, 0]]);
    assertEq(towerAt(s, 0, 0).eff.knock.damage, 30);
  });
  test('油炸花生：花生获得溅射', () => {
    const s = setup([['peanut', 0, 0], ['oil', 1, 0]]);
    assertEq(towerAt(s, 0, 0).eff.attack.splash, 0.9);
  });
})();
```

注意：setup 里用到的坐标全部避开路径格（第 0/2/5 行中 (0,0)(1,0)(3,0)…(0,2)(1,2)(5,5) 均非路径；路径在行 1/3/5 的特定格与 (9,2)(2,4)，参见 config.PATH）。(5,5) 是路径格吗？路径第 5 行覆盖 col 3~11，(5,5) 是路径！**改用 (0,6)**：测试里 `['egg', 5, 5]` 与 `towerAt(s, 5, 5)` 均改为 `['egg', 0, 6]` / `towerAt(s, 0, 6)`。

- [ ] **Step 2: 运行确认失败** → 新增 8 个失败

- [ ] **Step 3: 实现 game.js**

替换 `applyModifiers(s) {},` 为：

```js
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
```

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: eff 修饰系统——8 个 modifier 配方与盐光环生效"
```

---

### Task 4: 伤害管线与攻击动词（护甲/破防/腐蚀/溅射/弹跳/命中减速）

**Files:**
- Modify: `js/game.js`（dealDamage、makeProjectile、impact、updateStatuses、updateEnemies）
- Test: `tests/test-combat.js`（新建）

**Interfaces:**
- Consumes: Task 3 的 eff 字段
- Produces: `dealDamage(s,e,dmg,{pierce})` 完整语义；`applyOnHit(s,e,list)`；projectile 字段 `{splashPx,bounce,bounceDecay,onHit,hitIds}` 生效——Task 6 的主动配方复用 dealDamage/applyOnHit

- [ ] **Step 1: 写失败测试 tests/test-combat.js**

```js
(function () {
  function combatState() {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0; s.gold = 99999;
    return s;
  }
  function addEnemy(s, type, x, y) {
    const e = TD.enemies.make(type, s.nextId++);
    e.x = x; e.y = y;
    s.enemies.push(e);
    return e;
  }
  test('护甲减半直接伤害；穿甲(pierce)无视护甲', () => {
    const s = combatState();
    const e = addEnemy(s, 'tank', 100, 100);      // hp 90, armor 0.5
    TD.game.dealDamage(s, e, 20, {});
    assertEq(e.hp, 80);
    TD.game.dealDamage(s, e, 20, { pierce: true });
    assertEq(e.hp, 60);
  });
  test('破防后伤害乘 1.25（在护甲之后结算）', () => {
    const s = combatState();
    const e = addEnemy(s, 'tank', 100, 100);
    TD.game.applyOnHit(s, e, [{ kind: 'armorBreak', mult: 1.25, time: 3 }]);
    TD.game.dealDamage(s, e, 20, {});             // 20*0.5*1.25 = 12.5
    assertEq(e.hp, 77.5);
  });
  test('腐蚀 DoT 穿甲掉血且到时停止', () => {
    const s = combatState();
    const e = addEnemy(s, 'tank', -32, 96);       // 放在入口原地测 DoT
    TD.game.applyOnHit(s, e, [{ kind: 'corrode', dps: 10, time: 1 }]);
    TD.game.update(s, 0.5);
    assert(Math.abs(e.hp - 85) < 0.5, '0.5 秒应掉约 5 血，实际 hp=' + e.hp);
    TD.game.update(s, 1.0);
    const hpAfter = e.hp;
    TD.game.update(s, 1.0);
    assert(Math.abs(e.hp - hpAfter) < 0.01, '腐蚀结束后不应继续掉血');
  });
  test('溅射：落点半径内的敌人都受伤', () => {
    const s = combatState();
    const e1 = addEnemy(s, 'basic', 100, 100);
    const e2 = addEnemy(s, 'basic', 120, 100);    // 距 20px < 0.8格=51px
    const e3 = addEnemy(s, 'basic', 400, 100);
    TD.game.impact(s, { damage: 10, splashPx: 51, bounce: 0, onHit: [], hitIds: [], kind: 'tomato' }, e1);
    assertEq([e1.hp, e2.hp, e3.hp], [20, 20, 30]);
  });
  test('弹跳：命中后弹向邻近的下一个敌人（伤害衰减）', () => {
    const s = combatState();
    const e1 = addEnemy(s, 'basic', 100, 100);
    const e2 = addEnemy(s, 'basic', 150, 100);    // 50px < 1.5格
    TD.game.impact(s, { damage: 10, splashPx: 0, bounce: 1, bounceDecay: 0.7, onHit: [], hitIds: [], kind: 'shrimp' }, e1);
    assertEq(e1.hp, 20);
    assertEq(s.projectiles.length, 1, '应生成一发弹跳子弹');
    assertEq(s.projectiles[0].targetId, e2.id);
    assertEq(s.projectiles[0].damage, 7);
    assertEq(s.projectiles[0].bounce, 0);
  });
  test('命中减速：hitSlow 生效并计时消退', () => {
    const s = combatState();
    const e = addEnemy(s, 'basic', -32, 96);
    TD.game.applyOnHit(s, e, [{ kind: 'slow', mult: 0.6, time: 1 }]);
    TD.game.update(s, 0.1);
    assertEq(e.slow, 0.6);
    TD.game.update(s, 1.2);
    TD.game.update(s, 0.1);
    assertEq(e.slow, 1);
  });
})();
```

- [ ] **Step 2: 运行确认失败** → 新增 6 个失败

- [ ] **Step 3: 实现 game.js**

① 替换 `dealDamage` 整个方法：

```js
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
```

② 替换 `makeProjectile`：

```js
    makeProjectile(s, t, c, target) {
      const atk = t.eff.attack;
      return { x: c.x, y: c.y, targetId: target.id, speed: 420, kind: t.type,
               damage: atk.damage * t.eff.dmgMult,
               splashPx: (atk.splash || 0) * (atk.splashMult || 1) * cfg.TILE,
               bounce: atk.bounce || 0, bounceDecay: atk.bounceDecay || 0.7,
               onHit: this.onHitList(atk), hitIds: [] };
    },
```

③ 替换 `impact`：

```js
    impact(s, p, target) {
      this.emit(s, { type: 'hit', x: target.x, y: target.y, kind: p.kind });
      const victims = p.splashPx > 0
        ? s.enemies.filter(e => !e.dead && !e.leaked &&
            Math.hypot(e.x - target.x, e.y - target.y) <= p.splashPx)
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
```

④ `updateStatuses` 中 `e.flash = ...` 之前插入：

```js
        if (e.hitSlowT > 0) { e.hitSlowT -= dt; e.slow = Math.min(e.slow, e.hitSlowMult); }
        if (e.abT > 0) e.abT -= dt;
```

⑤ `updateEnemies` 中 burn 块之后（frozen 判断之前）插入：

```js
        if (e.corrodeT > 0) {
          e.corrodeT -= dt;
          if (this.dealDamage(s, e, e.corrodeDps * dt, { pierce: true })) continue;
        }
```

注意：`updateProjectiles` 里弹跳生成的子弹是在同一次遍历的数组上 push——`for..of` 会继续迭代到新增项并让它飞行一帧，行为正确无需特殊处理。

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 伤害管线——护甲/破防/腐蚀/溅射/弹跳/命中减速"
```

---

### Task 5: 控制与经济运行时（诱饵/击退/产金/回血/蘑菇双倍金）

**Files:**
- Modify: `js/game.js`（updateStatuses 加诱饵、新增 updateKnocks、onWaveCleared 实现、onKill 蘑菇）
- Test: `tests/test-support.js`（新建）

**Interfaces:**
- Consumes: eff.decoy/knock/income/heal/goldDoubleMult、enemies.moveBack/isImmune、TD.game.rng
- Produces: 事件 decoy/knock/income/heal；`s.wavesCleared`

- [ ] **Step 1: 写失败测试 tests/test-support.js**

```js
(function () {
  function combatState() {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0; s.gold = 99999;
    return s;
  }
  function addEnemy(s, type, x, y) {
    const e = TD.enemies.make(type, s.nextId++);
    e.x = x; e.y = y;
    s.enemies.push(e);
    return e;
  }
  test('诱饵：敌人停留 1 秒且每塔只吃一次', () => {
    const s = combatState();
    TD.game.buyTower(s, 'sugar', 0, 0);           // 中心 (32,32)，范围 0.7 格 = 44.8px
    const e = addEnemy(s, 'basic', 40, 32);
    TD.game.update(s, 0.05);
    assert(e.holdT > 0.9, '应被黏住');
    assert(e.eaten[s.towers[0].id], '应记录已吃过');
    const xBefore = e.x;
    TD.game.update(s, 0.5);
    assertEq(e.x, xBefore, '持有期间不移动');
    e.holdT = 0;
    TD.game.update(s, 0.05);
    assertEq(e.holdT, 0, '同一塔不再触发');
  });
  test('击退：周期性把敌人往回推，且附带牛排伤害', () => {
    const s = combatState();
    TD.game.buyTower(s, 'onion', 0, 0);
    TD.game.buyTower(s, 'beef', 1, 0);            // 洋葱牛排：knockDamage 30
    const e = addEnemy(s, 'basic', 60, 32);
    e.wp = 1; e.traveled = 100;
    TD.game.update(s, 0.05);                       // 首个周期立即触发（startFull=false）
    assert(e.traveled < 100, '应被击退');
    assert(e.hp < 30, '牛排伤害应生效');
    assert(s.events.some(ev => ev.type === 'knock'));
  });
  test('Boss 免疫诱饵与击退', () => {
    const s = combatState();
    TD.game.buyTower(s, 'sugar', 0, 0);
    TD.game.buyTower(s, 'onion', 1, 0);
    const b = addEnemy(s, 'boss', 60, 32);
    b.wp = 1; b.traveled = 100;
    TD.game.update(s, 0.05);
    assertEq(b.holdT, 0);
    assertEq(b.traveled >= 100, true, 'Boss 不应被击退（自然前进只会增加 traveled）');
  });
  test('米：波末产金（蘑菇焖饭翻倍）', () => {
    const s = combatState();
    TD.game.buyTower(s, 'rice', 0, 0);
    TD.game.buyTower(s, 'mushroom', 1, 0);        // 蘑菇焖饭：incomeMult 2
    const gold = s.gold;
    s.spawnQueue = []; s.enemies = [];
    TD.game.update(s, 0.05);                       // 触发 checkWaveEnd
    assertEq(s.gold, gold + 24);                   // 12 * 2
    assert(s.events.some(ev => ev.type === 'income'));
  });
  test('牛奶：每 2 波回 1 血；蜂蜜牛奶变每波', () => {
    const s = combatState();
    TD.game.buyTower(s, 'milk', 0, 0);
    s.leaks = 5;
    s.spawnQueue = []; s.enemies = [];
    TD.game.update(s, 0.05);                       // wavesCleared=1，2 波一回 → 不回
    assertEq(s.leaks, 5);
    s.phase = 'COMBAT'; s.waveIndex = 1; s.spawnQueue = []; s.enemies = [];
    TD.game.update(s, 0.05);                       // wavesCleared=2 → 回 1
    assertEq(s.leaks, 4);
    assert(s.events.some(ev => ev.type === 'heal'));
  });
  test('蘑菇光环：rng 注入下金币翻倍', () => {
    const s = combatState();
    TD.game.buyTower(s, 'mushroom', 0, 0);
    const e = addEnemy(s, 'basic', 40, 32);        // 在蘑菇 1.8 格光环内
    const gold = s.gold;
    const oldRng = TD.game.rng;
    TD.game.rng = () => 0;                          // 必中双倍
    TD.game.dealDamage(s, e, 999, {});
    TD.game.rng = oldRng;
    assertEq(s.gold, gold + 16);                   // basic 金币 8 × 2
  });
})();
```

- [ ] **Step 2: 运行确认失败** → 新增 6 个失败

- [ ] **Step 3: 实现 game.js**

① `updateStatuses` 的敌人循环内、`e.flash` 行之前插入诱饵检查：

```js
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
```

② `update()` 中 `this.updateTowers(s, dt);` 之后插入 `this.updateKnocks(s, dt);`，并新增方法：

```js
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
```

③ 替换 `onWaveCleared(s) {},`：

```js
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
```

④ 替换 `onKill`：

```js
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
      s.gold += gold;
      this.emit(s, { type: 'kill', x: e.x, y: e.y, gold, enemyType: e.type });
    },
```

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 控制与经济——诱饵/击退/波末产金/回血/蘑菇双倍金"
```

---

### Task 6: 主动配方运行时（爆米花/冰糖葫芦/披萨/鸳鸯火锅）

**Files:**
- Modify: `js/game.js`（updateReactions 加 4 个 case）
- Test: `tests/test-reactions.js`（新建）

**Interfaces:**
- Consumes: dealDamage/applyOnHit/tick、Task 2 配方参数
- Produces: 事件 volley/freeze/pizza/hotpot（字段见接口总览）——Task 8 表现层消费

- [ ] **Step 1: 写失败测试 tests/test-reactions.js**

```js
(function () {
  function combatState() {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0; s.gold = 99999;
    return s;
  }
  function addEnemy(s, type, x, y) {
    const e = TD.enemies.make(type, s.nextId++);
    e.x = x; e.y = y;
    s.enemies.push(e);
    return e;
  }
  test('爆米花：周期弹幕打射程内多个敌人', () => {
    const s = combatState();
    TD.game.buyTower(s, 'corn', 0, 0);
    TD.game.buyTower(s, 'oil', 1, 0);
    const e1 = addEnemy(s, 'basic', 60, 32);
    const e2 = addEnemy(s, 'basic', 90, 32);
    TD.game.update(s, 0.05);                       // 首周期立即（timer 从 0 起）
    assert(e1.hp < 30 && e2.hp < 30, '两个敌人都应被弹幕命中');
    assert(s.events.some(ev => ev.type === 'volley'));
  });
  test('冰糖葫芦：周期冻结范围内敌人', () => {
    const s = combatState();
    TD.game.buyTower(s, 'sugar', 0, 0);
    TD.game.buyTower(s, 'ice', 1, 0);
    const e = addEnemy(s, 'basic', 60, 32);
    TD.game.update(s, 0.05);
    assert(e.frozenT > 1, '应被冻结 1.5 秒');
    assert(s.events.some(ev => ev.type === 'freeze'));
    const x = e.x;
    TD.game.update(s, 0.5);
    assertEq(e.x, x, '冻结期间不移动');
  });
  test('披萨：全路径投掷，打 traveled 最高的敌人', () => {
    const s = combatState();
    TD.game.buyTower(s, 'cheese', 0, 0);
    TD.game.buyTower(s, 'flour', 1, 0);
    TD.game.buyTower(s, 'tomato', 2, 0);
    const far = addEnemy(s, 'basic', 700, 352);
    far.traveled = 900;
    const near = addEnemy(s, 'basic', -20, 96);
    TD.game.update(s, 0.05);
    assert(far.hp < 30, '最远敌人应被披萨命中');
    assert(s.events.some(ev => ev.type === 'pizza'));
  });
  test('鸳鸯火锅：冰/火交替全场生效', () => {
    const s = combatState();
    TD.game.buyTower(s, 'beef', 0, 0);
    TD.game.buyTower(s, 'chili', 1, 0);
    TD.game.buyTower(s, 'ice', 2, 0);
    // 三塔一字相连 → hotpot；同时 chili+ice 不构成任何配方，beef+chili 不构成 → 只有 hotpot 与（无）……
    // 注意 (1,0)辣椒+(2,0)冰 不在任何双塔配方里；(0,0)牛肉+(1,0)辣椒 也不在——正好隔离
    const e = addEnemy(s, 'basic', -20, 96);
    TD.game.update(s, 0.05);                       // 第一次触发：ice 模式
    assert(e.frozenT > 0, '首触发应冻结全场');
    assert(s.events.some(ev => ev.type === 'hotpot' && ev.mode === 'ice'));
    s.timers['hotpot:' + s.towers[0].id] = 0;      // 快进到下一周期
    s.events = [];
    TD.game.update(s, 0.05);
    assert(e.burnTime > 0, '第二次触发应点燃全场');
    assert(s.events.some(ev => ev.type === 'hotpot' && ev.mode === 'fire'));
  });
})();
```

- [ ] **Step 2: 运行确认失败** → 新增 4 个失败

- [ ] **Step 3: 实现——updateReactions 的 switch 中追加 4 个 case（放在 cakeBuff 之后）**

```js
          case 'volley': {   // 爆米花：对射程内 traveled 前 count 名各来一发小溅射
            if (!this.tick(s, key, p.interval, dt, false)) break;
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
                  this.dealDamage(s, v, p.damage, {});
              }
            }
            this.emit(s, { type: 'volley', x: c.x, y: c.y,
                           targets: targets.map(e => ({ x: e.x, y: e.y })) });
            break;
          }
          case 'freeze': {   // 冰糖葫芦：冻结范围内所有敌人
            if (!this.tick(s, key, p.interval, dt, false)) break;
            const victims = s.enemies.filter(e => !e.dead && !e.leaked &&
              Math.hypot(e.x - c.x, e.y - c.y) <= p.range * cfg.TILE);
            if (!victims.length) { s.timers[key] = 0; break; }
            for (const e of victims) e.frozenT = Math.max(e.frozenT, p.duration);
            this.emit(s, { type: 'freeze', x: c.x, y: c.y, radius: p.range * cfg.TILE });
            break;
          }
          case 'pizza': {    // 披萨：全路径，traveled 前 count 名各吃一片
            if (!this.tick(s, key, p.interval, dt, false)) break;
            const targets = s.enemies
              .filter(e => !e.dead && !e.leaked)
              .sort((a, b) => b.traveled - a.traveled)
              .slice(0, p.count);
            if (!targets.length) { s.timers[key] = 0; break; }
            for (const e of targets) {
              for (const v of s.enemies) {
                if (v.dead || v.leaked) continue;
                if (Math.hypot(v.x - e.x, v.y - e.y) <= p.radius * cfg.TILE)
                  this.dealDamage(s, v, p.damage, {});
              }
            }
            this.emit(s, { type: 'pizza', targets: targets.map(e => ({ x: e.x, y: e.y })) });
            break;
          }
          case 'hotpot': {   // 鸳鸯火锅：全场冰/火交替
            if (!this.tick(s, key, p.interval, dt, false)) break;
            if (!s.enemies.some(e => !e.dead && !e.leaked)) { s.timers[key] = 0; break; }
            const modeKey = 'mode:' + key;
            const mode = s.timers[modeKey] ? 'fire' : 'ice';
            s.timers[modeKey] = s.timers[modeKey] ? 0 : 1;
            for (const e of s.enemies) {
              if (e.dead || e.leaked) continue;
              if (mode === 'ice') e.frozenT = Math.max(e.frozenT, p.freezeDuration);
              else { e.burnTime = p.burnTime; e.burnDps = Math.max(e.burnDps, p.burnDps); }
            }
            this.emit(s, { type: 'hotpot', mode });
            break;
          }
```

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 主动配方——爆米花/冰糖葫芦/披萨/鸳鸯火锅"
```

---

### Task 7: 新敌人机制（分裂/召唤）

**Files:**
- Modify: `js/game.js`（onKill 分裂、updateEnemies 召唤）
- Test: `tests/test-enemies-m2.js`（新建）

**Interfaces:**
- Consumes: Task 2 的 split/summon 数据、dealDamage
- Produces: 事件 split/summon

- [ ] **Step 1: 写失败测试 tests/test-enemies-m2.js**

```js
(function () {
  function combatState() {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0;
    return s;
  }
  test('汉堡怪死亡分裂成 2 个小面包，继承路径进度', () => {
    const s = combatState();
    const e = TD.enemies.make('burger', s.nextId++);
    e.x = 300; e.y = 96; e.wp = 4; e.traveled = 350;
    s.enemies.push(e);
    TD.game.dealDamage(s, e, 999, {});
    const buns = s.enemies.filter(x => x.type === 'bun');
    assertEq(buns.length, 2);
    assertEq(buns[0].wp, 4);
    assertEq(buns[0].traveled, 350);
    assert(s.events.some(ev => ev.type === 'split' && ev.count === 2));
  });
  test('Boss 每掉 25% 血召唤一群饿货（阈值只触发一次）', () => {
    const s = combatState();
    const b = TD.enemies.make('boss', s.nextId++);
    b.x = 300; b.y = 96;
    s.enemies.push(b);
    b.hp = b.maxHp * 0.7;                          // 跌破 0.75 阈值
    TD.game.update(s, 0.05);
    assertEq(s.enemies.filter(x => x.type === 'basic').length, 5);
    assert(s.events.some(ev => ev.type === 'summon'));
    TD.game.update(s, 0.05);                        // 不重复触发
    assertEq(s.enemies.filter(x => x.type === 'basic').length, 5);
    b.hp = b.maxHp * 0.2;                           // 一口气跌破 0.5 与 0.25 两档
    TD.game.update(s, 0.05);
    assertEq(s.enemies.filter(x => x.type === 'basic').length, 15);
  });
})();
```

注意：召唤出的 basic 会自然移动，测试断言在同帧完成，不受影响。

- [ ] **Step 2: 运行确认失败** → 新增 2 个失败

- [ ] **Step 3: 实现**

① `onKill` 的 `s.gold += gold;` 之后插入：

```js
      const d = cfg.ENEMIES[e.type];
      if (d.split) {
        for (let i = 0; i < d.split.count; i++) {
          const child = TD.enemies.make(d.split.type, s.nextId++);
          child.x = e.x; child.y = e.y; child.wp = e.wp; child.traveled = e.traveled;
          s.enemies.push(child);
        }
        this.emit(s, { type: 'split', x: e.x, y: e.y, count: d.split.count });
      }
```

② `updateEnemies` 的敌人循环内、burn 块之前插入：

```js
        const def = cfg.ENEMIES[e.type];
        if (def.summon) {
          while (e.summonIdx < def.summon.thresholds.length &&
                 e.hp / e.maxHp <= def.summon.thresholds[e.summonIdx]) {
            for (let i = 0; i < def.summon.count; i++) {
              const m = TD.enemies.make(def.summon.type, s.nextId++);
              m.x = e.x; m.y = e.y; m.wp = e.wp; m.traveled = e.traveled;
              s.enemies.push(m);
            }
            e.summonIdx++;
            this.emit(s, { type: 'summon', x: e.x, y: e.y, count: def.summon.count });
          }
        }
```

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 新敌人机制——汉堡分裂与 Boss 召唤"
```

---

### Task 8: 表现层扩容（新特效/新状态渲染/事件桥接）

**Files:**
- Modify: `js/effects.js`（frost 预设）
- Modify: `js/render.js`（冻结/腐蚀状态、敌人通用化）
- Modify: `js/main.js`（8 个新事件的特效桥接）

**Interfaces:**
- Consumes: Task 6/7 的全部新事件
- Produces: 完整视觉反馈（人工验收）

- [ ] **Step 1: effects.js 的 `TD.fxPresets` 对象中追加**

```js
    frost: (x, y) => ({ x: x + rnd(-10, 10), y: y + rnd(-10, 10), vx: rnd(-40, 40), vy: rnd(-60, -10),
      life: rnd(0.4, 0.9), size: rnd(3, 7), color: pick(['#aee6ff', '#e0f7ff', '#7fd8f0']),
      glow: true, shrink: true, drag: 2 }),
```

- [ ] **Step 2: render.js 敌人绘制适配**

① 敌人身体颜色行（`ctx.fillStyle = e.type === 'boss' ? ...`）替换为按职业映射：

```js
        const BODY = { basic: '#f0a86e', fast: '#7fd8f0', tank: '#9aa5b1', burger: '#e5a13d',
                       bun: '#f5deb3', midboss: '#b76ef0', boss: '#e74c3c' };
        ctx.fillStyle = BODY[e.type] || '#f0a86e';
```

② 灼烧标记块（`if (e.burnTime > 0)`）替换为状态标记组：

```js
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
```

- [ ] **Step 3: main.js `handleEvents` 的 switch 中追加**

```js
        case 'volley':
          for (const t of ev.targets) TD.fx.burst(t.x, t.y, 'spark', 6);
          break;
        case 'freeze':
          TD.fx.burst(ev.x, ev.y, 'frost', 24);
          TD.fx.floatText(ev.x, ev.y - 20, '冻住了！', '#aee6ff');
          break;
        case 'pizza':
          for (const t of ev.targets) {
            TD.fx.burst(t.x, t.y, 'fire', 10);
            TD.fx.spawn({ x: t.x, y: t.y - 10, vx: 0, vy: -30, life: 0.6, size: 22, type: 'emoji', text: '🍕' });
          }
          TD.fx.addShake(3, 0.15);
          break;
        case 'hotpot': {
          const preset = ev.mode === 'ice' ? 'frost' : 'fire';
          const wps = TD.game && state ? state.waypoints : [];
          for (let i = 1; i < wps.length - 1; i += 3) TD.fx.burst(wps[i].x, wps[i].y, preset, 6);
          TD.fx.addShake(5, 0.25);
          break;
        }
        case 'knock': TD.fx.burst(ev.x, ev.y, 'smoke', 10); break;
        case 'decoy': TD.fx.floatText(ev.x, ev.y - 16, '好吃！', '#f78fb3'); break;
        case 'split': TD.fx.burst(ev.x, ev.y, 'spark', 12); break;
        case 'summon':
          TD.fx.burst(ev.x, ev.y, 'smoke', 20);
          TD.ui.toast('🫅 暴食之王召唤了帮手！');
          break;
        case 'income': TD.fx.floatText(ev.x, ev.y - 18, '🍚 +' + ev.amount, '#a9dfbf'); break;
        case 'heal': TD.fx.floatText(384, 60, '🥛 +' + ev.amount + ' ❤️', '#ff8f8f'); TD.ui.goldPop(); break;
```

- [ ] **Step 4: 验证**

Run: `node tests/run.js` → 0 失败（表现层不入 Node）。写临时 Node 冒烟（跑完删）：满配十字型摆 corn+oil、sugar+ice、cheese+flour+tomato、beef+chili+ice，skipPrep 后循环 update 2000 帧，断言事件集合里出现 volley/freeze/pizza/hotpot 且无异常。

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 表现层扩容——冻结/腐蚀/披萨/火锅/召唤等视觉反馈"
```

---

### Task 9: 平衡仿真与验收

**Files:**
- Modify: `.superpowers/sdd/balance-sim.js`（扩展流派蓝图）
- Modify: `js/config.js`（仅数值微调）

**Interfaces:**
- Consumes: 全部
- Produces: 通过设计文档验收标准 #4 的数值配置

- [ ] **Step 1: 扩展 `.superpowers/sdd/balance-sim.js` 蓝图并跑 10 波全程**

四种流派（坐标沿路径旁合法格自选）：
- ① 纯单体输出流（辣椒+蛋+玉米，无配方、无辅助）→ **预期：第 4~6 波败于铁胃**（验收标准#4）
- ② 爆炒+勾芡+蒜（有破防）→ **预期：通关**
- ③ 控制流（冰糖葫芦+勾芡+爆米花）→ **预期：通关**
- ④ ③ 基础上凑出鸳鸯火锅 → **预期：通关且剩余生命 ≥ ③**

- [ ] **Step 2: 按结果调 config 数值**（只动 config.js；每轮调整后 `node tests/run.js` 必须 0 失败）

| 症状 | 调整 |
|------|------|
| ① 居然通关 | tank `hp` +20 或 wave7/8 tank `count` +2 |
| ② 打不过 wave 8+ | stirfry `burst` +3 或 tank `armor` 改 0.6 |
| Boss 秒杀防线 | boss `speed` -5、summon `count` -1 |
| ④ 不比 ③ 强 | hotpot `interval` -1.5 |
| 波间金币荒 | rice `perWave` +4、各波 gold +1 |

- [ ] **Step 3: 最终验证 + 提交**

Run: `node tests/run.js` → 0 失败；仿真四流派结论符合预期，结果表写入提交说明。

```powershell
git add -A; git commit -m "polish: 10 波平衡调优——铁胃逼构筑、四流派曲线达标"
```

完成后由协调者安排用户浏览器实测（新配方视觉、10 波节奏、60fps）。
