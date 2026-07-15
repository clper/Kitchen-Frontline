(function () {
  test('卖塔按 SELL_RATE 返还并移除，发 sell 事件', () => {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    TD.game.buyTower(s, 'chili', 0, 0);   // 造价 50
    const id = s.towers[0].id;
    const gold = s.gold;
    assert(TD.game.sellTower(s, id));
    assertEq(s.gold, gold + Math.floor(50 * TD.config.SELL_RATE));
    assertEq(s.towers.length, 0);
    assert(s.events.some(ev => ev.type === 'sell' && ev.refund === 35));
  });
  test('卖掉辣椒爆炒熄灭、卖掉面粉勾芡区消失，图鉴不回退', () => {
    const s = TD.game.create();
    s.gold = 999;
    s.unlocked = Object.keys(TD.config.TOWERS);
    TD.game.buyTower(s, 'oil', 0, 0);
    TD.game.buyTower(s, 'chili', 1, 0);
    TD.game.buyTower(s, 'flour', 0, 2);
    TD.game.buyTower(s, 'ice', 1, 2);
    assertEq(s.reactions.length, 2);
    TD.game.sellTower(s, s.towers.find(t => t.type === 'chili').id);
    assert(!s.reactions.some(r => r.recipeId === 'stirfry'), '爆炒应熄灭');
    TD.game.sellTower(s, s.towers.find(t => t.type === 'flour').id);
    assertEq(s.gooZones.length, 0, '勾芡区应消失');
    assert(s.discovered.stirfry && s.discovered.goo, '已发现的配方图鉴不应回退');
  });
  test('不存在的塔或终局状态不能卖', () => {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    assert(!TD.game.sellTower(s, 999));
    TD.game.buyTower(s, 'egg', 0, 0);
    s.phase = 'WON';
    assert(!TD.game.sellTower(s, s.towers[0].id));
    assertEq(s.towers.length, 1);
  });
})();
