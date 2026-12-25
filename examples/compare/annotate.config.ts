// In your project: import { defineConfig } from 'annotated-screenshots';
import { defineConfig } from '../../src/index.js';

const app = process.env['APP'] ?? 'http://127.0.0.1:4310';

// Left, top, width and height, in the image's own pixels.
const saveButton = { box: [592, 470, 240, 74] } as const;

export default defineConfig({
  outDir: 'out',

  // Where the app runs, and its two versions. Start your servers first.
  targets: {
    web: {
      before: `${app}/before/`,
      after: `${app}/after/`,
      viewport: { width: 390, height: 780 },
    },
  },

  shots: [
    {
      name: 'finger-scroll',
      open: 'chat?messages=60',
      steps: [
        { waitFor: { id: 'messages' } },
        { drag: { from: ['38%', '33%'], to: ['38%', '73%'], ms: 480, times: 3 } },
      ],
      // The same steps as a video too. It needs ffmpeg.
      video: 'A finger drags the list down three times.',
      before: [
        {
          at: { text: 'See you at six!' },
          note: 'Three drags, and the last message is **still here.**',
        },
      ],
      after: [
        {
          at: { id: 'message', first: true },
          note: 'Three drags, and **older messages** came in.',
        },
      ],
    },

    // Two images you already have: no server, no steps.
    {
      name: 'save-button',
      image: { before: 'old-form.png', after: 'new-form.png' },
      before: [{ at: saveButton, note: 'Save worked with **no name.**' }],
      after: [{ at: saveButton, note: 'Save is **off** until there is a name.' }],
    },
  ],
});
