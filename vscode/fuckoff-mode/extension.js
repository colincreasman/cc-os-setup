const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const jsonc = require('jsonc-parser');

const SNAPSHOT_KEY = 'fuckOff.snapshot';
const LAZY_START_ID = 'ccreasma.rust-analyzer-lazy-start';
const RA_ID = 'rust-lang.rust-analyzer';

// Used when the keybinding passes no "settings" arg.
const DEFAULT_SETTINGS = {
  'editor.renderValidationDecorations': 'off',
  'problems.visibility': false,
  'editor.hover.enabled': 'off',
  'editor.inlineSuggest.enabled': false,
  'editor.parameterHints.enabled': false,
  'editor.suggestOnTriggerCharacters': false,
  'editor.wordBasedSuggestions': 'off',
  'editor.quickSuggestions': { other: 'off', comments: 'off', strings: 'off' },
  'editor.lightbulb.enabled': 'off',
  'editor.codeLens': false,
  'editor.inlayHints.enabled': 'off',
  'editor.occurrencesHighlight': 'off',
  'editor.lineNumbers': 'off',
  'workbench.statusBar.visible': false,
  'breadcrumbs.enabled': false,
};

let log;
let providers = [];

let cachedSettingsFile;
// VS Code doesn't tell extensions which profile a window runs, and global storage
// is shared by all profiles. Pick the settings.json (default or a profile) whose
// values match what this window reports as its user-level settings.
function settingsFile(context) {
  if (cachedSettingsFile && fs.existsSync(cachedSettingsFile)) return cachedSettingsFile;
  const user = path.dirname(path.dirname(context.globalStorageUri.fsPath));
  const candidates = [path.join(user, 'settings.json')];
  const profiles = path.join(user, 'profiles');
  if (fs.existsSync(profiles)) {
    for (const id of fs.readdirSync(profiles)) candidates.push(path.join(profiles, id, 'settings.json'));
  }
  const config = vscode.workspace.getConfiguration();
  let best;
  for (const file of candidates.filter((f) => fs.existsSync(f))) {
    let data;
    try { data = jsonc.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { continue; }
    let match = 0;
    const misses = [];
    for (const [key, value] of Object.entries(data)) {
      if (key.startsWith('[')) continue;
      const info = config.inspect(key);
      if (!info) continue;
      if (JSON.stringify(info.globalValue) === JSON.stringify(value)) match++;
      else misses.push(key);
    }
    const score = match - 10 * misses.length;
    if (match > 0 && (!best || score > best.score)) best = { file, score, match, misses };
  }
  if (!best) return undefined;
  log.appendLine(`settings file: ${best.file} (${best.match} matching keys; different: ${best.misses.join(', ') || 'none'})`);
  // A few keys can legitimately differ (e.g. settings shared from the default
  // profile); anything more means this isn't the window's file.
  cachedSettingsFile = best.misses.length <= Math.max(3, best.match / 50) ? best.file : undefined;
  return cachedSettingsFile;
}

function indentOf(text) {
  const m = /\n([ \t]+)"/.exec(text);
  if (!m) return { insertSpaces: true, tabSize: 4 };
  return m[1].startsWith('\t') ? { insertSpaces: false, tabSize: 1 } : { insertSpaces: true, tabSize: m[1].length };
}

// Applies every change in one write, so VS Code reloads configuration once
// instead of once per key (what made the old rebornix.toggle bindings slow).
async function writeSettings(context, changes) {
  const file = settingsFile(context);
  if (!file) {
    log.appendLine('profile settings.json not found; falling back to one update per key');
    const config = vscode.workspace.getConfiguration();
    for (const [key, value] of Object.entries(changes)) {
      try {
        await config.update(key, value, vscode.ConfigurationTarget.Global);
      } catch (err) {
        log.appendLine(`skipped ${key}: ${err.message}`);
      }
    }
    return;
  }
  let text = fs.readFileSync(file, 'utf8');
  const formattingOptions = { ...indentOf(text), eol: '\n' };
  for (const [key, value] of Object.entries(changes)) {
    text = jsonc.applyEdits(text, jsonc.modify(text, [key], value, { formattingOptions }));
  }
  fs.writeFileSync(file, text);
}

function waitForConfig(key, timeoutMs) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { sub.dispose(); resolve(false); }, timeoutMs);
    const sub = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(key)) { clearTimeout(timer); sub.dispose(); resolve(true); }
    });
  });
}

function isActive(context) {
  return context.globalState.get(SNAPSHOT_KEY) !== undefined;
}

function stopServers() {
  return vscode.workspace.getConfiguration('fuckOff').get('stopServers', []);
}

async function turnOn(context, args) {
  if (isActive(context)) return;
  const started = Date.now();
  const settings = { ...((args && args.settings) || DEFAULT_SETTINGS), 'fuckOff.active': true };
  const config = vscode.workspace.getConfiguration();
  const snapshot = {};
  for (const key of Object.keys(settings)) {
    const info = config.inspect(key);
    snapshot[key] = info && info.globalValue !== undefined ? { value: info.globalValue } : {};
    if (info && info.workspaceValue !== undefined && key !== 'fuckOff.active') {
      log.appendLine(`${key} is set in workspace settings, which override fuckOff mode`);
    }
  }
  const ra = vscode.extensions.getExtension(RA_ID);
  snapshot.__raWasActive = Boolean(ra && ra.isActive);
  await context.globalState.update(SNAPSHOT_KEY, snapshot);

  const applied = waitForConfig('fuckOff.active', 5000);
  await writeSettings(context, settings);
  await vscode.commands.executeCommand('setContext', 'fuckOff.active', true);
  registerGrepNavigation(context);
  if (stopServers().includes('rust-analyzer') && ra && ra.isActive) {
    vscode.commands.executeCommand('rust-analyzer.stopServer').then(undefined, () => {});
  }
  log.appendLine(`on: ${Object.keys(settings).length} settings, reloaded=${await applied}, ${Date.now() - started} ms`);
}

async function turnOff(context) {
  const snapshot = context.globalState.get(SNAPSHOT_KEY);
  if (!snapshot) return;
  const started = Date.now();
  const changes = {};
  for (const [key, saved] of Object.entries(snapshot)) {
    if (key.startsWith('__')) continue;
    changes[key] = 'value' in saved ? saved.value : undefined;
  }
  changes['fuckOff.active'] = undefined;
  const applied = waitForConfig('fuckOff.active', 5000);
  await writeSettings(context, changes);
  await context.globalState.update(SNAPSHOT_KEY, undefined);
  await vscode.commands.executeCommand('setContext', 'fuckOff.active', false);
  disposeGrepNavigation();
  // The lazy start extension restarts rust-analyzer itself once fuckOff.active is cleared.
  const lazyStart = vscode.extensions.getExtension(LAZY_START_ID);
  if (stopServers().includes('rust-analyzer') && snapshot.__raWasActive && !lazyStart) {
    vscode.commands.executeCommand('rust-analyzer.startServer').then(undefined, () => {});
  }
  log.appendLine(`off: ${Object.keys(changes).length} settings, reloaded=${await applied}, ${Date.now() - started} ms`);
}

// ---------------------------------------------------------------------------
// ripgrep navigation: go to definition, references, hover and rename that
// work with every language server stopped. Heuristic, but costs no memory.
// ---------------------------------------------------------------------------

const LANGS = {
  rust: {
    globs: ['*.rs'],
    marker: 'Cargo.toml',
    header: '^\\s*(pub(\\([^)]*\\))?\\s+)?((async|unsafe|const|extern(\\s+"[^"]*")?)\\s+)*fn\\s',
    strong: (w) => [`\\b(fn|struct|enum|union|trait|type|mod|const|static)\\s+${w}\\b`, `macro_rules!\\s*${w}\\b`],
    weak: (w) => [`^\\s*(pub(\\([^)]*\\))?\\s+)?${w}\\s*(:[^:]|\\(|\\{|,|=[^=>]|$)`],
    local: (w) => [
      `\\blet\\s+(mut\\s+)?${w}\\b`,
      `[(,]\\s*(mut\\s+)?${w}\\s*:\\s`,
      `\\|[\\w\\s,&:()]*\\b${w}\\b[\\w\\s,&:()]*\\|`,
      `\\bfor\\s+.*\\b${w}\\b.*\\bin\\b`,
      `\\b(Some|Ok|Err)\\(\\s*${w}\\s*\\)`,
    ],
  },
  kotlin: {
    globs: ['*.kt', '*.kts'],
    marker: 'settings.gradle.kts',
    header: '\\bfun\\s',
    strong: (w) => [`\\b(fun|class|interface|object|typealias|val|var)\\s+(<[^>]*>\\s*)?([A-Za-z_][\\w.]*\\.)?${w}\\b`],
    weak: () => [],
    local: (w) => [`\\b(val|var)\\s+${w}\\b`, `[(,]\\s*${w}\\s*:\\s`],
  },
  python: {
    globs: ['*.py', '*.pyi'],
    marker: 'pyproject.toml',
    header: '^\\s*(async\\s+)?def\\s',
    strong: (w) => [`^\\s*(async\\s+)?def\\s+${w}\\b`, `^\\s*class\\s+${w}\\b`, `^${w}\\s*(:[^=]*)?=[^=]`],
    weak: (w) => [`^\\s+${w}\\s*(:[^=]*)?=[^=]`],
    local: (w) => [`^\\s*${w}\\s*(:[^=]*)?=[^=]`, `\\bdef\\s+\\w+\\(.*\\b${w}\\b`, `\\bfor\\s+.*\\b${w}\\b.*\\bin\\b`],
  },
  typescript: {
    globs: ['*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', '*.cjs'],
    marker: 'package.json',
    header: '\\bfunction\\b|=>\\s*\\{\\s*$',
    strong: (w) => [`\\b(function\\*?|class|interface|type|enum)\\s+${w}\\b`, `\\b(const|let|var)\\s+${w}\\b`],
    weak: (w) => [`^\\s*${w}\\s*[:(]`],
    local: (w) => [`\\b(const|let|var)\\s+${w}\\b`],
  },
  go: {
    globs: ['*.go'],
    marker: 'go.mod',
    header: '^func\\s',
    strong: (w) => [`\\b(func|type|var|const)\\s+(\\([^)]*\\)\\s*)?${w}\\b`],
    weak: () => [],
    local: (w) => [`\\b${w}\\s*:=`, `\\bvar\\s+${w}\\b`],
  },
};
LANGS.javascript = LANGS.typescript;
LANGS.typescriptreact = LANGS.typescript;
LANGS.javascriptreact = LANGS.typescript;

const GENERIC = {
  strong: (w) => [`\\b(def|fn|func|fun|function|class|struct|interface|type|enum|trait)\\s+${w}\\b`],
  weak: () => [],
  local: () => [],
};

function langOf(doc) {
  const lang = LANGS[doc.languageId] || { ...GENERIC };
  if (!lang.globs) lang.globs = [`*${path.extname(doc.uri.fsPath)}`];
  return lang;
}

let rgPath;
function ripgrep() {
  if (rgPath) return rgPath;
  const root = vscode.env.appRoot;
  const arch = process.arch === 'arm64' ? 'darwin-arm64' : 'darwin-x64';
  const candidates = [
    path.join(root, 'node_modules', '@vscode', 'ripgrep', 'bin', 'rg'),
    path.join(root, 'node_modules.asar.unpacked', '@vscode', 'ripgrep', 'bin', 'rg'),
    path.join(root, 'node_modules.asar.unpacked', '@vscode', 'ripgrep-universal', 'bin', arch, 'rg'),
  ];
  rgPath = candidates.find((p) => fs.existsSync(p)) || 'rg';
  return rgPath;
}

const rootCache = new Map();
// The project the symbol most likely lives in: the top-most Cargo workspace /
// Gradle build above the file, else the nearest git root, else the workspace folder.
function searchRoot(doc, lang) {
  const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
  const stop = folder ? folder.uri.fsPath : path.parse(doc.uri.fsPath).root;
  const start = path.dirname(doc.uri.fsPath);
  const cacheKey = `${doc.languageId}:${start}`;
  if (rootCache.has(cacheKey)) return rootCache.get(cacheKey);
  let best;
  let git;
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (lang.marker) {
      const marker = path.join(dir, lang.marker);
      if (fs.existsSync(marker)) {
        if (lang.marker !== 'Cargo.toml' || !best || /^\[workspace\]/m.test(fs.readFileSync(marker, 'utf8'))) best = dir;
      } else if (lang.marker === 'settings.gradle.kts' && fs.existsSync(path.join(dir, 'settings.gradle'))) {
        best = dir;
      }
    }
    if (!git && fs.existsSync(path.join(dir, '.git'))) git = dir;
    if (dir === stop || dir === path.dirname(dir)) break;
  }
  const root = best || git || stop;
  rootCache.set(cacheKey, root);
  return root;
}

// Rust: also search the crate's path dependencies (recursively), which is the
// local part of the crate graph rust-analyzer would load.
const depCache = new Map();
function cargoPathDeps(root, startDir) {
  const tomls = [];
  for (let dir = startDir; ; dir = path.dirname(dir)) {
    const toml = path.join(dir, 'Cargo.toml');
    if (fs.existsSync(toml)) tomls.push(toml);
    if (dir === root || dir === path.dirname(dir)) break;
  }
  const dirs = new Set();
  const queue = [...tomls];
  const seen = new Set();
  while (queue.length && seen.size < 200) {
    const toml = queue.shift();
    if (seen.has(toml)) continue;
    seen.add(toml);
    let deps = depCache.get(toml);
    if (!deps) {
      deps = [];
      let text = '';
      try { text = fs.readFileSync(toml, 'utf8'); } catch (e) { /* unreadable */ }
      for (const m of text.matchAll(/\bpath\s*=\s*"([^"]+)"/g)) deps.push(path.resolve(path.dirname(toml), m[1]));
      depCache.set(toml, deps);
    }
    for (const dep of deps) {
      if (dep.startsWith(root + path.sep) || dep === root || dirs.has(dep)) continue;
      dirs.add(dep);
      queue.push(path.join(dep, 'Cargo.toml'));
    }
  }
  // Drop dirs nested inside another dep dir; ripgrep would search them twice.
  return [...dirs].filter((d) => ![...dirs].some((o) => o !== d && d.startsWith(o + path.sep)));
}

function searchRoots(doc, lang) {
  const root = searchRoot(doc, lang);
  if (doc.languageId !== 'rust') return [root];
  return [root, ...cargoPathDeps(root, path.dirname(doc.uri.fsPath))];
}

function excludeGlobs(doc) {
  const exclude = vscode.workspace.getConfiguration('search', doc.uri).get('exclude') || {};
  return Object.entries(exclude).filter(([, on]) => on === true).map(([glob]) => `!${glob}`);
}

function rg(doc, args, token) {
  return new Promise((resolve) => {
    const lang = langOf(doc);
    const roots = searchRoots(doc, lang);
    const full = ['--vimgrep', '--no-messages', '--max-columns=400', '--max-count=500'];
    for (const g of lang.globs) full.push('-g', g);
    for (const g of excludeGlobs(doc)) full.push('-g', g);
    full.push(...args, '--', ...roots);
    const child = cp.execFile(ripgrep(), full, { maxBuffer: 32 * 1024 * 1024, timeout: 15000 }, (err, stdout, stderr) => {
      if (err && err.code !== 1 && log) log.appendLine(`ripgrep failed (${err.code || err.signal}): ${String(stderr).slice(0, 300)}`);
      const hits = [];
      for (const line of (stdout || '').split('\n')) {
        const m = /^(.*?):(\d+):(\d+):(.*)$/.exec(line);
        if (m) hits.push({ file: m[1], line: Number(m[2]) - 1, col: Number(m[3]) - 1, text: m[4] });
      }
      resolve(hits);
    });
    if (token && token.onCancellationRequested) token.onCancellationRequested(() => child.kill());
  });
}

function wordAt(doc, pos) {
  const range = doc.getWordRangeAtPosition(pos, /[A-Za-z_][A-Za-z0-9_]*/);
  return range ? { range, word: doc.getText(range) } : undefined;
}

function escape(word) {
  return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toLocation(hit, word) {
  const uri = vscode.Uri.file(hit.file);
  const idx = hit.text.search(new RegExp(`\\b${escape(word)}\\b`));
  const col = idx >= 0 ? idx : hit.col;
  return new vscode.Location(uri, new vscode.Range(hit.line, col, hit.line, col + word.length));
}

function rank(doc, locations) {
  const here = path.dirname(doc.uri.fsPath);
  const score = (loc) => (loc.uri.fsPath === doc.uri.fsPath ? -1 : path.relative(here, loc.uri.fsPath).split(path.sep).length);
  const seen = new Set();
  return locations
    .filter((loc) => {
      const key = `${loc.uri.fsPath}:${loc.range.start.line}`;
      return seen.has(key) ? false : seen.add(key);
    })
    .sort((a, b) => score(a) - score(b));
}

// Nearest local binding above the cursor, within the enclosing function, wins
// (like shadowing); otherwise fall back to a project-wide search.
function localDefinition(doc, pos, word, lang) {
  const patterns = lang.local(escape(word)).map((p) => new RegExp(p));
  if (!patterns.length) return undefined;
  const header = lang.header ? new RegExp(lang.header) : undefined;
  const wordRe = new RegExp(`\\b${escape(word)}\\b`);
  for (let line = pos.line; line >= 0 && line > pos.line - 1000; line--) {
    const text = doc.lineAt(line).text;
    if (patterns.some((p) => p.test(text))) {
      const col = text.search(wordRe);
      return new vscode.Location(doc.uri, new vscode.Range(line, col, line, col + word.length));
    }
    if (header && header.test(text)) break;
  }
  return undefined;
}

async function definitions(doc, pos, token) {
  const hit = wordAt(doc, pos);
  if (!hit) return [];
  const lang = langOf(doc);
  const w = escape(hit.word);
  const local = localDefinition(doc, pos, hit.word, lang);
  if (local) return [local];
  for (const patterns of [lang.strong(w), lang.weak(w)]) {
    if (!patterns.length) continue;
    const args = [];
    for (const p of patterns) args.push('-e', p);
    const hits = await rg(doc, args, token);
    if (!hits.length) continue;
    const locs = rank(doc, hits.map((h) => toLocation(h, hit.word)));
    const here = locs.filter((l) => l.uri.fsPath === doc.uri.fsPath);
    return (here.length ? here : locs).slice(0, 50);
  }
  return [];
}

async function references(doc, pos, token) {
  const hit = wordAt(doc, pos);
  if (!hit) return [];
  const started = Date.now();
  const hits = await rg(doc, ['-w', '-F', '-e', hit.word], token);
  const locs = rank(doc, hits.map((h) => toLocation(h, hit.word))).slice(0, 5000);
  if (log) log.appendLine(`references ${hit.word}: ${locs.length} in ${Date.now() - started} ms${token && token.isCancellationRequested ? ' (cancelled)' : ''}`);
  return locs;
}

function registerGrepNavigation(context) {
  disposeGrepNavigation();
  if (!vscode.workspace.getConfiguration('fuckOff').get('grepNavigation', true)) return;
  const selector = [{ scheme: 'file' }];
  providers = [
    vscode.languages.registerDefinitionProvider(selector, { provideDefinition: definitions }),
    vscode.languages.registerReferenceProvider(selector, { provideReferences: (doc, pos, _context, token) => references(doc, pos, token) }),
    // Only shown on an explicit showHover keypress: editor.hover.enabled is off in fuckOff mode.
    vscode.languages.registerHoverProvider(selector, {
      async provideHover(doc, pos, token) {
        const [loc] = await definitions(doc, pos, token);
        if (!loc) return undefined;
        const target = await vscode.workspace.openTextDocument(loc.uri);
        const lines = [];
        for (let i = loc.range.start.line; i < Math.min(target.lineCount, loc.range.start.line + 8); i++) {
          const text = target.lineAt(i).text;
          lines.push(text);
          if (/[{:;]\s*$/.test(text) || (i > loc.range.start.line && text.trim() === '')) break;
        }
        const rel = vscode.workspace.asRelativePath(loc.uri);
        const md = new vscode.MarkdownString();
        md.appendCodeblock(lines.join('\n'), doc.languageId);
        md.appendMarkdown(`\n\`${rel}:${loc.range.start.line + 1}\` (ripgrep)`);
        return new vscode.Hover(md);
      },
    }),
    vscode.languages.registerRenameProvider(selector, {
      prepareRename(doc, pos) {
        const hit = wordAt(doc, pos);
        if (!hit) throw new Error('Nothing to rename here');
        return { range: hit.range, placeholder: hit.word };
      },
      // Text matches can include unrelated symbols with the same name, so every
      // edit needs confirmation: VS Code opens the Refactor Preview to review them.
      async provideRenameEdits(doc, pos, newName, token) {
        const locs = await references(doc, pos, token);
        const edit = new vscode.WorkspaceEdit();
        const metadata = { needsConfirmation: true, label: 'ripgrep match (fuckOff mode)' };
        for (const loc of locs) edit.replace(loc.uri, loc.range, newName, metadata);
        return edit;
      },
    }),
  ];
  context.subscriptions.push(...providers);
}

function disposeGrepNavigation() {
  for (const p of providers) p.dispose();
  providers = [];
}

function activate(context) {
  log = vscode.window.createOutputChannel('fuckOff mode');
  context.subscriptions.push(
    log,
    vscode.commands.registerCommand('fuckOff.toggle', (args) => (isActive(context) ? turnOff(context) : turnOn(context, args))),
    vscode.commands.registerCommand('fuckOff.on', (args) => turnOn(context, args)),
    vscode.commands.registerCommand('fuckOff.off', () => turnOff(context)),
  );
  // A snapshot without fuckOff.active in settings means the settings write never
  // landed (or was undone by hand); forget it rather than "restoring" stale values.
  if (isActive(context) && vscode.workspace.getConfiguration('fuckOff').get('active') !== true) {
    context.globalState.update(SNAPSHOT_KEY, undefined);
  }
  const active = isActive(context) && vscode.workspace.getConfiguration('fuckOff').get('active') === true;
  vscode.commands.executeCommand('setContext', 'fuckOff.active', active);
  if (active) registerGrepNavigation(context);
}

module.exports = { activate, deactivate() {} };
