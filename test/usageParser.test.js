import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STATUS_NO_DATA,
  STATUS_READY,
  WINDOW_KEYS,
  formatInteger,
  normalizeConfig,
  panelText,
  summarizeUsage,
  usageLevel,
} from '../usageParser.js';

const config = {
  claudeFiveHourUsd: 40,
  claudeWeeklyUsd: 280,
  claudeMonthlyUsd: 1200,
  codexFiveHourUsd: 10,
  codexWeeklyUsd: 70,
  codexMonthlyUsd: 300,
  refreshSeconds: 60,
};

const context = {
  today: '2026-06-29',
  weekStart: '2026-06-29',
  monthStart: '2026-06-01',
  month: '2026-06',
  nowMs: Date.parse('2026-06-29T07:30:00.000Z'),
  fiveHourStartMs: Date.parse('2026-06-29T02:30:00.000Z'),
};

test('normalizza una configurazione valida', () => {
  const normalized = normalizeConfig(config);

  assert.equal(normalized.ok, true);
  assert.deepEqual(normalized.config, config);
});

test('deriva le nuove soglie da una configurazione legacy giornaliera', () => {
  const normalized = normalizeConfig({
    claudeDailyUsd: 40,
    codexDailyUsd: 10,
    refreshSeconds: 60,
  });

  assert.equal(normalized.ok, true);
  assert.equal(normalized.config.claudeFiveHourUsd, 40);
  assert.equal(normalized.config.claudeWeeklyUsd, 280);
  assert.equal(normalized.config.claudeMonthlyUsd, 1200);
  assert.equal(normalized.config.codexFiveHourUsd, 10);
  assert.equal(normalized.config.codexWeeklyUsd, 70);
  assert.equal(normalized.config.codexMonthlyUsd, 300);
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
    claudeFiveHourUsd: 0,
    codexFiveHourUsd: -1,
    refreshSeconds: 1,
  });

  assert.equal(normalized.ok, false);
  assert.ok(normalized.errors.includes('claudeFiveHourUsd deve essere un numero maggiore di zero'));
  assert.ok(normalized.errors.includes('codexFiveHourUsd deve essere un numero maggiore di zero'));
  assert.ok(normalized.errors.includes('refreshSeconds deve essere almeno 5'));
});

test('riassume Claude e GPT su finestre 5 ore, settimana e mese', () => {
  const summary = summarizeUsage({
    claudeBlocks: {
      blocks: [
        {
          costUSD: 4.512271500000001,
          isActive: true,
          isGap: false,
          tokenCounts: {
            cacheCreationInputTokens: 268174,
            cacheReadInputTokens: 2737983,
            inputTokens: 318,
            outputTokens: 18398,
          },
          totalTokens: 3024873,
        },
      ],
    },
    codexSession: {
      sessions: [
        {
          cacheCreationTokens: 0,
          cacheReadTokens: 336256,
          costUSD: 0.8312280000000001,
          inputTokens: 90464,
          lastActivity: '2026-06-29T07:00:00.000Z',
          models: {
            'gpt-5.5': {
              cacheCreationTokens: 0,
              cacheReadTokens: 336256,
              inputTokens: 90464,
              outputTokens: 7026,
              totalTokens: 433746,
            },
          },
          outputTokens: 7026,
          totalTokens: 433746,
        },
      ],
    },
    weekly: {
      weekly: [
        {
          metadata: {
            agents: ['claude', 'codex'],
          },
          modelBreakdowns: [
            {
              cacheCreationTokens: 268174,
              cacheReadTokens: 2737983,
              cost: 4.512271500000001,
              inputTokens: 318,
              modelName: 'claude-opus-4-8',
              outputTokens: 18398,
            },
            {
              cacheCreationTokens: 0,
              cacheReadTokens: 336256,
              cost: 0.8312280000000001,
              inputTokens: 90464,
              modelName: 'gpt-5.5',
              outputTokens: 7026,
            },
          ],
          period: '2026-06-29',
        },
      ],
    },
    monthly: {
      monthly: [
        {
          metadata: {
            agents: ['claude', 'codex'],
          },
          modelBreakdowns: [
            {
              cacheCreationTokens: 2095579,
              cacheReadTokens: 104383344,
              cost: 97.02100949999996,
              inputTokens: 44443,
              modelName: 'claude-opus-4-8',
              outputTokens: 973443,
            },
            {
              cacheCreationTokens: 0,
              cacheReadTokens: 6816512,
              cost: 9.357321,
              inputTokens: 702109,
              modelName: 'gpt-5.5',
              outputTokens: 81284,
            },
          ],
          period: '2026-06',
        },
      ],
    },
  }, context, config);

  assert.equal(summary.status, STATUS_READY);
  assert.equal(summary.claude.windows[WINDOW_KEYS.FIVE_HOUR].input, 318);
  assert.equal(summary.claude.windows[WINDOW_KEYS.FIVE_HOUR].cacheWrite, 268174);
  assert.equal(summary.codex.windows[WINDOW_KEYS.FIVE_HOUR].input, 90464);
  assert.equal(summary.codex.windows[WINDOW_KEYS.FIVE_HOUR].cacheRead, 336256);
  assert.equal(Math.round(summary.claude.percent), 11);
  assert.equal(Math.round(summary.codex.percent), 8);
  assert.equal(Math.round(summary.claude.windows[WINDOW_KEYS.MONTH].percent), 8);
  assert.equal(Math.round(summary.codex.windows[WINDOW_KEYS.MONTH].percent), 3);
  assert.equal(panelText(summary), '🤖 C 11% | GPT 8%');
});

test('se non esistono dati nel periodo corrente restituisce no-data', () => {
  const summary = summarizeUsage({
    claudeBlocks: {blocks: []},
    codexSession: {session: []},
    weekly: {weekly: []},
    monthly: {monthly: []},
  }, context, config);

  assert.equal(summary.status, STATUS_NO_DATA);
  assert.equal(summary.message, 'Nessun dato nel periodo corrente');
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
