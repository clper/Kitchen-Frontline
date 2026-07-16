(function () {
  test('买塔扣钱并放置', () => {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    assert(TD.game.buyTower(s, 'egg', 0, 0));
    assertEq(s.gold, TD.config.START_GOLD - TD.config.TOWERS.egg.cost);
    assertEq(s.towers.length, 1);
  });
  test('钱不够买不了', () => {
    const s = TD.game.create(); s.gold = 10;
    s.unlocked = Object.keys(TD.config.TOWERS);
    assert(!TD.game.buyTower(s, 'chili', 0, 0));
    assertEq(s.towers.length, 0);
  });
  test('路径上不能放塔', () => {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    const [c, r] = TD.config.PATH[0];
    assert(!TD.game.buyTower(s, 'egg', c, r));
  });
  test('油+辣椒落地触发爆炒发现事件，且只发一次', () => {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    TD.game.buyTower(s, 'oil', 0, 0);
    s.events = [];
    TD.game.buyTower(s, 'chili', 1, 0);
    assert(s.events.some(e => e.type === 'discover' && e.recipe === 'stirfry'));
    s.gold = 999; s.events = [];
    TD.game.buyTower(s, 'oil', 0, 2);
    TD.game.buyTower(s, 'chili', 1, 2);
    assert(!s.events.some(e => e.type === 'discover'), '第二次不应再发现');
  });
  test('准备倒计时结束自动开波', () => {
    const s = TD.game.create();
    TD.game.update(s, TD.config.PREP_TIME + 0.1);
    assertEq(s.phase, 'COMBAT');
    assertEq(s.waveIndex, 0);
  });
  test('敌人按时间表出生', () => {
    const s = TD.game.create();
    TD.game.skipPrep(s);
    TD.game.update(s, 0.01);
    assertEq(s.enemies.length, 1);
  });
  test('杀敌得金币并发 kill 事件', () => {
    const s = TD.game.create();
    TD.game.skipPrep(s);
    TD.game.update(s, 0.01);
    const e = s.enemies[0];
    const before = s.gold;
    e.hp = 1; e.burnTime = 1; e.burnDps = 100; // 用灼烧烧死它
    const events = TD.game.update(s, 0.1);
    assert(events.some(ev => ev.type === 'kill'));
    assertEq(s.gold, before + TD.config.ENEMIES.basic.gold);
  });
  test('勾芡区让敌人减速', () => {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0;
    s.gooZones = [{ x: 100, y: 100, radius: 50, slowMult: 0.4 }];
    const e = TD.enemies.make('basic', 1);
    e.x = 100; e.y = 100;
    s.enemies.push(e);
    TD.game.update(s, 0.01);
    assertEq(e.slow, 0.4);
  });
  test('漏怪到达上限判负', () => {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = 0;
    s.leaks = TD.config.LEAK_LIMIT - 1;
    const e = TD.enemies.make('basic', 99);
    const last = s.waypoints[s.waypoints.length - 1];
    e.x = last.x - 1; e.y = last.y; e.wp = s.waypoints.length - 2;
    s.enemies.push(e);
    const events = TD.game.update(s, 1);
    assertEq(s.phase, 'LOST');
    assert(events.some(ev => ev.type === 'lost'));
  });
  test('清完最后一波判胜', () => {
    const s = TD.game.create();
    s.phase = 'COMBAT'; s.waveIndex = TD.config.WAVES.length - 1;
    s.spawnQueue = []; s.enemies = [];
    const events = TD.game.update(s, 0.1);
    assertEq(s.phase, 'WON');
    assert(events.some(ev => ev.type === 'won'));
  });
})();
