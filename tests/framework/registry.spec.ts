import { test, expect } from '@playwright/test';
import { buildRegistry } from '../../src/utils/registry';

const spec = (title: string, tags = ['AC-01', 'smoke'], file = 'games/a.spec.ts') => ({
  title,
  tags,
  file,
});

test('FRAMEWORK_006: the registry lists scenario tests, sorted, without framework tests', () => {
  const suites = [
    { specs: [spec('GAME_002: second')], suites: [{ specs: [spec('GAME_001: first')] }] },
    { specs: [spec('FRAMEWORK_001: internal', [], 'framework\\b.spec.ts')] },
  ];
  expect(buildRegistry(suites)).toEqual([
    {
      id: 'GAME_001',
      title: 'first',
      file: 'games/a.spec.ts',
      criterion: 'AC-01',
      tags: ['smoke'],
    },
    {
      id: 'GAME_002',
      title: 'second',
      file: 'games/a.spec.ts',
      criterion: 'AC-01',
      tags: ['smoke'],
    },
  ]);
});

test('FRAMEWORK_007: the registry rejects missing or repeated details', () => {
  const build =
    (...specs: ReturnType<typeof spec>[]) =>
    () =>
      buildRegistry([{ specs }]);
  expect(build(spec('no id'))).toThrow('no ID');
  expect(build(spec('GAME_001: a'), spec('GAME_001: b'))).toThrow('more than once');
  expect(build(spec('GAME_001: a', ['smoke']))).toThrow('no acceptance criterion');
});
