import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
}

function cleanSemver(raw) {
  const m = String(raw || '').trim().match(/^v?(\d+\.\d+\.\d+)/);
  return m ? m[1] : '1.5.10';
}

const pkg = readJson('package.json');
const version = cleanSemver(pkg.version);
const vTag = `v${version}`;
const updatedFiles = [];

// 1. Sync src-tauri/tauri.conf.json
const tauriConfPath = path.join(rootDir, 'src-tauri', 'tauri.conf.json');
if (fs.existsSync(tauriConfPath)) {
  const orig = fs.readFileSync(tauriConfPath, 'utf8');
  const conf = JSON.parse(orig);
  conf.version = version;
  const next = JSON.stringify(conf, null, 2) + '\n';
  if (next !== orig) {
    fs.writeFileSync(tauriConfPath, next, 'utf8');
    updatedFiles.push('src-tauri/tauri.conf.json');
  }
}

// 2. Sync src-tauri/Cargo.toml [package] version
const cargoPath = path.join(rootDir, 'src-tauri', 'Cargo.toml');
if (fs.existsSync(cargoPath)) {
  const orig = fs.readFileSync(cargoPath, 'utf8');
  const next = orig.replace(
    /(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m,
    `$1${version}$2`
  );
  if (next !== orig) {
    fs.writeFileSync(cargoPath, next, 'utf8');
    updatedFiles.push('src-tauri/Cargo.toml');
  }
}

// 3. Emit GITHUB_ENV variables for CI
const githubRepo = String(process.env.GITHUB_REPOSITORY || '').trim();
if (process.env.GITHUB_ENV) {
  const lines = [
    `APP_VER=${version}`,
    `VITE_APP_VERSION=${vTag}`
  ];
  if (githubRepo) lines.push(`VITE_GITHUB_REPO=${githubRepo}`);
  fs.appendFileSync(process.env.GITHUB_ENV, lines.join('\n') + '\n');
}

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\ntag=${vTag}\nchanged=${updatedFiles.length > 0}\n`);
}

console.log(JSON.stringify({ version, tag: vTag, updatedFiles }));
