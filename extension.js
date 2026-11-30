import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {
  STATUS_CCUSAGE_MISSING,
  STATUS_CONFIG_ERROR,
  STATUS_ERROR,
  STATUS_LOADING,
  STATUS_READY,
  createStatusSummary,
  formatInteger,
  formatPercent,
  formatUsd,
  normalizeConfig,
  panelText,
  summarizeUsageJson,
  WINDOW_LABELS,
  WINDOW_ORDER,
} from './usageParser.js';

const CONFIG_FILE = 'config.json';
const SAFE_RETRY_SECONDS = 60;
const MIN_REFRESH_SECONDS = 5;
const CCUSAGE_EXECUTABLE = 'ccusage';
const NODE_EXECUTABLE = 'node';
const DEFAULT_PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const PROGRESS_BAR_WIDTH = 150;

function nowDate() {
  return GLib.DateTime.new_now_local().format('%Y-%m-%d');
}

function nowTimestamp() {
  return GLib.DateTime.new_now_local().format('%Y-%m-%d %H:%M:%S');
}

function currentWeekStartDate() {
  const now = GLib.DateTime.new_now_local();
  const dayOfWeek = Number(now.format('%u'));
  return now.add_days(-(dayOfWeek - 1)).format('%Y-%m-%d');
}

function currentMonthStartDate() {
  return GLib.DateTime.new_now_local().format('%Y-%m-01');
}

function currentMonthKey() {
  return GLib.DateTime.new_now_local().format('%Y-%m');
}

function usageContext() {
  const nowMs = GLib.DateTime.new_now_local().to_unix() * 1000;

  return {
    today: nowDate(),
    weekStart: currentWeekStartDate(),
    monthStart: currentMonthStartDate(),
    month: currentMonthKey(),
    nowMs,
    fiveHourStartMs: nowMs - FIVE_HOURS_MS,
  };
}

function readJsonFile(path) {
  const [ok, bytes] = GLib.file_get_contents(path);
  if (!ok)
    throw new Error(`Impossibile leggere ${path}`);

  return JSON.parse(new TextDecoder('utf-8').decode(bytes));
}

function classForLevel(level) {
  return `ai-usage-${level}`;
}

function expandHome(path) {
  if (!path)
    return '';

  if (path === '~')
    return GLib.get_home_dir();

  if (path.startsWith('~/'))
    return GLib.build_filenamev([GLib.get_home_dir(), path.slice(2)]);

  return path;
}

function isExecutableFile(path) {
  return Boolean(path) &&
    GLib.file_test(path, GLib.FileTest.EXISTS) &&
    GLib.file_test(path, GLib.FileTest.IS_EXECUTABLE);
}

function addNvmCandidates(candidates) {
  const versionsDir = GLib.build_filenamev([GLib.get_home_dir(), '.nvm', 'versions', 'node']);
  const file = Gio.File.new_for_path(versionsDir);
  let enumerator = null;

  try {
    enumerator = file.enumerate_children(
      'standard::name,standard::type',
      Gio.FileQueryInfoFlags.NONE,
      null
    );

    const versionDirs = [];
    let info;
    while ((info = enumerator.next_file(null)) !== null) {
      if (info.get_file_type() === Gio.FileType.DIRECTORY)
        versionDirs.push(info.get_name());
    }

    versionDirs.sort().reverse();
    for (const version of versionDirs)
      candidates.push(GLib.build_filenamev([versionsDir, version, 'bin', CCUSAGE_EXECUTABLE]));
  } catch (_error) {
    // NVM is optional; absence of the directory just means trying other paths.
  } finally {
    if (enumerator)
      enumerator.close(null);
  }
}

function addNvmNodeCandidates(candidates) {
  const versionsDir = GLib.build_filenamev([GLib.get_home_dir(), '.nvm', 'versions', 'node']);
  const file = Gio.File.new_for_path(versionsDir);
  let enumerator = null;

  try {
    enumerator = file.enumerate_children(
      'standard::name,standard::type',
      Gio.FileQueryInfoFlags.NONE,
      null
    );

    const versionDirs = [];
    let info;
    while ((info = enumerator.next_file(null)) !== null) {
      if (info.get_file_type() === Gio.FileType.DIRECTORY)
        versionDirs.push(info.get_name());
    }

    versionDirs.sort().reverse();
    for (const version of versionDirs)
      candidates.push(GLib.build_filenamev([versionsDir, version, 'bin', NODE_EXECUTABLE]));
  } catch (_error) {
    // NVM is optional; absence of the directory just means trying other paths.
  } finally {
    if (enumerator)
      enumerator.close(null);
  }
}

function findCcusageExecutable(config) {
  const candidates = [];
  const configuredPath = expandHome(config.ccusagePath);
  if (configuredPath)
    candidates.push(configuredPath);

  const pathExecutable = GLib.find_program_in_path(CCUSAGE_EXECUTABLE);
  if (pathExecutable)
    candidates.push(pathExecutable);

  const home = GLib.get_home_dir();
  candidates.push(
    GLib.build_filenamev([home, '.local', 'bin', CCUSAGE_EXECUTABLE]),
    GLib.build_filenamev([home, '.local', 'share', 'pnpm', CCUSAGE_EXECUTABLE]),
    GLib.build_filenamev([home, '.npm-global', 'bin', CCUSAGE_EXECUTABLE]),
    GLib.build_filenamev([home, '.bun', 'bin', CCUSAGE_EXECUTABLE]),
    GLib.build_filenamev([home, '.deno', 'bin', CCUSAGE_EXECUTABLE]),
    GLib.build_filenamev([home, '.cargo', 'bin', CCUSAGE_EXECUTABLE]),
    '/usr/local/bin/ccusage',
    '/usr/bin/ccusage',
    '/bin/ccusage',
    '/snap/bin/ccusage'
  );
  addNvmCandidates(candidates);

  return candidates.find(isExecutableFile) ?? null;
}

function findNodeExecutable(ccusageExecutable) {
  const candidates = [];
  const ccusageDir = GLib.path_get_dirname(ccusageExecutable);

  if (ccusageDir)
    candidates.push(GLib.build_filenamev([ccusageDir, NODE_EXECUTABLE]));

  const pathExecutable = GLib.find_program_in_path(NODE_EXECUTABLE);
  if (pathExecutable)
    candidates.push(pathExecutable);

  candidates.push(
    GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', NODE_EXECUTABLE]),
    '/usr/local/bin/node',
    '/usr/bin/node',
    '/bin/node',
    '/snap/bin/node'
  );
  addNvmNodeCandidates(candidates);

  return candidates.find(isExecutableFile) ?? null;
}

function addPathEntry(entries, path) {
  if (path && !entries.includes(path))
    entries.push(path);
}

function pathForCcusageSubprocess(ccusageExecutable) {
  const entries = [];
  const nodeExecutable = findNodeExecutable(ccusageExecutable);

  addPathEntry(entries, GLib.path_get_dirname(ccusageExecutable));
  if (nodeExecutable)
    addPathEntry(entries, GLib.path_get_dirname(nodeExecutable));

  const currentPath = GLib.getenv('PATH') || DEFAULT_PATH;
  for (const entry of currentPath.split(':'))
    addPathEntry(entries, entry);

  return entries.join(':');
}

function runCcusageJson(argv, envPath) {
  return new Promise((resolve, reject) => {
    let proc;

    try {
      const launcher = Gio.SubprocessLauncher.new(
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE
      );
      launcher.setenv('PATH', envPath, true);
      proc = launcher.spawnv(argv);
    } catch (error) {
      reject(error);
      return;
    }

    proc.communicate_utf8_async(null, null, (_proc, result) => {
      try {
        const [, stdout, stderr] = proc.communicate_utf8_finish(result);
        if (!proc.get_successful()) {
          reject(new Error(stderr?.trim() || 'Errore durante ccusage'));
          return;
        }

        resolve(stdout);
      } catch (error) {
        reject(error);
      }
    });
  });
}

const AiUsageIndicator = GObject.registerClass(
class AiUsageIndicator extends PanelMenu.Button {
  _init(extension) {
    super._init(0.0, 'AI Usage Topbar');

    this._configPath = GLib.build_filenamev([extension.path, CONFIG_FILE]);
    this._summary = createStatusSummary(STATUS_LOADING, 'Aggiornamento...', nowDate());
    this._lastUpdated = 'Mai';
    this._refreshSourceId = 0;
    this._refreshInProgress = false;
    this._destroyed = false;
    this._tooltip = null;
    this._tooltipSignalId = 0;
    this._menuSignalId = 0;

    this._buildPanel();
    this._buildTooltip();

    this._menuSignalId = this.menu.connect('open-state-changed', (_menu, isOpen) => {
      if (isOpen) {
        this._hideTooltip();
        this._rebuildMenu();
      }
    });

    this._refresh(true);
  }

  destroy() {
    this._destroyed = true;
    this._removeRefreshTimer();

    if (this._menuSignalId) {
      this.menu.disconnect(this._menuSignalId);
      this._menuSignalId = 0;
    }

    if (this._tooltipSignalId) {
      this.disconnect(this._tooltipSignalId);
      this._tooltipSignalId = 0;
    }

    this._destroyTooltip();
    super.destroy();
  }

  _buildPanel() {
    this._box = new St.BoxLayout({
      style_class: 'ai-usage-panel',
      y_align: Clutter.ActorAlign.CENTER,
    });

    this._iconLabel = new St.Label({
      text: '🤖',
      style_class: 'ai-usage-icon',
      y_align: Clutter.ActorAlign.CENTER,
    });

    this._statusLabel = new St.Label({
      text: 'Aggiornamento...',
      style_class: 'ai-usage-status-message',
      y_align: Clutter.ActorAlign.CENTER,
    });

    this._claudeLabel = new St.Label({
      text: 'C 0%',
      style_class: 'ai-usage-panel-service ai-usage-green',
      y_align: Clutter.ActorAlign.CENTER,
    });

    this._separatorLabel = new St.Label({
      text: '|',
      style_class: 'ai-usage-separator',
      y_align: Clutter.ActorAlign.CENTER,
    });

    this._codexLabel = new St.Label({
      text: 'GPT 0%',
      style_class: 'ai-usage-panel-service ai-usage-green',
      y_align: Clutter.ActorAlign.CENTER,
    });

    this._box.add_child(this._iconLabel);
    this._box.add_child(this._statusLabel);
    this._box.add_child(this._claudeLabel);
    this._box.add_child(this._separatorLabel);
    this._box.add_child(this._codexLabel);
    this.add_child(this._box);

    this._syncPanel();
  }

  _buildTooltip() {
    this._tooltip = new St.Label({
      text: 'AI Usage Topbar',
      style_class: 'ai-usage-tooltip',
      visible: false,
    });

    Main.layoutManager.addChrome(this._tooltip, {
      affectsStruts: false,
      trackFullscreen: true,
    });

    this._tooltipSignalId = this.connect('notify::hover', () => {
      if (this.hover)
        this._showTooltip();
      else
        this._hideTooltip();
    });
  }

  _destroyTooltip() {
    if (!this._tooltip)
      return;

    Main.layoutManager.removeChrome(this._tooltip);
    this._tooltip.destroy();
    this._tooltip = null;
  }

  _showTooltip() {
    if (!this._tooltip || this.menu.isOpen)
      return;

    this._tooltip.text = this._tooltipText();

    const [x, y] = this.get_transformed_position();
    const [width, height] = this.get_transformed_size();
    const [, naturalWidth] = this._tooltip.get_preferred_width(-1);
    const tooltipX = Math.max(8, Math.round(x + width / 2 - naturalWidth / 2));
    const tooltipY = Math.round(y + height + 6);

    this._tooltip.set_position(tooltipX, tooltipY);
    this._tooltip.show();
  }

  _hideTooltip() {
    if (this._tooltip)
      this._tooltip.hide();
  }

  _tooltipText() {
    if (this._summary.status === STATUS_READY)
      return `${panelText(this._summary)} - 5 ore - ultimo aggiornamento ${this._lastUpdated}`;

    return `${this._summary.message} - ultimo aggiornamento ${this._lastUpdated}`;
  }

  _readConfig() {
    try {
      // Read config.json on every refresh so external edits and prefs changes
      // take effect without restarting GNOME Shell.
      const rawConfig = readJsonFile(this._configPath);
      const normalized = normalizeConfig(rawConfig);

      if (!normalized.ok) {
        return {
          ok: false,
          config: normalized.config,
          refreshSeconds: SAFE_RETRY_SECONDS,
          message: normalized.errors.join(', '),
        };
      }

      return {
        ok: true,
        config: normalized.config,
        refreshSeconds: Math.max(MIN_REFRESH_SECONDS, normalized.config.refreshSeconds),
        message: '',
      };
    } catch (error) {
      return {
        ok: false,
        config: {},
        refreshSeconds: SAFE_RETRY_SECONDS,
        message: `config.json non valido: ${error.message}`,
      };
    }
  }

  _refresh(manual = false) {
    const configState = this._readConfig();
    this._ensureRefreshTimer(configState.refreshSeconds);

    if (!configState.ok) {
      this._summary = createStatusSummary(
        STATUS_CONFIG_ERROR,
        configState.message,
        nowDate(),
        configState.config
      );
      this._lastUpdated = nowTimestamp();
      this._syncPanel();
      this._rebuildMenu();
      return;
    }

    const ccusageExecutable = findCcusageExecutable(configState.config);
    if (!ccusageExecutable) {
      this._summary = createStatusSummary(
        STATUS_CCUSAGE_MISSING,
        'ccusage non installato',
        nowDate(),
        configState.config
      );
      this._lastUpdated = nowTimestamp();
      this._syncPanel();
      this._rebuildMenu();
      return;
    }

    if (this._refreshInProgress)
      return;

    this._refreshInProgress = true;
    if (manual && this._summary.status !== STATUS_READY) {
      this._summary = createStatusSummary(STATUS_LOADING, 'Aggiornamento...', nowDate(), configState.config);
      this._syncPanel();
    }

    const context = usageContext();
    const envPath = pathForCcusageSubprocess(ccusageExecutable);
    const commands = {
      claudeBlocks: [ccusageExecutable, 'claude', 'blocks', '--json', '--active', '--session-length', '5'],
      codexSession: [ccusageExecutable, 'codex', 'session', '--json', '--since', context.today, '--until', context.today],
      weekly: [ccusageExecutable, 'weekly', '--json', '--since', context.weekStart, '--until', context.today],
      monthly: [ccusageExecutable, 'monthly', '--json', '--since', context.monthStart, '--until', context.today],
    };

    Promise.all([
      runCcusageJson(commands.claudeBlocks, envPath),
      runCcusageJson(commands.codexSession, envPath),
      runCcusageJson(commands.weekly, envPath),
      runCcusageJson(commands.monthly, envPath),
    ]).then(([claudeBlocks, codexSession, weekly, monthly]) => {
      if (this._destroyed)
        return;

      try {
        this._summary = summarizeUsageJson(
          {claudeBlocks, codexSession, weekly, monthly},
          context,
          configState.config
        );
      } catch (error) {
        this._summary = createStatusSummary(STATUS_ERROR, error.message, context.today, configState.config);
      }

      this._lastUpdated = nowTimestamp();
      this._syncPanel();
      this._rebuildMenu();
    }).catch(error => {
      if (this._destroyed)
        return;

      this._summary = createStatusSummary(STATUS_ERROR, error.message, context.today, configState.config);
      this._lastUpdated = nowTimestamp();
      this._syncPanel();
      this._rebuildMenu();
    }).finally(() => {
      this._refreshInProgress = false;
    });
  }

  _ensureRefreshTimer(seconds) {
    if (this._refreshSeconds === seconds && this._refreshSourceId)
      return;

    this._refreshSeconds = seconds;
    this._removeRefreshTimer();

    this._refreshSourceId = GLib.timeout_add_seconds(
      GLib.PRIORITY_DEFAULT,
      seconds,
      () => {
        this._refresh(false);
        return GLib.SOURCE_CONTINUE;
      }
    );
  }

  _removeRefreshTimer() {
    if (!this._refreshSourceId)
      return;

    GLib.Source.remove(this._refreshSourceId);
    this._refreshSourceId = 0;
  }

  _syncPanel() {
    if (this._summary.status === STATUS_READY) {
      this._statusLabel.hide();
      this._claudeLabel.show();
      this._separatorLabel.show();
      this._codexLabel.show();

      this._claudeLabel.text = `C ${formatPercent(this._summary.claude.percent)}`;
      this._codexLabel.text = `GPT ${formatPercent(this._summary.codex.percent)}`;
      this._claudeLabel.set_style_class_name(`ai-usage-panel-service ${classForLevel(this._summary.claude.level)}`);
      this._codexLabel.set_style_class_name(`ai-usage-panel-service ${classForLevel(this._summary.codex.level)}`);
    } else {
      this._statusLabel.text = this._summary.message;
      this._statusLabel.show();
      this._claudeLabel.hide();
      this._separatorLabel.hide();
      this._codexLabel.hide();
    }
  }

  _rebuildMenu() {
    this.menu.removeAll();

    if (this._summary.status === STATUS_READY) {
      this._addServiceSection('Claude Code', this._summary.claude);

      this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

      this._addServiceSection('GPT / Codex', this._summary.codex);
    } else {
      const item = new PopupMenu.PopupMenuItem(this._summary.message || 'Errore sconosciuto');
      item.setSensitive(false);
      this.menu.addMenuItem(item);
    }

    this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
    this.menu.addMenuItem(this._row('Ultimo aggiornamento', this._lastUpdated));

    const refreshItem = new PopupMenu.PopupImageMenuItem('Refresh', 'view-refresh-symbolic');
    refreshItem.connect('activate', () => this._refresh(true));
    this.menu.addMenuItem(refreshItem);
  }

  _addServiceSection(title, service) {
    const header = new PopupMenu.PopupMenuItem(title);
    header.setSensitive(false);
    header.label.set_style_class_name(`ai-usage-menu-header ${classForLevel(service.level)}`);
    this.menu.addMenuItem(header);

    for (const window of WINDOW_ORDER)
      this.menu.addMenuItem(this._progressRow(WINDOW_LABELS[window], service.windows[window]));

    const month = service.windows.month;
    this.menu.addMenuItem(this._row('Token mese', formatInteger(month.total)));
    this.menu.addMenuItem(this._row('Costo mese', formatUsd(month.cost)));
  }

  _progressRow(label, totals) {
    const item = new PopupMenu.PopupBaseMenuItem({
      reactive: false,
      can_focus: false,
    });
    item.add_style_class_name('ai-usage-progress-item');

    const box = new St.BoxLayout({
      vertical: true,
      x_expand: true,
    });

    const header = new St.BoxLayout({
      style_class: 'ai-usage-progress-header',
      x_expand: true,
    });

    const labelActor = new St.Label({
      text: label,
      style_class: 'ai-usage-progress-label',
      x_expand: true,
      y_align: Clutter.ActorAlign.CENTER,
    });

    const valueActor = new St.Label({
      text: `${formatPercent(totals.percent)}  ${formatUsd(totals.cost)} / ${formatUsd(totals.threshold)}`,
      style_class: `ai-usage-progress-value ${classForLevel(totals.level)}`,
      x_align: Clutter.ActorAlign.END,
      y_align: Clutter.ActorAlign.CENTER,
    });

    const bar = new St.Bin({
      style_class: 'ai-usage-progress-bar',
      style: `width: ${PROGRESS_BAR_WIDTH}px;`,
      x_expand: true,
    });
    const fillWidth = Math.round(PROGRESS_BAR_WIDTH * Math.min(Math.max(totals.percent, 0), 100) / 100);
    const fill = new St.Widget({
      style_class: `ai-usage-progress-fill ${classForLevel(totals.level)}`,
      style: `width: ${fillWidth}px;`,
    });

    bar.set_child(fill);
    header.add_child(labelActor);
    header.add_child(valueActor);
    box.add_child(header);
    box.add_child(bar);
    item.add_child(box);

    return item;
  }

  _row(label, value, level = null) {
    const item = new PopupMenu.PopupBaseMenuItem({
      reactive: false,
      can_focus: false,
    });
    item.add_style_class_name('ai-usage-menu-row');

    const labelActor = new St.Label({
      text: label,
      x_expand: true,
      y_align: Clutter.ActorAlign.CENTER,
    });
    labelActor.add_style_class_name('ai-usage-menu-label');

    const valueActor = new St.Label({
      text: value,
      style_class: `ai-usage-menu-value${level ? ` ${classForLevel(level)}` : ''}`,
      x_align: Clutter.ActorAlign.END,
      y_align: Clutter.ActorAlign.CENTER,
    });

    item.add_child(labelActor);
    item.add_child(valueActor);
    return item;
  }
});

export default class AiUsageTopbarExtension extends Extension {
  enable() {
    this._indicator = new AiUsageIndicator(this);
    Main.panel.addToStatusArea(this.uuid, this._indicator);
  }

  disable() {
    if (this._indicator) {
      this._indicator.destroy();
      this._indicator = null;
    }
  }
}
