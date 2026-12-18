#!/usr/bin/env node
/**
 * Scans ./materials and writes ./manifest.json.
 *
 * Supported files: .html .htm .pdf .md .markdown
 *
 * Metadata contract (see MATERIALS.md), applied in this precedence:
 *   1. defaults  -> title from <title>/first heading or filename,
 *                   category from the containing folder
 *   2. embedded  -> HTML: <meta name="material:*"> in <head>
 *                   Markdown: YAML front matter between --- fences
 *   3. sidecar   -> "<filename>.meta.json" next to the material (wins over embedded)
 *
 * Fields: title, description, category, tags[], order, hidden
 *
 * Usage: node scripts/build-manifest.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MATERIALS_DIR = path.join(ROOT, 'materials');
const OUTPUT = path.join(ROOT, 'manifest.json');

const TYPE_BY_EXT = {
  '.html': 'html',
  '.htm': 'html',
  '.pdf': 'pdf',
  '.md': 'markdown',
  '.markdown': 'markdown',
};

/* ---------- file walking ---------- */

function walk(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (entry.name.endsWith('.meta.json')) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walk(abs));
    else if (TYPE_BY_EXT[path.extname(entry.name).toLowerCase()]) out.push(abs);
  }
  return out;
}

/* ---------- helpers ---------- */

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripInlineMd(s) {
  return s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

function parseScalar(v) {
  v = String(v).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return Number(v);
  return v;
}

/* ---------- embedded metadata ---------- */

// Markdown YAML front matter (small, list/scalar subset — no dependency needed).
function parseFrontMatter(raw) {
  const m = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
  if (!m) return {};
  const meta = {};
  let listKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && listKey) {
      meta[listKey].push(parseScalar(item[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const value = kv[2].trim();
    if (value === '') {
      listKey = key;
      meta[key] = [];
    } else if (value.startsWith('[') && value.endsWith(']')) {
      listKey = null;
      meta[key] = value.slice(1, -1).split(',').map((s) => parseScalar(s)).filter((s) => s !== '');
    } else {
      listKey = null;
      meta[key] = parseScalar(value);
    }
  }
  return meta;
}

// HTML <meta name="material:xxx" content="...">
function parseHtmlMeta(raw) {
  const meta = {};
  const re = /<meta\b[^>]*>/gi;
  let tag;
  while ((tag = re.exec(raw))) {
    const name = tag[0].match(/\bname\s*=\s*["']material:([a-z0-9_-]+)["']/i);
    if (!name) continue;
    const content = tag[0].match(/\bcontent\s*=\s*["']([^"']*)["']/i);
    meta[name[1].toLowerCase()] = content ? decodeEntities(content[1]) : '';
  }
  return meta;
}

function readEmbedded(abs, type) {
  // Only HTML/Markdown carry embedded metadata and need to be read as text.
  // PDFs (and anything binary) would just waste time decoding bytes.
  if (type !== 'markdown' && type !== 'html') return { meta: {}, raw: '' };
  let raw;
  try {
    raw = fs.readFileSync(abs, 'utf8');
  } catch (_) {
    return { meta: {}, raw: '' };
  }
  if (type === 'markdown') return { meta: parseFrontMatter(raw), raw };
  return { meta: parseHtmlMeta(raw), raw };
}

function readSidecar(abs) {
  const sidecarPath = abs + '.meta.json';
  if (!fs.existsSync(sidecarPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(sidecarPath, 'utf8')) || {};
  } catch (e) {
    console.warn('  ! bad sidecar (ignored): ' + path.basename(sidecarPath) + ' — ' + e.message);
    return {};
  }
}

/* ---------- title inference ---------- */

function titleFromContent(raw, type) {
  if (type === 'html') {
    const m = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (m && m[1].trim()) return decodeEntities(m[1].trim());
  } else if (type === 'markdown') {
    const m = raw.match(/^\s{0,3}#\s+(.+?)\s*#*\s*$/m);
    if (m && m[1].trim()) return stripInlineMd(m[1]);
  }
  return null;
}

function titleFromFilename(abs) {
  return path
    .basename(abs, path.extname(abs))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ---------- normalization ---------- */

function toText(v) {
  if (v === undefined || v === null) return '';
  return String(v).trim();
}

function toTags(v) {
  let arr = [];
  if (Array.isArray(v)) arr = v;
  else if (typeof v === 'string') arr = v.split(',');
  return arr
    .map((t) => toText(t).toLowerCase())
    .filter((t) => t !== '')
    .filter((t, i, a) => a.indexOf(t) === i)
    .sort();
}

function toOrder(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toBool(v) {
  return v === true || v === 'true' || v === 'yes' || v === 1;
}

function buildMaterial(abs) {
  const rel = path.relative(ROOT, abs).split(path.sep).join('/');
  const ext = path.extname(abs).toLowerCase();
  const type = TYPE_BY_EXT[ext];
  const folderRel = path.relative(MATERIALS_DIR, path.dirname(abs));
  const folder = folderRel === '' ? '' : folderRel.split(path.sep).join('/');
  const stat = fs.statSync(abs);

  const { meta: embedded, raw } = readEmbedded(abs, type);
  const sidecar = readSidecar(abs);

  const baseTitle = titleFromContent(raw, type) || titleFromFilename(abs);
  const baseCategory = folder;

  // defaults <- embedded <- sidecar
  const merged = Object.assign({ title: baseTitle, category: baseCategory }, embedded, sidecar);

  return {
    id: rel,
    path: rel,
    type,
    title: toText(merged.title) || baseTitle,
    filename: path.basename(abs),
    folder,
    description: toText(merged.description),
    category: toText(merged.category) || baseCategory || '',
    tags: toTags(merged.tags),
    order: toOrder(merged.order),
    hidden: toBool(merged.hidden),
    size: stat.size,
    modified: stat.mtime.toISOString(),
  };
}

/* ---------- main ---------- */

function main() {
  if (!fs.existsSync(MATERIALS_DIR)) {
    console.error('materials/ not found at ' + MATERIALS_DIR);
    process.exit(1);
  }

  const materials = walk(MATERIALS_DIR).map(buildMaterial);

  materials.sort((a, b) => {
    const byCat = a.category.localeCompare(b.category);
    if (byCat) return byCat;
    const ao = a.order === null ? Number.POSITIVE_INFINITY : a.order;
    const bo = b.order === null ? Number.POSITIVE_INFINITY : b.order;
    if (ao !== bo) return ao - bo;
    return a.title.localeCompare(b.title);
  });

  const manifest = {
    generatedAt: new Date().toISOString(),
    total: materials.length,
    materials,
  };

  fs.writeFileSync(OUTPUT, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const visible = materials.filter((m) => !m.hidden).length;
  console.log('Wrote ' + materials.length + ' material(s) (' + visible + ' visible) to ' + path.relative(ROOT, OUTPUT));
}

main();
