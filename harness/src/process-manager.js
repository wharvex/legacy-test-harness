'use strict';

var childProcess = require('node:child_process');
var path = require('node:path');

class ProcessManager {
  constructor(config, spawn) {
    this.config = config;
    this.spawn = spawn || childProcess.spawn;
    this.child = null;
    this.output = '';
  }

  async build() {
    return this.runCommand(
      [path.join(this.config.repositoryRoot, 'legacy-app', 'build.js')],
      'Legacy app build'
    );
  }

  runCommand(args, label) {
    var manager = this;
    return new Promise(function (resolve, reject) {
      var child = manager.spawn(process.execPath, args, {
        cwd: manager.config.repositoryRoot,
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      });
      var output = '';
      child.stdout.on('data', function (chunk) { output += chunk; });
      child.stderr.on('data', function (chunk) { output += chunk; });
      child.once('error', reject);
      child.once('exit', function (code) {
        if (code === 0) {
          resolve({ ok: true, label: label, output: output.trim() });
        } else {
          reject(new Error(label + ' failed with exit code ' + code + ':\n' + output.trim()));
        }
      });
    });
  }

  async start() {
    if (this.child) return { ok: true, alreadyRunning: true, url: this.config.appUrl };

    var entryPoint = path.join(this.config.repositoryRoot, 'legacy-app', 'dist', 'server.js');
    var child = this.spawn(process.execPath, [entryPoint], {
      cwd: this.config.repositoryRoot,
      env: Object.assign({}, process.env, { PORT: String(this.config.appPort) }),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      windowsHide: true
    });
    this.child = child;
    this.output = '';
    var manager = this;
    child.stdout.on('data', function (chunk) { manager.output += chunk; });
    child.stderr.on('data', function (chunk) { manager.output += chunk; });

    try {
      await this.waitUntilHealthy(child, 15000);
      return { ok: true, pid: child.pid, url: this.config.appUrl };
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async waitUntilHealthy(child, timeoutMs) {
    var deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error('Legacy app exited before becoming healthy:\n' + this.output.trim());
      }
      try {
        var response = await fetch(this.config.appUrl + '/health');
        if (response.ok) return;
      } catch (_) {
        // The process is still starting; readiness is retried until the deadline.
      }
      await new Promise(function (resolve) { setTimeout(resolve, 150); });
    }
    throw new Error('Legacy app did not become healthy within ' + timeoutMs + 'ms:\n' + this.output.trim());
  }

  async stop() {
    var child = this.child;
    this.child = null;
    if (!child || child.exitCode !== null) return { ok: true, stopped: false };

    var manager = this;
    await new Promise(function (resolve) {
      var settled = false;
      function finish() {
        if (settled) return;
        settled = true;
        resolve();
      }
      child.once('exit', finish);

      if (process.platform === 'win32') {
        var killer = childProcess.spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true
        });
        killer.once('error', function () { child.kill(); finish(); });
        killer.once('exit', finish);
      } else {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch (_) {
          child.kill('SIGTERM');
        }
      }
      setTimeout(function () {
        if (!settled) {
          if (!child.killed && child.exitCode === null) child.kill('SIGKILL');
          finish();
        }
      }, 5000).unref();
    });
    return { ok: true, stopped: true, pid: child.pid };
  }
}

module.exports = { ProcessManager };
