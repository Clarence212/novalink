import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteCli = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const xamppPhp = 'C:/xampp/php/php.exe';
const phpExecutable = process.env.NOVALINK_PHP_BINARY || (existsSync(xamppPhp) ? xamppPhp : 'php');
const children = [];

const php = spawn(phpExecutable, ['-S', '127.0.0.1:8000', '-t', '.'], {
  cwd: projectRoot,
  stdio: 'inherit',
  windowsHide: true,
});
children.push(php);

php.on('error', (error) => {
  console.error(`Could not start the NovaLink PHP API: ${error.message}`);
  console.error('Install PHP or set NOVALINK_PHP_BINARY to the path of php.exe.');
});

const vite = spawn(process.execPath, [viteCli, '--strictPort'], {
  cwd: projectRoot,
  stdio: 'inherit',
  windowsHide: true,
});
children.push(vite);

vite.on('error', (error) => {
  console.error(`Could not start the NovaLink frontend: ${error.message}`);
  stop(1);
});

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill();
  }
  process.exitCode = code;
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stop(0));
}

vite.on('exit', (code) => stop(code ?? 1));
