(function () {
  function combatState() {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0; s.gold = 99999;
    s.unlocked = Object.keys(TD.config.TOWERS);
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
    s.draftOptions = null;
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
