import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) {
      const key = k.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = 'true';
      }
    }
  }
  return args;
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractFromChangelog(tag) {
  const clPath = path.join(rootDir, 'CHANGELOG.md');
  if (!fs.existsSync(clPath)) return '';
  const content = fs.readFileSync(clPath, 'utf8').replace(/\r\n/g, '\n');
  const normTag = tag.startsWith('v') ? tag : `v${tag}`;
  const bareTag = normTag.replace(/^v/, '');
  const headerRe = new RegExp(`^##\\s+(?:${escapeRegExp(normTag)}|${escapeRegExp(bareTag)})(?:\\s|$).*$`, 'i');

  const lines = content.split('\n');
  let capturing = false;
  const body = [];
  for (const line of lines) {
    if (!capturing) {
      if (headerRe.test(line.trim())) {
        capturing = true;
      }
      continue;
    }
    if (/^##\s+/.test(line.trim())) break;
    body.push(line);
  }
  return body.join('\n').trim();
}

function runGit(gitArgs) {
  try {
    return execFileSync('git', gitArgs, { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function getPreviousSemverTag(currentTag) {
  const raw = runGit(['tag', '-l', 'v*', '--sort=-v:refname']);
  if (!raw) return '';
  const normCur = currentTag.trim().toLowerCase();
  const tags = raw
    .split(/\r?\n/)
    .map(t => t.trim())
    .filter(t => /^v\d+\.\d+\.\d+$/.test(t) && t.toLowerCase() !== normCur);
  return tags[0] || '';
}

function isNoisyCommitSubject(subject) {
  const s = String(subject || '').trim();
  if (!s || s.length < 4) return true;
  const noisyPatterns = [
    /^merge\s+(pull request|branch|remote-tracking)/i,
    /^chore\(release\):/i,
    /^ci(\(.*\))?:\s*(bump|sync|update)\s+version/i,
    /^(auto-?version|bump\s+version|update\s+version|sync\s+version)\b/i,
    /^initial commit$/i,
    /^wip$/i
  ];
  return noisyPatterns.some(re => re.test(s));
}

function collectCommitBullets(currentTag) {
  const prevTag = getPreviousSemverTag(currentTag);
  const rangeArgs = prevTag
    ? ['log', '--no-merges', '-n', '25', '--pretty=format:%s', `${prevTag}..HEAD`]
    : ['log', '--no-merges', '-n', '12', '--pretty=format:%s'];
  let raw = runGit(rangeArgs);
  if (!raw && prevTag) {
    raw = runGit(['log', '--no-merges', '-n', '10', '--pretty=format:%s']);
  }
  if (!raw) return [];

  const seen = new Set();
  const bullets = [];
  for (const line of raw.split(/\r?\n/)) {
    let cleaned = line
      .replace(/\[skip\s+ci\]/gi, '')
      .replace(/\[ci\s+skip\]/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (isNoisyCommitSubject(cleaned)) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    bullets.push(`- ${cleaned}`);
    if (bullets.length >= 20) break;
  }
  return bullets;
}

function generateNotes({ tag, platform, versionCode }) {
  const cleanTag = String(tag || '').trim() || 'v0.0.0';
  const plat = String(platform || '').trim() || 'FinTrack';

  const changelogSection = extractFromChangelog(cleanTag);
  if (changelogSection) {
    return `${changelogSection}\n`;
  }

  const bullets = collectCommitBullets(cleanTag);
  if (bullets.length > 0) {
    return [
      `### Ringkasan Perubahan (${cleanTag})`,
      '',
      ...bullets,
      ''
    ].join('\n');
  }

  const vcMeta = versionCode ? ` (versionCode: \`${versionCode}\`)` : '';
  return [
    `### FinTrack ${plat} ${cleanTag}${vcMeta}`,
    '',
    `- Rilis pemeliharaan ${cleanTag} untuk ${plat}. Buka halaman rilis GitHub untuk melihat daftar perubahan lengkap.`,
    ''
  ].join('\n');
}

const args = parseArgs(process.argv.slice(2));
const tag = args.tag || 'v0.0.0';
const platform = args.platform || 'FinTrack';
const versionCode = args['version-code'] || '';
const outPath = args.out ? path.resolve(rootDir, args.out) : '';

const notes = generateNotes({ tag, platform, versionCode });

if (outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, notes, 'utf8');
} else {
  process.stdout.write(notes);
}
