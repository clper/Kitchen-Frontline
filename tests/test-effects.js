(function () {
  test('tween 线性推进并在结束时精确到达目标值', () => {
    TD.fx.reset();
    const o = { v: 0 };
    TD.fx.tween(o, { v: 10 }, 1, t => t);
    TD.fx.update(0.5); assert(Math.abs(o.v - 5) < 1e-6, '中途应为 5，实际 ' + o.v);
    TD.fx.update(0.6); assertEq(o.v, 10);
    assertEq(TD.fx.tweens.length, 0, '完成的 tween 应被清理');
  });
  test('tween 完成时回调 onDone 恰好一次', () => {
    TD.fx.reset();
    let calls = 0;
    TD.fx.tween({ v: 0 }, { v: 1 }, 0.2, t => t, () => calls++);
    TD.fx.update(0.3); TD.fx.update(0.3);
    assertEq(calls, 1);
  });
  test('粒子到寿命后被清理', () => {
    TD.fx.reset();
    TD.fx.spawn({ x: 0, y: 0, vx: 0, vy: 0, life: 0.5, size: 2, color: '#fff' });
    TD.fx.update(0.3); assertEq(TD.fx.particles.length, 1);
    TD.fx.update(0.3); assertEq(TD.fx.particles.length, 0);
  });
  test('抖动会随时间衰减到零', () => {
    TD.fx.reset();
    TD.fx.addShake(5, 0.2);
    const o1 = TD.fx.shakeOffset();
    assert(Math.abs(o1.x) <= 5 && Math.abs(o1.y) <= 5);
    TD.fx.update(0.3);
    assertEq(TD.fx.shakeOffset(), { x: 0, y: 0 });
  });
})();
