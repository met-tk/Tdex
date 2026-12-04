import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

function runGit(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function getGitConfigSafe(key) {
  try {
    return runGit(['config', '--get', key], rootDir);
  } catch {
    return '';
  }
}

function main() {
  const remoteUrl = runGit(['remote', 'get-url', 'origin'], rootDir);
  if (!remoteUrl) {
    throw new Error('Missing git remote "origin".');
  }

  console.log('[deploy] Building production bundle...');
  execFileSync(process.execPath, [viteBin, 'build'], {
    cwd: rootDir,
    stdio: 'inherit',
  });

  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('Build completed without dist/index.html');
  }

  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdex-gh-pages-'));
  try {
    fs.cpSync(distDir, stageDir, { recursive: true });
    fs.writeFileSync(path.join(stageDir, '.nojekyll'), '', 'utf8');

    execFileSync('git', ['init', '-b', 'gh-pages'], { cwd: stageDir, stdio: 'inherit' });

    const userName = getGitConfigSafe('user.name');
    const userEmail = getGitConfigSafe('user.email');
    if (userName) execFileSync('git', ['config', 'user.name', userName], { cwd: stageDir });
    if (userEmail) execFileSync('git', ['config', 'user.email', userEmail], { cwd: stageDir });

    execFileSync('git', ['add', '-A'], { cwd: stageDir, stdio: 'inherit' });
    execFileSync('git', ['commit', '-m', 'Deploy Tdex static build to gh-pages'], {
      cwd: stageDir,
      stdio: 'inherit',
    });

    console.log(`[deploy] Pushing dist/ to gh-pages on ${remoteUrl}...`);
    execFileSync('git', ['push', '--force', remoteUrl, 'gh-pages:gh-pages'], {
      cwd: stageDir,
      stdio: 'inherit',
    });
    console.log('[deploy] Done.');
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

main();
