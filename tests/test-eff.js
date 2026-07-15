(function () {
  function setup(list) {
    const s = TD.game.create();
    s.gold = 99999;
    s.unlocked = Object.keys(TD.config.TOWERS);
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
    const s = setup([['salt', 0, 0], ['chili', 1, 0], ['egg', 0, 6]]);
    assertEq(towerAt(s, 1, 0).eff.dmgMult, 1.15);
    assertEq(towerAt(s, 0, 6).eff.dmgMult, 1);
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
