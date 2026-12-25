// The same shot as examples/compare, on phones. Build the two apps with
// ./build.sh, turn a phone on, and run it with --on iphone or --on android.
import { defineConfig } from '../../src/index.js';

export default defineConfig({
  outDir: 'out',

  targets: {
    iphone: {
      device: process.env['IPHONE'] ?? 'iPhone 18 Pro',
      app: 'com.example.chat',
      url: 'example://',
      // 'xcode' comes with Xcode 27. With an older one, 'maestro'.
      driver: process.env['DRIVER'] === 'maestro' ? 'maestro' : 'xcode',
      before: 'builds/before.app',
      after: 'builds/after.app',
    },
    android: {
      device: process.env['ANDROID'] ?? 'emulator-5554',
      app: 'com.example.chat',
      url: 'example://',
      before: 'builds/before.apk',
      after: 'builds/after.apk',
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
  ],
});
