(function () {
  const mk = (type, c, r, id) => TD.towers.make(type, c, r, id);
  const find = (list, id) => list.filter(i => i.recipeId === id);
  test('油+辣椒相邻 → 爆炒实例（锚点=油）', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 2, 2)]);
    assertEq(find(r, 'stirfry').length, 1);
    assertEq(find(r, 'stirfry')[0].anchorId, 1);
  });
  test('油+辣椒斜角 → 无实例', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 3, 2)]);
    assertEq(r, []);
  });
  test('一个油挨两个辣椒也只算一个爆炒', () => {
    const r = TD.towers.detectReactions([mk('oil', 2, 2, 1), mk('chili', 3, 2, 2), mk('chili', 1, 2, 3)]);
    assertEq(find(r, 'stirfry').length, 1);
  });
  test('面粉+冰相邻 → 勾芡（锚点=面粉）', () => {
    const r = TD.towers.detectReactions([mk('flour', 5, 6, 1), mk('ice', 5, 7, 2)]);
    assertEq(find(r, 'goo')[0].anchorId, 1);
  });
  test('蛋糕：一字排开成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3)]);
    assertEq(find(r, 'cake').length, 1);
    assertEq(find(r, 'cake')[0].ids.slice().sort((a, b) => a - b), [1, 2, 3]);
  });
  test('蛋糕：L 形也成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 1, 7, 2), mk('chili', 2, 7, 3)]);
    assertEq(find(r, 'cake').length, 1);
  });
  test('蛋糕：三塔互不相邻不成立', () => {
    const r = TD.towers.detectReactions([mk('egg', 1, 6, 1), mk('flour', 3, 6, 2), mk('chili', 5, 6, 3)]);
    assertEq(find(r, 'cake'), []);
  });
  test('两套蛋糕材料 → 两个不相交实例', () => {
    const r = TD.towers.detectReactions([
      mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3),
      mk('egg', 1, 0, 4), mk('flour', 2, 0, 5), mk('chili', 3, 0, 6),
    ]);
    assertEq(find(r, 'cake').length, 2);
  });
  test('蛋糕与爆炒可以共存', () => {
    const r = TD.towers.detectReactions([
      mk('egg', 1, 6, 1), mk('flour', 2, 6, 2), mk('chili', 3, 6, 3), mk('oil', 3, 7, 4),
    ]);
    assertEq(find(r, 'cake').length, 1);
    assertEq(find(r, 'stirfry')[0].anchorId, 4);
  });
  test('优先攻击走得最远的敌人，射程外忽略', () => {
    const e1 = { id: 1, x: 10, y: 0, traveled: 100, dead: false, leaked: false };
    const e2 = { id: 2, x: 20, y: 0, traveled: 300, dead: false, leaked: false };
    const e3 = { id: 3, x: 999, y: 0, traveled: 900, dead: false, leaked: false };
    assertEq(TD.towers.acquireTarget(null, [e1, e2, e3], 500, 0, 0).id, 2);
  });
})();
