(function () {
  test('waypoints 数量 = 路径格数 + 入口 + 出口', () => {
    assertEq(TD.enemies.buildWaypoints().length, TD.config.PATH.length + 2);
  });
  test('敌人沿直线按速度前进', () => {
    const wps = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0;
    TD.enemies.advance(e, 1, wps); // basic 速度 60
    assertEq(Math.round(e.x), 60); assertEq(e.y, 0);
  });
  test('敌人能拐弯（路程守恒）', () => {
    const wps = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 100 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0;
    TD.enemies.advance(e, 1, wps); // 走 60px：50 直行 + 10 下拐
    assertEq(Math.round(e.x), 50); assertEq(Math.round(e.y), 10);
  });
  test('减速生效', () => {
    const wps = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0; e.slow = 0.5;
    TD.enemies.advance(e, 1, wps);
    assertEq(Math.round(e.x), 30);
  });
  test('走到终点标记漏怪', () => {
    const wps = [{ x: 0, y: 0 }, { x: 30, y: 0 }];
    const e = TD.enemies.make('basic', 1); e.x = 0; e.y = 0;
    TD.enemies.advance(e, 1, wps);
    assert(e.leaked);
  });
  test('扣血与死亡', () => {
    const e = TD.enemies.make('basic', 1);
    assert(!TD.enemies.hit(e, 10)); assertEq(e.hp, 20); assert(e.flash > 0);
    assert(TD.enemies.hit(e, 999)); assert(e.dead);
  });
  test('moveBack 沿路径后退且不越过起点', () => {
    const wps = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    const e = TD.enemies.make('basic', 1);
    e.x = 100; e.y = 30; e.wp = 1; e.traveled = 130;
    TD.enemies.moveBack(e, 50, wps);      // 后退 50：30 回拐角 + 20 沿横段
    assertEq([Math.round(e.x), Math.round(e.y), e.wp], [80, 0, 0]);
    assertEq(e.traveled, 80);
    TD.enemies.moveBack(e, 999, wps);     // 超量后退钳制在起点
    assertEq([e.x, e.y, e.wp], [0, 0, 0]);
  });
  test('isImmune 读取敌人定义', () => {
    const e = TD.enemies.make('basic', 1);
    assert(!TD.enemies.isImmune(e, 'decoy'));
  });
})();
