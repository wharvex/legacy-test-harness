'use strict';

var http = require('node:http');
var fs = require('node:fs');
var path = require('node:path');
var crypto = require('node:crypto');

var port = Number(process.env.PORT || 4173);
var publicDirectory = path.join(__dirname, 'public');
var sessions = Object.create(null);
var orders = [
  { id: 'ORD-1001', customer: 'Pine Street Books', placed: '1999-04-12', total: '$142.50', status: 'Pending', items: '3 catalog binders, 1 desk blotter' },
  { id: 'ORD-1002', customer: 'West End Hardware', placed: '1999-04-14', total: '$68.25', status: 'Pending', items: '2 receipt ledgers, 12 brass tags' },
  { id: 'ORD-1003', customer: 'Marlow Accounting', placed: '1999-04-15', total: '$310.00', status: 'Shipped', items: '1 filing cabinet, 4 archive boxes' }
];

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function page(title, body, showNavigation) {
  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8"><title>', escapeHtml(title), '</title>',
    '<link rel="stylesheet" href="/legacy.css"></head><body>',
    '<div class="shell"><div class="brand">ORDER LEDGER <small>release 1.7</small></div>',
    showNavigation ? '<div class="nav"><a href="/dashboard">Orders</a> | <a href="/logout">Sign out</a></div>' : '',
    body,
    '<div class="footer">Internal fulfillment system &middot; 1999</div></div>',
    '</body></html>'
  ].join('');
}

function parseCookies(header) {
  var cookies = {};
  String(header || '').split(';').forEach(function (part) {
    var separator = part.indexOf('=');
    if (separator > 0) {
      cookies[part.slice(0, separator).trim()] = part.slice(separator + 1).trim();
    }
  });
  return cookies;
}

function authenticated(request) {
  return sessions[parseCookies(request.headers.cookie).ledger_session];
}

function send(response, status, content, type) {
  response.writeHead(status, {
    'Content-Type': type || 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(content);
}

function redirect(response, location, extraHeaders) {
  response.writeHead(303, Object.assign({ Location: location }, extraHeaders || {}));
  response.end();
}

function readForm(request) {
  return new Promise(function (resolve, reject) {
    var body = '';
    request.on('data', function (chunk) {
      body += chunk;
      if (body.length > 16 * 1024) {
        reject(new Error('Form payload is too large.'));
        request.destroy();
      }
    });
    request.on('end', function () {
      resolve(Object.fromEntries(new URLSearchParams(body)));
    });
    request.on('error', reject);
  });
}

function loginPage(message) {
  var alert = message ? '<div class="alert">' + escapeHtml(message) + '</div>' : '';
  return page('Order Ledger - Sign in', [
    '<h1>Authorized personnel only</h1>',
    alert,
    '<form method="post" action="/login">',
    '<label>Operator ID <input name="username" autocomplete="username"></label>',
    '<label>Password <input type="password" name="password" autocomplete="current-password"></label>',
    '<button type="submit">Enter system</button>',
    '</form>',
    '<p class="hint">Demo login: <code>clerk / ledger1999</code></p>'
  ].join(''), false);
}

function dashboardPage(request, query) {
  var search = String(query.get('q') || '').trim();
  var visibleOrders = orders.filter(function (order) {
    var haystack = (order.id + ' ' + order.customer + ' ' + order.status).toLowerCase();
    return !search || haystack.indexOf(search.toLowerCase()) !== -1;
  });
  var rows = visibleOrders.map(function (order) {
    return '<tr><td><a href="/orders/' + order.id + '">' + order.id + '</a></td>' +
      '<td>' + escapeHtml(order.customer) + '</td><td>' + escapeHtml(order.placed) + '</td>' +
      '<td>' + escapeHtml(order.total) + '</td><td><span class="status ' + order.status.toLowerCase() + '">' +
      escapeHtml(order.status) + '</span></td></tr>';
  }).join('');
  return page('Order Ledger - Orders', [
    '<h1>Welcome, ', escapeHtml(authenticated(request).name), '</h1>',
    '<p>Review and dispatch customer orders.</p>',
    '<form class="search" method="get" action="/dashboard">',
    '<label for="q">Find an order</label>',
    '<input id="q" name="q" value="', escapeHtml(search), '" placeholder="Order number or customer">',
    '<button type="submit">Search</button></form>',
    '<table><thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Total</th><th>Status</th></tr></thead>',
    '<tbody>', rows || '<tr><td colspan="5">No orders found.</td></tr>', '</tbody></table>'
  ].join(''), true);
}

function orderPage(order, confirmation) {
  var options = ['Pending', 'Packing', 'Shipped'].map(function (status) {
    return '<option' + (order.status === status ? ' selected' : '') + '>' + status + '</option>';
  }).join('');
  return page('Order ' + order.id, [
    confirmation ? '<div class="notice" role="status">' + escapeHtml(confirmation) + '</div>' : '',
    '<h1>Order ', order.id, '</h1>',
    '<dl><dt>Customer</dt><dd>', escapeHtml(order.customer), '</dd>',
    '<dt>Placed</dt><dd>', escapeHtml(order.placed), '</dd>',
    '<dt>Total</dt><dd>', escapeHtml(order.total), '</dd>',
    '<dt>Items</dt><dd>', escapeHtml(order.items), '</dd></dl>',
    '<form method="post" action="/orders/', order.id, '/status">',
    '<label>Fulfillment status <select name="status">', options, '</select></label>',
    '<button type="submit">Save status</button></form>',
    '<p><a href="/dashboard">&laquo; Return to order list</a></p>'
  ].join(''), true);
}

async function handle(request, response) {
  var url = new URL(request.url, 'http://' + request.headers.host);

  if (request.method === 'GET' && url.pathname === '/health') {
    send(response, 200, JSON.stringify({ ok: true, service: 'legacy-order-ledger' }), 'application/json');
    return;
  }

  if (request.method === 'GET' && (url.pathname === '/legacy.css' || url.pathname === '/favicon.ico')) {
    var file = path.join(publicDirectory, path.basename(url.pathname));
    if (url.pathname === '/favicon.ico' && !fs.existsSync(file)) {
      send(response, 204, '');
      return;
    }
    send(response, 200, fs.readFileSync(file), 'text/css; charset=utf-8');
    return;
  }

  if (request.method === 'GET' && url.pathname === '/') {
    redirect(response, authenticated(request) ? '/dashboard' : '/login');
    return;
  }

  if (request.method === 'GET' && url.pathname === '/login') {
    send(response, 200, loginPage(url.searchParams.get('message')));
    return;
  }

  if (request.method === 'POST' && url.pathname === '/login') {
    var credentials = await readForm(request);
    if (credentials.username !== 'clerk' || credentials.password !== 'ledger1999') {
      redirect(response, '/login?message=' + encodeURIComponent('Invalid operator ID or password.'));
      return;
    }
    var sessionId = crypto.randomBytes(24).toString('hex');
    sessions[sessionId] = { name: 'Clerk 07' };
    redirect(response, '/dashboard', { 'Set-Cookie': 'ledger_session=' + sessionId + '; HttpOnly; SameSite=Lax; Path=/' });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/logout') {
    delete sessions[parseCookies(request.headers.cookie).ledger_session];
    redirect(response, '/login', { 'Set-Cookie': 'ledger_session=; Max-Age=0; Path=/' });
    return;
  }

  if (!authenticated(request)) {
    redirect(response, '/login?message=' + encodeURIComponent('Please sign in to continue.'));
    return;
  }

  if (request.method === 'GET' && url.pathname === '/dashboard') {
    send(response, 200, dashboardPage(request, url.searchParams));
    return;
  }

  var orderMatch = url.pathname.match(/^\/orders\/(ORD-\d+)$/);
  if (request.method === 'GET' && orderMatch) {
    var requestedOrder = orders.find(function (order) { return order.id === orderMatch[1]; });
    if (!requestedOrder) {
      send(response, 404, page('Order not found', '<h1>Order not found</h1>', true));
      return;
    }
    send(response, 200, orderPage(requestedOrder, url.searchParams.get('message')));
    return;
  }

  var statusMatch = url.pathname.match(/^\/orders\/(ORD-\d+)\/status$/);
  if (request.method === 'POST' && statusMatch) {
    var changedOrder = orders.find(function (order) { return order.id === statusMatch[1]; });
    var form = await readForm(request);
    if (!changedOrder || !['Pending', 'Packing', 'Shipped'].includes(form.status)) {
      send(response, 400, page('Invalid request', '<h1>Invalid order update</h1>', true));
      return;
    }
    changedOrder.status = form.status;
    redirect(response, '/orders/' + changedOrder.id + '?message=' +
      encodeURIComponent('Order ' + changedOrder.id + ' status updated to ' + form.status + '.'));
    return;
  }

  send(response, 404, page('Not found', '<h1>Page not found</h1>', Boolean(authenticated(request))));
}

var server = http.createServer(function (request, response) {
  handle(request, response).catch(function (error) {
    console.error(error);
    if (!response.headersSent) {
      send(response, 500, page('System error', '<h1>System error</h1><p>The request could not be completed.</p>', false));
    } else {
      response.end();
    }
  });
});

server.listen(port, '127.0.0.1', function () {
  console.log('Legacy Order Ledger listening on http://127.0.0.1:' + port);
});

function shutdown(signal) {
  console.log('Received ' + signal + '; closing server.');
  server.close(function () { process.exit(0); });
  setTimeout(function () { process.exit(1); }, 5000).unref();
}

process.on('SIGINT', function () { shutdown('SIGINT'); });
process.on('SIGTERM', function () { shutdown('SIGTERM'); });
