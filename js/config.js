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
