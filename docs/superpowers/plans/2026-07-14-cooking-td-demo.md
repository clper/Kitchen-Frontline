# 料理塔防可玩核心 Demo — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 一个双击浏览器即玩的料理塔防 Demo：5 种食材塔、3 个料理反应（爆炒/勾芡/隐藏蛋糕）、5 波敌人、约 5 分钟一局、画面精致有特效。

**Architecture:** 原生 HTML5 Canvas + 纯 JavaScript，零框架零构建。所有模块挂在全局命名空间 `TD` 上（`var TD = globalThis.TD = globalThis.TD || {}`）。逻辑（config/grid/enemies/towers/game）与表现（effects/render/ui/main）严格分离：逻辑层不碰 DOM，`TD.game.update()` 每帧返回事件数组，表现层消费事件产生特效。逻辑层可直接被 Node `require` 跑单元测试。

**Tech Stack:** HTML5 Canvas 2D、原生 JS（非 ES 模块，用 `<script>` 顺序加载以支持 file:// 双击打开）、CSS（HTML HUD/塔栏）、Node.js 仅用于跑测试（`node tests/run.js`）。

**设计文档:** `docs/superpowers/specs/2026-07-14-cooking-tower-defense-design.md`

## Global Constraints

- **零构建**：不用 npm/打包/ES 模块/fetch，双击 `index.html`（file:// 协议）必须能玩。
- **脚本加载顺序固定**：config → grid → enemies → towers → effects → game → render → ui → main。
- **逻辑层（config/grid/enemies/towers/effects/game）禁止引用 `window`/`document`/canvas**，必须能在 Node 里 `require`。每个 js 文件第一行：`var TD = globalThis.TD = globalThis.TD || {};`
- **配方是数据不是代码**：反应参数全部在 `config.js`，检测逻辑读数据。
- 网格 **12×8**、格子 **64px**（画布 768×512）、S 形路径左进右出、初始金币 **120**、漏怪上限 **10**、**5 波**、每波前准备 **8 秒**。
- 文案全部中文；美术用 emoji + Canvas 绘制（无图片资源文件）。
- 测试命令统一：`node tests/run.js`，失败退出码非 0。
- 每个任务完成即 `git add -A; git commit`（PowerShell 下用 `;` 分隔，不要用 `&&`）。

## 模块接口总览（各任务实现时必须与此一致）

```
TD.config      — 全量数值配置（常量对象）
TD.grid        — inBounds(c,r) / isPath(c,r) / neighbors(c,r) / center(c,r)->{x,y}
                 / cellFromPixel(x,y)->{col,row}|null / canPlace(towers,c,r)->bool
TD.enemies     — buildWaypoints()->[{x,y}] / make(type,id)->enemy
                 / advance(enemy,dt,waypoints) / hit(enemy,dmg)->died:bool
TD.towers      — make(type,col,row,id)->tower / adjacent(a,b)->bool
                 / detectReactions(towers)->{stirfries:[{oilId}],goos:[{flourId}],cakes:[{ids:[..]}]}
                 / acquireTarget(tower,enemies,rangePx,cx,cy)->enemy|null
TD.fx          — spawn/burst/coinFly/floatText/tween/addShake/shakeOffset/update(dt)/draw(ctx)/reset
                 / easeOutCubic / easeOutBack；TD.fxPresets：fire/smoke/spark/goo/confetti
TD.game        — create()->state / buyTower(state,type,col,row)->bool / skipPrep(state)
                 / update(state,dt)->events[]（事件类型见 Task 6）
TD.render      — init(canvas) / draw(state,time)
TD.ui          — init(onRestart) / setState(state) / sync(state) / banner(text) / toast(html,cls)
                 / gameOver(won) / hideOverlay() / goldPop() / refreshBar()；TD.uiState={selectedType,hoverCell}
```

---

### Task 1: 项目骨架 + 测试跑道

**Files:**
- Create: `index.html`
- Create: `css/style.css`
- Create: `js/config.js`、`js/grid.js`、`js/enemies.js`、`js/towers.js`、`js/effects.js`、`js/game.js`、`js/render.js`、`js/ui.js`、`js/main.js`（均为占位 stub）
- Create: `tests/run.js`

**Interfaces:**
- Consumes: 无
- Produces: 全局命名空间约定 `var TD = globalThis.TD = globalThis.TD || {};`；测试框架全局函数 `test(name,fn)` / `assert(cond,msg)` / `assertEq(actual,expected,msg)`；测试命令 `node tests/run.js`

- [ ] **Step 1: 创建 index.html**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>料理塔防 Demo</title>
<link rel="stylesheet" href="css/style.css">
</head>
<body>
  <div id="wrap">
    <div id="hud">
      <span class="stat" id="gold">💰 120</span>
      <span class="stat" id="lives">❤️ 10</span>
      <span class="stat" id="wave">🍽️ 准备中</span>
      <button id="startBtn">开饭！🍳</button>
    </div>
    <div id="canvasBox">
      <canvas id="game"></canvas>
      <div id="banner" class="hidden"></div>
      <div id="overlay" class="hidden">
        <div id="overlayCard">
          <div id="overlayTitle"></div>
          <div id="overlayDesc"></div>
          <button id="restartBtn">再来一局 🔄</button>
        </div>
      </div>
      <div id="toasts"></div>
    </div>
    <div id="towerBar"></div>
    <div id="hint">提示：有些食材放在一起会发生奇妙的反应……🍳（右键/ESC 取消选择）</div>
  </div>
  <script src="js/config.js"></script>
  <script src="js/grid.js"></script>
  <script src="js/enemies.js"></script>
  <script src="js/towers.js"></script>
  <script src="js/effects.js"></script>
  <script src="js/game.js"></script>
  <script src="js/render.js"></script>
  <script src="js/ui.js"></script>
  <script src="js/main.js"></script>
</body>
</html>
```

- [ ] **Step 2: 创建 css/style.css（最终完整版，后续任务不再改）**

```css
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  min-height: 100vh; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(circle at 50% 20%, #4a3728, #2b1f16 70%);
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
  user-select: none;
}
#wrap { display: flex; flex-direction: column; gap: 10px; padding: 16px; }
#hud { display: flex; align-items: center; gap: 18px; color: #ffe9c9; font-size: 20px; font-weight: 600; }
.stat { background: rgba(0,0,0,0.35); padding: 6px 14px; border-radius: 999px; }
.stat.pop { animation: pop 0.25s; }
@keyframes pop { 50% { transform: scale(1.25); } }
#startBtn { margin-left: auto; font-size: 18px; padding: 8px 22px; border: none; border-radius: 999px;
  background: linear-gradient(#ffb347, #ff8c1a); color: #4a2800; font-weight: 700; cursor: pointer;
  box-shadow: 0 4px 0 #c96a00; transition: transform 0.1s; }
#startBtn:hover { transform: translateY(-2px); }
#startBtn:active { transform: translateY(2px); box-shadow: 0 1px 0 #c96a00; }
#canvasBox { position: relative; border-radius: 14px; overflow: hidden; box-shadow: 0 16px 48px rgba(0,0,0,0.5); }
canvas { display: block; }
#towerBar { display: flex; gap: 12px; justify-content: center; min-height: 96px; }
.towerCard { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 86px; padding: 10px 0 8px;
  border: 3px solid transparent; border-radius: 14px; background: #fff8ec; cursor: pointer;
  box-shadow: 0 5px 0 #d8c7a8, 0 8px 14px rgba(0,0,0,0.35); transition: transform 0.12s, border-color 0.12s; }
.towerCard:hover { transform: translateY(-4px); }
.towerCard.selected { border-color: #ff8c1a; transform: translateY(-6px); }
.towerCard.disabled { filter: grayscale(0.9) brightness(0.75); cursor: not-allowed; }
.towerCard .emoji { font-size: 30px; }
.towerCard .tname { font-size: 14px; color: #5a4632; font-weight: 700; }
.towerCard .cost { font-size: 12px; color: #a0722d; }
.towerCard.shake { animation: shake 0.3s; }
@keyframes shake { 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
#hint { text-align: center; color: rgba(255,233,201,0.55); font-size: 13px; }
#banner { position: absolute; top: 38%; left: 0; right: 0; text-align: center; font-size: 40px; font-weight: 800;
  color: #fff; text-shadow: 0 4px 12px rgba(0,0,0,0.6); pointer-events: none; opacity: 0; }
#banner.anim { animation: bannerIn 2.2s forwards; }
@keyframes bannerIn { 0% { opacity: 0; transform: scale(0.6); } 15% { opacity: 1; transform: scale(1.08); }
  25% { transform: scale(1); } 80% { opacity: 1; } 100% { opacity: 0; } }
#overlay { position: absolute; inset: 0; background: rgba(20,12,6,0.72); display: flex; align-items: center; justify-content: center; }
#overlay.hidden, #banner.hidden { display: none; }
#overlayCard { background: #fff8ec; border-radius: 18px; padding: 36px 52px; text-align: center;
  animation: cardIn 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes cardIn { from { transform: scale(0.6); opacity: 0; } }
#overlayTitle { font-size: 34px; font-weight: 800; color: #4a2f16; margin-bottom: 8px; }
#overlayDesc { font-size: 16px; color: #7a6249; margin-bottom: 22px; }
#restartBtn { font-size: 18px; padding: 10px 30px; border: none; border-radius: 999px;
  background: linear-gradient(#6fd96f, #3cab3c); color: #fff; font-weight: 700; cursor: pointer; box-shadow: 0 4px 0 #2a7d2a; }
#toasts { position: absolute; top: 14px; left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; gap: 8px; pointer-events: none; align-items: center; }
.toast { background: rgba(30,20,10,0.85); color: #ffe9c9; padding: 10px 22px; border-radius: 999px;
  font-size: 16px; font-weight: 600; animation: toastIn 3.2s forwards; white-space: nowrap; }
.toast.gold { background: linear-gradient(90deg, #b8860b, #ffd700, #b8860b); color: #3a2800; }
@keyframes toastIn { 0% { opacity: 0; transform: translateY(-16px); } 8% { opacity: 1; transform: none; }
  85% { opacity: 1; } 100% { opacity: 0; } }
```

- [ ] **Step 3: 创建 9 个 js 占位文件**

`js/config.js`、`js/grid.js`、`js/enemies.js`、`js/towers.js`、`js/effects.js`、`js/game.js`、`js/render.js`、`js/ui.js`、`js/main.js` 每个文件的内容都只有这一行：

```js
var TD = globalThis.TD = globalThis.TD || {};
```

- [ ] **Step 4: 创建 tests/run.js**

```js
// 极简测试跑道：node tests/run.js
const fs = require('fs'), path = require('path');

globalThis.__results = { passed: 0, failed: 0 };
globalThis.test = function (name, fn) {
  try { fn(); __results.passed++; console.log('  ✓ ' + name); }
  catch (e) { __results.failed++; console.log('  ✗ ' + name); console.log('      ' + e.message); }
};
globalThis.assert = function (cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); };
globalThis.assertEq = function (actual, expected, msg) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error((msg || 'not equal') + '\n      期望: ' + b + '\n      实际: ' + a);
};

// 按依赖顺序加载逻辑层（这些文件不得依赖 DOM）
for (const f of ['config', 'grid', 'enemies', 'towers', 'effects', 'game']) {
  const p = path.join(__dirname, '..', 'js', f + '.js');
  if (fs.existsSync(p)) require(p);
}
// 自动加载所有 test-*.js
for (const f of fs.readdirSync(__dirname).sort()) {
  if (/^test-.*\.js$/.test(f)) require(path.join(__dirname, f));
}
console.log('\n共 ' + __results.passed + ' 通过, ' + __results.failed + ' 失败');
process.exit(__results.failed ? 1 : 0);
```

- [ ] **Step 5: 运行测试跑道验证**

Run: `node tests/run.js`
Expected: 输出 `共 0 通过, 0 失败`，退出码 0

- [ ] **Step 6: 浏览器验证骨架**

在浏览器打开 `index.html`（file:// 直接打开），检查：深色暖棕背景、顶部 4 个 HUD 胶囊（金币/生命/波次/开饭按钮）、中间空画布区域带圆角阴影、底部提示文案。控制台无报错。

- [ ] **Step 7: 提交**

```powershell
git add -A; git commit -m "feat: 项目骨架 + Node 测试跑道"
```

---

### Task 2: config.js — 全量数值配置

**Files:**
- Modify: `js/config.js`
- Test: `tests/test-config.js`

**Interfaces:**
- Consumes: 无
- Produces: `TD.config` = `{ COLS, ROWS, TILE, PATH:[[c,r]...], START_GOLD, LEAK_LIMIT, PREP_TIME, TOWERS:{chili,oil,ice,egg,flour}, REACTIONS:{stirfry,goo,cake}, ENEMIES:{basic,fast,boss}, WAVES:[{entries:[{type,count,interval,delay}]}] }`。塔字段：`name/emoji/cost/damage/range(格)/fireRate(次每秒)/color`，冰塔额外 `slowMult`。

- [ ] **Step 1: 写失败测试 tests/test-config.js**

```js
(function () {
  const cfg = TD.config;
  test('config 存在且棋盘为 12×8×64', () => {
    assert(cfg, 'TD.config 未定义');
    assertEq([cfg.COLS, cfg.ROWS, cfg.TILE], [12, 8, 64]);
  });
  test('路径每个格子都在棋盘内', () => {
    for (const [c, r] of cfg.PATH) assert(c >= 0 && c < cfg.COLS && r >= 0 && r < cfg.ROWS, `(${c},${r}) 越界`);
  });
  test('路径相邻格子必须四方向相连（不断裂）', () => {
    for (let i = 1; i < cfg.PATH.length; i++) {
      const [c1, r1] = cfg.PATH[i - 1], [c2, r2] = cfg.PATH[i];
      assertEq(Math.abs(c1 - c2) + Math.abs(r1 - r2), 1, `路径第 ${i} 段断裂`);
    }
  });
  test('路径从左边缘进、右边缘出', () => {
    assertEq(cfg.PATH[0][0], 0);
    assertEq(cfg.PATH[cfg.PATH.length - 1][0], cfg.COLS - 1);
  });
  test('5 种塔、3 种反应、5 波都已定义', () => {
    assertEq(Object.keys(cfg.TOWERS).sort(), ['chili', 'egg', 'flour', 'ice', 'oil']);
    assertEq(Object.keys(cfg.REACTIONS).sort(), ['cake', 'goo', 'stirfry']);
    assertEq(cfg.WAVES.length, 5);
  });
  test('每一波引用的敌人类型都存在', () => {
    for (const w of cfg.WAVES) for (const e of w.entries) assert(cfg.ENEMIES[e.type], e.type + ' 未定义');
  });
  test('初始金币买得起最便宜的反应组合（油+辣椒）', () => {
    assert(cfg.START_GOLD >= cfg.TOWERS.oil.cost + cfg.TOWERS.chili.cost);
  });
})();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/run.js`
Expected: FAIL（`TD.config 未定义` 等 7 个失败）

- [ ] **Step 3: 实现 js/config.js**

```js
var TD = globalThis.TD = globalThis.TD || {};

TD.config = {
  COLS: 12, ROWS: 8, TILE: 64,
  // S 形路径：左入右出，每个元素 [col, row]，相邻元素四方向相连
  PATH: (function () {
    const p = [];
    for (let c = 0; c <= 9; c++) p.push([c, 1]);   // 第 1 行向右
    p.push([9, 2], [9, 3]);                        // 向下
    for (let c = 8; c >= 2; c--) p.push([c, 3]);   // 第 3 行向左
    p.push([2, 4], [2, 5]);                        // 向下
    for (let c = 3; c <= 11; c++) p.push([c, 5]);  // 第 5 行向右出口
    return p;
  })(),
  START_GOLD: 120,
  LEAK_LIMIT: 10,
  PREP_TIME: 8,
  TOWERS: {
    chili: { name: '辣椒', emoji: '🌶️', cost: 50, damage: 8, range: 1.6, fireRate: 1.0, color: '#e74c3c' },
    oil:   { name: '油',   emoji: '🛢️', cost: 40, damage: 0, range: 0,   fireRate: 0,   color: '#f39c12' },
    ice:   { name: '冰',   emoji: '🧊', cost: 60, damage: 0, range: 1.6, fireRate: 0,   color: '#5dade2', slowMult: 0.6 },
    egg:   { name: '蛋',   emoji: '🥚', cost: 30, damage: 4, range: 1.6, fireRate: 0.8, color: '#f7dc6f' },
    flour: { name: '面粉', emoji: '🌾', cost: 30, damage: 0, range: 0,   fireRate: 0,   color: '#d5b895' },
  },
  REACTIONS: {
    // 爆炒：油+辣椒相邻。油塔每 interval 秒向射程内最远敌人喷火：
    // 半径 radius 格内立即 burst 伤害 + 灼烧 burnDps × burnTime
    stirfry: { name: '爆炒', interval: 2.2, range: 2.4, radius: 1.15, burst: 12, burnDps: 6, burnTime: 2 },
    // 勾芡：面粉+冰相邻。以面粉为圆心生成黏糊区，区内敌人速度乘 slowMult
    goo: { name: '勾芡', radius: 1.5, slowMult: 0.4 },
    // 蛋糕（隐藏配方）：蛋+面粉+辣椒三塔连通。周围 buffRadius 格内其他塔攻速乘 rateMult，
    // 每 goldInterval 秒产 goldAmount 金币
    cake: { name: '蛋糕', buffRadius: 2.2, rateMult: 1.35, goldInterval: 5, goldAmount: 5 },
  },
  ENEMIES: {
    basic: { name: '饿货',   emoji: '😋', hp: 30,  speed: 60,  gold: 8,  radius: 16 },
    fast:  { name: '急吼吼', emoji: '😜', hp: 20,  speed: 105, gold: 10, radius: 13 },
    boss:  { name: '大胃王', emoji: '🤤', hp: 420, speed: 38,  gold: 60, radius: 24 },
  },
  WAVES: [
    { entries: [{ type: 'basic', count: 8,  interval: 1.2, delay: 0 }] },
    { entries: [{ type: 'basic', count: 12, interval: 1.0, delay: 0 }] },
    { entries: [{ type: 'basic', count: 8,  interval: 1.0, delay: 0 },
                { type: 'fast',  count: 5,  interval: 0.8, delay: 4 }] },
    { entries: [{ type: 'basic', count: 12, interval: 0.9, delay: 0 },
                { type: 'fast',  count: 8,  interval: 0.7, delay: 3 }] },
    { entries: [{ type: 'basic', count: 14, interval: 0.8, delay: 0 },
                { type: 'fast',  count: 8,  interval: 0.7, delay: 2 },
                { type: 'boss',  count: 1,  interval: 1,   delay: 10 }] },
  ],
};
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/run.js`
Expected: 7 通过, 0 失败

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 数值配置——食材/反应/敌人/波次全量数据"
```

---

### Task 3: grid.js — 网格与摆放规则

**Files:**
- Modify: `js/grid.js`
- Test: `tests/test-grid.js`

**Interfaces:**
- Consumes: `TD.config`（COLS/ROWS/TILE/PATH）
- Produces: `TD.grid.inBounds(c,r)->bool`、`isPath(c,r)->bool`、`neighbors(c,r)->[[c,r]...]`（界内四邻）、`center(c,r)->{x,y}`（像素中心）、`cellFromPixel(x,y)->{col,row}|null`、`canPlace(towers,c,r)->bool`（towers 为含 `{col,row}` 的数组）

- [ ] **Step 1: 写失败测试 tests/test-grid.js**

```js
(function () {
  test('路径格不可摆放', () => {
    const [c, r] = TD.config.PATH[0];
    assert(!TD.grid.canPlace([], c, r));
  });
  test('空白格可摆放', () => { assert(TD.grid.canPlace([], 0, 0)); });
  test('已占用格不可摆放', () => { assert(!TD.grid.canPlace([{ col: 0, row: 0 }], 0, 0)); });
  test('越界不可摆放', () => {
    assert(!TD.grid.canPlace([], -1, 0));
    assert(!TD.grid.canPlace([], TD.config.COLS, 0));
  });
  test('center 是格子中心像素', () => { assertEq(TD.grid.center(0, 0), { x: 32, y: 32 }); });
  test('cellFromPixel 像素转格子，界外返回 null', () => {
    assertEq(TD.grid.cellFromPixel(70, 70), { col: 1, row: 1 });
    assertEq(TD.grid.cellFromPixel(-5, 10), null);
  });
  test('neighbors 只返回界内四邻', () => {
    assertEq(TD.grid.neighbors(0, 0).length, 2);
    assertEq(TD.grid.neighbors(5, 4).length, 4);
  });
})();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/run.js`
Expected: 新增 7 个失败（`TD.grid` 上没有方法）

- [ ] **Step 3: 实现 js/grid.js**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const PATH_SET = new Set(cfg.PATH.map(([c, r]) => c + ',' + r));
  TD.grid = {
    inBounds(c, r) { return c >= 0 && c < cfg.COLS && r >= 0 && r < cfg.ROWS; },
    isPath(c, r) { return PATH_SET.has(c + ',' + r); },
    neighbors(c, r) {
      return [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].filter(([a, b]) => this.inBounds(a, b));
    },
    center(c, r) { return { x: (c + 0.5) * cfg.TILE, y: (r + 0.5) * cfg.TILE }; },
    cellFromPixel(x, y) {
      const c = Math.floor(x / cfg.TILE), r = Math.floor(y / cfg.TILE);
      return this.inBounds(c, r) ? { col: c, row: r } : null;
    },
    canPlace(towers, c, r) {
      return this.inBounds(c, r) && !this.isPath(c, r) &&
        !towers.some(t => t.col === c && t.row === r);
    },
  };
})();
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/run.js`
Expected: 14 通过, 0 失败

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 网格模块——路径判定与摆放规则"
```

---

### Task 4: enemies.js — 敌人移动与生命

**Files:**
- Modify: `js/enemies.js`
- Test: `tests/test-enemies.js`

**Interfaces:**
- Consumes: `TD.config`（PATH/TILE/ENEMIES）
- Produces:
  - `TD.enemies.buildWaypoints() -> [{x,y}...]`：路径格中心序列，首尾各外延一格（入口/出口在画布外）
  - `TD.enemies.make(type, id) -> enemy`：`{id,type,hp,maxHp,speed,gold,radius,x:0,y:0,wp:0,slow:1,burnTime:0,burnDps:0,flash:0,traveled:0,dead:false,leaked:false,wobble}`（wobble 为随机相位，仅供渲染）
  - `TD.enemies.advance(enemy, dt, waypoints)`：按 `speed*slow*dt` 沿路点前进，累计 `traveled`，走完标记 `leaked=true`
  - `TD.enemies.hit(enemy, dmg) -> bool`：扣血、置 `flash=0.12`，死亡返回 true 并置 `dead=true`

- [ ] **Step 1: 写失败测试 tests/test-enemies.js**

```js
(function () {
  test('waypoints 数量 = 路径格数 + 入口 + 出口', () => {
    assertEq(TD.enemies.buildWaypoints().length, TD.config.PATH.length + 2);
  });
  test('敌人沿直线按速度前进', () => {
    const wps = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0;
    TD.enemies.advance(e, 1, wps); // basic 速度 60
    assertEq(Math.round(e.x), 60); assertEq(e.y, 0);
  });
  test('敌人能拐弯（路程守恒）', () => {
    const wps = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 100 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0;
    TD.enemies.advance(e, 1, wps); // 走 60px：50 直行 + 10 下拐
    assertEq(Math.round(e.x), 50); assertEq(Math.round(e.y), 10);
  });
  test('减速生效', () => {
    const wps = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0; e.slow = 0.5;
    TD.enemies.advance(e, 1, wps);
    assertEq(Math.round(e.x), 30);
  });
  test('走到终点标记漏怪', () => {
    const wps = [{ x: 0, y: 0 }, { x: 30, y: 0 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0;
    TD.enemies.advance(e, 1, wps);
    assert(e.leaked);
  });
  test('扣血与死亡', () => {
    const e = TD.enemies.make('basic', 1);
    assert(!TD.enemies.hit(e, 10)); assertEq(e.hp, 20); assert(e.flash > 0);
    assert(TD.enemies.hit(e, 999)); assert(e.dead);
  });
})();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/run.js`
Expected: 新增 6 个失败

- [ ] **Step 3: 实现 js/enemies.js**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  TD.enemies = {
    buildWaypoints() {
      const T = cfg.TILE;
      const pts = cfg.PATH.map(([c, r]) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T }));
      const first = pts[0], last = pts[pts.length - 1];
      return [{ x: first.x - T, y: first.y }, ...pts, { x: last.x + T, y: last.y }];
    },
    make(type, id) {
      const d = cfg.ENEMIES[type];
      return {
        id, type, hp: d.hp, maxHp: d.hp, speed: d.speed, gold: d.gold, radius: d.radius,
        x: 0, y: 0, wp: 0, slow: 1, burnTime: 0, burnDps: 0, flash: 0,
        traveled: 0, dead: false, leaked: false, wobble: Math.random() * Math.PI * 2,
      };
    },
    advance(e, dt, wps) {
      if (e.dead || e.leaked) return;
      let dist = e.speed * e.slow * dt;
      while (dist > 0 && e.wp < wps.length - 1) {
        const t = wps[e.wp + 1];
        const dx = t.x - e.x, dy = t.y - e.y;
        const len = Math.hypot(dx, dy);
        if (len <= dist) { e.x = t.x; e.y = t.y; e.wp++; e.traveled += len; dist -= len; }
        else { e.x += dx / len * dist; e.y += dy / len * dist; e.traveled += dist; dist = 0; }
      }
      if (e.wp >= wps.length - 1) e.leaked = true;
    },
    hit(e, dmg) {
      if (e.dead) return false;
      e.hp -= dmg; e.flash = 0.12;
      if (e.hp <= 0) { e.dead = true; return true; }
      return false;
    },
  };
})();
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/run.js`
Expected: 20 通过, 0 失败

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 敌人模块——路点移动/减速/生命"
```

---

### Task 5: towers.js — 反应检测（游戏心脏）

**Files:**
- Modify: `js/towers.js`
- Test: `tests/test-towers.js`

**Interfaces:**
- Consumes: `TD.config`
- Produces:
  - `TD.towers.make(type,col,row,id) -> {id,type,col,row,cooldown:0,rateMult:1}`
  - `TD.towers.adjacent(a,b) -> bool`（曼哈顿距离 1，即四方向相邻）
  - `TD.towers.detectReactions(towers) -> {stirfries:[{oilId}], goos:[{flourId}], cakes:[{ids:[id,id,id]}]}`
    - 爆炒：油塔至少有一个相邻辣椒 → 该油塔成为火源（每油塔最多一条记录）
    - 勾芡：面粉塔至少有一个相邻冰 → 该面粉塔成为黏糊中心
    - 蛋糕：{蛋,面粉,辣椒} 三塔的相邻诱导子图连通（3 节点 ≥2 条边即连通）；贪心取不相交组合
  - `TD.towers.acquireTarget(tower, enemies, rangePx, cx, cy) -> enemy|null`（射程内 `traveled` 最大的存活敌人）

- [ ] **Step 1: 写失败测试 tests/test-towers.js**

```js
(function () {
  const mk = (type, c, r, id) => TD.towers.make(type, c, r, id);
  test('油+辣椒相邻 → 爆炒', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 2, 2)]);
    assertEq(r.stirfries, [{ oilId: 1 }]);
  });
  test('油+辣椒斜角 → 不反应', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 3, 2)]);
    assertEq(r.stirfries, []);
  });
  test('一个油挨两个辣椒也只算一个火源', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 2, 2), mk('chili', 1, 2, 3)]);
    assertEq(r.stirfries, [{ oilId: 1 }]);
  });
  test('面粉+冰相邻 → 勾芡', () => {
    const r = TD.towers.detectReactions([mk('flour', 5, 6, 1), mk('ice', 5, 7, 2)]);
    assertEq(r.goos, [{ flourId: 1 }]);
  });
  test('蛋糕：一字排开（蛋-面粉-辣椒）成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3)]);
    assertEq(r.cakes.length, 1);
    assertEq(r.cakes[0].ids.slice().sort((a, b) => a - b), [1, 2, 3]);
  });
  test('蛋糕：L 形也成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 1, 7, 2), mk('chili', 2, 7, 3)]);
    assertEq(r.cakes.length, 1);
  });
  test('蛋糕：三塔互不相邻不成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 3, 6, 2), mk('chili', 5, 6, 3)]);
    assertEq(r.cakes, []);
  });
  test('蛋糕与爆炒可以共存', () => {
    const r = TD.towers.detectReactions([
      mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3), mk('oil', 3, 7, 4),
    ]);
    assertEq(r.cakes.length, 1);
    assertEq(r.stirfries, [{ oilId: 4 }]);
  });
  test('优先攻击走得最远的敌人，射程外忽略', () => {
    const e1 = { id: 1, x: 10, y: 0, traveled: 100, dead: false, leaked: false };
    const e2 = { id: 2, x: 20, y: 0, traveled: 300, dead: false, leaked: false };
    const e3 = { id: 3, x: 999, y: 0, traveled: 900, dead: false, leaked: false };
    const t = TD.towers.acquireTarget(null, [e1, e2, e3], 500, 0, 0);
    assertEq(t.id, 2);
  });
})();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/run.js`
Expected: 新增 9 个失败

- [ ] **Step 3: 实现 js/towers.js**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  TD.towers = {
    make(type, col, row, id) {
      return { id, type, col, row, cooldown: 0, rateMult: 1 };
    },
    adjacent(a, b) { return Math.abs(a.col - b.col) + Math.abs(a.row - b.row) === 1; },
    detectReactions(towers) {
      const res = { stirfries: [], goos: [], cakes: [] };
      for (const t of towers) {
        if (t.type === 'oil' && towers.some(o => o.type === 'chili' && this.adjacent(t, o)))
          res.stirfries.push({ oilId: t.id });
        if (t.type === 'flour' && towers.some(o => o.type === 'ice' && this.adjacent(t, o)))
          res.goos.push({ flourId: t.id });
      }
      // 蛋糕：蛋+面粉+辣椒三塔连通（3 节点的相邻图有 ≥2 条边必连通），贪心取不相交组合
      const used = new Set();
      const byType = ty => towers.filter(t => t.type === ty && !used.has(t.id));
      for (const egg of byType('egg')) {
        let found = null;
        for (const fl of byType('flour')) {
          for (const ch of byType('chili')) {
            if (this.trioConnected([egg, fl, ch])) { found = [egg, fl, ch]; break; }
          }
          if (found) break;
        }
        if (found) {
          found.forEach(t => used.add(t.id));
          res.cakes.push({ ids: found.map(t => t.id) });
        }
      }
      return res;
    },
    trioConnected(trio) {
      let edges = 0;
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
          if (this.adjacent(trio[i], trio[j])) edges++;
      return edges >= 2; // 3 个节点、≥2 条边必然连通；0 或 1 条边必不连通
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

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/run.js`
Expected: 29 通过, 0 失败

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 塔模块——相邻反应检测（爆炒/勾芡/隐藏蛋糕）与索敌"
```

---

### Task 6: game.js — 仿真状态机（经济/波次/战斗/胜负）

**Files:**
- Modify: `js/game.js`
- Test: `tests/test-game.js`

**Interfaces:**
- Consumes: `TD.config`、`TD.grid.canPlace/center`、`TD.towers.*`、`TD.enemies.*`
- Produces:
  - `TD.game.create() -> state`：`{gold, leaks, phase:'PREP'|'COMBAT'|'WON'|'LOST', prepLeft, waveIndex:-1, time, nextId, towers[], enemies[], projectiles[], gooZones[], reactions, stirfryTimers{}, cakeGoldTimers{}, discovered{stirfry,goo,cake}, spawnQueue[], events[], waypoints}`
  - `TD.game.buyTower(state, type, col, row) -> bool`：校验金币/位置/阶段，成功则扣钱、放塔、重算反应、发 `place` 事件
  - `TD.game.skipPrep(state)`：PREP 阶段立刻开波
  - `TD.game.update(state, dt) -> events[]`：推进一帧，返回本帧事件
  - 事件类型（表现层依赖，字段必须一致）：
    `{type:'place',tower}`、`{type:'discover',recipe:'stirfry'|'goo'|'cake'}`、`{type:'wavestart',n,total}`、`{type:'prep',next}`、`{type:'shot',x,y,kind}`、`{type:'flame',x,y,tx,ty}`、`{type:'hit',x,y,kind}`、`{type:'kill',x,y,gold,enemyType}`、`{type:'cakeGold',x,y,amount}`、`{type:'leak',leaks}`、`{type:'won'}`、`{type:'lost'}`

- [ ] **Step 1: 写失败测试 tests/test-game.js**

```js
(function () {
  test('买塔扣钱并放置', () => {
    const s = TD.game.create();
    assert(TD.game.buyTower(s, 'egg', 0, 0));
    assertEq(s.gold, TD.config.START_GOLD - TD.config.TOWERS.egg.cost);
    assertEq(s.towers.length, 1);
  });
  test('钱不够买不了', () => {
    const s = TD.game.create(); s.gold = 10;
    assert(!TD.game.buyTower(s, 'chili', 0, 0));
    assertEq(s.towers.length, 0);
  });
  test('路径上不能放塔', () => {
    const s = TD.game.create();
    const [c, r] = TD.config.PATH[0];
    assert(!TD.game.buyTower(s, 'egg', c, r));
  });
  test('油+辣椒落地触发爆炒发现事件，且只发一次', () => {
    const s = TD.game.create();
    TD.game.buyTower(s, 'oil', 0, 0);
    s.events = [];
    TD.game.buyTower(s, 'chili', 1, 0);
    assert(s.events.some(e => e.type === 'discover' && e.recipe === 'stirfry'));
    s.gold = 999; s.events = [];
    TD.game.buyTower(s, 'oil', 0, 2);
    TD.game.buyTower(s, 'chili', 1, 2);
    assert(!s.events.some(e => e.type === 'discover'), '第二次不应再发现');
  });
  test('准备倒计时结束自动开波', () => {
    const s = TD.game.create();
    TD.game.update(s, TD.config.PREP_TIME + 0.1);
    assertEq(s.phase, 'COMBAT');
    assertEq(s.waveIndex, 0);
  });
  test('敌人按时间表出生', () => {
    const s = TD.game.create();
    TD.game.skipPrep(s);
    TD.game.update(s, 0.01);
    assertEq(s.enemies.length, 1);
  });
  test('杀敌得金币并发 kill 事件', () => {
    const s = TD.game.create();
    TD.game.skipPrep(s);
    TD.game.update(s, 0.01);
    const e = s.enemies[0];
    const before = s.gold;
    e.hp = 1; e.burnTime = 1; e.burnDps = 100; // 用灼烧烧死它
    const events = TD.game.update(s, 0.1);
    assert(events.some(ev => ev.type === 'kill'));
    assertEq(s.gold, before + TD.config.ENEMIES.basic.gold);
  });
  test('勾芡区让敌人减速', () => {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0;
    s.gooZones = [{ x: 100, y: 100, radius: 50 }];
    const e = TD.enemies.make('basic', 1);
    e.x = 100; e.y = 100;
    s.enemies.push(e);
    TD.game.update(s, 0.01);
    assertEq(e.slow, TD.config.REACTIONS.goo.slowMult);
  });
  test('漏怪到达上限判负', () => {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0;
    s.leaks = TD.config.LEAK_LIMIT - 1;
    const e = TD.enemies.make('basic', 99);
    const last = s.waypoints[s.waypoints.length - 1];
    e.x = last.x - 1; e.y = last.y; e.wp = s.waypoints.length - 2;
    s.enemies.push(e);
    const events = TD.game.update(s, 1);
    assertEq(s.phase, 'LOST');
    assert(events.some(ev => ev.type === 'lost'));
  });
  test('清完最后一波判胜', () => {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = TD.config.WAVES.length - 1;
    s.spawnQueue = []; s.enemies = [];
    const events = TD.game.update(s, 0.1);
    assertEq(s.phase, 'WON');
    assert(events.some(ev => ev.type === 'won'));
  });
})();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/run.js`
Expected: 新增 10 个失败

- [ ] **Step 3: 实现 js/game.js**

```js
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
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/run.js`
Expected: 39 通过, 0 失败

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 游戏仿真——经济/波次/战斗/反应生效/胜负判定"
```

---

### Task 7: effects.js — 粒子系统 + 补间动画

**Files:**
- Modify: `js/effects.js`
- Test: `tests/test-effects.js`

**Interfaces:**
- Consumes: 无（独立模块，draw 接收外部传入的 ctx）
- Produces:
  - `TD.fx.spawn(p)`：粒子字段 `{x,y,vx,vy,life,size,color,type?:'circle'|'text'|'emoji',text?,gravity?,drag?,glow?,shrink?,fade?,homing?,tx?,ty?}`
  - `TD.fx.burst(x,y,preset,n)`、`TD.fxPresets`：`fire/smoke/spark/goo/confetti`
  - `TD.fx.coinFly(x,y,tx,ty)`、`TD.fx.floatText(x,y,text,color)`
  - `TD.fx.tween(obj,props,dur,ease,onDone)`、`TD.fx.easeOutCubic(t)`、`TD.fx.easeOutBack(t)`
  - `TD.fx.addShake(power,dur)`、`TD.fx.shakeOffset()->{x,y}`
  - `TD.fx.update(dt)`、`TD.fx.draw(ctx)`、`TD.fx.reset()`

- [ ] **Step 1: 写失败测试 tests/test-effects.js**

```js
(function () {
  test('tween 线性推进并在结束时精确到达目标值', () => {
    TD.fx.reset();
    const o = { v: 0 };
    TD.fx.tween(o, { v: 10 }, 1, t => t);
    TD.fx.update(0.5); assert(Math.abs(o.v - 5) < 1e-6, '中途应为 5，实际 ' + o.v);
    TD.fx.update(0.6); assertEq(o.v, 10);
    assertEq(TD.fx.tweens.length, 0, '完成的 tween 应被清理');
  });
  test('tween 完成时回调 onDone 恰好一次', () => {
    TD.fx.reset();
    let calls = 0;
    TD.fx.tween({ v: 0 }, { v: 1 }, 0.2, t => t, () => calls++);
    TD.fx.update(0.3); TD.fx.update(0.3);
    assertEq(calls, 1);
  });
  test('粒子到寿命后被清理', () => {
    TD.fx.reset();
    TD.fx.spawn({ x: 0, y: 0, vx: 0, vy: 0, life: 0.5, size: 2, color: '#fff' });
    TD.fx.update(0.3); assertEq(TD.fx.particles.length, 1);
    TD.fx.update(0.3); assertEq(TD.fx.particles.length, 0);
  });
  test('抖动会随时间衰减到零', () => {
    TD.fx.reset();
    TD.fx.addShake(5, 0.2);
    const o1 = TD.fx.shakeOffset();
    assert(Math.abs(o1.x) <= 5 && Math.abs(o1.y) <= 5);
    TD.fx.update(0.3);
    assertEq(TD.fx.shakeOffset(), { x: 0, y: 0 });
  });
})();
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/run.js`
Expected: 新增 4 个失败

- [ ] **Step 3: 实现 js/effects.js**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  const fx = TD.fx = {
    particles: [], tweens: [], shakeT: 0, shakePow: 0,
    reset() { this.particles = []; this.tweens = []; this.shakeT = 0; this.shakePow = 0; },

    spawn(p) { p.age = 0; this.particles.push(p); return p; },
    burst(x, y, preset, n) { for (let i = 0; i < n; i++) this.spawn(TD.fxPresets[preset](x, y)); },
    coinFly(x, y, tx, ty) {
      this.spawn({ x, y, tx, ty, homing: true, life: 0.6, size: 18, type: 'emoji', text: '🪙', fade: false });
    },
    floatText(x, y, text, color) {
      this.spawn({ x, y, vx: 0, vy: -40, life: 0.9, size: 16, type: 'text', text, color: color || '#fff' });
    },

    tween(obj, props, dur, ease, onDone) {
      const from = {};
      for (const k in props) from[k] = obj[k];
      this.tweens.push({ obj, from, to: props, dur, t: 0, ease: ease || fx.easeOutCubic, onDone });
    },
    easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); },
    easeOutBack(t) { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },

    addShake(pow, dur) { this.shakePow = Math.max(this.shakePow, pow); this.shakeT = Math.max(this.shakeT, dur); },
    shakeOffset() {
      if (this.shakeT <= 0) return { x: 0, y: 0 };
      return { x: rnd(-1, 1) * this.shakePow, y: rnd(-1, 1) * this.shakePow };
    },

    update(dt) {
      this.shakeT -= dt;
      if (this.shakeT <= 0) { this.shakeT = 0; this.shakePow = 0; }
      for (const p of this.particles) {
        p.age += dt;
        if (p.homing) {
          const k = Math.min(1, p.age / p.life);
          p.x += (p.tx - p.x) * k * dt * 6;
          p.y += (p.ty - p.y) * k * dt * 6;
        } else {
          if (p.gravity) p.vy += p.gravity * dt;
          if (p.drag) { p.vx *= Math.max(0, 1 - p.drag * dt); p.vy *= Math.max(0, 1 - p.drag * dt); }
          p.x += p.vx * dt; p.y += p.vy * dt;
        }
      }
      this.particles = this.particles.filter(p => p.age < p.life);
      for (const tw of this.tweens) {
        tw.t += dt;
        const k = Math.min(1, tw.t / tw.dur), e = tw.ease(k);
        for (const key in tw.to) tw.obj[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * e;
        if (tw.t >= tw.dur && tw.onDone) { tw.onDone(); tw.onDone = null; }
      }
      this.tweens = this.tweens.filter(tw => tw.t < tw.dur);
    },

    draw(ctx) {
      for (const p of this.particles) {
        const k = 1 - p.age / p.life;
        ctx.save();
        ctx.globalAlpha = p.fade === false ? 1 : Math.max(0, k);
        if (p.glow) ctx.globalCompositeOperation = 'lighter';
        if (p.type === 'text' || p.type === 'emoji') {
          ctx.font = p.size + 'px sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if (p.color) ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, p.y);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.1, p.size * (p.shrink ? k : 1)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    },
  };

  TD.fxPresets = {
    fire: (x, y) => ({ x: x + rnd(-8, 8), y: y + rnd(-8, 8), vx: rnd(-30, 30), vy: rnd(-90, -30),
      life: rnd(0.4, 0.8), size: rnd(4, 9), color: pick(['#ff6b35', '#f7c531', '#ff3d00']),
      glow: true, shrink: true, drag: 1.5 }),
    smoke: (x, y) => ({ x: x + rnd(-6, 6), y, vx: rnd(-15, 15), vy: rnd(-40, -15),
      life: rnd(0.8, 1.4), size: rnd(6, 12), color: 'rgba(120,110,100,0.35)' }),
    spark: (x, y) => ({ x, y, vx: rnd(-120, 120), vy: rnd(-120, 120),
      life: rnd(0.2, 0.45), size: rnd(2, 4), color: '#fff2ae', glow: true, drag: 3 }),
    goo: (x, y) => ({ x: x + rnd(-10, 10), y: y + rnd(-6, 6), vx: rnd(-10, 10), vy: rnd(-25, -8),
      life: rnd(0.5, 0.9), size: rnd(3, 6), color: 'rgba(245,235,215,0.8)' }),
    confetti: (x, y) => ({ x, y, vx: rnd(-200, 200), vy: rnd(-350, -120), gravity: 500,
      life: rnd(1.2, 2.2), size: rnd(3, 6),
      color: pick(['#e74c3c', '#f1c40f', '#2ecc71', '#3498db', '#9b59b6']) }),
  };
})();
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node tests/run.js`
Expected: 43 通过, 0 失败

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 特效模块——粒子/补间/屏幕震动"
```

---

### Task 8: ui.js — HTML HUD 与交互（无 Canvas 也可独立验证）

**Files:**
- Modify: `js/ui.js`

**Interfaces:**
- Consumes: `TD.config`、`TD.grid.cellFromPixel/canPlace`、`TD.game.buyTower/skipPrep`
- Produces:
  - `TD.uiState = { selectedType: string|null, hoverCell: {col,row}|null }`（render 层读取用于高亮）
  - `TD.ui.init(onRestart)`：只调用一次，绑定塔栏/画布/键盘事件
  - `TD.ui.setState(state)`：换局时更新引用
  - `TD.ui.sync(state)`：每帧刷新金币/生命/波次/按钮可见性
  - `TD.ui.banner(text)` / `toast(html,cls)` / `gameOver(won)` / `hideOverlay()` / `goldPop()` / `refreshBar()`

- [ ] **Step 1: 实现 js/ui.js**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const $ = id => document.getElementById(id);
  TD.uiState = { selectedType: null, hoverCell: null };

  TD.ui = {
    state: null,
    setState(s) { this.state = s; TD.uiState.selectedType = null; TD.uiState.hoverCell = null; this.refreshBar(); },

    init(onRestart) {
      // 塔栏卡片
      const bar = $('towerBar');
      bar.innerHTML = '';
      for (const [key, d] of Object.entries(cfg.TOWERS)) {
        const btn = document.createElement('button');
        btn.className = 'towerCard';
        btn.dataset.type = key;
        btn.innerHTML =
          '<span class="emoji">' + d.emoji + '</span>' +
          '<span class="tname">' + d.name + '</span>' +
          '<span class="cost">💰' + d.cost + '</span>';
        btn.onclick = () => {
          if (this.state.gold < d.cost) { // 买不起：抖一下
            btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake');
            return;
          }
          TD.uiState.selectedType = TD.uiState.selectedType === key ? null : key;
          this.refreshBar();
        };
        bar.appendChild(btn);
      }

      // 画布交互
      const canvas = $('game');
      canvas.addEventListener('mousemove', ev => {
        const r = canvas.getBoundingClientRect();
        const x = (ev.clientX - r.left) * (canvas.width / r.width);
        const y = (ev.clientY - r.top) * (canvas.height / r.height);
        TD.uiState.hoverCell = TD.grid.cellFromPixel(x, y);
      });
      canvas.addEventListener('mouseleave', () => { TD.uiState.hoverCell = null; });
      canvas.addEventListener('click', () => {
        const sel = TD.uiState.selectedType, cell = TD.uiState.hoverCell;
        if (!sel || !cell) return;
        if (TD.game.buyTower(this.state, sel, cell.col, cell.row)) {
          if (this.state.gold < cfg.TOWERS[sel].cost) TD.uiState.selectedType = null; // 买不起下一座就自动取消
          this.refreshBar();
        }
      });
      canvas.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        TD.uiState.selectedType = null; this.refreshBar();
      });
      document.addEventListener('keydown', ev => {
        if (ev.key === 'Escape') { TD.uiState.selectedType = null; this.refreshBar(); }
      });

      $('startBtn').onclick = () => TD.game.skipPrep(this.state);
      $('restartBtn').onclick = onRestart;
    },

    refreshBar() {
      if (!this.state) return;
      document.querySelectorAll('.towerCard').forEach(b => {
        const d = cfg.TOWERS[b.dataset.type];
        b.classList.toggle('selected', TD.uiState.selectedType === b.dataset.type);
        b.classList.toggle('disabled', this.state.gold < d.cost);
      });
    },

    sync(s) {
      $('gold').textContent = '💰 ' + Math.floor(s.gold);
      $('lives').textContent = '❤️ ' + (cfg.LEAK_LIMIT - s.leaks);
      $('wave').textContent =
        s.phase === 'PREP' ? '⏳ 第 ' + (s.waveIndex + 2) + ' 波 ' + Math.ceil(s.prepLeft) + 's' :
        s.phase === 'COMBAT' ? '🍽️ 第 ' + (s.waveIndex + 1) + '/' + cfg.WAVES.length + ' 波' : '—';
      $('startBtn').style.visibility = s.phase === 'PREP' ? 'visible' : 'hidden';
      this.refreshBar();
    },

    goldPop() {
      const g = $('gold');
      g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop');
    },
    banner(text) {
      const b = $('banner');
      b.textContent = text;
      b.classList.remove('hidden', 'anim'); void b.offsetWidth; b.classList.add('anim');
    },
    toast(html, cls) {
      const t = document.createElement('div');
      t.className = 'toast ' + (cls || '');
      t.innerHTML = html;
      $('toasts').appendChild(t);
      setTimeout(() => t.remove(), 3200);
    },
    gameOver(won) {
      $('overlay').classList.remove('hidden');
      $('overlayTitle').textContent = won ? '🎉 大厨获胜！' : '😵 厨房沦陷…';
      $('overlayDesc').textContent = won ? '所有饿货都被喂（打）饱了！' : '溜进来的饿货太多啦，再试一次！';
    },
    hideOverlay() { $('overlay').classList.add('hidden'); },
  };
})();
```

- [ ] **Step 2: 运行既有测试（确保逻辑层不受影响）**

Run: `node tests/run.js`
Expected: 43 通过, 0 失败（ui.js 不在 Node 加载列表里）

- [ ] **Step 3: 浏览器手动验证**

打开 `index.html`，在控制台执行：

```js
TD.ui.init(() => location.reload());
TD.ui.setState(TD.game.create());
TD.ui.sync(TD.ui.state);
TD.ui.banner('测试横幅');
TD.ui.toast('🔥 测试 toast');
```

检查清单：
- 塔栏出现 5 张食材卡片（emoji + 名字 + 价格），带阴影和 hover 上浮
- 点辣椒卡 → 橙色边框选中态；再点取消；ESC 也能取消
- 冰卡（60）可选中；把 `TD.ui.state.gold = 20; TD.ui.sync(TD.ui.state)` 后所有卡变灰，点击会左右抖动
- 横幅"测试横幅"放大淡入淡出；toast 从顶部滑入 3 秒后消失
- `TD.ui.gameOver(true)` 弹出胜利卡片，`TD.ui.hideOverlay()` 收起
- 控制台无报错

- [ ] **Step 4: 提交**

```powershell
git add -A; git commit -m "feat: HUD/塔栏/交互——选卡摆塔、横幅、toast、结算弹窗"
```

---

### Task 9: render.js + main.js — 画面渲染与主循环（游戏首次完整可玩）

**Files:**
- Modify: `js/render.js`
- Modify: `js/main.js`

**Interfaces:**
- Consumes: `TD.config`、`TD.grid`、`TD.game`、`TD.fx`/`TD.fxPresets`、`TD.ui`、`TD.uiState`、Task 6 定义的全部事件类型
- Produces: `TD.render.init(canvas)`、`TD.render.draw(state, time)`；main.js 启动游戏并暴露 `TD._state`（调试用）

- [ ] **Step 1: 实现 js/render.js**

```js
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
        if (ok && d.range) {
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc((col + 0.5) * T, (row + 0.5) * T, d.range * T, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // 蛋糕成员金色光环
      for (const cake of s.reactions.cakes) {
        for (const id of cake.ids) {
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
        // 火源油塔角标
        if (s.reactions.stirfries.some(sf => sf.oilId === t.id)) {
          ctx.font = '16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('🔥', c.x + T * 0.28, c.y - T * 0.28);
        }
      }

      // 敌人（身体圆 + emoji 脸 + 摆动 + 受击闪白 + 血条）
      for (const e of s.enemies) {
        const d = cfg.ENEMIES[e.type];
        const wob = Math.sin(time * 10 + e.wobble) * 2.5;
        ctx.save();
        ctx.translate(e.x, e.y + wob);
        ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
        ctx.fillStyle = e.type === 'boss' ? '#b76ef0' : e.type === 'fast' ? '#7fd8f0' : '#f0a86e';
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
        if (e.burnTime > 0) {
          ctx.font = '13px sans-serif';
          ctx.fillText('🔥', e.radius * 0.7, -e.radius * 0.7);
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
```

- [ ] **Step 2: 实现 js/main.js（主循环 + 事件→特效桥接）**

```js
var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  let state, last = 0, time = 0, paused = false;

  const RECIPE_INFO = {
    stirfry: { emoji: '🔥', text: '发现新配方：爆炒！油遇辣椒，火力全开！' },
    goo:     { emoji: '🥣', text: '发现新配方：勾芡！面粉加冰，黏住饿货！' },
    cake:    { emoji: '🎂', text: '隐藏配方达成：蛋糕！周围食材士气大振，还会产金币！' },
  };

  function newGame() {
    state = TD.game.create();
    TD._state = state; // 调试入口
    TD.fx.reset();
    TD.ui.setState(state);
    TD.ui.hideOverlay();
    TD.ui.sync(state);
    TD.ui.banner('布置厨房，迎接饿货！');
  }

  function handleEvents(events) {
    const canvas = document.getElementById('game');
    for (const ev of events) {
      switch (ev.type) {
        case 'place': {
          const t = ev.tower;
          t.spawnScale = 0;
          TD.fx.tween(t, { spawnScale: 1 }, 0.35, TD.fx.easeOutBack);
          const c = TD.grid.center(t.col, t.row);
          TD.fx.burst(c.x, c.y, 'spark', 8);
          break;
        }
        case 'discover': {
          const info = RECIPE_INFO[ev.recipe];
          TD.ui.toast(info.emoji + ' ' + info.text, ev.recipe === 'cake' ? 'gold' : '');
          if (ev.recipe === 'cake') {
            for (let i = 0; i < 3; i++) TD.fx.burst(canvas.width / 2, canvas.height / 3, 'confetti', 40);
            TD.fx.addShake(4, 0.25);
          }
          break;
        }
        case 'flame': {
          // 从油塔到落点的火舌 + 落点爆燃
          const steps = 8;
          for (let i = 0; i < steps; i++) {
            const k = i / steps;
            TD.fx.burst(ev.x + (ev.tx - ev.x) * k, ev.y + (ev.ty - ev.y) * k, 'fire', 3);
          }
          TD.fx.burst(ev.tx, ev.ty, 'fire', 26);
          TD.fx.burst(ev.tx, ev.ty, 'smoke', 8);
          TD.fx.addShake(3, 0.18);
          break;
        }
        case 'hit': TD.fx.burst(ev.x, ev.y, 'spark', 5); break;
        case 'kill': {
          TD.fx.burst(ev.x, ev.y, 'spark', 10);
          // 死亡缩小消失：用一个上飘的 emoji 粒子表现
          TD.fx.spawn({ x: ev.x, y: ev.y, vx: 0, vy: -50, life: 0.4, size: 26,
            type: 'emoji', text: cfg.ENEMIES[ev.enemyType].emoji });
          TD.fx.floatText(ev.x, ev.y - 14, '+' + ev.gold, '#ffd54a');
          TD.fx.coinFly(ev.x, ev.y, 40, 10);
          TD.ui.goldPop();
          break;
        }
        case 'cakeGold': TD.fx.floatText(ev.x, ev.y - 20, '🎂 +' + ev.amount, '#ffd54a'); break;
        case 'leak': TD.fx.addShake(5, 0.2); break;
        case 'wavestart': TD.ui.banner('第 ' + ev.n + ' / ' + ev.total + ' 波 开饭！'); break;
        case 'prep': TD.ui.banner('这波守住了！布置一下厨房吧'); break;
        case 'won':
          TD.fx.burst(canvas.width / 2, canvas.height / 2, 'confetti', 120);
          TD.ui.gameOver(true);
          break;
        case 'lost': TD.ui.gameOver(false); break;
      }
    }
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0);
    last = ts;
    if (!paused) {
      time += dt;
      const events = TD.game.update(state, dt);
      handleEvents(events);
      TD.fx.update(dt);
      TD.render.draw(state, time);
      TD.ui.sync(state);
    }
    requestAnimationFrame(loop);
  }

  document.addEventListener('visibilitychange', () => { paused = document.hidden; });

  window.addEventListener('load', () => {
    TD.render.init(document.getElementById('game'));
    TD.ui.init(newGame);
    newGame();
    requestAnimationFrame(loop);
  });
})();
```

- [ ] **Step 3: 运行逻辑层测试（确保没破坏）**

Run: `node tests/run.js`
Expected: 43 通过, 0 失败

- [ ] **Step 4: 浏览器完整试玩验证**

打开 `index.html`，检查清单：
- 画布出现 768×512 木纹台面 + 浅色 S 形砧板路径 + 方向箭头
- 开场横幅"布置厨房，迎接饿货！"，HUD 显示 💰120 ❤️10、准备倒计时
- 选辣椒 → 悬停显示绿色高亮 + 虚线射程圈；路径格显示红色高亮且点击无效
- 放下塔有弹跳落地动画 + 火花；金币减少
- 放"油+辣椒"相邻 → 弹出"🔥 发现新配方：爆炒！"toast
- 点"开饭！"跳过倒计时，敌人 😋 从左侧进场、沿路扭动前进、有影子
- 辣椒/蛋塔发射发光子弹，命中有火花、敌人闪白、血条出现
- 爆炒油塔定期喷火舌，落点火焰粒子 + 冒烟 + 轻微屏幕震动，敌人带 🔥 灼烧标记持续掉血
- 敌人死亡：emoji 上飘消失 + "+8"金字 + 金币飞向左上 + HUD 金币弹跳
- 放"面粉+冰"相邻 → 出现奶白呼吸黏糊区，敌人经过明显变慢，toast 提示勾芡
- 摆出"蛋+面粉+辣椒"连通 → 金色 toast + 彩纸雨 + 三塔金色光环 + 周期"🎂 +5"
- 敌人漏出右侧：❤️ 减 1 + 屏幕震动；到 0 弹"厨房沦陷"
- 5 波打完弹"大厨获胜"+ 满屏彩纸；"再来一局"完整重置（金币/塔/敌人全清）
- 切到别的标签页再回来，游戏是暂停的，不会被偷袭
- 控制台无报错

- [ ] **Step 5: 提交**

```powershell
git add -A; git commit -m "feat: 渲染与主循环——游戏完整可玩"
```

---

### Task 10: 试玩调平衡 + 性能 + 最终验收

**Files:**
- Modify: `js/config.js`（仅数值微调）

**Interfaces:**
- Consumes: 全部模块
- Produces: 通过设计文档验收标准的最终 Demo

- [ ] **Step 1: 完整试玩 3 局并按下表调 config.js 数值**

试玩姿势：① 只用辣椒+蛋（无反应流）——**应该在第 3~4 波撑不住**（证明反应是必要的）；② 爆炒+勾芡流——**普通人摸索后应能通关**；③ 摆出蛋糕——**应感到明显轻松**。

| 症状 | 调整（只动 config.js） |
|------|------------------------|
| 第 1 波就被打穿 | `START_GOLD` +20，或 wave1 `count` -2 |
| 无反应流也能轻松通关 | 后期波 `count` +2~4，或 basic `hp` +5 |
| 爆炒不够"爽"/太弱 | `stirfry.burst` ±4、`interval` ∓0.3 |
| 勾芡感知不明显 | `goo.slowMult` 降到 0.3、`radius` +0.2 |
| 蛋糕没存在感 | `cake.rateMult` 升到 1.5、`goldAmount` +3 |
| 一局明显超过 6 分钟 | `PREP_TIME` 降到 6，各波 `interval` -0.1 |

每轮调整后重跑 `node tests/run.js` 确认仍全部通过。

- [ ] **Step 2: 性能验证（60fps）**

Chrome DevTools → 更多工具 → 渲染 → 勾选"帧渲染统计信息"。在第 5 波敌人最多 + 爆炒连发时观察 FPS。
Expected: 稳定 ≥ 55fps。若掉帧：检查是否有粒子数暴涨（`TD.fx.particles.length` 应 < 500），必要时把 `flame` 事件的 fire 粒子数从 26 降到 18。

- [ ] **Step 3: 对照设计文档逐条验收**

- [ ] 浏览器打开即玩，一局约 5 分钟，能赢能输
- [ ] 5 种食材、3 个反应全部生效
- [ ] 爆炒视觉冲击力：火舌 + 爆燃 + 震动 + 灼烧，让人想截图
- [ ] 蛋糕配方无任何 UI 提示，靠摆放发现；达成时彩纸 + 金色 toast
- [ ] 60 帧流畅
- [ ] 主观标准：敢把它发给同事说"来玩玩我做的游戏"

- [ ] **Step 4: 最终测试 + 提交**

Run: `node tests/run.js`
Expected: 43 通过, 0 失败

```powershell
git add -A; git commit -m "polish: 平衡调优与最终验收——可玩核心 Demo 完成"
```
