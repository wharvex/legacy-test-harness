'use strict';

var { toolDefinitions } = require('./tools');

var demoPrompt = 'Sign in as clerk, open order ORD-1002, mark it Shipped, and verify the confirmation.';

function localPlanFor(prompt) {
  var normalized = String(prompt).toLowerCase();
  var hasIdentity = normalized.includes('sign in') || normalized.includes('log in');
  var hasOrder = /ord-\d{4}/.test(normalized);
  var desiredStatus = normalized.includes('packing') ? 'Packing' :
    normalized.includes('shipped') || normalized.includes('ship') ? 'Shipped' : 'Pending';
  if (!hasIdentity || !hasOrder) {
    throw new Error(
      'The offline planner supports sign-in and order-status scenarios. Try: "' + demoPrompt + '"'
    );
  }
  var orderMatch = String(prompt).match(/ORD-\d{4}/i);
  var orderId = orderMatch ? orderMatch[0].toUpperCase() : 'ORD-1002';
  return [
    { tool: 'app.build', arguments: {} },
    { tool: 'app.start', arguments: {} },
    { tool: 'browser.launch', arguments: {} },
    { tool: 'browser.goto', arguments: { path: '/login' } },
    { tool: 'browser.type', arguments: { selector: 'input[name="username"]', value: 'clerk' } },
    { tool: 'browser.type', arguments: { selector: 'input[name="password"]', value: 'ledger1999' } },
    { tool: 'browser.click', arguments: { selector: 'button[type="submit"]' } },
    { tool: 'browser.expectText', arguments: { text: 'Welcome, Clerk 07' } },
    { tool: 'browser.goto', arguments: { path: '/orders/' + orderId } },
    { tool: 'browser.expectText', arguments: { text: 'Order ' + orderId } },
    { tool: 'browser.select', arguments: { selector: 'select[name="status"]', value: desiredStatus } },
    { tool: 'browser.click', arguments: { selector: 'button[type="submit"]' } },
    { tool: 'browser.expectText', arguments: { text: 'Order ' + orderId + ' status updated to ' + desiredStatus + '.' } },
    { tool: 'browser.expectUrl', arguments: { fragment: '/orders/' + orderId } },
    { tool: 'browser.screenshot', arguments: { fileName: orderId.toLowerCase() + '-updated.png' } }
  ];
}

class LocalPlanner {
  async plan(request) {
    return {
      provider: 'local',
      summary: 'Deterministic offline interpretation of an order-management scenario',
      steps: localPlanFor(request)
    };
  }
}

class OpenAiCompatiblePlanner {
  constructor(model) {
    this.model = model;
  }

  async plan(request) {
    if (!this.model.apiKey) {
      throw new Error('MODEL_API_KEY is required when HARNESS_PROVIDER=openai.');
    }
    var availableTools = toolDefinitions.map(function (definition) {
      return definition.name + ' ' + JSON.stringify(definition.parameters);
    }).join('\n');
    var response = await fetch(this.model.baseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + this.model.apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: this.model.name,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: [
              'You are the planner for a browser test harness. Return JSON with summary and steps.',
              'Each step is {"tool":"tool.name","arguments":{}}. Use only the listed tools.',
              'Build, start, and launch before browser interaction. End with observable assertions and a screenshot.',
              'App credentials are clerk / ledger1999. Available orders are ORD-1001, ORD-1002, and ORD-1003.',
              'Do not rely on app test IDs. The harness handles browser/app cleanup itself.',
              'Available tools:\n' + availableTools
            ].join('\n')
          },
          { role: 'user', content: request }
        ]
      })
    });
    if (!response.ok) {
      throw new Error('Model request failed (' + response.status + '): ' + await response.text());
    }
    var payload = await response.json();
    var content = payload.choices && payload.choices[0] && payload.choices[0].message &&
      payload.choices[0].message.content;
    if (!content) throw new Error('Model response did not contain a plan.');
    var plan = JSON.parse(content);
    return { provider: 'openai', summary: plan.summary || 'Model-generated browser scenario', steps: plan.steps };
  }
}

function validatePlan(plan, definitions) {
  if (!plan || !Array.isArray(plan.steps) || plan.steps.length === 0) {
    throw new Error('Planner must return at least one step.');
  }
  var available = new Map((definitions || toolDefinitions).map(function (item) { return [item.name, item]; }));
  plan.steps.forEach(function (step, index) {
    var definition = available.get(step.tool);
    if (!definition) throw new Error('Plan step ' + (index + 1) + ' names unknown tool "' + step.tool + '".');
    var args = step.arguments || {};
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      throw new Error('Plan step ' + (index + 1) + ' arguments must be an object.');
    }
    Object.keys(args).forEach(function (key) {
      if (!definition.parameters.properties[key]) {
        throw new Error('Plan step ' + (index + 1) + ' has unknown argument "' + key + '".');
      }
      if (definition.parameters.properties[key].type && typeof args[key] !== definition.parameters.properties[key].type) {
        throw new Error('Plan step ' + (index + 1) + ' argument "' + key + '" has the wrong type.');
      }
    });
    var required = definition.parameters.required || [];
    required.forEach(function (key) {
      if (!(key in args)) throw new Error('Plan step ' + (index + 1) + ' is missing argument "' + key + '".');
    });
  });
  return plan;
}

function plannerFor(config) {
  if (config.provider === 'local') return new LocalPlanner();
  if (config.provider === 'openai') return new OpenAiCompatiblePlanner(config.model);
  throw new Error('Unknown HARNESS_PROVIDER "' + config.provider + '". Use local or openai.');
}

module.exports = {
  LocalPlanner,
  OpenAiCompatiblePlanner,
  demoPrompt,
  plannerFor,
  validatePlan
};
