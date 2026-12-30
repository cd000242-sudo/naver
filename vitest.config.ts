import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: '.',
    include: ['src/__tests__/**/*.test.ts'],
    environment: 'node',
    globals: false,
    // Unit tests never open the result page or ask an engine about it. The reader gate and the title contest ask several times at once,
    //   which gets past a mocked agentCli and reaches the real subscription CLI; their own tests switch them on (input.env).
    env: { BLN_SEARCH_STUDY: '0', BLN_LIVED_STORIES: '0', BLN_READER_GATE: '0', BLN_TITLE_CONTEST: '0' },
    // The runtime-closure and attestation suites traverse the complete
    // production source graph. They finish well below this limit in isolation
    // but can exceed 10s under the full parallel release gate on Windows.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: [
        'src/errorRecovery.ts',
        'src/configManager.ts',
        'src/contentGenerator.ts',
        'src/automation/typingUtils.ts',
        'src/renderer/modules/fullAutoFlow.ts',
      ],
    },
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.mts', '.js', '.jsx', '.json'],
    alias: {
      electron: './src/__tests__/mocks/electron.ts',
    },
  },
});
