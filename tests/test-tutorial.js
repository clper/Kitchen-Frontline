(function () {
  const T = TD.tutorial;
  test('第 1 步：摆输出塔推进到 1，非输出塔不推进', () => {
    const s = TD.game.create();
    assertEq(T.advance(0, { type: 'place', tower: { type: 'oil' } }, s), 0);
    assertEq(T.advance(0, { type: 'place', tower: { type: 'chili' } }, s), 1);
  });
  test('第 2 步：discover 推进；起手无双塔配方时摆第 2 塔即推进', () => {
    const s = TD.game.create();
    s.unlocked = ['chili', 'oil', 'ice'];     // 有爆炒可凑
    assertEq(T.advance(1, { type: 'place', tower: { type: 'oil' } }, s), 1, '有配方可凑时摆塔不推进');
    assertEq(T.advance(1, { type: 'discover', recipe: 'stirfry' }, s), 2);
    s.unlocked = ['beef', 'honey', 'sugar'];  // 凑不出任何双塔配方
    assertEq(T.comboHint(s.unlocked), null);
    assertEq(T.advance(1, { type: 'place', tower: { type: 'honey' } }, s), 2);
  });
  test('第 3 步 wavestart、第 4 步 draft、pick 完成', () => {
    const s = TD.game.create();
    assertEq(T.advance(2, { type: 'wavestart', n: 1 }, s), 3);
    assertEq(T.advance(3, { type: 'draft', options: [] }, s), 4);
    assertEq(T.advance(4, { type: 'pick', card: {} }, s), 5);
  });
  test('跳步容错：第 0/1 步收到 wavestart 直接到 3；draft 直接到 4', () => {
    const s = TD.game.create();
    assertEq(T.advance(0, { type: 'wavestart', n: 1 }, s), 3);
    assertEq(T.advance(1, { type: 'wavestart', n: 1 }, s), 3);
    assertEq(T.advance(1, { type: 'draft', options: [] }, s), 4);
  });
  test('完成态不再变化；无关事件不推进', () => {
    const s = TD.game.create();
    assertEq(T.advance(5, { type: 'wavestart' }, s), 5);
    assertEq(T.advance(0, { type: 'kill' }, s), 0);
    assertEq(T.advance(2, { type: 'discover' }, s), 2);
  });
  test('comboHint 找到起手可凑的双塔配方', () => {
    const h = TD.tutorial.comboHint(['chili', 'oil', 'milk']);
    assertEq(h.recipe.id, 'stirfry');
  });
})();
