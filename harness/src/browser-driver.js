'use strict';

var fs = require('node:fs');
var path = require('node:path');
var puppeteer = require('puppeteer');

function waitAfterNavigation(page) {
  return page.waitForNetworkIdle({ idleTime: 100, timeout: 10000 });
}

class BrowserDriver {
  constructor(config) {
    this.config = config;
    this.browser = null;
    this.page = null;
  }

  async launch() {
    if (this.browser) return { ok: true, alreadyOpen: true };
    var launchOptions = {
      headless: this.config.browser.headless,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    };
    if (this.config.browser.executablePath) {
      launchOptions.executablePath = this.config.browser.executablePath;
    }
    this.browser = await puppeteer.launch(launchOptions);
    this.page = await this.browser.newPage();
    await this.page.setViewport({ width: 1024, height: 768 });
    return { ok: true, headless: this.config.browser.headless };
  }

  requirePage() {
    if (!this.page) throw new Error('Browser is not open. Call browser.launch first.');
    return this.page;
  }

  async goto(location) {
    var page = this.requirePage();
    var target = new URL(location, this.config.appUrl).toString();
    var response = await page.goto(target, { waitUntil: 'networkidle0', timeout: 15000 });
    return {
      ok: true,
      url: page.url(),
      status: response ? response.status() : null,
      title: await page.title()
    };
  }

  async type(selector, value) {
    var page = this.requirePage();
    await page.waitForSelector(selector, { visible: true });
    await page.click(selector, { clickCount: 3 });
    await page.type(selector, String(value));
    var reportedValue = selector.toLowerCase().includes('password') ? '[redacted]' : String(value);
    return { ok: true, selector: selector, value: reportedValue };
  }

  async click(selector) {
    var page = this.requirePage();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle0', timeout: 15000 }).catch(function () {
        return waitAfterNavigation(page);
      }),
      page.click(selector)
    ]);
    return { ok: true, selector: selector, url: page.url() };
  }

  async select(selector, value) {
    var page = this.requirePage();
    await page.waitForSelector(selector, { visible: true });
    var selected = await page.select(selector, String(value));
    if (!selected.includes(String(value))) {
      throw new Error('Option "' + value + '" was not available for ' + selector + '.');
    }
    return { ok: true, selector: selector, value: String(value) };
  }

  async expectText(text) {
    var page = this.requirePage();
    var body = await page.locator('body').map(function (element) { return element.innerText; }).wait();
    if (!body.includes(String(text))) {
      throw new Error('Expected page text was not found: "' + text + '".');
    }
    return { ok: true, text: String(text), url: page.url() };
  }

  async expectUrl(fragment) {
    var page = this.requirePage();
    if (!page.url().includes(String(fragment))) {
      throw new Error('Expected URL to contain "' + fragment + '", but was ' + page.url());
    }
    return { ok: true, url: page.url(), fragment: String(fragment) };
  }

  async screenshot(fileName) {
    var page = this.requirePage();
    var safeName = path.basename(String(fileName || 'evidence.png'));
    if (safeName !== fileName) {
      throw new Error('Screenshot name must be a file name without path separators.');
    }
    fs.mkdirSync(this.config.artifactDirectory, { recursive: true });
    var destination = path.join(this.config.artifactDirectory, safeName);
    await page.screenshot({ path: destination, fullPage: true });
    return { ok: true, path: destination };
  }

  async close() {
    if (!this.browser) return { ok: true, closed: false };
    var browser = this.browser;
    this.browser = null;
    this.page = null;
    await browser.close();
    return { ok: true, closed: true };
  }
}

module.exports = { BrowserDriver };
