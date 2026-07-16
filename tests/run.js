// 极简测试跑道：node tests/run.js
const fs = require('fs'), path = require('path');

globalThis.__results = { passed: 0, failed: 0 };
globalThis.test = function (name, fn) {
  try { fn(); __results.passed++; console.log('  ✓ ' + name); }
  catch (e) { __results.failed++; console.log('  ✗ ' + name); console.log('      ' + e.message); }
};
globalThis.assert = function (cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); };
globalThis.assertEq = function (actual, expected, msg) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error((msg || 'not equal') + '\n      期望: ' + b + '\n      实际: ' + a);
};

// 按依赖顺序加载逻辑层（这些文件不得依赖 DOM）
for (const f of ['config', 'grid', 'enemies', 'towers', 'effects', 'cards', 'game', 'codex', 'tutorial']) {
  const p = path.join(__dirname, '..', 'js', f + '.js');
  if (fs.existsSync(p)) require(p);
}
// 自动加载所有 test-*.js
for (const f of fs.readdirSync(__dirname).sort()) {
  if (/^test-.*\.js$/.test(f)) require(path.join(__dirname, f));
}
console.log('\n共 ' + __results.passed + ' 通过, ' + __results.failed + ' 失败');
process.exit(__results.failed ? 1 : 0);
