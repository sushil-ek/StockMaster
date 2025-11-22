// In-memory data store and core IMS logic
const crypto = require('crypto');
const SECRET = process.env.SECRET || 'dev-secret';
const fs = require('fs');
const path = require('path');
const DATA_FILE = path.join(__dirname, 'data.json');

const store = {
  users: [],
  otpTokens: [],
  categories: [],
  uoms: [],
  products: [],
  warehouses: [],
  locations: [],
  documents: [], // {id, type, status, fromLocationId, toLocationId, partnerId, lines: [{productId, qty, uomId}], createdBy}
  ledgerMoves: [], // {id, productId, fromLocationId, toLocationId, qty, docType, docId, createdBy, createdAt}
  stock: new Map(), // key `${productId}-${locationId}` -> { onHand: number, reserved: number }
  counters: { user: 1, category: 1, uom: 1, product: 1, warehouse: 1, location: 1, document: 1, move: 1 },
  virtual: {
    SUPPLIER: null,
    CUSTOMER: null,
    INVENTORY_GAIN: null,
    INVENTORY_LOSS: null,
    TRANSIT: null,
  }
};

// Initialize virtual locations
(function initVirtualLocations() {
  if (store.locations.some(l => l.code === 'SUPPLIER')) return;
  const addVirtual = (code, type) => {
    const id = store.counters.location++;
    const loc = { id, warehouse_id: 0, code, type, virtual: true };
    store.locations.push(loc);
    return id;
  };
  store.virtual.SUPPLIER = addVirtual('SUPPLIER', 'Supplier');
  store.virtual.CUSTOMER = addVirtual('CUSTOMER', 'Customer');
  store.virtual.INVENTORY_GAIN = addVirtual('INV_GAIN', 'InventoryGain');
  store.virtual.INVENTORY_LOSS = addVirtual('INV_LOSS', 'InventoryLoss');
  store.virtual.TRANSIT = addVirtual('TRANSIT', 'Transit');
})();

// Persistence
function serializeStore() {
  return {
    users: store.users,
    otpTokens: store.otpTokens,
    categories: store.categories,
    uoms: store.uoms,
    products: store.products,
    warehouses: store.warehouses,
    locations: store.locations,
    documents: store.documents,
    ledgerMoves: store.ledgerMoves,
    stock: Array.from(store.stock.entries()),
    counters: store.counters,
    virtual: store.virtual,
  };
}
function save() {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify(serializeStore())); } catch (e) { console.error('save error', e); }
}
function loadFromDisk() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    store.users = raw.users || [];
    store.otpTokens = raw.otpTokens || [];
    store.categories = raw.categories || [];
    store.uoms = raw.uoms || [];
    store.products = raw.products || [];
    store.warehouses = raw.warehouses || [];
    store.locations = raw.locations || [];
    store.documents = raw.documents || [];
    store.ledgerMoves = raw.ledgerMoves || [];
    store.stock = new Map(raw.stock || []);
    store.counters = raw.counters || store.counters;
    store.virtual = raw.virtual || store.virtual;
  } catch (e) { console.error('load error', e); }
}

loadFromDisk();

function ensureStock(productId, locationId) {
  const key = `${productId}-${locationId}`;
  if (!store.stock.has(key)) store.stock.set(key, { onHand: 0, reserved: 0 });
  return store.stock.get(key);
}

// Auth
function createUser(email, password, name, role = 'WarehouseStaff') {
  const id = store.counters.user++;
  const user = { id, email, password, name, role };
  store.users.push(user);
  save();
  return { id, email, name, role };
}

function loginUser(email, password) {
  const matchedUser = store.users.find(u => u.email === email && u.password === password);
  if (!matchedUser) {
    throw new Error('Invalid credentials');
  }
  const token = createToken(matchedUser);
  return { token, user: { id: matchedUser.id, email: matchedUser.email, name: matchedUser.name, role: matchedUser.role } };
}

function createToken(user) {
  const payload = { sub: user.id, email: user.email, role: user.role, exp: Date.now() + 24 * 60 * 60 * 1000 };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}
function verifyToken(token) {
  if (!token) throw new Error('No token');
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  if (sig !== expected) throw new Error('Invalid token');
  const payload = JSON.parse(Buffer.from(data, 'base64url').toString());
  if (payload.exp < Date.now()) throw new Error('Token expired');
  const user = store.users.find(u => u.id === payload.sub);
  if (!user) throw new Error('User not found');
  return { user, payload };
}

function requestPasswordReset(email) {
  const user = store.users.find(u => u.email === email);
  if (!user) return true; // do not leak existence
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  store.otpTokens.push({ userId: user.id, otp, expiresAt: Date.now() + 10 * 60 * 1000, used: false });
  // In a real app: send via email/SMS
  console.log(`[OTP] for ${email}: ${otp}`);
  return true;
}

function resetPassword(email, otp, newPassword) {
  const user = store.users.find(u => u.email === email);
  if (!user) return true;
  const token = store.otpTokens.find(t => t.userId === user.id && !t.used && t.expiresAt > Date.now() && t.otp === otp);
  if (!token) throw new Error('Invalid or expired OTP');
  token.used = true;
  user.password = newPassword;
  save();
  return true;
}

// Catalog
function createCategory(name) {
  const id = store.counters.category++;
  const cat = { id, name };
  store.categories.push(cat);
  save();
  return cat;
}
function listCategories() { return store.categories; }

function createUom(name, ratio = 1) {
  const id = store.counters.uom++;
  const uom = { id, name, ratio };
  store.uoms.push(uom);
  save();
  return uom;
}
function listUoms() { return store.uoms; }

function createProduct({ name, sku, category_id, uom_id, initial_stock, initial_location_id }) {
  const id = store.counters.product++;
  const product = { id, name, sku, category_id, uom_id, active: true };
  store.products.push(product);
  // Optional initial stock
  if (initial_stock && initial_location_id) {
    applyDelta(id, store.virtual.INVENTORY_GAIN, initial_location_id, Number(initial_stock));
    createStockMove({ productId: id, fromLoc: store.virtual.INVENTORY_GAIN, toLoc: initial_location_id, qty: Number(initial_stock), docType: 'Init', docId: 0, createdBy: 0 });
  }
  save();
  return product;
}
function listProducts() { return store.products; }
function updateProduct(id, patch) {
  const p = store.products.find(x => x.id === id);
  if (!p) throw new Error('Product not found');
  Object.assign(p, patch);
  save();
  return p;
}
function deleteProduct(id) {
  const idx = store.products.findIndex(x => x.id === id);
  if (idx >= 0) store.products.splice(idx, 1);
  save();
}

// Warehouses & Locations
function createWarehouse(name, code) {
  const id = store.counters.warehouse++;
  const wh = { id, name, code };
  store.warehouses.push(wh);
  save();
  return wh;
}
function listWarehouses() { return store.warehouses; }

function createLocation(warehouse_id, code, type = 'Internal') {
  const id = store.counters.location++;
  const loc = { id, warehouse_id, code, type, virtual: false };
  store.locations.push(loc);
  save();
  return loc;
}
function listLocations() { return store.locations; }

// Stock & Ledger
function getProductStock(productId, { locationId, warehouseId } = {}) {
  // Aggregate by filter
  const entries = [];
  for (const [key, v] of store.stock.entries()) {
    const [pid, lid] = key.split('-').map(Number);
    if (pid !== productId) continue;
    const loc = store.locations.find(l => l.id === lid);
    if (!loc) continue;
    if (locationId && lid !== locationId) continue;
    if (warehouseId && loc.warehouse_id !== warehouseId) continue;
    entries.push({ locationId: lid, warehouseId: loc.warehouse_id, onHand: v.onHand, reserved: v.reserved, available: v.onHand - v.reserved });
  }
  const totals = entries.reduce((acc, e) => { acc.onHand += e.onHand; acc.reserved += e.reserved; return acc; }, { onHand: 0, reserved: 0 });
  return { entries, totals: { onHand: totals.onHand, reserved: totals.reserved, available: totals.onHand - totals.reserved } };
}

function createStockMove({ productId, fromLoc, toLoc, qty, docType, docId, createdBy }) {
  const id = store.counters.move++;
  const move = { id, productId, fromLocationId: fromLoc, toLocationId: toLoc, qty, docType, docId, createdBy, createdAt: new Date().toISOString() };
  store.ledgerMoves.push(move);
  save();
  return move;
}
function listLedgerMoves(filters = {}) { return store.ledgerMoves; }

function applyDelta(productId, fromLoc, toLoc, qty) {
  const from = ensureStock(productId, fromLoc);
  const to = ensureStock(productId, toLoc);
  from.onHand -= qty;
  to.onHand += qty;
  save();
}

function reserve(productId, locationId, qty) {
  const slot = ensureStock(productId, locationId);
  if (slot.onHand - slot.reserved < qty) throw new Error('Insufficient available stock to reserve');
  slot.reserved += qty;
  save();
}
function releaseReservation(productId, locationId, qty) {
  const slot = ensureStock(productId, locationId);
  slot.reserved = Math.max(0, slot.reserved - qty);
  save();
}

// Documents & Operations
function createDocument({ type, status = 'Draft', from_location_id, to_location_id, partner_id, lines = [], created_by = 0 }) {
  const id = store.counters.document++;
  const doc = { id, type, status, fromLocationId: from_location_id || null, toLocationId: to_location_id || null, partnerId: partner_id || null, lines: [], createdBy: created_by };
  for (const line of lines) {
    doc.lines.push({ productId: line.product_id, qty: Number(line.qty), uomId: line.uom_id || null });
  }
  store.documents.push(doc);
  // Auto reserve for Delivery when status indicates
  if (doc.type === 'Delivery' && (doc.status === 'Waiting' || doc.status === 'Ready')) {
    for (const line of doc.lines) reserve(line.productId, doc.fromLocationId, line.qty);
  }
  save();
  return doc;
}

function listDocuments({ type, status, warehouseId } = {}) {
  return store.documents.filter(d => {
    if (type && d.type !== type) return false;
    if (status && d.status !== status) return false;
    if (warehouseId) {
      const from = store.locations.find(l => l.id === d.fromLocationId);
      const to = store.locations.find(l => l.id === d.toLocationId);
      if ((from && from.warehouse_id !== warehouseId) && (to && to.warehouse_id !== warehouseId)) return false;
    }
    return true;
  });
}

function updateDocumentStatus(id, status) {
  const d = store.documents.find(x => x.id === id);
  if (!d) throw new Error('Document not found');
  const allowed = ['Draft', 'Waiting', 'Ready', 'Done', 'Canceled'];
  if (!allowed.includes(status)) throw new Error('Invalid status');
  // Reservation logic for Delivery
  if (d.type === 'Delivery') {
    if ((status === 'Waiting' || status === 'Ready') && (d.status === 'Draft')) {
      for (const line of d.lines) reserve(line.productId, d.fromLocationId, line.qty);
    }
    if (status === 'Canceled') {
      for (const line of d.lines) releaseReservation(line.productId, d.fromLocationId, line.qty);
    }
  }
  d.status = status;
  save();
  return d;
}

function validateDocument(id) {
  const doc = store.documents.find(x => x.id === id);
  if (!doc) throw new Error('Document not found');
  if (doc.status !== 'Ready' && doc.status !== 'Waiting') throw new Error('Document must be Ready or Waiting to validate');

  for (let line of doc.lines) {
    let fromLoc, toLoc, qty = line.qty;
    switch (doc.type) {
      case 'Receipt':
        fromLoc = store.virtual.SUPPLIER;
        toLoc = doc.toLocationId;
        break;
      case 'Delivery':
        fromLoc = doc.fromLocationId;
        toLoc = store.virtual.CUSTOMER;
        releaseReservation(line.productId, fromLoc, qty);
        break;
      case 'Transfer':
        fromLoc = doc.fromLocationId;
        toLoc = doc.toLocationId;
        break;
      case 'Adjustment': {
        const current = ensureStock(line.productId, doc.toLocationId).onHand;
        const delta = qty - current; // qty is counted
        if (delta > 0) { fromLoc = store.virtual.INVENTORY_GAIN; toLoc = doc.toLocationId; qty = delta; }
        else { fromLoc = doc.toLocationId; toLoc = store.virtual.INVENTORY_LOSS; qty = Math.abs(delta); }
        break;
      }
      default:
        throw new Error('Unsupported document type');
    }
    createStockMove({ productId: line.productId, fromLoc, toLoc, qty, docType: doc.type, docId: doc.id, createdBy: doc.createdBy });
    applyDelta(line.productId, fromLoc, toLoc, qty);
  }
  doc.status = 'Done';
  save();
  return doc;
}

// Dashboard KPIs
function dashboardKpis({ warehouseId } = {}) {
  const productIdsWithStock = new Set();
  for (const [key, slot] of store.stock.entries()) {
    const [pid, lid] = key.split('-').map(Number);
    const loc = store.locations.find(l => l.id === lid);
    if (warehouseId && loc && loc.warehouse_id !== warehouseId) continue;
    if (slot.onHand > 0) productIdsWithStock.add(pid);
  }
  // Low / Out of stock: naive rule min_qty=0 for now
  const lowOut = [];
  for (const p of store.products) {
    let total = 0, reserved = 0;
    for (const [key, slot] of store.stock.entries()) {
      const [pid, lid] = key.split('-').map(Number);
      const loc = store.locations.find(l => l.id === lid);
      if (pid !== p.id) continue;
      if (warehouseId && loc && loc.warehouse_id !== warehouseId) continue;
      total += slot.onHand; reserved += slot.reserved;
    }
    const available = total - reserved;
    if (available <= 0) lowOut.push({ productId: p.id, sku: p.sku, name: p.name, available });
  }
  const pendingReceipts = store.documents.filter(d => d.type === 'Receipt' && (d.status === 'Waiting' || d.status === 'Ready')).length;
  const pendingDeliveries = store.documents.filter(d => d.type === 'Delivery' && (d.status === 'Waiting' || d.status === 'Ready')).length;
  const internalTransfers = store.documents.filter(d => d.type === 'Transfer' && (d.status === 'Waiting' || d.status === 'Ready')).length;

  return {
    totalProductsInStock: productIdsWithStock.size,
    lowOrOutOfStock: lowOut,
    pendingReceipts,
    pendingDeliveries,
    internalTransfersScheduled: internalTransfers,
  };
}

module.exports = {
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
  verifyToken,
};
