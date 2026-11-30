import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {normalizeConfig} from './usageParser.js';

const CONFIG_FILE = 'config.json';
const DEFAULT_CONFIG = Object.freeze({
  claudeFiveHourUsd: 40,
  claudeWeeklyUsd: 280,
  claudeMonthlyUsd: 1200,
  codexFiveHourUsd: 10,
  codexWeeklyUsd: 70,
  codexMonthlyUsd: 300,
  refreshSeconds: 60,
});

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
      config = {...DEFAULT_CONFIG};
    }

    const loaded = normalizeConfig(config);
    if (loaded.ok)
      config = {...config, ...loaded.config};

    const page = new Adw.PreferencesPage({
      title: 'AI Usage Topbar',
      icon_name: 'utilities-system-monitor-symbolic',
    });

    const group = new Adw.PreferencesGroup({
      title: 'Configurazione',
      description: configPath,
    });

    const claudeFiveHour = spinRow(
      'Claude Code - 5 ore',
      'Soglia USD per la percentuale compatta nella Top Bar',
      Number(config.claudeFiveHourUsd) || 0,
      0,
      100000,
      1,
      2
    );
    const claudeWeekly = spinRow(
      'Claude Code - settimana',
      'Soglia USD per la barra settimanale',
      Number(config.claudeWeeklyUsd) || 0,
      0,
      100000,
      1,
      2
    );
    const claudeMonthly = spinRow(
      'Claude Code - mese',
      'Soglia USD per la barra mensile',
      Number(config.claudeMonthlyUsd) || 0,
      0,
      100000,
      1,
      2
    );
    const codexFiveHour = spinRow(
      'GPT / Codex - 5 ore',
      'Soglia USD per la percentuale compatta nella Top Bar',
      Number(config.codexFiveHourUsd) || 0,
      0,
      100000,
      1,
      2
    );
    const codexWeekly = spinRow(
      'GPT / Codex - settimana',
      'Soglia USD per la barra settimanale',
      Number(config.codexWeeklyUsd) || 0,
      0,
      100000,
      1,
      2
    );
    const codexMonthly = spinRow(
      'GPT / Codex - mese',
      'Soglia USD per la barra mensile',
      Number(config.codexMonthlyUsd) || 0,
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

    group.add(claudeFiveHour.row);
    group.add(claudeWeekly.row);
    group.add(claudeMonthly.row);
    group.add(codexFiveHour.row);
    group.add(codexWeekly.row);
    group.add(codexMonthly.row);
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
        claudeFiveHourUsd: claudeFiveHour.spin.value,
        claudeWeeklyUsd: claudeWeekly.spin.value,
        claudeMonthlyUsd: claudeMonthly.spin.value,
        codexFiveHourUsd: codexFiveHour.spin.value,
        codexWeeklyUsd: codexWeekly.spin.value,
        codexMonthlyUsd: codexMonthly.spin.value,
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
