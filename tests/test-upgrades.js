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
