'use strict';

var { createToolRegistry } = require('./tools');
var { validatePlan } = require('./planners');

function redactArguments(args) {
  var copy = Object.assign({}, args || {});
  if (String(copy.selector || '').toLowerCase().includes('password')) {
    copy.value = '[redacted]';
  }
  return copy;
}

class ScenarioRunner {
  constructor(planner, processManager, browserDriver, toolRegistry) {
    this.planner = planner;
    this.processManager = processManager;
    this.browserDriver = browserDriver;
    this.tools = toolRegistry || createToolRegistry(processManager, browserDriver);
  }

  async run(prompt) {
    var startedAt = new Date().toISOString();
    var evidence = [];
    var plan;
    var errorMessage = null;
    try {
      plan = validatePlan(await this.planner.plan(prompt), this.tools.definitions);
      for (var index = 0; index < plan.steps.length; index += 1) {
        var step = plan.steps[index];
        var stepEvidence = {
          step: index + 1,
          tool: step.tool,
          arguments: redactArguments(step.arguments),
          startedAt: new Date().toISOString()
        };
        evidence.push(stepEvidence);
        try {
          stepEvidence.result = await this.tools.invoke(step.tool, step.arguments);
          stepEvidence.status = 'passed';
        } catch (error) {
          stepEvidence.status = 'failed';
          stepEvidence.error = error.message;
          throw error;
        }
      }
    } catch (error) {
      errorMessage = error.message;
    } finally {
      var cleanupFailures = await this.cleanup(evidence);
      if (!errorMessage && cleanupFailures.length > 0) {
        errorMessage = 'Cleanup failed: ' + cleanupFailures.join('; ');
      }
    }
    return {
      passed: errorMessage === null,
      prompt: prompt,
      provider: plan ? plan.provider : 'unknown',
      summary: plan ? plan.summary : null,
      startedAt: startedAt,
      finishedAt: new Date().toISOString(),
      evidence: evidence,
      error: errorMessage
    };
  }

  async cleanup(evidence) {
    var failures = [];
    var cleanupResults = [
      { tool: 'browser.close', invoke: function () { return this.browserDriver.close(); }.bind(this) },
      { tool: 'app.stop', invoke: function () { return this.processManager.stop(); }.bind(this) }
    ];
    for (var index = 0; index < cleanupResults.length; index += 1) {
      var cleanup = cleanupResults[index];
      try {
        var result = await cleanup.invoke();
        evidence.push({ step: 'cleanup', tool: cleanup.tool, arguments: {}, status: 'passed', result: result });
      } catch (error) {
        evidence.push({ step: 'cleanup', tool: cleanup.tool, arguments: {}, status: 'failed', error: error.message });
        failures.push(cleanup.tool + ': ' + error.message);
      }
    }
    return failures;
  }
}

module.exports = { ScenarioRunner };
