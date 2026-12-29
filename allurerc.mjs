import { defineConfig } from 'allure';

export default defineConfig({
  name: 'VPP Automation Report',
  output: './reports/allure',
  plugins: {
    awesome: {
      options: { reportLanguage: 'en', groupBy: ['epic', 'feature'] },
    },
  },
});
