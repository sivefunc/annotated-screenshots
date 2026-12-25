import { defineConfig } from '../src/index.js';

export default defineConfig({
  outDir: 'screenshots',
  targets: {
    web: {
      before: 'http://localhost:4310/',
      after: 'http://localhost:4311/',
      viewport: { width: 390, height: 780 },
    },
  },
  shots: [
    {
      name: 'finger-scroll',
      open: 'chat?messages=60',
      steps: [
        { waitFor: { id: 'messages' } },
        {
          drag: {
            from: ['38%', '33%'],
            to: ['38%', '73%'],
            times: 3,
          },
        },
      ],
      before: [
        {
          at: { text: 'See you at six!' },
          note: 'Three drags. The list **did not move.**',
        },
      ],
      after: [
        {
          at: { id: 'message', first: true },
          note: 'Three drags. **Older messages** came in.',
        },
      ],
    },
  ],
});
