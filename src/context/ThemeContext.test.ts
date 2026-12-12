import test from 'node:test';
import assert from 'node:assert/strict';
import { getInitialTheme, resolveNextTheme } from './ThemeContext';

test('theme helpers toggle cleanly between light and dark', () => {
  assert.equal(getInitialTheme(), 'light');
  assert.equal(resolveNextTheme('light'), 'dark');
  assert.equal(resolveNextTheme('dark'), 'light');
});
