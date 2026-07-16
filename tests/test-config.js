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
})();

(function () {
  test('图鉴文案：食材/配方/敌人每条都有非空 desc', () => {
    const c = TD.config;
    assert(Object.values(c.TOWERS).every(d => typeof d.desc === 'string' && d.desc.length > 0), '食材缺 desc');
    assert(c.RECIPES.every(r => typeof r.desc === 'string' && r.desc.length > 0), '配方缺 desc');
    assert(Object.values(c.ENEMIES).every(d => typeof d.desc === 'string' && d.desc.length > 0), '敌人缺 desc');
  });
})();
