// In your project: import { defineConfig } from 'annotated-screenshots';
import { defineConfig } from '../../src/index.js';

export default defineConfig({
  // A local page for the demo. In your project this is your app: 'http://localhost:3000'.
  baseUrl: new URL('./', import.meta.url).href,
  displayDomain: 'admin.acme.test',
  outDir: 'out',
  shots: [
    {
      name: 'new-location-button',
      title: 'Where to add a location',
      url: 'index.html',
      displayPath: '/locations',
      callouts: [
        { selector: '#search', text: 'Finds a location by its name or city.' },
        { selector: '#new-location', text: 'Opens the form to add a new one.' },
      ],
    },
    {
      name: 'new-location-form',
      title: 'The new location form',
      url: 'index.html',
      displayPath: '/locations',
      // Only open the dialog: never click what saves.
      steps: [{ click: '#new-location', waitFor: '[role="dialog"]' }],
      include: ['[role="dialog"]'],
      padding: 0,
      callouts: [
        {
          selector: '#name',
          text: 'The name customers see when they choose where to pick up their order.',
        },
        { selector: '#city', text: 'The city, used to sort the list.' },
        { selector: '#phone', text: 'Optional. Only the staff sees it.' },
        { selector: '#save', text: 'Saves the location and makes it visible right away.' },
      ],
    },
    {
      name: 'search-results',
      title: 'Searching the list',
      url: 'index.html',
      displayPath: '/locations',
      steps: [{ fill: '#search', value: 'north' }],
      include: ['table'],
      callouts: [
        { selector: '#search', text: 'Filters as you type.' },
        { selector: '#rows tr:visible', text: 'Only the matching locations stay.' },
      ],
    },
  ],
});
