'use strict';

var fs = require('node:fs');
var path = require('node:path');

var root = __dirname;
var dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'public'), { recursive: true });
fs.copyFileSync(path.join(root, 'server.js'), path.join(dist, 'server.js'));
fs.cpSync(path.join(root, 'public'), path.join(dist, 'public'), { recursive: true });
fs.writeFileSync(
  path.join(dist, 'build-manifest.json'),
  JSON.stringify({ builtAt: new Date().toISOString(), target: 'legacy-node' }, null, 2)
);

console.log('Legacy Order Ledger built into legacy-app/dist.');
