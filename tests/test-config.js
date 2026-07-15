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
  test('每一波引用的敌人类型都存在', () => {
    for (const w of cfg.WAVES) for (const e of w.entries) assert(cfg.ENEMIES[e.type], e.type + ' 未定义');
  });
  test('初始金币买得起最便宜的反应组合（油+辣椒）', () => {
    assert(cfg.START_GOLD >= cfg.TOWERS.oil.cost + cfg.TOWERS.chili.cost);
  });
})();
