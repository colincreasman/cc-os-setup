const vscode = require('vscode');

let running = false;
let stopTimer;

function rustTabOpen() {
  if (vscode.window.visibleTextEditors.some((e) => e.document.languageId === 'rust')) return true;
  return vscode.window.tabGroups.all.some((g) =>
    g.tabs.some((t) => t.input instanceof vscode.TabInputText && t.input.uri.path.endsWith('.rs')));
}

function lazyEnabled() {
  return vscode.workspace.getConfiguration('rust-analyzer').get('initializeStopped') === true;
}

// fuckOff mode stops rust-analyzer and owns it until the mode is switched off.
function fuckOffActive() {
  return vscode.workspace.getConfiguration('fuckOff').get('active') === true;
}

async function start() {
  clearTimeout(stopTimer);
  stopTimer = undefined;
  if (running || !lazyEnabled() || fuckOffActive()) return;
  running = true;
  try {
    await vscode.commands.executeCommand('rust-analyzer.startServer');
  } catch (err) {
    running = false;
    console.error('rust-analyzer lazy start failed', err);
  }
}

function scheduleStop() {
  const minutes = vscode.workspace.getConfiguration('rustAnalyzerLazyStart').get('idleStopMinutes', 10);
  if (!running || stopTimer || minutes <= 0) return;
  stopTimer = setTimeout(async () => {
    stopTimer = undefined;
    if (rustTabOpen()) return;
    running = false;
    try {
      await vscode.commands.executeCommand('rust-analyzer.stopServer');
    } catch (err) {
      console.error('rust-analyzer lazy stop failed', err);
    }
  }, minutes * 60 * 1000);
}

function check() {
  if (rustTabOpen()) start();
  else scheduleStop();
}

function activate(context) {
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((d) => { if (d.languageId === 'rust') start(); }),
    vscode.window.onDidChangeVisibleTextEditors(check),
    vscode.window.tabGroups.onDidChangeTabs(check),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('fuckOff.active')) return;
      if (fuckOffActive()) {
        running = false;
        clearTimeout(stopTimer);
        stopTimer = undefined;
      } else {
        check();
      }
    }),
    { dispose: () => clearTimeout(stopTimer) },
  );
  check();
}

module.exports = { activate, deactivate() {} };
