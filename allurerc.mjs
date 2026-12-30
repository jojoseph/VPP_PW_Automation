import { defineConfig } from 'allure';

export default defineConfig({
  name: 'Inspired Test Runner',
  output: './reports/allure',
  plugins: {
    awesome: {
      options: { reportLanguage: 'en', groupBy: ['epic', 'feature'] },
    },
  },
});
