/**
 * Optional native LongMemory provider.
 *
 * Runtime requirements:
 * - Node.js >= 20 (the package itself is ESM only).
 * - The official npm package `longmemory` (verified against 2.1.6, Apache-2.0).
 *
 * Setup:
 * - Install the optional package with `npm install longmemory`.
 * - Opt in with `AIPAL_LONG_MEMORY=1` or a `longMemory: { enabled: true }` option.
 * - Optional persistent settings: `AIPAL_LONG_MEMORY_DB_PATH`,
 *   `AIPAL_LONG_MEMORY_TENANT_ID`, `AIPAL_LONG_MEMORY_USER_ID`.
 * - Persistent sqlite stores require a working native `better-sqlite3` binding
 *   for the current Node.js runtime; the in-memory default needs no service.
 *
 * The package is loaded lazily with `await import('longmemory')`, so the default
 * path never imports it or requires it to be installed.
 */

const ENV_ENABLED = 'AIPAL_LONG_MEMORY';
const ENV_DB_PATH = 'AIPAL_LONG_MEMORY_DB_PATH';
const ENV_TENANT_ID = 'AIPAL_LONG_MEMORY_TENANT_ID';
const ENV_USER_ID = 'AIPAL_LONG_MEMORY_USER_ID';

const DEFAULT_USER_ID = 'aipal';
const DEFAULT_TENANT_ID = 'default';

function readBoolean(raw, fallback = false) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const normalized = String(raw).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function firstValue(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function normalizeConfig(options = {}) {
  const env = process.env;
  const dbPath = firstValue(options.dbPath, options.db_path, env[ENV_DB_PATH]);
  const store = firstValue(options.store, dbPath ? 'sqlite' : '');
  const tenantId = firstValue(
    options.tenantId,
    options.tenant_id,
    env[ENV_TENANT_ID]
  );
  const userId = firstValue(
    options.userId,
    options.user_id,
    env[ENV_USER_ID],
    DEFAULT_USER_ID
  );
  return {
    dbPath,
    enabled:
      options.enabled === undefined
        ? readBoolean(env[ENV_ENABLED], false)
        : Boolean(options.enabled),
    store,
    tenantId,
    userId,
  };
}

function buildCreateMemoryOptions(config) {
  if (!config.store) return undefined;
  return {
    store: config.store,
    db_path: config.dbPath,
    tenant_id: config.tenantId || DEFAULT_TENANT_ID,
    user_id: config.userId || DEFAULT_USER_ID,
  };
}

function isLongMemoryEnabled(options = {}) {
  return normalizeConfig(options).enabled;
}

function createLongMemoryProvider(options = {}) {
  const config = normalizeConfig(options);
  let memoryPromise;

  async function getMemory() {
    if (!memoryPromise) {
      memoryPromise = (async () => {
        const module = await import('longmemory');
        const createMemory = module.createMemory || module.create_memory;
        if (typeof createMemory !== 'function') {
          throw new Error('longmemory does not export createMemory');
        }
        return createMemory(buildCreateMemoryOptions(config));
      })().catch((err) => {
        memoryPromise = null;
        throw err;
      });
    }
    return memoryPromise;
  }

  async function ingest(event = {}) {
    if (!config.enabled) return { skipped: true };
    const text = String(event.text || '').trim();
    if (!text) return { skipped: true };
    const memory = await getMemory();
    return memory.ingest({
      user_id: firstValue(event.userId, event.user_id, config.userId),
      text,
    });
  }

  async function recall(query = {}) {
    if (!config.enabled) return null;
    const text = String(query.text || '').trim();
    if (!text) return null;
    const memory = await getMemory();
    return memory.recall({
      text,
      mode: firstValue(query.mode, 'strict'),
    });
  }

  async function close() {
    if (!memoryPromise) return;
    const pending = memoryPromise;
    memoryPromise = null;
    try {
      const memory = await pending;
      if (memory && typeof memory.close === 'function') {
        await memory.close();
      }
    } catch {
      return;
    }
  }

  return {
    close,
    enabled: config.enabled,
    ingest,
    recall,
  };
}

module.exports = {
  createLongMemoryProvider,
  isLongMemoryEnabled,
};
