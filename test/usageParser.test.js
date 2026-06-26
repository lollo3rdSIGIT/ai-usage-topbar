import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STATUS_NO_DATA,
  STATUS_READY,
  formatInteger,
  normalizeConfig,
  panelText,
  summarizeDailyUsage,
  usageLevel,
} from '../usageParser.js';

const config = {
  claudeDailyUsd: 40,
  codexDailyUsd: 10,
  refreshSeconds: 60,
};

test('normalizza una configurazione valida', () => {
  const normalized = normalizeConfig(config);

  assert.equal(normalized.ok, true);
  assert.deepEqual(normalized.config, config);
});

test('accetta un path ccusage opzionale', () => {
  const normalized = normalizeConfig({
    ...config,
    ccusagePath: '~/bin/ccusage',
  });

  assert.equal(normalized.ok, true);
  assert.equal(normalized.config.ccusagePath, '~/bin/ccusage');
});

test('rifiuta soglie mancanti o non positive', () => {
  const normalized = normalizeConfig({
    claudeDailyUsd: 0,
    codexDailyUsd: -1,
    refreshSeconds: 1,
  });

  assert.equal(normalized.ok, false);
  assert.equal(normalized.errors.length, 3);
});

test('classifica Claude e Codex dai modelBreakdowns di ccusage', () => {
  const summary = summarizeDailyUsage({
    daily: [
      {
        period: '2026-06-26',
        metadata: {
          agents: ['claude', 'codex'],
        },
        modelBreakdowns: [
          {
            cacheCreationTokens: 788579,
            cacheReadTokens: 42376244,
            cost: 39.09262449999998,
            inputTokens: 14281,
            modelName: 'claude-opus-4-8',
            outputTokens: 425282,
          },
          {
            cacheCreationTokens: 0,
            cacheReadTokens: 272256,
            cost: 1.5722930000000002,
            inputTokens: 217549,
            modelName: 'gpt-5.5',
            outputTokens: 11614,
          },
        ],
      },
    ],
  }, '2026-06-26', config);

  assert.equal(summary.status, STATUS_READY);
  assert.equal(summary.claude.input, 14281);
  assert.equal(summary.claude.cacheWrite, 788579);
  assert.equal(summary.codex.input, 217549);
  assert.equal(summary.codex.cacheRead, 272256);
  assert.equal(Math.round(summary.claude.percent), 98);
  assert.equal(Math.round(summary.codex.percent), 16);
  assert.equal(panelText(summary), '🤖 C 98% | GPT 16%');
});

test('se non esistono dati per oggi restituisce no-data', () => {
  const summary = summarizeDailyUsage({
    daily: [
      {
        period: '2026-06-25',
        modelBreakdowns: [],
      },
    ],
  }, '2026-06-26', config);

  assert.equal(summary.status, STATUS_NO_DATA);
  assert.equal(summary.message, 'Nessun dato oggi');
});

test('assegna i colori richiesti dalle soglie', () => {
  assert.equal(usageLevel(59.9), 'green');
  assert.equal(usageLevel(60), 'yellow');
  assert.equal(usageLevel(85), 'yellow');
  assert.equal(usageLevel(85.1), 'red');
});

test('formatta gli interi con separatore italiano', () => {
  assert.equal(formatInteger(44105805), '44.105.805');
});
