(function () {
  const seqRng = vals => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
  function withRng(vals, fn) {
    const old = TD.game.rng;
    TD.game.rng = seqRng(vals);
    try { fn(); } finally { TD.game.rng = old; }
  }
  function freshState() {
    const s = TD.game.create();
    s.unlocked = ['chili', 'oil', 'flour'];
    return s;
  }
  test('三张卡同屏不重复', () => {
    for (let i = 0; i < 30; i++) {
      const opts = TD.cards.rollOptions(freshState());
      assertEq(opts.length, 3);
      const keys = opts.map(c => c.kind + ':' + (c.type || c.id));
      assertEq(new Set(keys).size, 3);
    }
  });
  test('食材卡只出未解锁的', () => {
    for (let i = 0; i < 30; i++) {
      const s = freshState();
      for (const c of TD.cards.rollOptions(s))
        if (c.kind === 'ingredient') assert(!s.unlocked.includes(c.type), c.type + ' 已解锁不该出现');
    }
  });
  test('没有输出类食材时保底第一张是输出食材', () => {
    const s = TD.game.create();
    s.unlocked = ['oil', 'flour', 'ice'];   // 无输出
    for (let i = 0; i < 10; i++) {
      const opts = TD.cards.rollOptions(s);
      assertEq(opts[0].kind, 'ingredient');
      assertEq(TD.config.TOWERS[opts[0].type].cls, 'output');
    }
  });
  test('食材全解锁后卡池只出强化/应急', () => {
    const s = TD.game.create();
    s.unlocked = Object.keys(TD.config.TOWERS);
    for (let i = 0; i < 20; i++)
      for (const c of TD.cards.rollOptions(s))
        assert(c.kind !== 'ingredient', '食材抽空后不应再出食材卡');
  });
  test('稀有度按注入随机数分层', () => {
    // rollOne 消耗 1 个随机数选类型，upgradeCard 内 rollRarity 消耗 1 个、选卡消耗 1 个
    // 前 3 个值是 dummy：TD.game.create() 内部 rollOpening() 会先消耗 3 次 rng()
    withRng([0.6, 0.01, 0.0, /* dummy(rollOpening) */ 0.6, 0.01, 0.0, 0.6, 0.1, 0.0, 0.6, 0.5, 0.0], () => {
      const s = TD.game.create();
      s.unlocked = Object.keys(TD.config.TOWERS);   // 强制走强化分支
      const one = TD.cards.rollOptions(s);
      assertEq(one[0].rarity, 'legend');   // 0.01 < 0.05
      assertEq(one[1].rarity, 'rare');     // 0.1 < 0.30
      assertEq(one[2].rarity, 'common');
    });
  });
  test('apply：食材卡解锁食材', () => {
    const s = freshState();
    TD.cards.apply(s, { kind: 'ingredient', type: 'corn' });
    assert(s.unlocked.includes('corn'));
  });
  test('apply：应急卡加班费 +80 金币', () => {
    const s = freshState();
    const g = s.gold;
    TD.cards.apply(s, { kind: 'emergency', id: 'overtime' });
    assertEq(s.gold, g + 80);
  });
})();
