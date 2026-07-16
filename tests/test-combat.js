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
  test('护甲减半直接伤害；穿甲(pierce)无视护甲', () => {
    const s = combatState();
    const e = addEnemy(s, 'tank', 100, 100);      // hp 90, armor 0.5
    TD.game.dealDamage(s, e, 20, {});
    assertEq(e.hp, 80);
    TD.game.dealDamage(s, e, 20, { pierce: true });
    assertEq(e.hp, 60);
  });
  test('破防后伤害乘 1.25（在护甲之后结算）', () => {
    const s = combatState();
    const e = addEnemy(s, 'tank', 100, 100);
    TD.game.applyOnHit(s, e, [{ kind: 'armorBreak', mult: 1.25, time: 3 }]);
    TD.game.dealDamage(s, e, 20, {});             // 20*0.5*1.25 = 12.5
    assertEq(e.hp, 77.5);
  });
  test('腐蚀 DoT 穿甲掉血且到时停止', () => {
    const s = combatState();
    const e = addEnemy(s, 'tank', -32, 96);       // 放在入口原地测 DoT
    TD.game.applyOnHit(s, e, [{ kind: 'corrode', dps: 10, time: 1 }]);
    TD.game.update(s, 0.5);
    assert(Math.abs(e.hp - 85) < 0.5, '0.5 秒应掉约 5 血，实际 hp=' + e.hp);
    TD.game.update(s, 1.0);
    const hpAfter = e.hp;
    TD.game.update(s, 1.0);
    assert(Math.abs(e.hp - hpAfter) < 0.01, '腐蚀结束后不应继续掉血');
  });
  test('溅射：落点半径内的敌人都受伤', () => {
    const s = combatState();
    const e1 = addEnemy(s, 'basic', 100, 100);
    const e2 = addEnemy(s, 'basic', 120, 100);    // 距 20px < 0.8格=51px
    const e3 = addEnemy(s, 'basic', 400, 100);
    TD.game.impact(s, { damage: 10, splashPx: 51, bounce: 0, onHit: [], hitIds: [], kind: 'tomato' }, e1);
    assertEq([e1.hp, e2.hp, e3.hp], [20, 20, 30]);
  });
  test('弹跳：命中后弹向邻近的下一个敌人（伤害衰减）', () => {
    const s = combatState();
    const e1 = addEnemy(s, 'basic', 100, 100);
    const e2 = addEnemy(s, 'basic', 150, 100);    // 50px < 1.5格
    TD.game.impact(s, { damage: 10, splashPx: 0, bounce: 1, bounceDecay: 0.7, onHit: [], hitIds: [], kind: 'shrimp' }, e1);
    assertEq(e1.hp, 20);
    assertEq(s.projectiles.length, 1, '应生成一发弹跳子弹');
    assertEq(s.projectiles[0].targetId, e2.id);
    assertEq(s.projectiles[0].damage, 7);
    assertEq(s.projectiles[0].bounce, 0);
  });
  test('命中减速：hitSlow 生效并计时消退', () => {
    const s = combatState();
    const e = addEnemy(s, 'basic', -32, 96);
    TD.game.applyOnHit(s, e, [{ kind: 'slow', mult: 0.6, time: 1 }]);
    TD.game.update(s, 0.1);
    assertEq(e.slow, 0.6);
    TD.game.update(s, 1.2);
    TD.game.update(s, 0.1);
    assertEq(e.slow, 1);
  });
  test('溅射+弹跳组合不会重复命中链上已打过的敌人', () => {
    const s = combatState();
    const e1 = addEnemy(s, 'basic', 100, 100);
    const e2 = addEnemy(s, 'basic', 130, 100);
    TD.game.impact(s, { damage: 10, splashPx: 51, bounce: 1, bounceDecay: 1,
                        onHit: [], hitIds: [], kind: 'test' }, e1);
    // 第一跳：e1、e2 都在溅射内 → 各扣 10
    assertEq([e1.hp, e2.hp], [20, 20]);
    const p2 = s.projectiles[0];
    TD.game.impact(s, p2, s.enemies.find(e => e.id === p2.targetId));
    // 第二跳目标是 e2，其溅射不得再伤到 hitIds 里的 e1
    assertEq(e1.hp, 20, 'e1 不应被二次命中');
    assertEq(e2.hp, 10);
  });
})();
