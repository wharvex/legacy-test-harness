'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var { ScenarioRunner } = require('../src/runner');

function fakeDefinitions() {
  return [
    { name: 'app.build', parameters: { properties: {}, required: [] } },
    { name: 'browser.expectText', parameters: { properties: { text: {} }, required: ['text'] } },
    { name: 'browser.type', parameters: { properties: { selector: {}, value: {} }, required: ['selector', 'value'] } }
  ];
}

test('runner records tool evidence and cleans up after a passing scenario', async function () {
  var calls = [];
  var planner = {
    plan: async function () {
      return {
        provider: 'test',
        summary: 'Passing scenario',
        steps: [
          { tool: 'app.build', arguments: {} },
          { tool: 'browser.expectText', arguments: { text: 'Visible result' } },
          { tool: 'browser.type', arguments: { selector: 'input[type="password"]', value: 'top-secret' } }
        ]
      };
    }
  };
  var processManager = {
    stop: async function () { calls.push('app.stop'); return { stopped: true }; }
  };
  var browserDriver = {
    close: async function () { calls.push('browser.close'); return { closed: true }; }
  };
  var tools = {
    definitions: fakeDefinitions(),
    invoke: async function (name, args) {
      calls.push(name);
      return { observed: args.text || true };
    }
  };

  var result = await new ScenarioRunner(planner, processManager, browserDriver, tools).run('test it');

  assert.equal(result.passed, true);
  assert.deepEqual(calls, ['app.build', 'browser.expectText', 'browser.type', 'browser.close', 'app.stop']);
  assert.equal(result.evidence.filter(function (item) { return item.status === 'passed'; }).length, 5);
  assert.equal(
    result.evidence.find(function (item) { return item.tool === 'browser.type'; }).arguments.value,
    '[redacted]'
  );
});

test('runner stops execution and still cleans up when an assertion fails', async function () {
  var calls = [];
  var planner = {
    plan: async function () {
      return {
        provider: 'test',
        summary: 'Failing scenario',
        steps: [
          { tool: 'app.build', arguments: {} },
          { tool: 'browser.expectText', arguments: { text: 'Missing result' } }
        ]
      };
    }
  };
  var processManager = { stop: async function () { calls.push('app.stop'); } };
  var browserDriver = { close: async function () { calls.push('browser.close'); } };
  var tools = {
    definitions: fakeDefinitions(),
    invoke: async function (name) {
      calls.push(name);
      if (name === 'browser.expectText') throw new Error('Expected text was absent.');
      return { ok: true };
    }
  };

  var result = await new ScenarioRunner(planner, processManager, browserDriver, tools).run('find a bug');

  assert.equal(result.passed, false);
  assert.equal(result.error, 'Expected text was absent.');
  assert.deepEqual(calls, ['app.build', 'browser.expectText', 'browser.close', 'app.stop']);
  assert.equal(result.evidence.find(function (item) { return item.tool === 'browser.expectText'; }).status, 'failed');
});

test('runner reports cleanup failure instead of returning a false pass', async function () {
  var planner = {
    plan: async function () {
      return {
        provider: 'test',
        summary: 'Cleanup failure',
        steps: [{ tool: 'app.build', arguments: {} }]
      };
    }
  };
  var tools = {
    definitions: fakeDefinitions(),
    invoke: async function () { return { ok: true }; }
  };
  var processManager = {
    stop: async function () { throw new Error('process refused to stop'); }
  };
  var browserDriver = {
    close: async function () { return { closed: true }; }
  };

  var result = await new ScenarioRunner(planner, processManager, browserDriver, tools).run('test cleanup');

  assert.equal(result.passed, false);
  assert.match(result.error, /Cleanup failed.*process refused to stop/);
});
