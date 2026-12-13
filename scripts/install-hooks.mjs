import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

if (fs.existsSync(path.join(rootDir, '.git')) && fs.existsSync(path.join(rootDir, '.githooks'))) {
  try {
    execSync('git config core.hooksPath .githooks', { cwd: rootDir, stdio: 'ignore' });
    const hookFile = path.join(rootDir, '.githooks', 'pre-commit');
    if (fs.existsSync(hookFile)) {
      fs.chmodSync(hookFile, 0o755);
    }
    console.log('Configured git hooksPath -> .githooks');
  } catch (_) {}
}
