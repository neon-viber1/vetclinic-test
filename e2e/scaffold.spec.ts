import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('root package.json has the required scripts and workspaces', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  for (const s of ['build', 'test', 'e2e', 'dev']) expect(pkg.scripts[s]).toBeTruthy();
  expect(pkg.workspaces).toEqual(expect.arrayContaining(['api', 'web']));
});

test('.gitignore covers build and report output', () => {
  const ignore = readFileSync('.gitignore', 'utf8').split('\n');
  for (const p of ['node_modules', 'dist', 'playwright-report', 'test-results']) expect(ignore).toContain(p);
});

test('README documents install, run, test and e2e', () => {
  const readme = readFileSync('README.md', 'utf8');
  for (const s of ['npm install', 'npm run dev', 'npm test', 'npm run e2e']) expect(readme).toContain(s);
});
