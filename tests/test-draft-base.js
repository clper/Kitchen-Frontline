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
