const assert = require('node:assert/strict');
const test = require('node:test');

const {
  createLongMemoryProvider,
  isLongMemoryEnabled,
} = require('../../src/services/longmemory');
const { createMemoryService } = require('../../src/services/memory');

function createService(longMemory) {
  return createMemoryService({
    appendMemoryEvent: async () => {},
    buildThreadBootstrap: async () => '',
    configPath: '/tmp/config.json',
    curateMemory: async () => ({ eventsProcessed: 0, bytes: 0 }),
    documentDir: '/tmp/documents',
    extractDocumentTokens: (value) => ({ cleanedText: value, documentPaths: [] }),
    extractImageTokens: (value) => ({ cleanedText: value, imagePaths: [] }),
    extractScheduleOnceTokens: (value) => ({
      cleanedText: value,
      schedules: [],
      errors: [],
    }),
    getMemoryEventsSinceCurate: () => 0,
    imageDir: '/tmp/images',
    longMemory,
    memoryCurateEvery: 100,
    memoryPath: '/tmp/memory.md',
    persistMemory: async (fn) => fn(),
    readMemory: async () => ({ exists: false, content: '' }),
    readSoul: async () => ({ exists: false, content: '' }),
    readTools: async () => ({ exists: false, content: '' }),
    setMemoryEventsSinceCurate: () => {},
    soulPath: '/tmp/soul.md',
    toolsPath: '/tmp/tools.md',
  });
}

test('LongMemory provider is inert unless explicitly enabled', async () => {
  const provider = createLongMemoryProvider({ enabled: false });

  assert.equal(provider.enabled, false);
  assert.equal(isLongMemoryEnabled({ enabled: false }), false);
  assert.deepEqual(await provider.ingest({ text: 'ignored' }), {
    skipped: true,
  });
  assert.equal(await provider.recall({ text: 'ignored' }), null);
  await provider.close();
});

test('LongMemory provider ingests and recalls through the memory service', async () => {
  const service = createService({ enabled: true, userId: 'alice' });

  try {
    await service.captureMemoryEvent({
      threadKey: 'test:root:codex',
      role: 'user',
      text: 'I prefer TypeScript',
    });

    const result = await service.recallMemory({
      text: 'What language?',
      mode: 'strict',
    });

    assert.ok(result !== null && result !== undefined);
    assert.equal(typeof result, 'object');
  } finally {
    await service.closeLongMemory();
  }
});
