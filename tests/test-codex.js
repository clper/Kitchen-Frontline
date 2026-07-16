(function () {
  function fakeStorage(init) {
    const m = Object.assign({}, init);
    return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m };
  }
  test('init 空存储 → 全未发现', () => {
    TD.codex.init(fakeStorage());
    const d = TD.codex.data();
    assertEq(d.recipeFound, 0);
    assert(d.enemies.every(e => !e.discovered));
  });
  test('record 幂等且立即持久化', () => {
    const st = fakeStorage();
    TD.codex.init(st);
    TD.codex.record('recipe', 'stirfry');
    TD.codex.record('recipe', 'stirfry');
    assertEq(JSON.parse(st._m.kf_codex), { r: ['stirfry'], e: [] });
  });
  test('load 恢复历史记录', () => {
    TD.codex.init(fakeStorage({ kf_codex: '{"r":["cake"],"e":["boss"]}' }));
    assert(TD.codex.data().recipes.find(r => r.id === 'cake').discovered);
    assert(TD.codex.data().enemies.find(e => e.type === 'boss').discovered);
  });
  test('损坏 JSON 降级为空记录，不抛错', () => {
    TD.codex.init(fakeStorage({ kf_codex: '{oops' }));
    assertEq(TD.codex.data().recipeFound, 0);
  });
  test('storage 为 null（隐私模式）仍可记录，仅不持久化', () => {
    TD.codex.init(null);
    TD.codex.record('enemy', 'basic');
    assert(TD.codex.data().enemies.find(e => e.type === 'basic').discovered);
  });
  test('consume 消费 discover/seen 事件，无关事件忽略', () => {
    TD.codex.init(fakeStorage());
    TD.codex.consume([{ type: 'discover', recipe: 'goo' }, { type: 'seen', enemy: 'fast' }, { type: 'kill' }]);
    assert(TD.codex.data().recipes.find(r => r.id === 'goo').discovered);
    assert(TD.codex.data().enemies.find(e => e.type === 'fast').discovered);
  });
  test('打码：普通未发现露名字配料不露效果；隐藏未发现全遮', () => {
    TD.codex.init(fakeStorage());
    const d = TD.codex.data();
    const goo = d.recipes.find(r => r.id === 'goo');
    assertEq(goo.name, '勾芡');
    assertEq(goo.combo, ['🌾', '🧊']);
    assertEq(goo.desc, '？？？');
    const hot = d.recipes.find(r => r.id === 'hotpot');
    assertEq(hot.name, '???');
    assertEq(hot.emoji, '❓');
    assertEq(hot.combo, null);
  });
  test('data(s) 合并本局 s.discovered', () => {
    TD.codex.init(fakeStorage());
    const s = TD.game.create();
    s.discovered.pizza = true;
    const p = TD.codex.data(s).recipes.find(r => r.id === 'pizza');
    assert(p.discovered);
    assertEq(p.name, '披萨');
  });
  test('食材页 20 条全量可见且带 desc', () => {
    TD.codex.init(fakeStorage());
    const d = TD.codex.data();
    assertEq(d.ingredients.length, 20);
    assert(d.ingredients.every(i => i.name && i.emoji && i.desc && i.color && i.cost > 0));
  });
  TD.codex.init(null);   // 收尾：清空状态，避免污染其它测试文件
})();
