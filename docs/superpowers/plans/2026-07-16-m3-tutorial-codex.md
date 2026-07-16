# 里程碑 3：新手引导 + 全套图鉴 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 首局 4 步轻量引导气泡（localStorage 记忆、可跳过），加 📖 图鉴面板（配方/食材/敌人 3 标签页，发现状态跨局持久化，隐藏配方发现前全遮）。

**Architecture:** 新增逻辑层 `js/codex.js`（跨局发现状态 + 打码视图数据，存储可注入）与 `js/tutorial.js`（步骤推进纯函数 + 浏览器气泡渲染）；`game.js` 把三处敌人入场收口为 `addEnemy(s,e)` 并发 `seen` 事件；config 为食材/配方/敌人补 `desc` 图鉴文案；ui/main 接图鉴面板与引导气泡，图鉴打开时主循环冻结。

**Tech Stack:** 沿用现有工程（原生 Canvas + 纯 JS 零构建，`node tests/run.js`）。

**设计文档:** `docs/superpowers/specs/2026-07-16-m3-tutorial-codex-design.md`

## Global Constraints

- 零构建，file:// 双击可玩；逻辑层（config/grid/enemies/towers/effects/cards/game/codex）禁 window/document/canvas；tutorial.js 顶层不得触碰 DOM（DOM 只出现在被浏览器调用的方法体内）。
- 每个 js 文件第一行 `var TD = globalThis.TD = globalThis.TD || {};`；UTF-8 中文文案。
- `update()` 不清空 `s.events`，由 main.js 消费后清空（既有约定）。
- localStorage 访问一律 try/catch 守卫（沿用 audio.js 范式）；key：图鉴 `kf_codex`、引导 `kf_tutorial_done`。
- 脚本加载顺序变更为：config → grid → enemies → towers → effects → cards → game → **codex** → render → ui → **tutorial** → audio → main（index.html 与 tests/run.js 同步改）。
- 本地 commit 每任务一次；不 push。

## 模块接口总览（跨任务契约）

```
新事件: {type:'seen', enemy:<敌人type>}   // 每种敌人每局首次入场（game.js addEnemy 发出）
state 新增: seenTypes:{}                   // create() 初始化为空对象

TD.config.TOWERS[k].desc / RECIPES[i].desc / ENEMIES[k].desc  // 图鉴一句话文案（字符串，非空）

TD.codex.init(storage?)     // storage 可注入；不传→localStorage（守卫）；传 null→仅内存态
TD.codex.record(kind, id)   // kind:'recipe'|'enemy'，幂等，立即持久化
TD.codex.consume(events)    // 扫 discover(ev.recipe)/seen(ev.enemy) 并 record
TD.codex.data(s?) -> {
  recipes:[{id,discovered,hidden,legend,name,emoji,combo:[食材emoji]|null,desc}],  // 打码规则见 Task 3
  ingredients:[{type,name,emoji,cls,color,cost,desc}],                              // 全量可见
  enemies:[{type,discovered,name,emoji,desc}],
  recipeFound, recipeTotal }

TD.tutorial.step            // 0 摆输出塔→1 凑配方→2 开波→3 等抽卡(无气泡)→4 选卡→5 完成
TD.tutorial.advance(step, ev, s) -> newStep   // 纯函数，只进不退，含跳步容错
TD.tutorial.comboHint(unlocked) -> {a,b,recipe}|null  // 起手可凑的第一个双塔配方
TD.tutorial.start(s) / onEvent(ev,s) / skip() / render(s)   // 表现层

TD.uiState 新增: codexOpen:false, codexTab:'recipes'
TD.ui.showCodex() / hideCodex() / renderCodex()
main.js: 主循环在 !paused && !TD.uiState.codexOpen 时才推进
```

---

### Task 1: game.js `seen` 事件 —— 敌人入场收口

**Files:**
- Modify: `js/game.js`（create 加 seenTypes、新增 addEnemy、三处 `s.enemies.push` 改调用）
- Test: `tests/test-seen.js`（新建）

**Interfaces:**
- Consumes: 现有 create/update/onKill/updateEnemies 结构
- Produces: `{type:'seen', enemy}` 事件与 `s.seenTypes`（Task 3 codex 消费）

- [ ] **Step 1: 写失败测试 tests/test-seen.js**

```js
(function () {
  function combatState() {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    s.phase = 'COMBAT'; s.waveIndex = 0;
    return s;
  }
  test('波次出生首次入场发 seen，同类型不重发', () => {
    const s = combatState();
    s.spawnQueue = [{ at: 0, type: 'basic' }, { at: 0, type: 'basic' }, { at: 0, type: 'fast' }];
    TD.game.update(s, 0.05);
    const seen = s.events.filter(ev => ev.type === 'seen').map(ev => ev.enemy);
    assertEq(seen, ['basic', 'fast']);
  });
  test('汉堡怪分裂出的小面包发 seen', () => {
    const s = combatState();
    const e = TD.enemies.make('burger', s.nextId++);
    e.x = 300; e.y = 96; s.enemies.push(e);
    TD.game.dealDamage(s, e, 9999, {});
    const seen = s.events.filter(ev => ev.type === 'seen').map(ev => ev.enemy);
    assertEq(seen, ['bun']);
  });
  test('Boss 召唤的饿货发 seen（只发一次）', () => {
    const s = combatState();
    const b = TD.enemies.make('boss', s.nextId++);
    b.x = 300; b.y = 96; s.enemies.push(b);
    b.hp = b.maxHp * 0.7;   // 低于 0.75 阈值 → 触发召唤
    TD.game.update(s, 0.01);
    const seen = s.events.filter(ev => ev.type === 'seen').map(ev => ev.enemy);
    assertEq(seen, ['basic']);
  });
  test('重开新局 seenTypes 重置为空', () => {
    assertEq(TD.game.create().seenTypes, {});
  });
})();
```

- [ ] **Step 2: 运行确认失败** → `node tests/run.js`，新增 4 个失败（seenTypes undefined / seen 事件缺失）

- [ ] **Step 3: 实现 game.js**

① `create()` 返回对象中 `draftOptions: null, slowWave: null,` 行之后插入：

```js
        seenTypes: {},
```

② `emit(s, ev) { s.events.push(ev); },` 之后新增方法：

```js
    // 敌人入场统一入口：每种敌人每局首次登场发 seen 事件（图鉴消费）
    addEnemy(s, e) {
      s.enemies.push(e);
      if (!s.seenTypes[e.type]) {
        s.seenTypes[e.type] = true;
        this.emit(s, { type: 'seen', enemy: e.type });
      }
    },
```

③ 三处 `s.enemies.push(...)` 改为 `this.addEnemy(s, ...)`：

- `update()` 出生循环里（`e.x = s.waypoints[0].x; e.y = s.waypoints[0].y;` 之后）：
  `s.enemies.push(e);` → `this.addEnemy(s, e);`
- `onKill()` 分裂循环里（`child.x = e.x; ...` 之后）：
  `s.enemies.push(child);` → `this.addEnemy(s, child);`
- `updateEnemies()` 召唤循环里（`m.x = e.x; ...` 之后）：
  `s.enemies.push(m);` → `this.addEnemy(s, m);`

注意：测试代码里直接 `s.enemies.push(...)` 摆敌人的用例不受影响（那些敌人不发 seen，正好避免污染断言）。

- [ ] **Step 4: 运行确认通过** → 0 失败（总数 107+4=111）
- [ ] **Step 5: 提交** `git add -A; git commit -m "feat: seen 事件——敌人入场三路收口为 addEnemy"`

---

### Task 2: config.js 图鉴文案 desc

**Files:**
- Modify: `js/config.js`（20 食材 + 16 配方 + 7 敌人各加 desc）
- Modify: `tests/test-config.js`（文件末尾追加一个测试块）

**Interfaces:**
- Produces: `TOWERS[k].desc` / `RECIPES[i].desc` / `ENEMIES[k].desc`（Task 3 codex 消费）

- [ ] **Step 1: 写失败测试**——`tests/test-config.js` 文件末尾追加：

```js
(function () {
  test('图鉴文案：食材/配方/敌人每条都有非空 desc', () => {
    const c = TD.config;
    assert(Object.values(c.TOWERS).every(d => typeof d.desc === 'string' && d.desc.length > 0), '食材缺 desc');
    assert(c.RECIPES.every(r => typeof r.desc === 'string' && r.desc.length > 0), '配方缺 desc');
    assert(Object.values(c.ENEMIES).every(d => typeof d.desc === 'string' && d.desc.length > 0), '敌人缺 desc');
  });
})();
```

- [ ] **Step 2: 运行确认失败**

- [ ] **Step 3: config.js 加 desc**——每条数据行内追加 `desc` 字段（保持一行一条的现有排版，desc 放行尾）：

TOWERS（20 条）：

| key | desc |
|-----|------|
| chili | `'基础单体攻击，稳定的火力担当'` |
| egg | `'弱攻击，更多时候是配方件'` |
| corn | `'快而轻的单体攻击，爆米花原料'` |
| peanut | `'狙击手：攻速极慢、单发重伤、全场最长射程'` |
| shrimp | `'弹跳攻击：命中后弹向第二个敌人（伤害衰减）'` |
| beef | `'重锤：射程仅 1 格但伤害巨大'` |
| tomato | `'泼溅：小范围溅射伤害'` |
| garlic | `'破防：命中的敌人受到的伤害 +25%（3 秒）'` |
| lemon | `'腐蚀：持续掉血，与灼烧独立叠加'` |
| oil | `'万能燃料，几乎不攻击，参与多个配方'` |
| flour | `'配方基底，无攻击'` |
| honey | `'高级基底，无攻击'` |
| cheese | `'纯配方件（披萨原料），无攻击'` |
| ice | `'减速光环，冻住敌人的脚步'` |
| sugar | `'诱饵：敌人经过停留 1 秒（每敌人每塔一次）'` |
| onion | `'击退：周期性把范围内敌人沿路径后推'` |
| rice | `'每波结束产出金币'` |
| mushroom | `'光环内杀敌 30% 概率金币翻倍'` |
| salt | `'光环：周围塔伤害 +15%'` |
| milk | `'每 2 波恢复 1 生命（多个牛奶取最优）'` |

示例（chili 行改后的样子，其余同理）：

```js
    chili:   { name: '辣椒', emoji: '🌶️', cost: 50, cls: 'output', color: '#e74c3c',
               desc: '基础单体攻击，稳定的火力担当',
               attack: { damage: 8, range: 1.6, rate: 1.0 } },
```

RECIPES（16 条）：

| id | desc |
|----|------|
| stirfry | `'周期喷火：区域伤害并点燃敌人'` |
| goo | `'黏糊减速区，敌人寸步难行'` |
| popcorn | `'连射弹幕：快而密的范围输出'` |
| friedPeanut | `'狙击弹命中变成小范围爆炸'` |
| icedHaw | `'周期冻结范围内敌人 1.5 秒'` |
| garlicChili | `'两塔攻击升级为溅射'` |
| garlicShrimp | `'弹跳次数 +2 且弹跳附带破防'` |
| lemonCandy | `'诱饵停留翻倍且停留期间附腐蚀'` |
| mushroomRice | `'两塔产金效果翻倍'` |
| honeyMilk | `'回血改为每波 1 生命'` |
| onionSteak | `'击退时附带重锤伤害'` |
| tomatoSoup | `'泼溅范围扩大 50% 且命中附短暂减速'` |
| cake | `'周围塔攻速提升并周期产金'` |
| honeyCake | `'蛋糕强化版：更强的攻速与产金'` |
| pizza | `'周期向全路径投掷披萨切片，高伤范围打击'` |
| hotpot | `'传说！整条路径交替冰冻与灼烧'` |

ENEMIES（7 条）：

| key | desc |
|-----|------|
| basic | `'普通饿货，没什么特别，架不住量大'` |
| fast | `'跑得飞快，考验反应与控制'` |
| tank | `'直接伤害减半；破防与腐蚀全额生效'` |
| burger | `'死亡时分裂成 2 个快速小面包'` |
| bun | `'汉堡怪的残渣，小而快'` |
| midboss | `'第 5 波小 Boss：血厚肉长'` |
| boss | `'终局 Boss：免疫诱饵与击退，掉血召唤帮手'` |

- [ ] **Step 4: 运行确认通过** → 0 失败
- [ ] **Step 5: 提交** `git add -A; git commit -m "feat: config 图鉴文案——食材/配方/敌人 desc"`

---

### Task 3: codex.js —— 跨局发现状态与打码视图

**Files:**
- Create: `js/codex.js`
- Modify: `index.html`（`<script src="js/game.js">` 之后插入 `<script src="js/codex.js"></script>`）
- Modify: `tests/run.js`（加载数组改为 `['config','grid','enemies','towers','effects','cards','game','codex']`）
- Test: `tests/test-codex.js`（新建）

**Interfaces:**
- Consumes: TD.config（TOWERS/RECIPES/ENEMIES 含 desc）、事件 discover（`ev.recipe`）/seen（`ev.enemy`）、`s.discovered`
- Produces: `TD.codex.init/record/consume/data`（Task 5 UI 消费）

**打码规则（实现与测试的唯一标准）**：
- 已发现（历史或本局）：全信息（name/emoji/combo/desc）；
- 普通配方未发现：name/emoji/combo 照常，desc 固定 `'？？？'`；
- 隐藏配方未发现：name `'???'`、emoji `'❓'`、combo `null`、desc `'？？？'`；
- 敌人未遇到：name `'???'`、emoji `'❓'`、desc `'？？？'`；
- 食材：永远全量可见。

- [ ] **Step 1: 写失败测试 tests/test-codex.js**

```js
(function () {
  function fakeStorage(init) {
    const m = Object.assign({}, init);
    return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m };
  }
  test('init 空存储 → 全未发现', () => {
    TD.codex.init(fakeStorage());
    const d = TD.codex.data();
    assertEq(d.recipeFound, 0);
    assert(d.enemies.every(e => !e.discovered));
  });
  test('record 幂等且立即持久化', () => {
    const st = fakeStorage();
    TD.codex.init(st);
    TD.codex.record('recipe', 'stirfry');
    TD.codex.record('recipe', 'stirfry');
    assertEq(JSON.parse(st._m.kf_codex), { r: ['stirfry'], e: [] });
  });
  test('load 恢复历史记录', () => {
    TD.codex.init(fakeStorage({ kf_codex: '{"r":["cake"],"e":["boss"]}' }));
    assert(TD.codex.data().recipes.find(r => r.id === 'cake').discovered);
    assert(TD.codex.data().enemies.find(e => e.type === 'boss').discovered);
  });
  test('损坏 JSON 降级为空记录，不抛错', () => {
    TD.codex.init(fakeStorage({ kf_codex: '{oops' }));
    assertEq(TD.codex.data().recipeFound, 0);
  });
  test('storage 为 null（隐私模式）仍可记录，仅不持久化', () => {
    TD.codex.init(null);
    TD.codex.record('enemy', 'basic');
    assert(TD.codex.data().enemies.find(e => e.type === 'basic').discovered);
  });
  test('consume 消费 discover/seen 事件，无关事件忽略', () => {
    TD.codex.init(fakeStorage());
    TD.codex.consume([{ type: 'discover', recipe: 'goo' }, { type: 'seen', enemy: 'fast' }, { type: 'kill' }]);
    assert(TD.codex.data().recipes.find(r => r.id === 'goo').discovered);
    assert(TD.codex.data().enemies.find(e => e.type === 'fast').discovered);
  });
  test('打码：普通未发现露名字配料不露效果；隐藏未发现全遮', () => {
    TD.codex.init(fakeStorage());
    const d = TD.codex.data();
    const goo = d.recipes.find(r => r.id === 'goo');
    assertEq(goo.name, '勾芡');
    assertEq(goo.combo, ['🌾', '🧊']);
    assertEq(goo.desc, '？？？');
    const hot = d.recipes.find(r => r.id === 'hotpot');
    assertEq(hot.name, '???');
    assertEq(hot.emoji, '❓');
    assertEq(hot.combo, null);
  });
  test('data(s) 合并本局 s.discovered', () => {
    TD.codex.init(fakeStorage());
    const s = TD.game.create();
    s.discovered.pizza = true;
    const p = TD.codex.data(s).recipes.find(r => r.id === 'pizza');
    assert(p.discovered);
    assertEq(p.name, '披萨');
  });
  test('食材页 20 条全量可见且带 desc', () => {
    TD.codex.init(fakeStorage());
    const d = TD.codex.data();
    assertEq(d.ingredients.length, 20);
    assert(d.ingredients.every(i => i.name && i.emoji && i.desc && i.color && i.cost > 0));
  });
  TD.codex.init(null);   // 收尾：清空状态，避免污染其它测试文件
})();
```

- [ ] **Step 2: 运行确认失败**（TD.codex 未定义）

- [ ] **Step 3: 实现 js/codex.js（整文件）**

```js
var TD = globalThis.TD = globalThis.TD || {};

// 图鉴：跨局发现状态（配方/敌人）。逻辑层，禁 DOM；存储可注入（Node 测试传假存储）。
(function () {
  const KEY = 'kf_codex';

  // 默认存储：浏览器 localStorage；Node/隐私模式下取不到 → null（仅内存态）
  function defaultStorage() {
    try { if (typeof localStorage !== 'undefined' && localStorage) return localStorage; } catch (e) {}
    return null;
  }

  TD.codex = {
    storage: null,
    found: { recipes: {}, enemies: {} },

    init(storage) {
      this.storage = storage === undefined ? defaultStorage() : storage;
      this.found = { recipes: {}, enemies: {} };
      this.load();
    },
    load() {
      if (!this.storage) return;
      let raw = null;
      try { raw = this.storage.getItem(KEY); } catch (e) { return; }
      if (!raw) return;
      let data;
      try { data = JSON.parse(raw); } catch (e) { return; }   // 损坏 → 视为空记录
      if (!data || typeof data !== 'object') return;
      for (const id of Array.isArray(data.r) ? data.r : []) this.found.recipes[id] = true;
      for (const id of Array.isArray(data.e) ? data.e : []) this.found.enemies[id] = true;
    },
    save() {
      if (!this.storage) return;
      try {
        this.storage.setItem(KEY, JSON.stringify({
          r: Object.keys(this.found.recipes), e: Object.keys(this.found.enemies),
        }));
      } catch (e) {}
    },
    record(kind, id) {
      const box = kind === 'recipe' ? this.found.recipes : this.found.enemies;
      if (box[id]) return;
      box[id] = true;
      this.save();
    },
    consume(events) {
      for (const ev of events) {
        if (ev.type === 'discover') this.record('recipe', ev.recipe);
        else if (ev.type === 'seen') this.record('enemy', ev.enemy);
      }
    },

    // 图鉴视图数据：合并本局 s.discovered（隐私模式兜底），并落实打码规则
    data(s) {
      const cfg = TD.config;
      const gotR = id => !!(this.found.recipes[id] || (s && s.discovered && s.discovered[id]));
      const recipes = cfg.RECIPES.map(r => {
        const got = gotR(r.id);
        const secret = r.hidden && !got;   // 隐藏且未发现：全遮
        return {
          id: r.id, discovered: got, hidden: !!r.hidden, legend: !!r.legend,
          name: secret ? '???' : r.name,
          emoji: secret ? '❓' : r.emoji,
          combo: secret ? null : r.combo.map(t => cfg.TOWERS[t].emoji),
          desc: got ? r.desc : '？？？',
        };
      });
      const ingredients = Object.keys(cfg.TOWERS).map(k => {
        const d = cfg.TOWERS[k];
        return { type: k, name: d.name, emoji: d.emoji, cls: d.cls, color: d.color, cost: d.cost, desc: d.desc };
      });
      const enemies = Object.keys(cfg.ENEMIES).map(k => {
        const d = cfg.ENEMIES[k];
        const got = !!this.found.enemies[k];
        return { type: k, discovered: got,
                 name: got ? d.name : '???', emoji: got ? d.emoji : '❓', desc: got ? d.desc : '？？？' };
      });
      return { recipes, ingredients, enemies,
               recipeFound: recipes.filter(r => r.discovered).length, recipeTotal: recipes.length };
    },
  };

  TD.codex.init();   // 加载即初始化（浏览器读 localStorage；Node 下自动降级为内存态）
})();
```

- [ ] **Step 4: index.html 与 tests/run.js 加载顺序**：index.html 在 `<script src="js/game.js"></script>` 之后插入 `<script src="js/codex.js"></script>`；tests/run.js 加载数组 `['config','grid','enemies','towers','effects','cards','game']` 改为 `['config','grid','enemies','towers','effects','cards','game','codex']`。

- [ ] **Step 5: 运行确认通过** → 0 失败
- [ ] **Step 6: 提交** `git add -A; git commit -m "feat: codex.js 图鉴发现状态——持久化/合并/打码"`

---

### Task 4: tutorial.js —— 引导状态机（纯逻辑 + 气泡渲染）

**Files:**
- Create: `js/tutorial.js`
- Modify: `index.html`（`<script src="js/ui.js">` 之后插入 `<script src="js/tutorial.js"></script>`）
- Modify: `tests/run.js`（加载数组末尾加 `'tutorial'`）
- Test: `tests/test-tutorial.js`（新建）

**Interfaces:**
- Consumes: TD.config.TOWERS/RECIPES、事件 place（`ev.tower.type`）/discover/wavestart/draft/pick、`s.unlocked`
- Produces: `TD.tutorial.advance/comboHint`（本任务测试）、`start/onEvent/skip/render`（Task 5 接线）
- DOM 依赖（Task 5 提供）：`#tutorialTip` / `#tutorialText`；render 内已判空，Task 4 单独运行不报错

- [ ] **Step 1: 写失败测试 tests/test-tutorial.js**

```js
(function () {
  const T = TD.tutorial;
  test('第 1 步：摆输出塔推进到 1，非输出塔不推进', () => {
    const s = TD.game.create();
    assertEq(T.advance(0, { type: 'place', tower: { type: 'oil' } }, s), 0);
    assertEq(T.advance(0, { type: 'place', tower: { type: 'chili' } }, s), 1);
  });
  test('第 2 步：discover 推进；起手无双塔配方时摆第 2 塔即推进', () => {
    const s = TD.game.create();
    s.unlocked = ['chili', 'oil', 'ice'];     // 有爆炒可凑
    assertEq(T.advance(1, { type: 'place', tower: { type: 'oil' } }, s), 1, '有配方可凑时摆塔不推进');
    assertEq(T.advance(1, { type: 'discover', recipe: 'stirfry' }, s), 2);
    s.unlocked = ['beef', 'honey', 'sugar'];  // 凑不出任何双塔配方
    assertEq(T.comboHint(s.unlocked), null);
    assertEq(T.advance(1, { type: 'place', tower: { type: 'honey' } }, s), 2);
  });
  test('第 3 步 wavestart、第 4 步 draft、pick 完成', () => {
    const s = TD.game.create();
    assertEq(T.advance(2, { type: 'wavestart', n: 1 }, s), 3);
    assertEq(T.advance(3, { type: 'draft', options: [] }, s), 4);
    assertEq(T.advance(4, { type: 'pick', card: {} }, s), 5);
  });
  test('跳步容错：第 0/1 步收到 wavestart 直接到 3；draft 直接到 4', () => {
    const s = TD.game.create();
    assertEq(T.advance(0, { type: 'wavestart', n: 1 }, s), 3);
    assertEq(T.advance(1, { type: 'wavestart', n: 1 }, s), 3);
    assertEq(T.advance(1, { type: 'draft', options: [] }, s), 4);
  });
  test('完成态不再变化；无关事件不推进', () => {
    const s = TD.game.create();
    assertEq(T.advance(5, { type: 'wavestart' }, s), 5);
    assertEq(T.advance(0, { type: 'kill' }, s), 0);
    assertEq(T.advance(2, { type: 'discover' }, s), 2);
  });
  test('comboHint 找到起手可凑的双塔配方', () => {
    const h = TD.tutorial.comboHint(['chili', 'oil', 'milk']);
    assertEq(h.recipe.id, 'stirfry');
  });
})();
```

- [ ] **Step 2: 运行确认失败**（TD.tutorial 未定义）

- [ ] **Step 3: 实现 js/tutorial.js（整文件）**

```js
var TD = globalThis.TD = globalThis.TD || {};

// 首局新手引导：advance/comboHint 为纯函数（Node 可测）；DOM 只出现在 start/render/skip 方法体内
(function () {
  const KEY = 'kf_tutorial_done';

  function isDone() {
    try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function markDone() {
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
  }

  TD.tutorial = {
    // 步骤：0 摆输出塔 → 1 凑配方 → 2 开波 → 3 等待抽卡(无气泡) → 4 选卡 → 5 完成
    step: 5,

    // 起手食材里能凑出的第一个双塔配方（无则 null）
    comboHint(unlocked) {
      const cfg = TD.config;
      const r = cfg.RECIPES.find(r => r.combo.length === 2 && r.combo.every(t => unlocked.includes(t)));
      if (!r) return null;
      return { a: cfg.TOWERS[r.combo[0]], b: cfg.TOWERS[r.combo[1]], recipe: r };
    },

    // 纯逻辑：当前步骤 + 事件 → 新步骤（只进不退，含跳步容错）
    advance(step, ev, s) {
      if (step >= 5) return step;
      if (ev.type === 'pick') return 5;
      if (ev.type === 'draft') return 4;
      if (ev.type === 'wavestart') return Math.max(step, 3);
      if (ev.type === 'discover' && step <= 1) return 2;
      if (ev.type === 'place') {
        if (step === 0 && TD.config.TOWERS[ev.tower.type].cls === 'output') return 1;
        if (step === 1 && !this.comboHint(s.unlocked)) return 2;   // 起手凑不出配方：摆第 2 座塔即推进
      }
      return step;
    },

    // ——— 表现层（浏览器专用）———
    start(s) {
      this.step = isDone() ? 5 : 0;
      this.render(s);
    },
    onEvent(ev, s) {
      const next = this.advance(this.step, ev, s);
      if (next === this.step) return;
      this.step = next;
      if (next === 5) markDone();
      this.render(s);
    },
    skip() {
      markDone();
      this.step = 5;
      this.render(null);
    },
    text(s) {
      if (this.step === 0) return '👉 点塔栏里的红色输出食材，再点路边空地摆下';
      if (this.step === 1) {
        const h = this.comboHint(s ? s.unlocked : []);
        return h ? '👉 把 ' + h.a.emoji + h.a.name + ' 摆在 ' + h.b.emoji + h.b.name + ' 旁边试试……🍳'
                 : '👉 有些食材放在一起会有奇妙反应，摆第二座塔试试';
      }
      if (this.step === 2) return '👉 点『开饭！🍳』迎接饿货';
      if (this.step === 4) return '👉 选一张卡强化本局，跳过可换金币';
      return null;   // 3/5：无气泡
    },
    render(s) {
      if (typeof document === 'undefined') return;
      const tip = document.getElementById('tutorialTip');
      if (!tip) return;
      const msg = this.text(s);
      if (!msg) { tip.classList.add('hidden'); return; }
      document.getElementById('tutorialText').textContent = msg;
      tip.classList.remove('hidden');
    },
  };
})();
```

- [ ] **Step 4: index.html 与 tests/run.js**：index.html 在 `<script src="js/ui.js"></script>` 之后插入 `<script src="js/tutorial.js"></script>`；tests/run.js 加载数组末尾加 `'tutorial'`（改后为 `['config','grid','enemies','towers','effects','cards','game','codex','tutorial']`）。

- [ ] **Step 5: 运行确认通过** → 0 失败
- [ ] **Step 6: 提交** `git add -A; git commit -m "feat: tutorial.js 引导状态机——纯函数推进/跳步容错/气泡渲染"`

---

### Task 5: 图鉴面板与引导气泡 UI + main 接线

**Files:**
- Modify: `index.html`（HUD 📖 按钮、tutorialTip、codexOverlay）
- Modify: `css/style.css`（末尾追加）
- Modify: `js/ui.js`（showCodex/hideCodex/renderCodex、ESC 顺序、init 接线、setState 关面板）
- Modify: `js/main.js`（codex/tutorial 事件桥接、主循环冻结、togglePause 守卫）

**Interfaces:**
- Consumes: `TD.codex.data/consume`、`TD.tutorial.start/onEvent/skip`、`TD.uiState`
- Produces: 完整图鉴与引导交互（人工验收）

- [ ] **Step 1: index.html**

① HUD 里 `<button id="muteBtn" ...>🔊</button>` 之后插入：

```html
      <button id="codexBtn" title="图鉴">📖</button>
```

② canvasBox 内 `<div id="toasts"></div>` 之后插入（draftOverlay 之前）：

```html
      <div id="tutorialTip" class="hidden"><span id="tutorialText"></span><button id="tutorialClose">×</button></div>
```

③ canvasBox 内 `</div>`（draftOverlay 收尾）之后、`</div>`（canvasBox 收尾）之前插入：

```html
      <div id="codexOverlay" class="hidden">
        <div id="codexHead">
          <div id="codexTabs">
            <button class="codexTab active" data-tab="recipes">📜 配方</button>
            <button class="codexTab" data-tab="ingredients">🥬 食材</button>
            <button class="codexTab" data-tab="enemies">😋 敌人</button>
          </div>
          <span id="codexProgress"></span>
          <button id="codexClose">×</button>
        </div>
        <div id="codexGrid"></div>
      </div>
```

- [ ] **Step 2: css/style.css 末尾追加**

```css
/* ===== 里程碑 3：新手引导气泡 + 图鉴 ===== */
#codexBtn { font-size: 18px; width: 44px; height: 44px; border: none; border-radius: 50%; cursor: pointer;
  background: rgba(0,0,0,0.35); color: #fff; transition: transform 0.1s; }
#codexBtn:hover { transform: translateY(-2px); background: rgba(0,0,0,0.5); }

#tutorialTip { position: absolute; top: 56px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 10px; max-width: 92%;
  background: rgba(30,20,10,0.92); border: 2px solid #ffb347; color: #ffe9c9;
  padding: 10px 14px 10px 20px; border-radius: 999px; font-size: 15px; font-weight: 600;
  box-shadow: 0 6px 18px rgba(0,0,0,0.5); z-index: 15; animation: tipIn 0.3s; }
#tutorialTip.hidden { display: none; }
@keyframes tipIn { from { opacity: 0; transform: translate(-50%, -10px); } }
#tutorialClose { border: none; background: rgba(255,255,255,0.15); color: #ffe9c9; cursor: pointer;
  width: 24px; height: 24px; border-radius: 50%; font-size: 14px; line-height: 1; }
#tutorialClose:hover { background: rgba(255,255,255,0.3); }

#overlay { z-index: 30; }   /* 结算层永远压过图鉴 */
#codexOverlay { position: absolute; inset: 0; background: rgba(20,12,6,0.88); z-index: 20;
  display: flex; flex-direction: column; padding: 16px 20px; gap: 12px; }
#codexOverlay.hidden { display: none; }
#codexHead { display: flex; align-items: center; gap: 12px; }
#codexTabs { display: flex; gap: 8px; }
.codexTab { font-size: 14px; font-weight: 700; padding: 6px 16px; border: none; border-radius: 999px;
  cursor: pointer; background: rgba(255,255,255,0.12); color: #ffe9c9; }
.codexTab.active { background: linear-gradient(#ffb347, #ff8c1a); color: #4a2800; }
#codexProgress { margin-left: auto; color: rgba(255,233,201,0.7); font-size: 13px; font-weight: 600; }
#codexClose { border: none; background: rgba(255,255,255,0.15); color: #ffe9c9; cursor: pointer;
  width: 28px; height: 28px; border-radius: 50%; font-size: 16px; line-height: 1; }
#codexClose:hover { background: rgba(255,255,255,0.3); }
#codexGrid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; overflow-y: auto; align-content: start; }
.codexCard { background: #fff8ec; border: 2px solid #cbb694; border-radius: 12px; padding: 10px 8px;
  display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
.codexCard.locked { filter: grayscale(0.9) brightness(0.8); }
.codexCard.legendCard { border-color: #ffd166; box-shadow: 0 0 12px rgba(255,209,102,0.6); }
.codexCard .cEmoji { font-size: 30px; }
.codexCard .cName { font-size: 13px; font-weight: 800; color: #4a2f16; }
.codexCard .cCombo { font-size: 13px; }
.codexCard .cDesc { font-size: 11px; color: #7a6249; line-height: 1.45; }
```

- [ ] **Step 3: ui.js**

① `TD.uiState` 行改为：

```js
  TD.uiState = { selectedType: null, hoverCell: null, selectedTowerId: null, codexOpen: false, codexTab: 'recipes' };
```

② `hideDraft() { ... },` 之后新增三个方法：

```js
    showCodex() {
      TD.uiState.codexOpen = true;
      this.renderCodex();
      $('codexOverlay').classList.remove('hidden');
    },
    hideCodex() {
      TD.uiState.codexOpen = false;
      $('codexOverlay').classList.add('hidden');
    },
    renderCodex() {
      const d = TD.codex.data(this.state);
      const tab = TD.uiState.codexTab;
      document.querySelectorAll('.codexTab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      $('codexProgress').textContent = tab === 'recipes' ? '已发现 ' + d.recipeFound + ' / ' + d.recipeTotal : '';
      const grid = $('codexGrid');
      grid.innerHTML = '';
      const items = tab === 'recipes' ? d.recipes : tab === 'ingredients' ? d.ingredients : d.enemies;
      for (const it of items) {
        const el = document.createElement('div');
        el.className = 'codexCard'
          + (it.discovered === false ? ' locked' : '')
          + (it.legend && it.discovered ? ' legendCard' : '');
        let html = '<span class="cEmoji">' + it.emoji + '</span>'
                 + '<span class="cName">' + it.name + '</span>';
        if (tab === 'recipes' && it.combo) html += '<span class="cCombo">' + it.combo.join(' + ') + '</span>';
        if (tab === 'ingredients') html += '<span class="cCombo">💰' + it.cost + '</span>';
        html += '<span class="cDesc">' + it.desc + '</span>';
        el.innerHTML = html;
        if (tab === 'ingredients') el.style.borderColor = it.color;
        grid.appendChild(el);
      }
    },
```

③ init() 中现有 ESC 处理整段替换（图鉴优先关闭）：

```js
      document.addEventListener('keydown', ev => {
        if (ev.key === 'Escape') {
          if (TD.uiState.codexOpen) { this.hideCodex(); return; }
          TD.uiState.selectedType = null; this.selectTower(null); this.refreshBar();
        }
      });
```

④ init() 末尾 `$('restartBtn').onclick = onRestart;` 之前插入：

```js
      $('codexBtn').onclick = () => {
        if (TD.uiState.codexOpen) this.hideCodex(); else this.showCodex();
        $('codexBtn').blur();
      };
      $('codexClose').onclick = () => this.hideCodex();
      document.querySelectorAll('.codexTab').forEach(b => {
        b.onclick = () => { TD.uiState.codexTab = b.dataset.tab; this.renderCodex(); };
      });
      $('tutorialClose').onclick = () => TD.tutorial.skip();
```

⑤ setState() 中 `this.hideDraft();` 之后加一行：

```js
      this.hideCodex();
```

- [ ] **Step 4: main.js**

① `togglePause()` 的 DRAFT 守卫行之后加图鉴守卫：

```js
  function togglePause() {
    if (state && state.phase === 'DRAFT') return;   // 抽卡中仿真本就冻结，暂停徒增"卡死"假象
    if (TD.uiState.codexOpen) return;               // 图鉴打开时同理
    manualPause = !manualPause; applyPause();
  }
```

② `handleEvents(events)` 函数体开头（`const canvas = ...` 之前）加：

```js
    TD.codex.consume(events);
```

③ `for (const ev of events) {` 内、`playFor(ev);` 之前加：

```js
      TD.tutorial.onEvent(ev, state);
```

④ `loop()` 中 `if (!paused) {` 改为：

```js
    if (!paused && !TD.uiState.codexOpen) {
```

⑤ `newGame()` 末尾 `TD.ui.banner('布置厨房，迎接饿货！');` 之后加：

```js
    TD.tutorial.start(state);
```

- [ ] **Step 5: 回归验证**：`node tests/run.js` → 0 失败（本任务纯表现层，逻辑层测试不应有任何变化）

- [ ] **Step 6: 浏览器人工验收清单**（协调者转用户实测）：
  1. 清 localStorage 后刷新：4 步引导按序出现（摆输出塔 → 具体点名凑配方 → 开饭 → 首次抽卡提示），操作后自动推进，气泡 × 可永久跳过，通关引导后刷新不再出现
  2. 📖 打开图鉴：3 标签页切换正常；配方页显示"已发现 x / 16"；未发现普通配方灰卡（露名字配料、效果？？？）；隐藏配方全 ???；触发爆炒后配方页立即点亮；刷新后仍点亮
  3. 图鉴打开时游戏冻结（敌人不动、倒计时不走），ESC/×/再点 📖 均可关闭；关闭后恢复；DRAFT 中也能开图鉴
  4. 打输/打赢时若图鉴开着，结算面板正常压在上面
  5. file:// 双击可玩、无控制台报错、60fps 无卡顿

- [ ] **Step 7: 提交** `git add -A; git commit -m "feat: 图鉴面板与引导气泡 UI——3 标签页/冻结/ESC 优先级/main 接线"`

---

## 完成后

由协调者安排用户浏览器实测（Task 5 Step 6 清单），实测通过即里程碑 3 验收完成。
