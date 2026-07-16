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
  test('爆米花：周期弹幕打射程内多个敌人', () => {
    const s = combatState();
    TD.game.buyTower(s, 'corn', 0, 0);
    TD.game.buyTower(s, 'oil', 1, 0);
    const e1 = addEnemy(s, 'basic', 60, 32);
    const e2 = addEnemy(s, 'basic', 90, 32);
    TD.game.update(s, 0.05);                       // 首周期立即（timer 从 0 起）
    assert(e1.hp < 30 && e2.hp < 30, '两个敌人都应被弹幕命中');
    assert(s.events.some(ev => ev.type === 'volley'));
  });
  test('冰糖葫芦：周期冻结范围内敌人', () => {
    const s = combatState();
    TD.game.buyTower(s, 'sugar', 0, 0);
    TD.game.buyTower(s, 'ice', 1, 0);
    const e = addEnemy(s, 'basic', 60, 32);
    TD.game.update(s, 0.05);
    assert(e.frozenT > 1, '应被冻结 1.5 秒');
    assert(s.events.some(ev => ev.type === 'freeze'));
    const x = e.x;
    TD.game.update(s, 0.5);
    assertEq(e.x, x, '冻结期间不移动');
  });
  test('披萨：全路径投掷，打 traveled 最高的敌人', () => {
    const s = combatState();
    TD.game.buyTower(s, 'cheese', 0, 0);
    TD.game.buyTower(s, 'flour', 1, 0);
    TD.game.buyTower(s, 'tomato', 2, 0);
    const far = addEnemy(s, 'basic', 700, 352);
    far.traveled = 900;
    const near = addEnemy(s, 'basic', -20, 96);
    TD.game.update(s, 0.05);
    assert(far.hp < 30, '最远敌人应被披萨命中');
    assert(s.events.some(ev => ev.type === 'pizza'));
  });
  test('鸳鸯火锅：冰/火交替全场生效', () => {
    const s = combatState();
    TD.game.buyTower(s, 'beef', 0, 0);
    TD.game.buyTower(s, 'chili', 1, 0);
    TD.game.buyTower(s, 'ice', 2, 0);
    // 三塔一字相连 → hotpot；同时 chili+ice 不构成任何配方，beef+chili 不构成 → 只有 hotpot 与（无）……
    // 注意 (1,0)辣椒+(2,0)冰 不在任何双塔配方里；(0,0)牛肉+(1,0)辣椒 也不在——正好隔离
    const e = addEnemy(s, 'basic', -20, 96);
    TD.game.update(s, 0.05);                       // 第一次触发：ice 模式
    assert(e.frozenT > 0, '首触发应冻结全场');
    assert(s.events.some(ev => ev.type === 'hotpot' && ev.mode === 'ice'));
    s.timers['hotpot:' + s.towers[0].id] = 0;      // 快进到下一周期
    s.events = [];
    TD.game.update(s, 0.05);
    assert(e.burnTime > 0, '第二次触发应点燃全场');
    assert(s.events.some(ev => ev.type === 'hotpot' && ev.mode === 'fire'));
  });
})();
