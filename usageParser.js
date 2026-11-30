export const STATUS_READY = 'ready';
export const STATUS_NO_DATA = 'no-data';
export const STATUS_CCUSAGE_MISSING = 'ccusage-missing';
export const STATUS_CONFIG_ERROR = 'config-error';
export const STATUS_ERROR = 'error';
export const STATUS_LOADING = 'loading';

export const SERVICE_KEYS = Object.freeze({
  CLAUDE: 'claude',
  CODEX: 'codex',
});

export const WINDOW_KEYS = Object.freeze({
  FIVE_HOUR: 'fiveHour',
  WEEK: 'week',
  MONTH: 'month',
});

export const WINDOW_ORDER = Object.freeze([
  WINDOW_KEYS.FIVE_HOUR,
  WINDOW_KEYS.WEEK,
  WINDOW_KEYS.MONTH,
]);

export const WINDOW_LABELS = Object.freeze({
  [WINDOW_KEYS.FIVE_HOUR]: '5 ore',
  [WINDOW_KEYS.WEEK]: 'Settimana',
  [WINDOW_KEYS.MONTH]: 'Mese',
});

const LIMIT_KEYS = Object.freeze({
  [SERVICE_KEYS.CLAUDE]: Object.freeze({
    [WINDOW_KEYS.FIVE_HOUR]: 'claudeFiveHourUsd',
    [WINDOW_KEYS.WEEK]: 'claudeWeeklyUsd',
    [WINDOW_KEYS.MONTH]: 'claudeMonthlyUsd',
    legacyDaily: 'claudeDailyUsd',
  }),
  [SERVICE_KEYS.CODEX]: Object.freeze({
    [WINDOW_KEYS.FIVE_HOUR]: 'codexFiveHourUsd',
    [WINDOW_KEYS.WEEK]: 'codexWeeklyUsd',
    [WINDOW_KEYS.MONTH]: 'codexMonthlyUsd',
    legacyDaily: 'codexDailyUsd',
  }),
});

const LEGACY_DAILY_MULTIPLIERS = Object.freeze({
  [WINDOW_KEYS.FIVE_HOUR]: 1,
  [WINDOW_KEYS.WEEK]: 7,
  [WINDOW_KEYS.MONTH]: 30,
});

const EMPTY_TOTALS = Object.freeze({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  total: 0,
  cost: 0,
  percent: 0,
  level: 'green',
});

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizePositiveNumber(config, key, errors) {
  const value = toNumber(config?.[key]);
  if (value === null || value <= 0) {
    errors.push(`${key} deve essere un numero maggiore di zero`);
    return null;
  }

  return value;
}

function normalizeLimit(config, service, window, errors) {
  const keys = LIMIT_KEYS[service];
  const key = keys[window];

  if (hasOwn(config, key))
    return normalizePositiveNumber(config, key, errors);

  if (hasOwn(config, keys.legacyDaily)) {
    const legacyDaily = normalizePositiveNumber(config, keys.legacyDaily, errors);
    return legacyDaily === null
      ? null
      : legacyDaily * LEGACY_DAILY_MULTIPLIERS[window];
  }

  errors.push(`${key} deve essere un numero maggiore di zero`);
  return null;
}

export function normalizeConfig(config) {
  const errors = [];
  const refreshSecondsRaw = normalizePositiveNumber(config, 'refreshSeconds', errors);
  const refreshSeconds = refreshSecondsRaw === null ? null : Math.round(refreshSecondsRaw);
  const ccusagePath = typeof config?.ccusagePath === 'string'
    ? config.ccusagePath.trim()
    : '';

  const normalizedConfig = {
    claudeFiveHourUsd: normalizeLimit(config, SERVICE_KEYS.CLAUDE, WINDOW_KEYS.FIVE_HOUR, errors),
    claudeWeeklyUsd: normalizeLimit(config, SERVICE_KEYS.CLAUDE, WINDOW_KEYS.WEEK, errors),
    claudeMonthlyUsd: normalizeLimit(config, SERVICE_KEYS.CLAUDE, WINDOW_KEYS.MONTH, errors),
    codexFiveHourUsd: normalizeLimit(config, SERVICE_KEYS.CODEX, WINDOW_KEYS.FIVE_HOUR, errors),
    codexWeeklyUsd: normalizeLimit(config, SERVICE_KEYS.CODEX, WINDOW_KEYS.WEEK, errors),
    codexMonthlyUsd: normalizeLimit(config, SERVICE_KEYS.CODEX, WINDOW_KEYS.MONTH, errors),
    refreshSeconds,
  };

  if (refreshSeconds !== null && refreshSeconds < 5)
    errors.push('refreshSeconds deve essere almeno 5');

  if (ccusagePath)
    normalizedConfig.ccusagePath = ccusagePath;

  return {
    ok: errors.length === 0,
    errors,
    config: normalizedConfig,
  };
}

function rawTotals() {
  return {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    total: 0,
    cost: 0,
  };
}

function emptyTotals(threshold = 1) {
  return {
    ...EMPTY_TOTALS,
    threshold,
  };
}

function limitFor(config, service, window) {
  return config?.[LIMIT_KEYS[service][window]] ?? 1;
}

function emptyService(config, service) {
  const windows = {
    [WINDOW_KEYS.FIVE_HOUR]: emptyTotals(limitFor(config, service, WINDOW_KEYS.FIVE_HOUR)),
    [WINDOW_KEYS.WEEK]: emptyTotals(limitFor(config, service, WINDOW_KEYS.WEEK)),
    [WINDOW_KEYS.MONTH]: emptyTotals(limitFor(config, service, WINDOW_KEYS.MONTH)),
  };

  return {
    ...windows[WINDOW_KEYS.FIVE_HOUR],
    windows,
  };
}

function addTokens(target, source) {
  target.input += Number(source.inputTokens ?? source.input ?? 0);
  target.output += Number(source.outputTokens ?? source.output ?? 0);
  target.cacheRead += Number(source.cacheReadTokens ?? source.cacheRead ?? 0);
  target.cacheWrite += Number(source.cacheCreationTokens ?? source.cacheWriteTokens ?? source.cacheWrite ?? 0);
  target.cost += Number(source.cost ?? source.totalCost ?? 0);

  const explicitTotal = source.totalTokens ?? source.total;
  target.total += explicitTotal === undefined
    ? Number(source.inputTokens ?? source.input ?? 0) +
      Number(source.outputTokens ?? source.output ?? 0) +
      Number(source.cacheReadTokens ?? source.cacheRead ?? 0) +
      Number(source.cacheCreationTokens ?? source.cacheWriteTokens ?? source.cacheWrite ?? 0)
    : Number(explicitTotal);
}

function addBlockTokens(target, block) {
  const tokenCounts = block?.tokenCounts ?? {};

  target.input += Number(tokenCounts.inputTokens ?? 0);
  target.output += Number(tokenCounts.outputTokens ?? 0);
  target.cacheRead += Number(tokenCounts.cacheReadInputTokens ?? 0);
  target.cacheWrite += Number(tokenCounts.cacheCreationInputTokens ?? 0);
  target.cost += Number(block?.costUSD ?? block?.cost ?? 0);
  target.total += Number(block?.totalTokens ?? 0);
}

function addCodexSessionTokens(target, entry) {
  target.input += Number(entry?.inputTokens ?? 0);
  target.output += Number(entry?.outputTokens ?? 0);
  target.cacheRead += Number(entry?.cacheReadTokens ?? 0);
  target.cacheWrite += Number(entry?.cacheCreationTokens ?? 0);
  target.cost += Number(entry?.costUSD ?? entry?.cost ?? entry?.totalCost ?? 0);
  target.total += Number(entry?.totalTokens ?? 0);
}

function modelNameOf(item) {
  return String(item?.modelName ?? item?.model ?? '').toLowerCase();
}

function agentOf(item) {
  return String(item?.agent ?? '').toLowerCase();
}

function metadataAgentsOf(entry) {
  const agents = entry?.metadata?.agents;
  return Array.isArray(agents)
    ? agents.map(agent => String(agent).toLowerCase())
    : [];
}

function classifyBreakdown(item, entry) {
  const modelName = modelNameOf(item);
  const agent = agentOf(item) || agentOf(entry);

  if (agent === 'claude')
    return SERVICE_KEYS.CLAUDE;

  if (agent === 'codex')
    return SERVICE_KEYS.CODEX;

  // ccusage aggregates agents in one period row; model names are the most
  // stable discriminator available for mixed Claude Code + Codex CLI periods.
  if (modelName.includes('claude'))
    return SERVICE_KEYS.CLAUDE;

  if (
    modelName.includes('codex') ||
    modelName.includes('gpt') ||
    modelName.includes('openai') ||
    /^o\d/.test(modelName)
  ) {
    return SERVICE_KEYS.CODEX;
  }

  const agents = metadataAgentsOf(entry);
  if (agents.length === 1) {
    if (agents[0] === 'claude')
      return SERVICE_KEYS.CLAUDE;
    if (agents[0] === 'codex')
      return SERVICE_KEYS.CODEX;
  }

  return null;
}

export function usageLevel(percent) {
  if (percent < 60)
    return 'green';

  if (percent <= 85)
    return 'yellow';

  return 'red';
}

function finalizeTotals(totals, threshold) {
  // Percentages are cost based because the configurable thresholds are USD
  // equivalents. ccusage already accounts for different model prices.
  const percent = threshold > 0 ? (totals.cost / threshold) * 100 : 0;

  return {
    ...totals,
    threshold,
    percent,
    level: usageLevel(percent),
  };
}

function serviceFromWindows(fiveHour, week, month) {
  const windows = {
    [WINDOW_KEYS.FIVE_HOUR]: fiveHour,
    [WINDOW_KEYS.WEEK]: week,
    [WINDOW_KEYS.MONTH]: month,
  };

  return {
    ...fiveHour,
    windows,
  };
}

function parsePayload(payload) {
  if (typeof payload === 'string')
    return JSON.parse(payload);

  return payload ?? {};
}

function periodEntries(payload, key) {
  const entries = parsePayload(payload)?.[key];
  return Array.isArray(entries) ? entries : [];
}

function periodEntry(payload, key, period) {
  const entries = periodEntries(payload, key);
  return entries.find(entry => entry?.period === period) ?? null;
}

function codexSessionEntries(payload) {
  const parsed = parsePayload(payload);

  if (Array.isArray(parsed?.sessions))
    return parsed.sessions;

  if (Array.isArray(parsed?.session))
    return parsed.session;

  return [];
}

function totalsFromPeriodEntry(entry, service) {
  const totals = rawTotals();
  if (!entry)
    return totals;

  const breakdowns = Array.isArray(entry.modelBreakdowns) && entry.modelBreakdowns.length > 0
    ? entry.modelBreakdowns
    : [entry];

  for (const breakdown of breakdowns) {
    if (classifyBreakdown(breakdown, entry) === service)
      addTokens(totals, breakdown);
  }

  return totals;
}

function activeClaudeBlock(payload) {
  const blocks = periodEntries(payload, 'blocks');
  return blocks.find(block => block?.isActive && !block?.isGap) ?? null;
}

function totalsFromClaudeFiveHour(payload) {
  const totals = rawTotals();
  const block = activeClaudeBlock(payload);

  if (block)
    addBlockTokens(totals, block);

  return totals;
}

function sessionTimestampMs(entry) {
  const lastActivity = Date.parse(String(entry?.metadata?.lastActivity ?? entry?.lastActivity ?? ''));
  if (Number.isFinite(lastActivity))
    return lastActivity;

  const period = String(entry?.period ?? entry?.sessionId ?? entry?.sessionFile ?? '');
  const match = /rollout-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/.exec(period);
  if (!match)
    return null;

  const [, date, hour, minute, second] = match;
  const timestamp = Date.parse(`${date}T${hour}:${minute}:${second}`);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function isInFiveHourWindow(entry, context) {
  const timestamp = sessionTimestampMs(entry);
  if (timestamp === null)
    return false;

  return timestamp >= context.fiveHourStartMs && timestamp <= context.nowMs;
}

function totalsFromCodexFiveHour(payload, context) {
  const totals = rawTotals();

  for (const entry of codexSessionEntries(payload)) {
    if (!isInFiveHourWindow(entry, context))
      continue;

    if (Array.isArray(entry.modelBreakdowns) && entry.modelBreakdowns.length > 0)
      addTokens(totals, totalsFromPeriodEntry(entry, SERVICE_KEYS.CODEX));
    else
      addCodexSessionTokens(totals, entry);
  }

  return totals;
}

function serviceHasUsage(service) {
  return WINDOW_ORDER.some(window => {
    const totals = service.windows[window];
    return totals.total > 0 || totals.cost > 0;
  });
}

export function summarizeUsage(payloads, context, config) {
  const claudeFiveHour = finalizeTotals(
    totalsFromClaudeFiveHour(payloads.claudeBlocks),
    config.claudeFiveHourUsd
  );
  const claudeWeek = finalizeTotals(
    totalsFromPeriodEntry(periodEntry(payloads.weekly, 'weekly', context.weekStart), SERVICE_KEYS.CLAUDE),
    config.claudeWeeklyUsd
  );
  const claudeMonth = finalizeTotals(
    totalsFromPeriodEntry(periodEntry(payloads.monthly, 'monthly', context.month), SERVICE_KEYS.CLAUDE),
    config.claudeMonthlyUsd
  );

  const codexFiveHour = finalizeTotals(
    totalsFromCodexFiveHour(payloads.codexSession, context),
    config.codexFiveHourUsd
  );
  const codexWeek = finalizeTotals(
    totalsFromPeriodEntry(periodEntry(payloads.weekly, 'weekly', context.weekStart), SERVICE_KEYS.CODEX),
    config.codexWeeklyUsd
  );
  const codexMonth = finalizeTotals(
    totalsFromPeriodEntry(periodEntry(payloads.monthly, 'monthly', context.month), SERVICE_KEYS.CODEX),
    config.codexMonthlyUsd
  );

  const claude = serviceFromWindows(claudeFiveHour, claudeWeek, claudeMonth);
  const codex = serviceFromWindows(codexFiveHour, codexWeek, codexMonth);

  if (!serviceHasUsage(claude) && !serviceHasUsage(codex))
    return createStatusSummary(STATUS_NO_DATA, 'Nessun dato nel periodo corrente', context.today, config);

  return {
    status: STATUS_READY,
    message: '',
    today: context.today,
    claude,
    codex,
  };
}

export function summarizeUsageJson(payloads, context, config) {
  return summarizeUsage({
    claudeBlocks: parsePayload(payloads.claudeBlocks),
    codexSession: parsePayload(payloads.codexSession),
    weekly: parsePayload(payloads.weekly),
    monthly: parsePayload(payloads.monthly),
  }, context, config);
}

export function createStatusSummary(status, message, today = '', config = {}) {
  return {
    status,
    message,
    today,
    claude: emptyService(config, SERVICE_KEYS.CLAUDE),
    codex: emptyService(config, SERVICE_KEYS.CODEX),
  };
}

export function formatInteger(value) {
  return Math.round(Number(value) || 0)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatUsd(value) {
  return `$${(Number(value) || 0).toFixed(2)}`;
}

export function formatPercent(value) {
  return `${Math.round(Number(value) || 0)}%`;
}

export function panelText(summary) {
  if (summary.status === STATUS_READY)
    return `🤖 C ${formatPercent(summary.claude.percent)} | GPT ${formatPercent(summary.codex.percent)}`;

  return `🤖 ${summary.message}`;
}
