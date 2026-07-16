(function () {
  function clearedWaveState(waveIndex) {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    s.phase = 'COMBAT'; s.waveIndex = waveIndex;
    s.spawnQueue = []; s.enemies = [];
    return s;
  }
  test('非最后一波清完进 DRAFT 并发 draft 事件', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    assertEq(s.phase, 'DRAFT');
    assertEq(s.draftOptions.length, 3);
    assert(s.events.some(ev => ev.type === 'draft' && ev.options.length === 3));
  });
  test('最后一波清完直接 WON 不进 DRAFT', () => {
    const s = clearedWaveState(TD.config.WAVES.length - 1);
    TD.game.update(s, 0.05);
    assertEq(s.phase, 'WON');
  });
  test('DRAFT 期间 update 冻结（不倒计时不出怪）', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    const t = s.time;
    TD.game.update(s, 5);
    assertEq(s.phase, 'DRAFT');
    assertEq(s.time, t, 'DRAFT 中时间不应推进');
  });
  test('pickCard 应用卡片并转 PREP', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    s.events = [];
    assert(TD.game.pickCard(s, 0));
    assertEq(s.phase, 'PREP');
    assertEq(s.draftOptions, null);
    assert(!TD.game.pickCard(s, 0), '非 DRAFT 阶段不能再选');
  });
  test('skipDraft 换 30 金币', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    const g = s.gold;
    assert(TD.game.skipDraft(s));
    assertEq(s.gold, g + 30);
    assertEq(s.phase, 'PREP');
  });
  test('C1 集成时序：间帧 pickCard 的事件被下一帧 update 携带', () => {
    const s = clearedWaveState(0);
    TD.game.update(s, 0.05);
    s.events = [];                          // 模拟 main 消费后清空
    TD.game.pickCard(s, 0);                 // 间帧 UI 调用
    const events = TD.game.update(s, 0.05); // 下一帧
    assert(events.some(ev => ev.type === 'pick'), 'pick 事件应存活到下一帧');
  });
})();
