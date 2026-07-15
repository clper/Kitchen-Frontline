# 里程碑 2 Plan B：Roguelike 抽卡系统 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 塔栏不再全开——每局随机 3 种起手食材，每波打完弹三选一卡（食材/强化/应急，带稀有度），跳过换金币；构筑差异成为核心体验。

**Architecture:** 新增逻辑层模块 `js/cards.js`（卡池抽取与卡片效果应用，Node 可测）；`game.js` 新增 `DRAFT` 阶段（波清完 → DRAFT 冻结 → 选卡/跳过 → PREP）、`s.unlocked` 解锁门禁、`s.upgrades` 词条容器；升级效果通过三种数据原语（towerStat/global/instant）消费，主要落点在 `computeEff`/`onKill`/`updateReactions`/`buyTower`。UI 新增抽卡弹层（翻牌动画 + 稀有度边框）与动态塔栏。

**Tech Stack:** 沿用现有工程（原生 Canvas + 纯 JS 零构建，`node tests/run.js`）。

**设计文档:** `docs/superpowers/specs/2026-07-15-roguelike-milestone2-design.md` 第 3 节

## Global Constraints

- 沿用项目全部既有约束（零构建、逻辑层禁 DOM、文件首行命名空间、UTF-8 中文文案、update() 不清 s.events）。
- **游戏逻辑内随机一律走 `TD.game.rng()`**（cards.js 也必须经由它），测试注入序列即可复现。
- 脚本加载顺序变更为：config → grid → enemies → towers → effects → **cards** → game → render → ui → main（index.html 与 tests/run.js 同步改）。
- 卡池权重：食材 50% / 强化 35% / 应急 15%；稀有度：普通 70% / 稀有 25% / 传说 5%；跳过 +30 金币。
- 起手：输出类 1 + 燃料/基底类 1 + 任意 1（互不重复）。
- 第 10 波（最后一波）清完直接 WON，**不再触发 DRAFT**。
- 本地 commit 每任务一次；**不 push**（协调者统一处理）。

## 模块接口总览（跨任务契约）

```
TD.config.DRAFT    = { skipGold:30, weights:{ingredient:0.5,upgrade:0.35,emergency:0.15},
                       rarity:{common:0.7,rare:0.25,legend:0.05} }
TD.config.UPGRADES = [{ id, rarity:'common'|'rare'|'legend', name, emoji, desc,
                        effect:{kind:'towerStat',match:{type?|cls?},stat,mult?|add?}
                              |{kind:'global',key,op:'add'|'mult',value}
                              |{kind:'instant',key:'freeRecipe'} }]
TD.config.EMERGENCY= [{ id, name, emoji, desc, effect:{kind:'instant',key:'gold'|'heal'|'slowNextWave',value} }]

TD.cards.rollOptions(s) -> [3 张卡]；卡 = {kind:'ingredient',type,rarity,name,emoji,desc}
                                        | {kind:'upgrade',id,rarity,name,emoji,desc}
                                        | {kind:'emergency',id,rarity:'common',name,emoji,desc}
TD.cards.apply(s, card)  // 落地卡片效果（食材入 unlocked / 词条入 upgrades+重烘焙 / 应急立即生效）

state 新增: unlocked:[type…], upgrades:{killGold,priceMult,reactionIntervalMult,reactionPowerMult,
           ctrlDurationMult,leakBonus,towerStats:[]}, draftOptions:null, slowWave:null
TD.game.costOf(s,type) -> 折后造价（floor(cost*priceMult)）；buyTower 用它扣钱并校验 unlocked
TD.game.pickCard(s,i) / skipDraft(s)；phase 增加 'DRAFT'
TD.game.placeFreeRecipe(s)（传说卡：免费摆一套随机双塔配方）
新事件: {type:'draft',options}, {type:'pick',card?|skipped,gold?}
败北线与生命显示: cfg.LEAK_LIMIT + s.upgrades.leakBonus
TD.ui.rebuildBar() / showDraft(options) / hideDraft()
```

---

### Task 1: 卡片数据 + 起手随机 + 解锁门禁与折后造价

**Files:**
- Modify: `js/config.js`（追加 DRAFT/UPGRADES/EMERGENCY 三块）
- Modify: `js/game.js`（create 增加 unlocked/upgrades/draftOptions/slowWave、rollOpening、costOf、buyTower 门禁）
- Test: `tests/test-draft-base.js`（新建）

**Interfaces:**
- Consumes: 现有 TOWERS（cls 字段）
- Produces: 接口总览中的 config 三块、s.unlocked/s.upgrades、costOf——后续任务全部依赖

- [ ] **Step 1: 写失败测试 tests/test-draft-base.js**

```js
(function () {
  test('卡池配置齐全：权重/稀有度/升级池/应急池', () => {
    const c = TD.config;
    assert(Math.abs(c.DRAFT.weights.ingredient + c.DRAFT.weights.upgrade + c.DRAFT.weights.emergency - 1) < 1e-9);
    assert(Math.abs(c.DRAFT.rarity.common + c.DRAFT.rarity.rare + c.DRAFT.rarity.legend - 1) < 1e-9);
    assertEq(c.DRAFT.skipGold, 30);
    assert(c.UPGRADES.filter(u => u.rarity === 'legend').length >= 3);
    assert(c.UPGRADES.every(u => u.id && u.name && u.emoji && u.desc && u.effect));
    assertEq(c.EMERGENCY.length, 3);
  });
  test('起手 3 食材：1 输出 + 1 燃料/基底 + 任意，互不重复', () => {
    for (let i = 0; i < 20; i++) {   // 随机多跑几次
      const s = TD.game.create();
      assertEq(s.unlocked.length, 3);
      assertEq(new Set(s.unlocked).size, 3);
      const cls = k => TD.config.TOWERS[k].cls;
      assert(s.unlocked.some(k => cls(k) === 'output'), '应含输出类');
      assert(s.unlocked.some(k => cls(k) === 'fuel' || cls(k) === 'base'), '应含燃料/基底');
    }
  });
  test('未解锁的食材买不了', () => {
    const s = TD.game.create();
    s.gold = 9999;
    const locked = Object.keys(TD.config.TOWERS).find(k => !s.unlocked.includes(k));
    assert(!TD.game.buyTower(s, locked, 0, 0));
    assert(TD.game.buyTower(s, s.unlocked[0], 0, 0));
  });
  test('costOf 随 priceMult 打折且 buyTower 按折后价扣钱', () => {
    const s = TD.game.create();
    s.unlocked = ['chili']; s.gold = 9999;
    s.upgrades.priceMult = 0.85;
    assertEq(TD.game.costOf(s, 'chili'), 42);   // floor(50*0.85)
    const g = s.gold;
    TD.game.buyTower(s, 'chili', 0, 0);
    assertEq(s.gold, g - 42);
  });
  test('upgrades 默认值齐全', () => {
    const u = TD.game.create().upgrades;
    assertEq([u.killGold, u.priceMult, u.reactionIntervalMult, u.reactionPowerMult, u.ctrlDurationMult, u.leakBonus],
             [0, 1, 1, 1, 1, 0]);
    assertEq(u.towerStats, []);
  });
})();
```

- [ ] **Step 2: 运行确认失败** → `node tests/run.js` 新增 5 个失败

- [ ] **Step 3: config.js 追加（放在 WAVES 之后、对象收尾 `};` 之前）**

```js
  // ===== 抽卡系统 =====
  DRAFT: {
    skipGold: 30,
    weights: { ingredient: 0.5, upgrade: 0.35, emergency: 0.15 },
    rarity: { common: 0.7, rare: 0.25, legend: 0.05 },
  },
  UPGRADES: [
    // 普通
    { id: 'hotChili', rarity: 'common', name: '辣上加辣', emoji: '🌶️', desc: '辣椒伤害 +30%',
      effect: { kind: 'towerStat', match: { type: 'chili' }, stat: 'damage', mult: 1.3 } },
    { id: 'fastHand', rarity: 'common', name: '快炒手', emoji: '🍳', desc: '输出类攻速 +12%',
      effect: { kind: 'towerStat', match: { cls: 'output' }, stat: 'rate', mult: 1.12 } },
    { id: 'longSpatula', rarity: 'common', name: '长柄锅铲', emoji: '🥄', desc: '输出类射程 +0.25 格',
      effect: { kind: 'towerStat', match: { cls: 'output' }, stat: 'range', add: 0.25 } },
    { id: 'tips', rarity: 'common', name: '小费', emoji: '💰', desc: '每次杀敌金币 +1',
      effect: { kind: 'global', key: 'killGold', op: 'add', value: 1 } },
    // 稀有
    { id: 'bigFire', rarity: 'rare', name: '大火猛炒', emoji: '🔥', desc: '输出类伤害 +15%',
      effect: { kind: 'towerStat', match: { cls: 'output' }, stat: 'damage', mult: 1.15 } },
    { id: 'catalysis', rarity: 'rare', name: '高效反应', emoji: '⚗️', desc: '配方触发间隔 -20%',
      effect: { kind: 'global', key: 'reactionIntervalMult', op: 'mult', value: 0.8 } },
    { id: 'wholesale', rarity: 'rare', name: '批发进货', emoji: '📦', desc: '塔造价 -15%',
      effect: { kind: 'global', key: 'priceMult', op: 'mult', value: 0.85 } },
    { id: 'longControl', rarity: 'rare', name: '持久控场', emoji: '🧊', desc: '诱饵/冻结时长 +40%',
      effect: { kind: 'global', key: 'ctrlDurationMult', op: 'mult', value: 1.4 } },
    // 传说
    { id: 'ultimateSeasoning', rarity: 'legend', name: '究极调味', emoji: '✨', desc: '所有配方效果 +50%',
      effect: { kind: 'global', key: 'reactionPowerMult', op: 'mult', value: 1.5 } },
    { id: 'mysteryDelivery', rarity: 'legend', name: '神秘外卖', emoji: '🛵', desc: '立即免费摆好一套随机双塔配方',
      effect: { kind: 'instant', key: 'freeRecipe' } },
    { id: 'bigAppetite', rarity: 'legend', name: '大胃口豁免', emoji: '❤️', desc: '漏怪上限 +5',
      effect: { kind: 'global', key: 'leakBonus', op: 'add', value: 5 } },
  ],
  EMERGENCY: [
    { id: 'overtime', name: '加班费', emoji: '💰', desc: '立即 +80 金币',
      effect: { kind: 'instant', key: 'gold', value: 80 } },
    { id: 'coldSnap', name: '冷藏突袭', emoji: '❄️', desc: '下一波敌人全程减速 30%',
      effect: { kind: 'instant', key: 'slowNextWave', value: 0.7 } },
    { id: 'snack', name: '回口血', emoji: '🩹', desc: '立即回复 2 生命',
      effect: { kind: 'instant', key: 'heal', value: 2 } },
  ],
```

- [ ] **Step 4: game.js 修改**

① `create()` 返回对象中 `waypoints:` 行之前插入：

```js
        unlocked: this.rollOpening(),
        upgrades: { killGold: 0, priceMult: 1, reactionIntervalMult: 1, reactionPowerMult: 1,
                    ctrlDurationMult: 1, leakBonus: 0, towerStats: [] },
        draftOptions: null, slowWave: null,
```

② `create()` 方法之后新增两个方法：

```js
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
```

③ `buyTower` 开头三行改为（解锁门禁 + 折后价）：

```js
    buyTower(s, type, col, row) {
      const d = cfg.TOWERS[type];
      if (!d || s.phase === 'WON' || s.phase === 'LOST') return false;
      if (!s.unlocked.includes(type)) return false;
      const cost = this.costOf(s, type);
      if (s.gold < cost || !TD.grid.canPlace(s.towers, col, row)) return false;
      s.gold -= cost;
```
（其后 `const t = TD.towers.make(...)` 起保持不变）

注意：现有测试大量直接 `buyTower(s,'oil',…)` 等——它们的 state 来自 `create()`，起手随机可能不含所需食材。**同一提交内**在受影响测试文件顶部统一加解锁（test-game.js / test-eff.js / test-combat.js / test-support.js / test-reactions.js / test-enemies-m2.js / test-sell.js 中每个用例创建 state 后加 `s.unlocked = Object.keys(TD.config.TOWERS);`——各文件已有 helper（combatState/setup）的改 helper 一处即可，无 helper 的逐用例加）。

- [ ] **Step 5: 运行确认通过** → 0 失败（总数 +5）
- [ ] **Step 6: 提交** `git add -A; git commit -m "feat: 卡片数据/起手随机/解锁门禁/折后造价"`

---

### Task 2: cards.js — 卡池抽取

**Files:**
- Create: `js/cards.js`
- Modify: `index.html`（cards.js 加入 effects 之后 game 之前）、`tests/run.js`（加载列表加 'cards'）
- Test: `tests/test-cards.js`（新建）

**Interfaces:**
- Consumes: TD.config.DRAFT/UPGRADES/EMERGENCY/TOWERS、TD.game.rng
- Produces: `TD.cards.rollOptions(s)`、`TD.cards.apply(s,card)`、`TD.cards.applyUpgrade(s,u)`、`TD.cards.applyInstant(s,e)`（Task 3/4 依赖）

- [ ] **Step 1: 写失败测试 tests/test-cards.js**

```js
(function () {
  const seqRng = vals => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
  function withRng(vals, fn) {
    const old = TD.game.rng;
    TD.game.rng = seqRng(vals);
    try { fn(); } finally { TD.game.rng = old; }
  }
  function freshState() {
    const s = TD.game.create();
    s.unlocked = ['chili', 'oil', 'flour'];
    return s;
  }
  test('三张卡同屏不重复', () => {
    for (let i = 0; i < 30; i++) {
      const opts = TD.cards.rollOptions(freshState());
      assertEq(opts.length, 3);
      const keys = opts.map(c => c.kind + ':' + (c.type || c.id));
      assertEq(new Set(keys).size, 3);
    }
  });
  test('食材卡只出未解锁的', () => {
    for (let i = 0; i < 30; i++) {
      const s = freshState();
      for (const c of TD.cards.rollOptions(s))
        if (c.kind === 'ingredient') assert(!s.unlocked.includes(c.type), c.type + ' 已解锁不该出现');
    }
  });
  test('没有输出类食材时保底第一张是输出食材', () => {
    const s = TD.game.create();
    s.unlocked = ['oil', 'flour', 'ice'];   // 无输出
    for (let i = 0; i < 10; i++) {
      const opts = TD.cards.rollOptions(s);
      assertEq(opts[0].kind, 'ingredient');
      assertEq(TD.config.TOWERS[opts[0].type].cls, 'output');
    }
  });
  test('食材全解锁后卡池只出强化/应急', () => {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    for (let i = 0; i < 20; i++)
      for (const c of TD.cards.rollOptions(s))
        assert(c.kind !== 'ingredient', '食材抽空后不应再出食材卡');
  });
  test('稀有度按注入随机数分层', () => {
    // rollOne 消耗 1 个随机数选类型，upgradeCard 内 rollRarity 消耗 1 个、选卡消耗 1 个
    withRng([0.6, 0.01, 0.0, /* 后续填充 */ 0.6, 0.1, 0.0, 0.6, 0.5, 0.0], () => {
      const s = TD.game.create();
      s.unlocked = Object.keys(TD.config.TOWERS);   // 强制走强化分支
      const one = TD.cards.rollOptions(s);
      assertEq(one[0].rarity, 'legend');   // 0.01 < 0.05
      assertEq(one[1].rarity, 'rare');     // 0.1 < 0.30
      assertEq(one[2].rarity, 'common');
    });
  });
  test('apply：食材卡解锁食材', () => {
    const s = freshState();
    TD.cards.apply(s, { kind: 'ingredient', type: 'corn' });
    assert(s.unlocked.includes('corn'));
  });
  test('apply：应急卡加班费 +80 金币', () => {
    const s = freshState();
    const g = s.gold;
    TD.cards.apply(s, { kind: 'emergency', id: 'overtime' });
    assertEq(s.gold, g + 80);
  });
})();
```

- [ ] **Step 2: 运行确认失败**（TD.cards 未定义）

- [ ] **Step 3: 实现 js/cards.js（整文件）**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const rng = () => TD.game.rng();
  const pickFrom = arr => arr[Math.floor(rng() * arr.length) % arr.length];

  const lockedIngredients = s => Object.keys(cfg.TOWERS).filter(k => !s.unlocked.includes(k));

  function ingredientCard(type) {
    const d = cfg.TOWERS[type];
    return { kind: 'ingredient', type, rarity: d.cost >= 60 ? 'rare' : 'common',
             name: d.name, emoji: d.emoji, desc: '解锁食材：' + d.name + '（💰' + d.cost + '）' };
  }
  function rollRarity() {
    const r = rng(), p = cfg.DRAFT.rarity;
    return r < p.legend ? 'legend' : r < p.legend + p.rare ? 'rare' : 'common';
  }
  function upgradeCard() {
    const rarity = rollRarity();
    const u = pickFrom(cfg.UPGRADES.filter(x => x.rarity === rarity));
    return { kind: 'upgrade', id: u.id, rarity, name: u.name, emoji: u.emoji, desc: u.desc };
  }
  function emergencyCard() {
    const e = pickFrom(cfg.EMERGENCY);
    return { kind: 'emergency', id: e.id, rarity: 'common', name: e.name, emoji: e.emoji, desc: e.desc };
  }
  function rollOne(s) {
    const w = cfg.DRAFT.weights;
    const r = rng();
    if (r < w.ingredient) {
      const pool = lockedIngredients(s);
      if (pool.length) return ingredientCard(pickFrom(pool));
      return upgradeCard();               // 食材抽空 → 降级为强化
    }
    if (r < w.ingredient + w.upgrade) return upgradeCard();
    return emergencyCard();
  }
  const keyOf = c => c.kind + ':' + (c.type || c.id);

  TD.cards = {
    rollOptions(s) {
      const opts = [];
      // 保底：无任何输出类食材时，第 1 张强制输出食材
      if (!s.unlocked.some(k => cfg.TOWERS[k].cls === 'output')) {
        const outs = lockedIngredients(s).filter(k => cfg.TOWERS[k].cls === 'output');
        if (outs.length) opts.push(ingredientCard(pickFrom(outs)));
      }
      let guard = 0;
      while (opts.length < 3 && guard++ < 60) {
        const c = rollOne(s);
        if (opts.some(o => keyOf(o) === keyOf(c))) continue;   // 同屏去重
        opts.push(c);
      }
      while (opts.length < 3) opts.push(emergencyCard());       // 理论兜底
      return opts;
    },
    apply(s, c) {
      if (c.kind === 'ingredient') { s.unlocked.push(c.type); return; }
      if (c.kind === 'upgrade') { this.applyUpgrade(s, cfg.UPGRADES.find(u => u.id === c.id)); return; }
      this.applyInstant(s, cfg.EMERGENCY.find(e => e.id === c.id));
    },
    applyUpgrade(s, u) {
      const ef = u.effect;
      if (ef.kind === 'towerStat') s.upgrades.towerStats.push(ef);
      else if (ef.kind === 'global')
        s.upgrades[ef.key] = ef.op === 'add' ? s.upgrades[ef.key] + ef.value : s.upgrades[ef.key] * ef.value;
      else if (ef.kind === 'instant') { this.applyInstant(s, u); return; }
      TD.game.recomputeReactions(s);   // 重烘焙 eff（towerStat/ctrlDuration 等立即生效）
    },
    applyInstant(s, e) {
      const ef = e.effect;
      if (ef.key === 'gold') s.gold += ef.value;
      else if (ef.key === 'heal') s.leaks = Math.max(0, s.leaks - ef.value);
      else if (ef.key === 'slowNextWave') s.slowWave = { wave: s.waveIndex + 1, mult: ef.value };
      else if (ef.key === 'freeRecipe') TD.game.placeFreeRecipe && TD.game.placeFreeRecipe(s);
      // ↑ 守卫：placeFreeRecipe 在 Task 4 才实现，Task 3 的随机抽卡测试可能抽到此卡
    },
  };
})();
```

- [ ] **Step 4: index.html 脚本顺序**：`<script src="js/effects.js"></script>` 之后插入 `<script src="js/cards.js"></script>`；`tests/run.js` 加载数组 `['config','grid','enemies','towers','effects','game']` 改为 `['config','grid','enemies','towers','effects','cards','game']`（cards 引用 TD.game.rng 是惰性调用，先加载无碍）。

- [ ] **Step 5: 运行确认通过**（placeFreeRecipe 尚未实现——本任务测试不触及 freeRecipe，Task 4 实现）
- [ ] **Step 6: 提交** `git add -A; git commit -m "feat: cards.js 卡池抽取——权重/稀有度/去重/保底/耗尽降级"`

---

### Task 3: DRAFT 阶段流转

**Files:**
- Modify: `js/game.js`（checkWaveEnd 改道、update 冻结、pickCard/skipDraft）
- Test: `tests/test-draft-flow.js`（新建）；受影响旧测试适配

**Interfaces:**
- Consumes: TD.cards.rollOptions/apply
- Produces: phase 'DRAFT'、pickCard/skipDraft、事件 draft/pick（Task 5 UI 消费）

- [ ] **Step 1: 写失败测试 tests/test-draft-flow.js**

```js
(function () {
  function clearedWaveState(waveIndex) {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    s.phase = 'COMBAT'; s.waveIndex = waveIndex;
    s.spawnQueue = []; s.enemies = [];
    return s;
  }
  test('非最后一波清完进 DRAFT 并发 draft 事件', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    assertEq(s.phase, 'DRAFT');
    assertEq(s.draftOptions.length, 3);
    assert(s.events.some(ev => ev.type === 'draft' && ev.options.length === 3));
  });
  test('最后一波清完直接 WON 不进 DRAFT', () => {
    const s = clearedWaveState(TD.config.WAVES.length - 1);
    TD.game.update(s, 0.05);
    assertEq(s.phase, 'WON');
  });
  test('DRAFT 期间 update 冻结（不倒计时不出怪）', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    const t = s.time;
    TD.game.update(s, 5);
    assertEq(s.phase, 'DRAFT');
    assertEq(s.time, t, 'DRAFT 中时间不应推进');
  });
  test('pickCard 应用卡片并转 PREP', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    s.events = [];
    assert(TD.game.pickCard(s, 0));
    assertEq(s.phase, 'PREP');
    assertEq(s.draftOptions, null);
    assert(!TD.game.pickCard(s, 0), '非 DRAFT 阶段不能再选');
  });
  test('skipDraft 换 30 金币', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    const g = s.gold;
    assert(TD.game.skipDraft(s));
    assertEq(s.gold, g + 30);
    assertEq(s.phase, 'PREP');
  });
  test('C1 集成时序：间帧 pickCard 的事件被下一帧 update 携带', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    s.events = [];                          // 模拟 main 消费后清空
    TD.game.pickCard(s, 0);                 // 间帧 UI 调用
    const events = TD.game.update(s, 0.05); // 下一帧
    assert(events.some(ev => ev.type === 'pick'), 'pick 事件应存活到下一帧');
  });
})();
```

- [ ] **Step 2: 运行确认失败**

- [ ] **Step 3: 实现 game.js**

① `update()` 中 `if (s.phase === 'PREP') {` 之前插入：

```js
      if (s.phase === 'DRAFT') return s.events;   // 抽卡中：整局冻结（time 也不推进）
```
注意该行必须放在 `s.time += dt;` **之前**——因此把 `s.time += dt;` 移到 DRAFT 判断之后（即顺序：WON/LOST 短路 → DRAFT 短路 → `s.time += dt` → PREP 分支 → …）。

② `checkWaveEnd` 的 else 分支替换：

```js
      if (s.waveIndex >= cfg.WAVES.length - 1) { s.phase = 'WON'; this.emit(s, { type: 'won' }); }
      else {
        s.phase = 'DRAFT';
        s.draftOptions = TD.cards.rollOptions(s);
        this.emit(s, { type: 'draft', options: s.draftOptions });
      }
```

③ `skipPrep` 方法之后新增：

```js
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
```

④ 原 checkWaveEnd 里的 `s.phase = 'PREP'; s.prepLeft = ...; this.emit(s, { type: 'prep', ... });` 行随 ② 一并删除（prep 事件改由 pick/skip 发出）。

⑤ 旧测试适配：test-support.js 的"牛奶回血"用例在两次波末结算间将 `s.phase = 'COMBAT'` 前先补 `s.draftOptions = null;`（清理 DRAFT 残留）；其余用例按运行结果逐一核对——预期只有依赖"波末进 PREP"的断言需要改成 DRAFT（如有）。

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交** `git add -A; git commit -m "feat: DRAFT 阶段——波末三选一/跳过/冻结/C1 时序测试"`

---

### Task 4: 升级效果引擎

**Files:**
- Modify: `js/game.js`（computeEff 词条应用、onKill killGold、updateReactions 间隔/强度/时长、败北线 leakBonus、slowWave、placeFreeRecipe）
- Test: `tests/test-upgrades.js`（新建）

**Interfaces:**
- Consumes: s.upgrades（Task 1）、TD.cards.applyUpgrade（Task 2）
- Produces: 全部词条的运行时语义（明细见下）

**语义明细（实现与测试的唯一标准）**：
- towerStat：按 match.type（塔种）或 match.cls（职业）命中 eff.attack 的 stat，mult 相乘 / add 相加；在 applyModifiers 之后、盐光环之前应用
- killGold：每次杀敌金币额外 +N（在蘑菇翻倍之后）
- priceMult：见 Task 1 costOf；卖塔返还仍按**原价** `cost*SELL_RATE`（不吃折扣，避免折上折套利——floor(42*0.7)=29 vs 35，明确取 35）
- reactionIntervalMult：所有配方周期 interval 乘以它（flame 的重置与 tick 调用处、volley/freeze/pizza/hotpot/cakeBuff 的 tick 调用处）
- reactionPowerMult（P）：flame burst 与 burnDps ×P；volley/pizza damage ×P；hotpot burnDps ×P；cakeBuff goldAmount 取 `Math.round(×P)`；**不影响** goo/勾芡与各时长
- ctrlDurationMult：eff.decoy.hold ×（computeEff 内）；freeze 的 duration 与 hotpot 的 freezeDuration ×（updateReactions 内）
- leakBonus：败北判定与生命显示都用 `cfg.LEAK_LIMIT + s.upgrades.leakBonus`
- slowNextWave：`s.slowWave = {wave, mult}`，updateStatuses 中 `s.waveIndex === s.slowWave.wave` 时全体敌人 `slow = min(slow, mult)`
- placeFreeRecipe：随机选一个双塔配方，从 (0,0) 起逐行扫描找到水平相邻两格均可摆放的位置，免费放两塔（不扣金币）、解锁对应食材、recompute（discover 自然触发）、发两个 place 事件；无处可摆则 +80 金币折现

- [ ] **Step 1: 写失败测试 tests/test-upgrades.js**

```js
(function () {
  function base() {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    s.gold = 99999;
    return s;
  }
  const up = id => TD.config.UPGRADES.find(u => u.id === id);
  test('towerStat：辣上加辣只加辣椒，大火猛炒加全输出类', () => {
    const s = base();
    TD.game.buyTower(s, 'chili', 0, 0);
    TD.game.buyTower(s, 'egg', 1, 0);
    TD.cards.applyUpgrade(s, up('hotChili'));
    const chili = s.towers.find(t => t.type === 'chili'), egg = s.towers.find(t => t.type === 'egg');
    assert(Math.abs(chili.eff.attack.damage - 8 * 1.3) < 1e-9);
    assertEq(egg.eff.attack.damage, 4);
    TD.cards.applyUpgrade(s, up('bigFire'));
    assert(Math.abs(chili.eff.attack.damage - 8 * 1.3 * 1.15) < 1e-9);
    assert(Math.abs(egg.eff.attack.damage - 4 * 1.15) < 1e-9);
  });
  test('killGold：杀敌金币 +1（叠加在蘑菇翻倍之后）', () => {
    const s = base();
    TD.cards.applyUpgrade(s, up('tips'));
    s.phase = 'COMBAT'; s.waveIndex = 0;
    const e = TD.enemies.make('basic', s.nextId++);
    e.x = 400; e.y = 400; s.enemies.push(e);
    const g = s.gold;
    TD.game.dealDamage(s, e, 999, {});
    assertEq(s.gold, g + 8 + 1);
  });
  test('卖塔返还不吃 priceMult 折扣（按原价 70%）', () => {
    const s = base();
    TD.cards.applyUpgrade(s, up('wholesale'));   // priceMult 0.85
    TD.game.buyTower(s, 'chili', 0, 0);          // 花 42
    const g = s.gold;
    TD.game.sellTower(s, s.towers[0].id);
    assertEq(s.gold, g + 35);                    // floor(50*0.7)
  });
  test('ctrlDurationMult：冰糖葫芦冻结时长 ×1.4', () => {
    const s = base();
    TD.cards.applyUpgrade(s, up('longControl'));
    s.phase = 'COMBAT'; s.waveIndex = 0;
    TD.game.buyTower(s, 'sugar', 0, 0);
    TD.game.buyTower(s, 'ice', 1, 0);
    const e = TD.enemies.make('basic', s.nextId++);
    e.x = 60; e.y = 32; s.enemies.push(e);
    TD.game.update(s, 0.05);
    assert(e.frozenT > 2, '1.5×1.4=2.1，实际 ' + e.frozenT);
  });
  test('reactionPowerMult：爆炒 burst ×1.5', () => {
    const s = base();
    TD.cards.applyUpgrade(s, up('ultimateSeasoning'));
    s.phase = 'COMBAT'; s.waveIndex = 0;
    TD.game.buyTower(s, 'oil', 0, 0);
    TD.game.buyTower(s, 'chili', 1, 0);
    const e = TD.enemies.make('basic', s.nextId++);
    // 位置讲究：在爆炒射程内（距油塔 148 ≤ 2.4格）但在辣椒射程外（距辣椒 161 > 1.6格），
    // 避免辣椒子弹同帧命中污染伤害断言
    e.x = 32; e.y = 180; s.enemies.push(e);
    TD.game.update(s, 0.05);
    assert(Math.abs(e.hp - (30 - 18)) < 1, '12×1.5=18 伤害，实际 hp=' + e.hp);
  });
  test('leakBonus：上限 +5 后 10 次漏怪不判负', () => {
    const s = base();
    TD.cards.applyUpgrade(s, up('bigAppetite'));
    s.phase = 'COMBAT'; s.waveIndex = 0;
    s.leaks = 9;
    const e = TD.enemies.make('basic', s.nextId++);
    const last = s.waypoints[s.waypoints.length - 1];
    e.x = last.x - 1; e.y = last.y; e.wp = s.waypoints.length - 2;
    s.enemies.push(e);
    TD.game.update(s, 1);
    assertEq(s.leaks, 10);
    assert(s.phase !== 'LOST', '上限 15 时 10 漏不应判负');
  });
  test('slowNextWave 只对下一波生效', () => {
    const s = base();
    s.phase = 'COMBAT'; s.waveIndex = 2;
    TD.cards.applyInstant(s, TD.config.EMERGENCY.find(e => e.id === 'coldSnap'));
    assertEq(s.slowWave, { wave: 3, mult: 0.7 });
    s.waveIndex = 3;
    const e = TD.enemies.make('basic', s.nextId++);
    e.x = 300; e.y = 96; s.enemies.push(e);
    TD.game.update(s, 0.01);
    assertEq(e.slow, 0.7);
    s.waveIndex = 4;
    TD.game.update(s, 0.01);
    assertEq(e.slow, 1);
  });
  test('placeFreeRecipe：免费摆一套双塔配方并解锁食材', () => {
    const s = TD.game.create();
    s.unlocked = ['chili'];
    s.gold = 0;
    const before = s.towers.length;
    TD.game.placeFreeRecipe(s);
    assertEq(s.towers.length, before + 2);
    assert(TD.towers.adjacent(s.towers[0], s.towers[1]), '两塔应相邻');
    assertEq(s.reactions.length >= 1, true, '应构成配方');
    assert(s.events.filter(ev => ev.type === 'place').length === 2);
    for (const t of s.towers) assert(s.unlocked.includes(t.type), '免费塔的食材应被解锁');
    assertEq(s.gold, 0, '不应扣钱');
  });
})();
```

- [ ] **Step 2: 运行确认失败**

- [ ] **Step 3: 实现 game.js**

① `computeEff` 中 `this.applyModifiers(s);` 之后插入：

```js
      // 升级词条：towerStat（在修饰配方之后、盐光环之前）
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
```
注意：applyModifiers 内部的盐光环段落若与 towerStat 顺序冲突（盐在 applyModifiers 末尾），把上述代码插到 applyModifiers 调用之后即可——盐加的是 dmgMult（发射时相乘），与 attack.damage 修改互不干扰，顺序无碍。

② `onKill` 中 `s.gold += gold;` 改为 `s.gold += gold + s.upgrades.killGold;`

③ `updateEnemies` 败北判定 `if (s.leaks >= cfg.LEAK_LIMIT)` 改为 `if (s.leaks >= cfg.LEAK_LIMIT + s.upgrades.leakBonus)`

④ `updateStatuses` 敌人循环内（goo 判定之前）插入：

```js
        if (s.slowWave && s.slowWave.wave === s.waveIndex) e.slow = Math.min(e.slow, s.slowWave.mult);
```

⑤ `updateReactions` 各处：设 `const IM = s.upgrades.reactionIntervalMult, P = s.upgrades.reactionPowerMult, CD = s.upgrades.ctrlDurationMult;`（函数开头）——
- flame：`s.timers[key] = p.interval` → `p.interval * IM`；`this.dealDamage(s, e, p.burst, {})` → `p.burst * P`；`e.burnDps = p.burnDps` → `p.burnDps * P`
- cakeBuff：`this.tick(s, key, p.goldInterval, dt, true)` → `p.goldInterval * IM`；`s.gold += p.goldAmount` 与事件 amount → `Math.round(p.goldAmount * P)`
- volley/freeze/pizza/hotpot 的 `this.tick(s, key, p.interval, dt, false)` → `p.interval * IM`
- volley/pizza 的 `this.dealDamage(s, v, p.damage, {})` → `p.damage * P`
- freeze 的 `e.frozenT = Math.max(e.frozenT, p.duration)` → `p.duration * CD`
- hotpot：`p.freezeDuration` → `* CD`；`p.burnDps` → `* P`

⑥ 新增方法（sellTower 之后）：

```js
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
```

⑦ ui.js 的 sync 生命显示改为 `'❤️ ' + (cfg.LEAK_LIMIT + s.upgrades.leakBonus - s.leaks)`（本任务顺带改，Task 5 复核）。

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交** `git add -A; git commit -m "feat: 升级效果引擎——词条/应急/传说卡全部语义落地"`

---

### Task 5: 抽卡 UI 与动态塔栏

**Files:**
- Modify: `index.html`（draftOverlay）、`css/style.css`、`js/ui.js`（rebuildBar/showDraft/hideDraft/costOf 接入）、`js/main.js`（draft/pick 事件桥接）

**Interfaces:**
- Consumes: 事件 draft/pick、TD.game.pickCard/skipDraft/costOf、s.unlocked
- Produces: 完整抽卡交互（人工验收）

- [ ] **Step 1: index.html 的 `#toasts` 行之后（canvasBox 内）插入**

```html
      <div id="draftOverlay" class="hidden">
        <div id="draftTitle">🃏 这波守住了，选一张犒劳自己</div>
        <div id="draftCards"></div>
        <button id="draftSkip">跳过，换 💰30</button>
      </div>
```

- [ ] **Step 2: css/style.css 末尾追加**

```css
#draftOverlay { position: absolute; inset: 0; background: rgba(20,12,6,0.78);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; }
#draftOverlay.hidden { display: none; }
#draftTitle { font-size: 24px; font-weight: 800; color: #ffe9c9; text-shadow: 0 3px 10px rgba(0,0,0,0.6); }
#draftCards { display: flex; gap: 18px; }
.draftCard { width: 150px; min-height: 190px; border-radius: 14px; background: #fff8ec; cursor: pointer;
  display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px 10px;
  border: 3px solid #cbb694; box-shadow: 0 8px 20px rgba(0,0,0,0.45);
  transform: rotateY(90deg); animation: flipIn 0.35s forwards; transition: transform 0.12s, box-shadow 0.12s; }
.draftCard:nth-child(2) { animation-delay: 0.12s; }
.draftCard:nth-child(3) { animation-delay: 0.24s; }
@keyframes flipIn { to { transform: rotateY(0); } }
.draftCard:hover { transform: translateY(-6px) !important; box-shadow: 0 14px 28px rgba(0,0,0,0.55); }
.draftCard .dEmoji { font-size: 44px; }
.draftCard .dName { font-size: 17px; font-weight: 800; color: #4a2f16; }
.draftCard .dDesc { font-size: 12px; color: #7a6249; text-align: center; line-height: 1.5; }
.draftCard .dTag { font-size: 11px; font-weight: 700; padding: 2px 10px; border-radius: 999px; }
.draftCard.rare { border-color: #5b9bd5; box-shadow: 0 0 14px rgba(91,155,213,0.55), 0 8px 20px rgba(0,0,0,0.45); }
.draftCard.rare .dTag { background: #dbe9f6; color: #2e6da4; }
.draftCard.legend { border-color: #ffd166; box-shadow: 0 0 20px rgba(255,209,102,0.75), 0 8px 20px rgba(0,0,0,0.45); }
.draftCard.legend .dTag { background: linear-gradient(90deg, #ffe9a8, #ffd166); color: #7a5200; }
.draftCard.common .dTag { background: #eee5d6; color: #6b5b45; }
#draftSkip { font-size: 15px; padding: 8px 24px; border: none; border-radius: 999px; cursor: pointer;
  background: rgba(255,255,255,0.14); color: #ffe9c9; font-weight: 700; }
#draftSkip:hover { background: rgba(255,255,255,0.24); }
```

- [ ] **Step 3: ui.js 修改**

① init 中"塔栏卡片"段落（`const bar = $('towerBar');` 到 `bar.appendChild(btn); }` 的整个 for 循环）抽成方法——init 处只留 `this.rebuildBar();` 调用不带参数；新增方法（setState 里的 `this.refreshBar()` 前也加 `this.rebuildBar();`）：

```js
    // 塔栏只显示已解锁食材；解锁/折扣变化后重建
    rebuildBar() {
      if (!this.state) return;
      const bar = $('towerBar');
      bar.innerHTML = '';
      for (const key of this.state.unlocked) {
        const d = cfg.TOWERS[key];
        const btn = document.createElement('button');
        btn.className = 'towerCard';
        btn.dataset.type = key;
        btn.innerHTML =
          '<span class="emoji">' + d.emoji + '</span>' +
          '<span class="tname">' + d.name + '</span>' +
          '<span class="cost">💰' + TD.game.costOf(this.state, key) + '</span>';
        btn.onclick = () => {
          if (this.state.gold < TD.game.costOf(this.state, key)) {
            btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake');
            return;
          }
          this.selectTower(null);
          TD.uiState.selectedType = TD.uiState.selectedType === key ? null : key;
          this.refreshBar();
        };
        bar.appendChild(btn);
      }
      this.refreshBar();
    },
```
（init 原位置改为调用；注意 init 在 setState 之前执行时 state 为 null——rebuildBar 已判空，安全。）

② refreshBar 的 disabled 判定改用折后价：`b.classList.toggle('disabled', this.state.gold < TD.game.costOf(this.state, b.dataset.type));`

③ 新增两个方法：

```js
    showDraft(options) {
      const box = $('draftCards');
      box.innerHTML = '';
      const RTAG = { common: '普通', rare: '稀有', legend: '传说' };
      options.forEach((c, i) => {
        const el = document.createElement('div');
        el.className = 'draftCard ' + c.rarity;
        el.innerHTML =
          '<span class="dTag">' + RTAG[c.rarity] + '</span>' +
          '<span class="dEmoji">' + c.emoji + '</span>' +
          '<span class="dName">' + c.name + '</span>' +
          '<span class="dDesc">' + c.desc + '</span>';
        el.onclick = () => TD.game.pickCard(this.state, i);
        box.appendChild(el);
      });
      $('draftOverlay').classList.remove('hidden');
    },
    hideDraft() { $('draftOverlay').classList.add('hidden'); },
```

④ init 末尾（restartBtn 行之前）加：`$('draftSkip').onclick = () => TD.game.skipDraft(this.state);`

⑤ setState 里加 `this.hideDraft();`（重开一局关掉残留弹层）。

- [ ] **Step 4: main.js handleEvents 追加两个 case（'prep' case 附近）**

```js
        case 'draft': TD.ui.showDraft(ev.options); break;
        case 'pick': {
          TD.ui.hideDraft();
          TD.ui.rebuildBar();
          if (ev.skipped) TD.ui.toast('🃏 跳过，+' + ev.gold + ' 💰');
          else TD.ui.toast((ev.card.rarity === 'legend' ? '✨ 传说！' : '🃏 ') + '获得：' + ev.card.emoji + ' ' + ev.card.name,
                           ev.card.rarity === 'legend' ? 'gold' : '');
          if (ev.card && ev.card.rarity === 'legend') {
            const cv = document.getElementById('game');
            for (let i = 0; i < 3; i++) TD.fx.burst(cv.width / 2, cv.height / 3, 'confetti', 40);
          }
          break;
        }
```
注意 `ev.card` 在 skipped 时不存在——toast 分支已处理，confetti 判断加了 `ev.card &&` 守卫。

- [ ] **Step 5: 验证**：`node tests/run.js` 0 失败；临时 Node 冒烟（打完一波 → draft 事件 options 完整 → pickCard → prep），跑完删除。浏览器人工清单（协调者转用户）：翻牌动画、稀有度金/蓝边、跳过按钮、塔栏随解锁增长、传说彩纸。

- [ ] **Step 6: 提交** `git add -A; git commit -m "feat: 抽卡 UI——翻牌三选一/稀有度边框/动态塔栏"`

---

### Task 6: 平衡仿真与验收

**Files:**
- Modify: `.superpowers/sdd/balance-sim.js`
- Modify: `js/config.js`（仅数值微调，若需要）

**Interfaces:** Consumes 全部。

- [ ] **Step 1: 仿真适配抽卡**：既有四流派蓝图保留（局首 `s.unlocked = Object.keys(TD.config.TOWERS)` 作为"全解锁对照组"，注明是平衡隔离手段），DRAFT 阶段自动 `TD.game.skipDraft(s)`。四流派结论必须与 M2A 期一致（①LOST 4~6 波，②③④ WON，④≥③）。
- [ ] **Step 2: 新增随机抽卡组**：真实规则（随机起手 + 每波随机 `pickCard(s, floor(rng()*3))`，AI 蓝图改为"贪心摆当前塔栏里买得起的塔，优先贴路"）跑 30 局，统计通关率。目标：**20%~60%**（低于 20% 抽卡运气惩罚过重 → START_GOLD +20 或 skipGold +10；高于 60% → 后期波 count +2）。随机 AI 明显弱于人类，此区间即可接受。
- [ ] **Step 3: 每轮调整后 `node tests/run.js` 必须 0 失败**；结果表写入提交说明与 .superpowers/sdd/task-6-report.md。
- [ ] **Step 4: 提交** `git add -A; git commit -m "polish: 抽卡版平衡——全解锁对照组不回归，随机抽卡组通关率达标"`

完成后由协调者安排用户浏览器实测（起手随机、三选一手感、翻牌动画、传说时刻）。
