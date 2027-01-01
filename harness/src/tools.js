'use strict';

var toolDefinitions = [
  { name: 'app.build', description: 'Build the legacy application from its source tree.', parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'app.start', description: 'Start the built app and wait for its health endpoint.', parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'app.stop', description: 'Stop the app process and its child processes.', parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'browser.launch', description: 'Launch the browser and create a page.', parameters: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'browser.goto', description: 'Navigate to an absolute URL or a path relative to the app.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } },
  { name: 'browser.type', description: 'Replace a visible input field with a value.', parameters: { type: 'object', properties: { selector: { type: 'string' }, value: { type: 'string' } }, required: ['selector', 'value'], additionalProperties: false } },
  { name: 'browser.click', description: 'Click an element and wait for resulting navigation.', parameters: { type: 'object', properties: { selector: { type: 'string' } }, required: ['selector'], additionalProperties: false } },
  { name: 'browser.select', description: 'Select an option in a visible select element.', parameters: { type: 'object', properties: { selector: { type: 'string' }, value: { type: 'string' } }, required: ['selector', 'value'], additionalProperties: false } },
  { name: 'browser.expectText', description: 'Assert that visible page text contains the supplied text.', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false } },
  { name: 'browser.expectUrl', description: 'Assert that the current page URL contains a fragment.', parameters: { type: 'object', properties: { fragment: { type: 'string' } }, required: ['fragment'], additionalProperties: false } },
  { name: 'browser.screenshot', description: 'Capture the full page to an evidence artifact.', parameters: { type: 'object', properties: { fileName: { type: 'string' } }, required: ['fileName'], additionalProperties: false } },
  { name: 'browser.close', description: 'Close the browser and release all pages.', parameters: { type: 'object', properties: {}, additionalProperties: false } }
];

function createToolRegistry(processManager, browserDriver) {
  var implementations = {
    'app.build': function () { return processManager.build(); },
    'app.start': function () { return processManager.start(); },
    'app.stop': function () { return processManager.stop(); },
    'browser.launch': function () { return browserDriver.launch(); },
    'browser.goto': function (args) { return browserDriver.goto(args.path); },
    'browser.type': function (args) { return browserDriver.type(args.selector, args.value); },
    'browser.click': function (args) { return browserDriver.click(args.selector); },
    'browser.select': function (args) { return browserDriver.select(args.selector, args.value); },
    'browser.expectText': function (args) { return browserDriver.expectText(args.text); },
    'browser.expectUrl': function (args) { return browserDriver.expectUrl(args.fragment); },
    'browser.screenshot': function (args) { return browserDriver.screenshot(args.fileName); },
    'browser.close': function () { return browserDriver.close(); }
  };

  return {
    definitions: toolDefinitions,
    async invoke(name, args) {
      if (!implementations[name]) throw new Error('Unknown tool: ' + name);
      return implementations[name](args || {});
    }
  };
}

module.exports = { createToolRegistry, toolDefinitions };
