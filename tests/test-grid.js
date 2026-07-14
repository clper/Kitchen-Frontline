(function () {
  test('路径格不可摆放', () => {
    const [c, r] = TD.config.PATH[0];
    assert(!TD.grid.canPlace([], c, r));
  });
  test('空白格可摆放', () => { assert(TD.grid.canPlace([], 0, 0)); });
  test('已占用格不可摆放', () => { assert(!TD.grid.canPlace([{ col: 0, row: 0 }], 0, 0)); });
  test('越界不可摆放', () => {
    assert(!TD.grid.canPlace([], -1, 0));
    assert(!TD.grid.canPlace([], TD.config.COLS, 0));
  });
  test('center 是格子中心像素', () => { assertEq(TD.grid.center(0, 0), { x: 32, y: 32 }); });
  test('cellFromPixel 像素转格子，界外返回 null', () => {
    assertEq(TD.grid.cellFromPixel(70, 70), { col: 1, row: 1 });
    assertEq(TD.grid.cellFromPixel(-5, 10), null);
  });
  test('neighbors 只返回界内四邻', () => {
    assertEq(TD.grid.neighbors(0, 0).length, 2);
    assertEq(TD.grid.neighbors(5, 4).length, 4);
  });
})();
