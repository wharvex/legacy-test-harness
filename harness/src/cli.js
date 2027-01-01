#!/usr/bin/env node
'use strict';

var fs = require('node:fs');
var path = require('node:path');
var { loadConfig } = require('./config');
var { ProcessManager } = require('./process-manager');
var { BrowserDriver } = require('./browser-driver');
var { plannerFor, demoPrompt } = require('./planners');
var { ScenarioRunner } = require('./runner');

function parseArguments(args) {
  var prompt = demoPrompt;
  for (var index = 0; index < args.length; index += 1) {
    if (args[index] === '--prompt') {
      if (!args[index + 1]) throw new Error('--prompt requires a value.');
      prompt = args[index + 1];
      index += 1;
    } else if (args[index] === '--help') {
      return { help: true, prompt: prompt };
    } else {
      throw new Error('Unknown argument "' + args[index] + '". Use --help for usage.');
    }
  }
  return { help: false, prompt: prompt };
}

async function main() {
  var options = parseArguments(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: npm run demo -- --prompt "natural language scenario"');
    console.log('Default scenario: ' + demoPrompt);
    return;
  }
  var config = loadConfig();
  fs.mkdirSync(config.artifactDirectory, { recursive: true });
  var runner = new ScenarioRunner(
    plannerFor(config),
    new ProcessManager(config),
    new BrowserDriver(config)
  );
  var result = await runner.run(options.prompt);
  var reportPath = path.join(config.artifactDirectory, 'latest-result.json');
  fs.writeFileSync(reportPath, JSON.stringify(result, null, 2));
  var failedStep = result.evidence.find(function (item) { return item.status === 'failed'; });
  console.log(result.passed ? 'PASS: natural-language scenario completed.' : 'FAIL: ' + result.error);
  console.log('Evidence: ' + reportPath);
  if (failedStep) {
    console.log('Failed tool: ' + failedStep.tool + ' (' + failedStep.error + ')');
  }
  if (!result.passed) process.exitCode = 1;
}

main().catch(function (error) {
  console.error('Harness could not run: ' + error.message);
  process.exitCode = 1;
});
