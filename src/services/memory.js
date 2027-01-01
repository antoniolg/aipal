const { createLongMemoryProvider } = require('./longmemory');

function createMemoryService(options) {
  const {
    appendMemoryEvent,
    buildThreadBootstrap,
    configPath,
    curateMemory,
    documentDir,
    extractDocumentTokens,
    extractImageTokens,
    extractScheduleOnceTokens,
    imageDir,
    longMemory: longMemoryOptions,
    memoryCurateEvery,
    memoryPath,
    persistMemory,
    readMemory,
    readSoul,
    readTools,
    soulPath,
    toolsPath,
    getMemoryEventsSinceCurate,
    setMemoryEventsSinceCurate,
  } = options;
  const longMemory = createLongMemoryProvider(longMemoryOptions);

  function extractMemoryText(response) {
    const { cleanedText: withoutImages } = extractImageTokens(response || '', imageDir);
    const { cleanedText: withoutDocuments } = extractDocumentTokens(
      withoutImages,
      documentDir
    );
    const { cleanedText } = extractScheduleOnceTokens(withoutDocuments);
    return String(cleanedText || '').trim();
  }

  function maybeAutoCurateMemory() {
    const nextCount = getMemoryEventsSinceCurate() + 1;
    setMemoryEventsSinceCurate(nextCount);
    if (nextCount < memoryCurateEvery) return;
    setMemoryEventsSinceCurate(0);

    persistMemory(async () => {
      try {
        const result = await curateMemory();
        console.info(
          `Auto-curated memory events=${result.eventsProcessed} bytes=${result.bytes}`
        );
      } catch (err) {
        console.warn('Auto memory curation failed:', err);
      }
    }).catch((err) => {
      console.warn('Failed to schedule auto memory curation:', err);
    });
  }

  async function captureMemoryEvent(event) {
    try {
      await appendMemoryEvent(event);
      maybeAutoCurateMemory();
    } catch (err) {
      console.warn('Failed to append memory event:', err);
    }
    if (longMemory.enabled) {
      try {
        await longMemory.ingest({
          text: event?.text,
          userId: event?.userId,
        });
      } catch (err) {
        console.warn('Failed to ingest memory into LongMemory:', err);
      }
    }
  }

  async function recallMemory(recallOptions = {}) {
    return longMemory.recall({
      mode: recallOptions.mode,
      text: recallOptions.text,
    });
  }

  async function closeLongMemory() {
    await longMemory.close();
  }

  async function buildBootstrapContext(contextOptions = {}) {
    const {
      includeMemory = true,
      includeSoul = true,
      includeThreadMemory = true,
      includeTools = true,
      threadKey,
    } = contextOptions;
    const soul = await readSoul();
    const tools = await readTools();
    const memory = await readMemory();
    const lines = [
      'Bootstrap config:',
      `Config JSON: ${configPath}`,
      `Soul file: ${soulPath}`,
      `Tools file: ${toolsPath}`,
      `Memory file: ${memoryPath}`,
    ];
    if (includeSoul && soul.exists && soul.content) {
      lines.push('Soul (soul.md):');
      lines.push(soul.content);
      lines.push('End of soul.');
    }
    if (includeTools && tools.exists && tools.content) {
      lines.push('Tools (tools.md):');
      lines.push(tools.content);
      lines.push('End of tools.');
    }
    if (includeMemory && memory.exists && memory.content) {
      lines.push('Memory (memory.md):');
      lines.push(memory.content);
      lines.push('End of memory.');
    }
    if (includeThreadMemory && threadKey) {
      const threadBootstrap = await buildThreadBootstrap(threadKey);
      if (threadBootstrap) {
        lines.push(threadBootstrap);
        lines.push('End of thread memory.');
      }
    }
    return lines.join('\n');
  }

  async function buildCodexAppThreadInstructions() {
    const soul = await readSoul();
    const tools = await readTools();
    const memory = await readMemory();
    const lines = [
      'Output style for Telegram: keep the final answer as the final user-facing answer. Brief execution progress/commentary is allowed before the final answer. Do not include chain-of-thought, hidden reasoning, or private internal deliberation.',
    ];

    if (soul.exists && soul.content) {
      lines.push('Soul (soul.md):');
      lines.push(soul.content);
      lines.push('End of soul.');
    }
    if (tools.exists && tools.content) {
      lines.push('Tools (tools.md):');
      lines.push(tools.content);
      lines.push('End of tools.');
    }
    if (memory.exists && memory.content) {
      lines.push('Memory (memory.md):');
      lines.push(memory.content);
      lines.push('End of memory.');
    }

    return lines.join('\n').trim();
  }

  return {
    buildBootstrapContext,
    buildCodexAppThreadInstructions,
    captureMemoryEvent,
    closeLongMemory,
    extractMemoryText,
    maybeAutoCurateMemory,
    recallMemory,
  };
}

module.exports = {
  createMemoryService,
};
