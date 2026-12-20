import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function parseVersion(ver) {
  const m = String(ver || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!m) return { major: 1, minor: 5, patch: 0 };
  return {
    major: parseInt(m[1], 10) || 0,
    minor: parseInt(m[2], 10) || 0,
    patch: parseInt(m[3], 10) || 0
  };
}

function formatVersion({ major, minor, patch }) {
  return `${major}.${minor}.${patch}`;
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  return pa.patch - pb.patch;
}

function bumpVersion(ver, kind = 'patch') {
  const p = parseVersion(ver);
  if (kind === 'major') return formatVersion({ major: p.major + 1, minor: 0, patch: 0 });
  if (kind === 'minor') return formatVersion({ major: p.major, minor: p.minor + 1, patch: 0 });
  return formatVersion({ major: p.major, minor: p.minor, patch: p.patch + 1 });
}

function computeVersionCode(ver) {
  const p = parseVersion(ver);
  // Deterministic strictly increasing Android versionCode (e.g. 1.5.0 -> 10500)
  return (p.major * 10000) + (p.minor * 100) + p.patch;
}

function replaceIfExists(relPath, replacer) {
  const abs = path.join(rootDir, relPath);
  if (!fs.existsSync(abs)) return false;
  const orig = fs.readFileSync(abs, 'utf8');
  const next = replacer(orig);
  if (next !== orig) {
    fs.writeFileSync(abs, next, 'utf8');
    return true;
  }
  return false;
}

function syncAllFiles(version) {
  const cleanVer = formatVersion(parseVersion(version));
  const vTag = `v${cleanVer}`;
  const versionCode = computeVersionCode(cleanVer);
  const updatedFiles = [];

  // 1. package.json & package-lock.json
  if (replaceIfExists('package.json', (raw) => {
    const pkg = JSON.parse(raw);
    pkg.version = cleanVer;
    return JSON.stringify(pkg, null, 2) + '\n';
  })) updatedFiles.push('package.json');

  if (replaceIfExists('package-lock.json', (raw) => {
    const lock = JSON.parse(raw);
    lock.version = cleanVer;
    if (lock.packages && lock.packages['']) {
      lock.packages[''].version = cleanVer;
    }
    return JSON.stringify(lock, null, 2) + '\n';
  })) updatedFiles.push('package-lock.json');

  // 2. sw.js
  if (replaceIfExists('sw.js', (raw) =>
    raw.replace(/const\s+APP_VERSION\s*=\s*['"`]v?\d+\.\d+\.\d+['"`]\s*;/, `const APP_VERSION = '${vTag}';`)
  )) updatedFiles.push('sw.js');

  // 3. js/pwa-numpad.js
  if (replaceIfExists('js/pwa-numpad.js', (raw) =>
    raw.replace(/const\s+APP_VERSION\s*=\s*['"`]v?\d+\.\d+\.\d+['"`]\s*;/, `const APP_VERSION = '${vTag}';`)
  )) updatedFiles.push('js/pwa-numpad.js');

  // 4. index.html
  if (replaceIfExists('index.html', (raw) => {
    let out = raw.replace(
      /(<span\s+id=["']app-installed-version["']>)v?\d+\.\d+\.\d+(<\/span>)/g,
      `$1${vTag}$2`
    );
    out = out.replace(/(\.\/js\/[a-zA-Z0-9._-]+\.js\?v=)\d+\.\d+\.\d+/g, `$1${cleanVer}`);
    return out;
  })) updatedFiles.push('index.html');

  // 5. Fallback strings in manual & export modules
  if (replaceIfExists('js/manual-book.js', (raw) =>
    raw
      .replace(/return\s+['"`]v\d+\.\d+\.\d+['"`];/, `return '${vTag}';`)
      .replace(/meta\.version\s*\|\|\s*['"`]v\d+\.\d+\.\d+['"`]/g, `meta.version || '${vTag}'`)
  )) updatedFiles.push('js/manual-book.js');

  if (replaceIfExists('js/manual-diagrams.js', (raw) =>
    raw.replace(/meta\?\.version\s*\|\|\s*['"`]v\d+\.\d+\.\d+['"`]/g, `meta?.version || '${vTag}'`)
  )) updatedFiles.push('js/manual-diagrams.js');

  if (replaceIfExists('js/import-export.js', (raw) =>
    raw.replace(/md\.meta\?\.version\s*\|\|\s*['"`]v\d+\.\d+\.\d+['"`]/g, `md.meta?.version || '${vTag}'`)
  )) updatedFiles.push('js/import-export.js');

  // 6. android/app/build.gradle
  if (replaceIfExists('android/app/build.gradle', (raw) => {
    let out = raw.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
    out = out.replace(/versionName\s+["'][^"']+["']/, `versionName "${cleanVer}"`);
    return out;
  })) updatedFiles.push('android/app/build.gradle');

  // 7. android/app/src/main/res/values/strings.xml
  if (replaceIfExists('android/app/src/main/res/values/strings.xml', (raw) =>
    raw.replace(/(<string\s+name=["']app_version["']>)[^<]*(<\/string>)/, `$1${vTag}$2`)
  )) updatedFiles.push('android/app/src/main/res/values/strings.xml');

  // 8. src-tauri/tauri.conf.json & src-tauri/Cargo.toml
  if (replaceIfExists('src-tauri/tauri.conf.json', (raw) => {
    const conf = JSON.parse(raw);
    conf.version = cleanVer;
    return JSON.stringify(conf, null, 2) + '\n';
  })) updatedFiles.push('src-tauri/tauri.conf.json');

  if (replaceIfExists('src-tauri/Cargo.toml', (raw) =>
    raw.replace(/(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m, `$1${cleanVer}$2`)
  )) updatedFiles.push('src-tauri/Cargo.toml');

  return { version: cleanVer, tag: vTag, versionCode, updatedFiles };
}

function getLatestGitTag() {
  try {
    const raw = execSync('git tag -l "v*" --sort=-v:refname', { cwd: rootDir, encoding: 'utf8' }).trim();
    const first = raw.split(/\r?\n/).find(t => /^v\d+\.\d+\.\d+$/.test(t.trim()));
    return first ? first.trim() : null;
  } catch (_) {
    return null;
  }
}

const args = process.argv.slice(2);
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
let targetVersion = pkg.version || '1.5.0';
if (compareVersions(targetVersion, '1.5.0') < 0) {
  targetVersion = '1.5.0';
}

if (args.includes('--bump')) {
  const idx = args.indexOf('--bump');
  const kind = ['patch', 'minor', 'major'].includes(args[idx + 1]) ? args[idx + 1] : 'patch';
  targetVersion = bumpVersion(targetVersion, kind);
} else if (args.includes('--match-latest-tag')) {
  const latestTag = getLatestGitTag();
  if (latestTag && compareVersions(latestTag, targetVersion) > 0) {
    targetVersion = formatVersion(parseVersion(latestTag));
  }
} else if (args.includes('--auto-ci')) {
  const latestTag = getLatestGitTag();
  if (latestTag && compareVersions(latestTag, targetVersion) >= 0) {
    targetVersion = bumpVersion(latestTag, 'patch');
  }
}

const res = syncAllFiles(targetVersion);
console.log(JSON.stringify(res));

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `version=${res.version}\ntag=${res.tag}\nversion_code=${res.versionCode}\nchanged=${res.updatedFiles.length > 0}\n`);
}
