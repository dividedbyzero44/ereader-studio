import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');

if (!fs.existsSync(distDir)) {
  throw new Error('dist/ directory not found. Run "npm run build" first.');
}

const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0' };

function runGit(args, cwd = rootDir) {
  return execFileSync('git', args, {
    cwd,
    env: gitEnv,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

const originUrl = runGit(['remote', 'get-url', 'origin']);
const userName = runGit(['config', 'user.name']) || 'github-actions';
const userEmail = runGit(['config', 'user.email']) || 'noreply@github.com';

// Prevent GitHub Pages Jekyll from ignoring files/assets
fs.writeFileSync(path.join(distDir, '.nojekyll'), '');

const distGitDir = path.join(distDir, '.git');
if (fs.existsSync(distGitDir)) {
  fs.rmSync(distGitDir, { recursive: true, force: true });
}

try {
  runGit(['init', '-b', 'gh-pages'], distDir);
  runGit(['config', 'user.name', userName], distDir);
  runGit(['config', 'user.email', userEmail], distDir);
  runGit(['add', '-A'], distDir);
  runGit(['commit', '-m', 'chore: deploy Ereader converter to GitHub Pages'], distDir);
  execFileSync('git', ['push', '-f', originUrl, 'gh-pages'], {
    cwd: distDir,
    env: gitEnv,
    stdio: 'inherit',
  });
  console.log('Successfully pushed dist/ to gh-pages branch.');
} finally {
  if (fs.existsSync(distGitDir)) {
    fs.rmSync(distGitDir, { recursive: true, force: true });
  }
}
