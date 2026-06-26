import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {normalizeConfig} from './usageParser.js';

const CONFIG_FILE = 'config.json';

function readConfig(path) {
  const [ok, bytes] = GLib.file_get_contents(path);
  if (!ok)
    throw new Error(`Impossibile leggere ${path}`);

  return JSON.parse(new TextDecoder('utf-8').decode(bytes));
}

function writeConfig(path, config) {
  GLib.file_set_contents(path, `${JSON.stringify(config, null, 2)}\n`);
}

function spinRow(title, subtitle, value, lower, upper, step, digits) {
  const row = new Adw.ActionRow({
    title,
    subtitle,
  });
  const adjustment = new Gtk.Adjustment({
    lower,
    upper,
    step_increment: step,
    page_increment: step * 10,
    value,
  });
  const spin = new Gtk.SpinButton({
    adjustment,
    digits,
    numeric: true,
    valign: Gtk.Align.CENTER,
  });

  row.add_suffix(spin);
  row.activatable_widget = spin;

  return {row, spin};
}

export default class AiUsageTopbarPreferences extends ExtensionPreferences {
  fillPreferencesWindow(window) {
    const configPath = GLib.build_filenamev([this.path, CONFIG_FILE]);
    let config;

    try {
      config = readConfig(configPath);
    } catch (_error) {
      config = {
        claudeDailyUsd: 0,
        codexDailyUsd: 0,
        refreshSeconds: 60,
      };
    }

    const page = new Adw.PreferencesPage({
      title: 'AI Usage Topbar',
      icon_name: 'utilities-system-monitor-symbolic',
    });

    const group = new Adw.PreferencesGroup({
      title: 'Configurazione',
      description: configPath,
    });

    const claude = spinRow(
      'Soglia giornaliera Claude Code',
      'USD usati per calcolare la percentuale nella Top Bar',
      Number(config.claudeDailyUsd) || 0,
      0,
      100000,
      1,
      2
    );
    const codex = spinRow(
      'Soglia giornaliera Codex CLI',
      'USD usati per calcolare la percentuale nella Top Bar',
      Number(config.codexDailyUsd) || 0,
      0,
      100000,
      1,
      2
    );
    const refresh = spinRow(
      'Refresh automatico',
      'Secondi tra due letture di ccusage',
      Number(config.refreshSeconds) || 60,
      5,
      3600,
      5,
      0
    );

    group.add(claude.row);
    group.add(codex.row);
    group.add(refresh.row);

    const statusRow = new Adw.ActionRow({
      title: 'Stato',
      subtitle: 'Modifica i valori e salva il file config.json.',
    });
    group.add(statusRow);

    const buttonRow = new Adw.ActionRow({title: 'Salva'});
    const saveButton = new Gtk.Button({
      label: 'Salva configurazione',
      valign: Gtk.Align.CENTER,
    });
    saveButton.add_css_class('suggested-action');
    buttonRow.add_suffix(saveButton);
    buttonRow.activatable_widget = saveButton;
    group.add(buttonRow);

    saveButton.connect('clicked', () => {
      const nextConfig = {
        ...config,
        claudeDailyUsd: claude.spin.value,
        codexDailyUsd: codex.spin.value,
        refreshSeconds: Math.round(refresh.spin.value),
      };
      const normalized = normalizeConfig(nextConfig);

      if (!normalized.ok) {
        statusRow.subtitle = normalized.errors.join(', ');
        return;
      }

      try {
        writeConfig(configPath, nextConfig);
        statusRow.subtitle = 'config.json salvato. L\'estensione rileggera il file al prossimo refresh.';
      } catch (error) {
        statusRow.subtitle = error.message;
      }
    });

    page.add(group);
    window.add(page);
  }
}
