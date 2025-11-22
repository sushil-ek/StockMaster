// Minimal Node.js HTTP server for StockMaster IMS
// In-memory backend to start building core flows

const http = require('http');
const url = require('url');
const fs = require('fs');
const path = require('path');
const { 
  store,
  createUser,
  loginUser,
  requestPasswordReset,
  resetPassword,
  listProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductStock,
  listCategories,
  createCategory,
  listUoms,
  createUom,
  listWarehouses,
  createWarehouse,
  listLocations,
  createLocation,
  listDocuments,
  createDocument,
  updateDocumentStatus,
  validateDocument,
  listLedgerMoves,
  dashboardKpis,
  verifyToken
} = require('./store');

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function notFound(res) { send(res, 404, { error: 'Not Found' }); }

function serveStatic(req, res) {
  let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
  const extname = path.extname(filePath);
  
  const contentTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml'
  };
  
  const contentType = contentTypes[extname] || 'text/html';
  
  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        return notFound(res);
      }
      res.writeHead(500);
      res.end('Server Error');
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
    });
  });
}

function withErrorHandling(handler) {
  return async (req, res, params, query) => {
    try {
      await handler(req, res, params, query);
    } catch (err) {
      if (err && err.message === 'Unauthorized') {
        return send(res, 401, { error: 'Unauthorized' });
      }
      if (err && err.message === 'Forbidden') {
        return send(res, 403, { error: 'Forbidden' });
      }
      console.error(err);
      send(res, 500, { error: 'Internal Server Error' });
    }
  };
}

function getAuthUser(req) {
  const auth = req.headers['authorization'];
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice('Bearer '.length);
  try { const { user } = verifyToken(token); return user; } catch { return null; }
}
function requireAuth(req) {
  const user = getAuthUser(req);
  if (!user) throw new Error('Unauthorized');
  return user;
}
function requireRole(req, allowed) {
  const user = requireAuth(req);
  if (!allowed.includes(user.role)) throw new Error('Forbidden');
  return user;
}

function route(method, pathname) {
  const parts = pathname.split('/').filter(Boolean);

  // Auth
  if (method === 'POST' && pathname === '/auth/signup') return withErrorHandling(async (req, res) => {
    const body = await parseBody(req);
    const user = createUser(body.email, body.password, body.name || '', body.role);
    send(res, 201, { user });
  });
  if (method === 'POST' && pathname === '/auth/login') return withErrorHandling(async (req, res) => {
    const body = await parseBody(req);
    const session = loginUser(body.email, body.password);
    send(res, 200, session);
  });
  if (method === 'POST' && pathname === '/auth/request-reset') return withErrorHandling(async (req, res) => {
    const body = await parseBody(req);
    const ok = requestPasswordReset(body.email);
    send(res, 200, { ok });
  });
  if (method === 'POST' && pathname === '/auth/reset') return withErrorHandling(async (req, res) => {
    const body = await parseBody(req);
    const ok = resetPassword(body.email, body.otp, body.newPassword);
    send(res, 200, { ok });
  });
  if (method === 'GET' && pathname === '/me') return withErrorHandling(async (req, res) => {
    const user = requireAuth(req);
    send(res, 200, { user: { id: user.id, email: user.email, name: user.name, role: user.role } });
  });

  // Catalog: Products
  if (method === 'GET' && pathname === '/products') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    send(res, 200, listProducts());
  });
  if (method === 'POST' && pathname === '/products') return withErrorHandling(async (req, res) => {
    requireRole(req, ['InventoryManager']);
    const body = await parseBody(req);
    const product = createProduct(body);
    send(res, 201, product);
  });
  if (method === 'PUT' && parts[0] === 'products' && parts[1]) return withErrorHandling(async (req, res) => {
    requireRole(req, ['InventoryManager']);
    const id = Number(parts[1]);
    const body = await parseBody(req);
    const product = updateProduct(id, body);
    send(res, 200, product);
  });
  if (method === 'DELETE' && parts[0] === 'products' && parts[1]) return withErrorHandling(async (req, res) => {
    requireRole(req, ['InventoryManager']);
    const id = Number(parts[1]);
    deleteProduct(id);
    send(res, 204, {});
  });
  if (method === 'GET' && parts[0] === 'products' && parts[1] && parts[2] === 'stock') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    const id = Number(parts[1]);
    const q = url.parse(req.url, true).query;
    const locationId = q.location_id ? Number(q.location_id) : undefined;
    const warehouseId = q.warehouse_id ? Number(q.warehouse_id) : undefined;
    send(res, 200, getProductStock(id, { locationId, warehouseId }));
  });

  // Catalog: Categories & UoM
  if (method === 'GET' && pathname === '/categories') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    send(res, 200, listCategories());
  });
  if (method === 'POST' && pathname === '/categories') return withErrorHandling(async (req, res) => {
    requireRole(req, ['InventoryManager']);
    const body = await parseBody(req);
    send(res, 201, createCategory(body.name));
  });
  if (method === 'GET' && pathname === '/uom') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    send(res, 200, listUoms());
  });
  if (method === 'POST' && pathname === '/uom') return withErrorHandling(async (req, res) => {
    requireRole(req, ['InventoryManager']);
    const body = await parseBody(req);
    send(res, 201, createUom(body.name, body.ratio || 1));
  });

  // Warehouses & Locations
  if (method === 'GET' && pathname === '/warehouses') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    send(res, 200, listWarehouses());
  });
  if (method === 'POST' && pathname === '/warehouses') return withErrorHandling(async (req, res) => {
    requireRole(req, ['InventoryManager']);
    const body = await parseBody(req);
    send(res, 201, createWarehouse(body.name, body.code));
  });
  if (method === 'GET' && pathname === '/locations') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    send(res, 200, listLocations());
  });
  if (method === 'POST' && pathname === '/locations') return withErrorHandling(async (req, res) => {
    requireRole(req, ['InventoryManager']);
    const body = await parseBody(req);
    send(res, 201, createLocation(body.warehouse_id, body.code, body.type || 'Internal'));
  });

  // Operations (Receipts, Deliveries, Transfers, Adjustments)
  if (method === 'GET' && parts[0] === 'operations') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    const q = url.parse(req.url, true).query;
    const type = q.type; // receipt|delivery|transfer|adjustment
    const status = q.status;
    const warehouseId = q.warehouse_id ? Number(q.warehouse_id) : undefined;
    send(res, 200, listDocuments({ type, status, warehouseId }));
  });
  if (method === 'POST' && parts[0] === 'operations') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    const body = await parseBody(req);
    const doc = createDocument(body);
    send(res, 201, doc);
  });
  if (method === 'PUT' && parts[0] === 'operations' && parts[1] && parts[2] === 'status') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    const id = Number(parts[1]);
    const body = await parseBody(req);
    const doc = updateDocumentStatus(id, body.status);
    send(res, 200, doc);
  });
  if (method === 'POST' && parts[0] === 'operations' && parts[1] && parts[2] === 'validate') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    const id = Number(parts[1]);
    const doc = validateDocument(id);
    send(res, 200, doc);
  });

  // Ledger
  if (method === 'GET' && pathname === '/ledger/moves') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    const q = url.parse(req.url, true).query;
    send(res, 200, listLedgerMoves({ type: q.type, status: q.status }));
  });

  // Dashboard
  if (method === 'GET' && pathname === '/dashboard/kpis') return withErrorHandling(async (req, res) => {
    requireAuth(req);
    const q = url.parse(req.url, true).query;
    send(res, 200, dashboardKpis({ warehouseId: q.warehouse_id ? Number(q.warehouse_id) : undefined }));
  });

  return null;
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const handler = route(req.method, parsed.pathname);
  if (!handler) {
    // Try to serve static files
    if (req.method === 'GET') {
      return serveStatic(req, res);
    }
    return notFound(res);
  }
  await handler(req, res);
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  // Run seed script on first startup
  require('./seed');
});
