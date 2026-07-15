(function () {
  function combatState() {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0;
    s.unlocked = Object.keys(TD.config.TOWERS);
    return s;
  }
  test('汉堡怪死亡分裂成 2 个小面包，继承路径进度', () => {
    const s = combatState();
    const e = TD.enemies.make('burger', s.nextId++);
    e.x = 300; e.y = 96; e.wp = 4; e.traveled = 350;
    s.enemies.push(e);
    TD.game.dealDamage(s, e, 999, {});
    const buns = s.enemies.filter(x => x.type === 'bun');
    assertEq(buns.length, 2);
    assertEq(buns[0].wp, 4);
    assertEq(buns[0].traveled, 350);
    assert(s.events.some(ev => ev.type === 'split' && ev.count === 2));
  });
  test('Boss 每掉 25% 血召唤一群饿货（阈值只触发一次）', () => {
    const s = combatState();
    const b = TD.enemies.make('boss', s.nextId++);
    b.x = 300; b.y = 96;
    s.enemies.push(b);
    b.hp = b.maxHp * 0.7;                          // 跌破 0.75 阈值
    TD.game.update(s, 0.05);
    assertEq(s.enemies.filter(x => x.type === 'basic').length, 5);
    assert(s.events.some(ev => ev.type === 'summon'));
    TD.game.update(s, 0.05);                        // 不重复触发
    assertEq(s.enemies.filter(x => x.type === 'basic').length, 5);
    b.hp = b.maxHp * 0.2;                           // 一口气跌破 0.5 与 0.25 两档
    TD.game.update(s, 0.05);
    assertEq(s.enemies.filter(x => x.type === 'basic').length, 15);
  });
})();
