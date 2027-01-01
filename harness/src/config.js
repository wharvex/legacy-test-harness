'use strict';

var path = require('node:path');

var repositoryRoot = path.resolve(__dirname, '..', '..');

function readBoolean(value, fallback) {
  if (value === undefined) return fallback;
  return !['0', 'false', 'no'].includes(String(value).toLowerCase());
}

function loadConfig(environment) {
  var env = environment || process.env;
  return {
    repositoryRoot: repositoryRoot,
    appPort: Number(env.APP_PORT || 4173),
    appUrl: env.APP_URL || 'http://127.0.0.1:' + (env.APP_PORT || 4173),
    provider: env.HARNESS_PROVIDER || 'local',
    model: {
      baseUrl: env.MODEL_BASE_URL || 'https://api.openai.com/v1',
      apiKey: env.MODEL_API_KEY || '',
      name: env.MODEL_NAME || 'gpt-4o-mini'
    },
    browser: {
      executablePath: env.PUPPETEER_EXECUTABLE_PATH || undefined,
      headless: readBoolean(env.BROWSER_HEADLESS, true)
    },
    artifactDirectory: path.join(repositoryRoot, 'harness', 'artifacts')
  };
}

module.exports = { loadConfig };
