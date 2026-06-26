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

export function normalizeConfig(config) {
  const errors = [];
  const claudeDailyUsd = normalizePositiveNumber(config, 'claudeDailyUsd', errors);
  const codexDailyUsd = normalizePositiveNumber(config, 'codexDailyUsd', errors);
  const refreshSecondsRaw = normalizePositiveNumber(config, 'refreshSeconds', errors);
  const refreshSeconds = refreshSecondsRaw === null ? null : Math.round(refreshSecondsRaw);
  const ccusagePath = typeof config?.ccusagePath === 'string'
    ? config.ccusagePath.trim()
    : '';

  if (refreshSeconds !== null && refreshSeconds < 5)
    errors.push('refreshSeconds deve essere almeno 5');

  const normalizedConfig = {
    claudeDailyUsd,
    codexDailyUsd,
    refreshSeconds,
  };

  if (ccusagePath)
    normalizedConfig.ccusagePath = ccusagePath;

  return {
    ok: errors.length === 0,
    errors,
    config: normalizedConfig,
  };
}

function emptyTotals(threshold = 1) {
  return {
    ...EMPTY_TOTALS,
    threshold,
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

function modelNameOf(item) {
  return String(item?.modelName ?? item?.model ?? '').toLowerCase();
}

function metadataAgentsOf(entry) {
  const agents = entry?.metadata?.agents;
  return Array.isArray(agents)
    ? agents.map(agent => String(agent).toLowerCase())
    : [];
}

function classifyBreakdown(item, entry) {
  const modelName = modelNameOf(item);

  // ccusage aggregates agents in one daily row; model names are the most
  // stable discriminator available for mixed Claude Code + Codex CLI days.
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
  // Percentages are cost based because the user-configurable thresholds are USD
  // daily budgets, not token counts.
  const percent = threshold > 0 ? (totals.cost / threshold) * 100 : 0;

  return {
    ...totals,
    threshold,
    percent,
    level: usageLevel(percent),
  };
}

export function summarizeDailyUsage(payload, today, config) {
  const claude = emptyTotals(config.claudeDailyUsd);
  const codex = emptyTotals(config.codexDailyUsd);
  const daily = Array.isArray(payload?.daily) ? payload.daily : [];
  const todayEntry = daily.find(entry => entry?.period === today);

  if (!todayEntry) {
    return createStatusSummary(STATUS_NO_DATA, 'Nessun dato oggi', today, config);
  }

  // Older or reduced ccusage JSON can omit modelBreakdowns. In that case the
  // daily entry itself still carries the same token fields.
  const breakdowns = Array.isArray(todayEntry.modelBreakdowns) && todayEntry.modelBreakdowns.length > 0
    ? todayEntry.modelBreakdowns
    : [todayEntry];

  for (const breakdown of breakdowns) {
    const service = classifyBreakdown(breakdown, todayEntry);
    if (service === SERVICE_KEYS.CLAUDE)
      addTokens(claude, breakdown);
    else if (service === SERVICE_KEYS.CODEX)
      addTokens(codex, breakdown);
  }

  if (claude.total === 0 && codex.total === 0)
    return createStatusSummary(STATUS_NO_DATA, 'Nessun dato oggi', today, config);

  return {
    status: STATUS_READY,
    message: '',
    today,
    claude: finalizeTotals(claude, config.claudeDailyUsd),
    codex: finalizeTotals(codex, config.codexDailyUsd),
  };
}

export function summarizeDailyUsageJson(jsonText, today, config) {
  return summarizeDailyUsage(JSON.parse(jsonText), today, config);
}

export function createStatusSummary(status, message, today = '', config = {}) {
  return {
    status,
    message,
    today,
    claude: emptyTotals(config.claudeDailyUsd ?? 1),
    codex: emptyTotals(config.codexDailyUsd ?? 1),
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
