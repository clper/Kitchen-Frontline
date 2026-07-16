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
