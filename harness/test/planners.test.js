'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var { LocalPlanner, demoPrompt, validatePlan } = require('../src/planners');
var { toolDefinitions } = require('../src/tools');

test('local planner translates the demo request into observable browser steps', async function () {
  var plan = await new LocalPlanner().plan(demoPrompt);

  assert.equal(plan.provider, 'local');
  assert.equal(plan.steps[0].tool, 'app.build');
  assert.equal(plan.steps[plan.steps.length - 1].tool, 'browser.screenshot');
  assert.ok(plan.steps.some(function (step) {
    return step.tool === 'browser.expectText' &&
      step.arguments.text === 'Order ORD-1002 status updated to Shipped.';
  }));
  assert.doesNotThrow(function () { validatePlan(plan, toolDefinitions); });
});

test('local planner applies a requested order and status', async function () {
  var plan = await new LocalPlanner().plan(
    'Please sign in, open order ORD-1001, and mark it Packing.'
  );

  assert.ok(plan.steps.some(function (step) {
    return step.tool === 'browser.select' && step.arguments.value === 'Packing';
  }));
  assert.ok(plan.steps.some(function (step) {
    return step.tool === 'browser.goto' && step.arguments.path === '/orders/ORD-1001';
  }));
});

test('local planner rejects unsupported prompts instead of pretending to test them', async function () {
  await assert.rejects(
    new LocalPlanner().plan('Delete every customer and rebuild the database'),
    /offline planner supports/
  );
});

test('plan validation rejects unknown tools before execution', function () {
  assert.throws(function () {
    validatePlan({
      steps: [{ tool: 'shell.runAnything', arguments: { command: 'echo unsafe' } }]
    }, toolDefinitions);
  }, /unknown tool/);
});

test('plan validation enforces required arguments', function () {
  assert.throws(function () {
    validatePlan({
      steps: [{ tool: 'browser.type', arguments: { selector: 'input' } }]
    }, toolDefinitions);
  }, /missing argument "value"/);
});

test('plan validation rejects unknown and wrongly typed arguments', function () {
  assert.throws(function () {
    validatePlan({
      steps: [{ tool: 'browser.goto', arguments: { path: '/login', command: 'ignored' } }]
    }, toolDefinitions);
  }, /unknown argument "command"/);

  assert.throws(function () {
    validatePlan({
      steps: [{ tool: 'browser.goto', arguments: { path: 123 } }]
    }, toolDefinitions);
  }, /wrong type/);
});
