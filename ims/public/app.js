// Stock Master IMS - Frontend App
const API_BASE = 'http://localhost:8080';

// State
const state = {
    token: localStorage.getItem('token'),
    user: null,
    currentTab: 'dashboard',
    products: [],
    categories: [],
    uoms: [],
    locations: [],
    warehouses: []
};

// API Helpers
async function apiCall(endpoint, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    
    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers: { ...headers, ...options.headers }
    });
    
    if (response.status === 401) {
        logout();
        throw new Error('Unauthorized');
    }
    
    if (!response.ok && response.status !== 204) {
        const error = await response.json();
        throw new Error(error.error || 'Request failed');
    }
    
    return response.status === 204 ? null : response.json();
}

// Auth
function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    document.getElementById(viewId).classList.remove('hidden');
}

function showError(elementId, message) {
    const el = document.getElementById(elementId);
    el.textContent = message;
    el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), 5000);
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    
    try {
        const data = await apiCall('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
        state.token = data.token;
        state.user = data.user;
        localStorage.setItem('token', data.token);
        showView('dashboardView');
        initDashboard();
    } catch (err) {
        showError('loginError', err.message);
    }
});

document.getElementById('signupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('signupName').value;
    const email = document.getElementById('signupEmail').value;
    const password = document.getElementById('signupPassword').value;
    const role = document.getElementById('signupRole').value;
    
    try {
        await apiCall('/auth/signup', {
            method: 'POST',
            body: JSON.stringify({ name, email, password, role })
        });
        showView('loginView');
        showError('loginError', 'Account created! Please login.');
    } catch (err) {
        showError('signupError', err.message);
    }
});

document.getElementById('showSignupBtn').addEventListener('click', () => showView('signupView'));
document.getElementById('showLoginBtn').addEventListener('click', () => showView('loginView'));

document.getElementById('logoutBtn').addEventListener('click', logout);

function logout() {
    state.token = null;
    state.user = null;
    localStorage.removeItem('token');
    showView('loginView');
}

// Dashboard
async function initDashboard() {
    // Get user info
    const me = await apiCall('/me');
    state.user = me.user;
    document.getElementById('userName').textContent = me.user.name;
    document.getElementById('userRole').textContent = me.user.role;
    
    // Load dashboard data
    loadDashboardKPIs();
    loadProducts();
    loadOperations();
    loadWarehouses();
    loadLedger();
}

async function loadDashboardKPIs() {
    const kpis = await apiCall('/dashboard/kpis');
    document.getElementById('kpiProductsInStock').textContent = kpis.totalProductsInStock;
    document.getElementById('kpiPendingReceipts').textContent = kpis.pendingReceipts;
    document.getElementById('kpiPendingDeliveries').textContent = kpis.pendingDeliveries;
    document.getElementById('kpiTransfers').textContent = kpis.internalTransfersScheduled;
    
    const lowStockList = document.getElementById('lowStockList');
    if (kpis.lowOrOutOfStock.length === 0) {
        lowStockList.innerHTML = '<p style="color: var(--text-light);">No low stock items</p>';
    } else {
        lowStockList.innerHTML = kpis.lowOrOutOfStock.map(item => `
            <div class="list-item">
                <span><strong>${item.sku}</strong> - ${item.name}</span>
                <span style="color: var(--danger);">Available: ${item.available}</span>
            </div>
        `).join('');
    }
}

// Products
let allProducts = [];

async function loadProducts() {
    try {
        allProducts = await apiCall('/products');
        state.products = allProducts;
        state.categories = await apiCall('/categories');
        state.uoms = await apiCall('/uom');
        
        renderProducts(allProducts);
    } catch (err) {
        document.getElementById('productsList').innerHTML = `<div style="padding: 2rem; text-align: center; color: var(--danger);">Error loading products: ${err.message}</div>`;
    }
}

function renderProducts(products) {
    if (products.length === 0) {
        document.getElementById('productsList').innerHTML = '<div style="padding: 2rem; text-align: center; color: var(--text-light);">No products found. Click "Add Product" to create one.</div>';
        return;
    }
    
    const table = `
        <table>
            <thead>
                <tr>
                    <th>SKU</th>
                    <th>Name</th>
                    <th>Category</th>
                    <th>UoM</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                ${products.map(p => {
                    const cat = state.categories.find(c => c.id === p.category_id);
                    const uom = state.uoms.find(u => u.id === p.uom_id);
                    return `
                        <tr>
                            <td><strong>${p.sku}</strong></td>
                            <td>${p.name}</td>
                            <td>${cat ? cat.name : '-'}</td>
                            <td>${uom ? uom.name : '-'}</td>
                            <td>${p.active ? '<span class="status status-done">Active</span>' : '<span class="status status-canceled">Inactive</span>'}</td>
                            <td class="actions-cell">
                                <button class="btn-sm btn-success" onclick="viewProductStock(${p.id})">Stock</button>
                                ${state.user.role === 'InventoryManager' ? `<button class="btn-sm btn-warning" onclick="editProduct(${p.id})">Edit</button>` : ''}
                                ${state.user.role === 'InventoryManager' ? `<button class="btn-sm btn-danger" onclick="deleteProductConfirm(${p.id})">Delete</button>` : ''}
                            </td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
    document.getElementById('productsList').innerHTML = table;
}

async function viewProductStock(productId) {
    const stock = await apiCall(`/products/${productId}/stock`);
    const product = (await apiCall('/products')).find(p => p.id === productId);
    const locations = await apiCall('/locations');
    
    const details = stock.entries.map(e => {
        const loc = locations.find(l => l.id === e.locationId);
        return `\n${loc ? loc.code : 'Unknown'}: On Hand=${e.onHand}, Reserved=${e.reserved}, Available=${e.available}`;
    }).join('');
    
    alert(`Stock for ${product.name} (${product.sku})

Total On Hand: ${stock.totals.onHand}
Total Reserved: ${stock.totals.reserved}
Total Available: ${stock.totals.available}

By Location:${details}`);
}

async function deleteProductConfirm(productId) {
    if (state.user.role !== 'InventoryManager') {
        alert('Only Inventory Managers can delete products');
        return;
    }
    
    const product = allProducts.find(p => p.id === productId);
    if (!product) return;
    
    if (!confirm(`Delete product "${product.name}" (${product.sku})?\n\nThis action cannot be undone!`)) return;
    
    try {
        await apiCall(`/products/${productId}`, { method: 'DELETE' });
        alert('Product deleted successfully!');
        loadProducts();
        loadDashboardKPIs();
    } catch (err) {
        alert('Error: ' + err.message);
    }
}

async function editProduct(productId) {
    if (state.user.role !== 'InventoryManager') {
        alert('Only Inventory Managers can edit products');
        return;
    }
    
    const products = await apiCall('/products');
    const categories = await apiCall('/categories');
    const uoms = await apiCall('/uom');
    const product = products.find(p => p.id === productId);
    
    if (!product) {
        alert('Product not found');
        return;
    }
    
    const name = prompt('Product Name:', product.name);
    if (name === null) return;
    
    const sku = prompt('SKU:', product.sku);
    if (sku === null) return;
    
    const catList = categories.map((c, i) => `${i + 1}. ${c.name}${c.id === product.category_id ? ' (current)' : ''}`).join('\n');
    const catIdx = prompt(`Category:\n${catList}\nEnter number:`);
    const category_id = catIdx ? categories[parseInt(catIdx) - 1]?.id : product.category_id;
    
    const uomList = uoms.map((u, i) => `${i + 1}. ${u.name}${u.id === product.uom_id ? ' (current)' : ''}`).join('\n');
    const uomIdx = prompt(`UoM:\n${uomList}\nEnter number:`);
    const uom_id = uomIdx ? uoms[parseInt(uomIdx) - 1]?.id : product.uom_id;
    
    const activeChoice = confirm('Is product active?');
    
    try {
        await apiCall(`/products/${productId}`, {
            method: 'PUT',
            body: JSON.stringify({ name, sku, category_id, uom_id, active: activeChoice })
        });
        loadProducts();
        alert('Product updated successfully!');
    } catch (err) {
        alert('Error: ' + err.message);
    }
}

document.getElementById('addProductBtn').addEventListener('click', async () => {
    if (state.user.role !== 'InventoryManager') {
        alert('Only Inventory Managers can add products');
        return;
    }
    
    const categories = await apiCall('/categories');
    const uoms = await apiCall('/uom');
    const locations = await apiCall('/locations');
    
    const sku = prompt('SKU:');
    if (!sku) return;
    const name = prompt('Name:');
    if (!name) return;
    
    const catList = categories.map((c, i) => `${i + 1}. ${c.name}`).join('\n');
    const catIdx = prompt(`Category:\n${catList}\nEnter number:`);
    const category_id = categories[parseInt(catIdx) - 1]?.id;
    
    const uomList = uoms.map((u, i) => `${i + 1}. ${u.name}`).join('\n');
    const uomIdx = prompt(`UoM:\n${uomList}\nEnter number:`);
    const uom_id = uoms[parseInt(uomIdx) - 1]?.id;
    
    const initial_stock = prompt('Initial Stock (optional):');
    let initial_location_id = null;
    if (initial_stock) {
        const locList = locations.filter(l => !l.virtual).map((l, i) => `${i + 1}. ${l.code}`).join('\n');
        const locIdx = prompt(`Initial Location:\n${locList}\nEnter number:`);
        initial_location_id = locations.filter(l => !l.virtual)[parseInt(locIdx) - 1]?.id;
    }
    
    try {
        await apiCall('/products', {
            method: 'POST',
            body: JSON.stringify({ name, sku, category_id, uom_id, initial_stock, initial_location_id })
        });
        loadProducts();
        loadDashboardKPIs();
        alert('Product added successfully!');
    } catch (err) {
        alert('Error: ' + err.message);
    }
});

// Product search
document.getElementById('productSearch').addEventListener('input', (e) => {
    const searchTerm = e.target.value.toLowerCase();
    if (!searchTerm) {
        renderProducts(allProducts);
        return;
    }
    const filtered = allProducts.filter(p => 
        p.name.toLowerCase().includes(searchTerm) ||
        p.sku.toLowerCase().includes(searchTerm)
    );
    renderProducts(filtered);
});

// Add category button
document.getElementById('addCategoryBtn').addEventListener('click', async () => {
    if (state.user.role !== 'InventoryManager') {
        alert('Only Inventory Managers can add categories');
        return;
    }
    
    const name = prompt('Category Name:');
    if (!name) return;
    
    try {
        await apiCall('/categories', {
            method: 'POST',
            body: JSON.stringify({ name })
        });
        alert('Category added successfully!');
        loadProducts(); // Reload to get updated categories
    } catch (err) {
        alert('Error: ' + err.message);
    }
});

// Add UoM button
document.getElementById('addUomBtn').addEventListener('click', async () => {
    if (state.user.role !== 'InventoryManager') {
        alert('Only Inventory Managers can add UoM');
        return;
    }
    
    const name = prompt('Unit of Measure Name (e.g., Box, Kg, Liter):');
    if (!name) return;
    
    const ratio = prompt('Conversion Ratio (default 1):', '1');
    
    try {
        await apiCall('/uom', {
            method: 'POST',
            body: JSON.stringify({ name, ratio: parseFloat(ratio) || 1 })
        });
        alert('Unit of Measure added successfully!');
        loadProducts(); // Reload to get updated UoMs
    } catch (err) {
        alert('Error: ' + err.message);
    }
});

// Operations
async function loadOperations() {
    try {
        const typeFilter = document.getElementById('operationTypeFilter').value;
        const statusFilter = document.getElementById('operationStatusFilter').value;
        
        const params = new URLSearchParams();
        if (typeFilter) params.append('type', typeFilter);
        if (statusFilter) params.append('status', statusFilter);
        
        const operations = await apiCall(`/operations?${params}`);
        const locations = await apiCall('/locations');
        
        if (operations.length === 0) {
            document.getElementById('operationsList').innerHTML = '<div style="padding: 2rem; text-align: center; color: var(--text-light);">No operations found. Click "New Operation" to create one.</div>';
            return;
        }
        
        const table = `
            <table>
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Type</th>
                        <th>Status</th>
                        <th>From</th>
                        <th>To</th>
                        <th>Lines</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${operations.map(op => {
                        const fromLoc = locations.find(l => l.id === op.fromLocationId);
                        const toLoc = locations.find(l => l.id === op.toLocationId);
                        return `
                            <tr>
                                <td>#${op.id}</td>
                                <td>${op.type}</td>
                                <td><span class="status status-${op.status.toLowerCase()}">${op.status}</span></td>
                                <td>${fromLoc ? fromLoc.code : '-'}</td>
                                <td>${toLoc ? toLoc.code : '-'}</td>
                                <td>${op.lines.length}</td>
                                <td class="actions-cell">
                                    ${op.status === 'Draft' || op.status === 'Waiting' ? `<button class="btn-sm btn-success" onclick="changeOperationStatus(${op.id}, 'Ready')">Ready</button>` : ''}
                                    ${op.status === 'Ready' ? `<button class="btn-sm btn-success" onclick="validateOperation(${op.id})">Validate</button>` : ''}
                                    ${op.status !== 'Done' && op.status !== 'Canceled' ? `<button class="btn-sm btn-danger" onclick="changeOperationStatus(${op.id}, 'Canceled')">Cancel</button>` : ''}
                                </td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        `;
        document.getElementById('operationsList').innerHTML = table;
    } catch (err) {
        document.getElementById('operationsList').innerHTML = `<div style="padding: 2rem; text-align: center; color: var(--danger);">Error loading operations: ${err.message}</div>`;
    }
}

async function changeOperationStatus(id, status) {
    try {
        await apiCall(`/operations/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status })
        });
        loadOperations();
        loadDashboardKPIs();
    } catch (err) {
        alert('Error: ' + err.message);
    }
}

async function validateOperation(id) {
    if (!confirm('Validate this operation? This will update stock.')) return;
    try {
        await apiCall(`/operations/${id}/validate`, { method: 'POST' });
        loadOperations();
        loadDashboardKPIs();
        loadProducts();
        alert('Operation validated successfully!');
    } catch (err) {
        alert('Error: ' + err.message);
    }
}

document.getElementById('operationTypeFilter').addEventListener('change', loadOperations);
document.getElementById('operationStatusFilter').addEventListener('change', loadOperations);
document.getElementById('refreshOperationsBtn').addEventListener('click', () => {
    loadOperations();
    loadDashboardKPIs();
});

document.getElementById('addOperationBtn').addEventListener('click', async () => {
    const products = await apiCall('/products');
    const locations = await apiCall('/locations');
    
    const typeList = ['Receipt', 'Delivery', 'Transfer', 'Adjustment'];
    const type = prompt(`Operation Type:\n${typeList.map((t, i) => `${i + 1}. ${t}`).join('\n')}\nEnter number:`);
    const opType = typeList[parseInt(type) - 1];
    if (!opType) return;
    
    let from_location_id = null, to_location_id = null;
    
    if (opType === 'Receipt') {
        const locList = locations.filter(l => !l.virtual).map((l, i) => `${i + 1}. ${l.code}`).join('\n');
        const locIdx = prompt(`To Location:\n${locList}\nEnter number:`);
        to_location_id = locations.filter(l => !l.virtual)[parseInt(locIdx) - 1]?.id;
    } else if (opType === 'Delivery') {
        const locList = locations.filter(l => !l.virtual).map((l, i) => `${i + 1}. ${l.code}`).join('\n');
        const locIdx = prompt(`From Location:\n${locList}\nEnter number:`);
        from_location_id = locations.filter(l => !l.virtual)[parseInt(locIdx) - 1]?.id;
    } else if (opType === 'Transfer') {
        const locList = locations.filter(l => !l.virtual).map((l, i) => `${i + 1}. ${l.code}`).join('\n');
        const fromIdx = prompt(`From Location:\n${locList}\nEnter number:`);
        from_location_id = locations.filter(l => !l.virtual)[parseInt(fromIdx) - 1]?.id;
        const toIdx = prompt(`To Location:\n${locList}\nEnter number:`);
        to_location_id = locations.filter(l => !l.virtual)[parseInt(toIdx) - 1]?.id;
    } else if (opType === 'Adjustment') {
        const locList = locations.filter(l => !l.virtual).map((l, i) => `${i + 1}. ${l.code}`).join('\n');
        const locIdx = prompt(`Location:\n${locList}\nEnter number:`);
        to_location_id = locations.filter(l => !l.virtual)[parseInt(locIdx) - 1]?.id;
    }
    
    const prodList = products.map((p, i) => `${i + 1}. ${p.sku} - ${p.name}`).join('\n');
    const prodIdx = prompt(`Product:\n${prodList}\nEnter number:`);
    const product_id = products[parseInt(prodIdx) - 1]?.id;
    
    const qty = prompt('Quantity:');
    if (!qty) return;
    
    try {
        await apiCall('/operations', {
            method: 'POST',
            body: JSON.stringify({
                type: opType,
                from_location_id,
                to_location_id,
                lines: [{ product_id, qty: parseFloat(qty) }]
            })
        });
        loadOperations();
        loadDashboardKPIs();
    } catch (err) {
        alert('Error: ' + err.message);
    }
});

// Warehouses
async function loadWarehouses() {
    const warehouses = await apiCall('/warehouses');
    const locations = await apiCall('/locations');
    
    const content = `
        ${warehouses.map(wh => {
            const locs = locations.filter(l => l.warehouse_id === wh.id);
            return `
                <div class="section">
                    <h3>${wh.name} (${wh.code})</h3>
                    <div class="list">
                        ${locs.map(l => `
                            <div class="list-item">
                                <span>${l.code}</span>
                                <span class="status status-${l.type.toLowerCase()}">${l.type}</span>
                            </div>
                        `).join('')}
                        ${locs.length === 0 ? '<p style="color: var(--text-light);">No locations</p>' : ''}
                    </div>
                    ${state.user.role === 'InventoryManager' ? `<button class="btn-sm btn-primary" onclick="addLocation(${wh.id})">Add Location</button>` : ''}
                </div>
            `;
        }).join('')}
        ${warehouses.length === 0 ? '<p>No warehouses found</p>' : ''}
    `;
    document.getElementById('warehousesList').innerHTML = content;
}

document.getElementById('addWarehouseBtn').addEventListener('click', async () => {
    if (state.user.role !== 'InventoryManager') {
        alert('Only Inventory Managers can add warehouses');
        return;
    }
    
    const name = prompt('Warehouse Name:');
    if (!name) return;
    const code = prompt('Warehouse Code:');
    if (!code) return;
    
    try {
        await apiCall('/warehouses', {
            method: 'POST',
            body: JSON.stringify({ name, code })
        });
        loadWarehouses();
    } catch (err) {
        alert('Error: ' + err.message);
    }
});

async function addLocation(warehouse_id) {
    const code = prompt('Location Code:');
    if (!code) return;
    
    const typeList = ['Internal', 'Supplier', 'Customer', 'Transit'];
    const typeIdx = prompt(`Location Type:\n${typeList.map((t, i) => `${i + 1}. ${t}`).join('\n')}\nEnter number:`);
    const type = typeList[parseInt(typeIdx) - 1] || 'Internal';
    
    try {
        await apiCall('/locations', {
            method: 'POST',
            body: JSON.stringify({ warehouse_id, code, type })
        });
        loadWarehouses();
    } catch (err) {
        alert('Error: ' + err.message);
    }
}

// Ledger
async function loadLedger() {
    const moves = await apiCall('/ledger/moves');
    const products = await apiCall('/products');
    const locations = await apiCall('/locations');
    
    const table = `
        <table>
            <thead>
                <tr>
                    <th>ID</th>
                    <th>Product</th>
                    <th>From</th>
                    <th>To</th>
                    <th>Qty</th>
                    <th>Doc Type</th>
                    <th>Created</th>
                </tr>
            </thead>
            <tbody>
                ${moves.reverse().slice(0, 100).map(m => {
                    const product = products.find(p => p.id === m.productId);
                    const fromLoc = locations.find(l => l.id === m.fromLocationId);
                    const toLoc = locations.find(l => l.id === m.toLocationId);
                    return `
                        <tr>
                            <td>${m.id}</td>
                            <td>${product ? product.sku : '-'}</td>
                            <td>${fromLoc ? fromLoc.code : '-'}</td>
                            <td>${toLoc ? toLoc.code : '-'}</td>
                            <td>${m.qty}</td>
                            <td><span class="status status-done">${m.docType}</span></td>
                            <td>${new Date(m.createdAt).toLocaleString()}</td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
    document.getElementById('ledgerList').innerHTML = table;
}

// Tab Navigation
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        state.currentTab = tab;
        
        // Update active tab button
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        // Update active tab content
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        document.getElementById(`${tab}Tab`).classList.add('active');
    });
});

// Initialize
if (state.token) {
    showView('dashboardView');
    initDashboard().catch(() => logout());
}
