// Simple test suite for Stock Master IMS
const http = require('http');

const BASE_URL = 'http://localhost:8080';
let authToken = '';

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }
    
    const req = http.request(url, options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({
            status: res.statusCode,
            data: data ? JSON.parse(data) : null
          });
        } catch (e) {
          resolve({ status: res.statusCode, data });
        }
      });
    });
    
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`✓ ${name}`);
    return true;
  } catch (err) {
    console.log(`✗ ${name}: ${err.message}`);
    return false;
  }
}

async function runTests() {
  console.log('\n🧪 Running Stock Master IMS Tests\n');
  
  let passed = 0;
  let failed = 0;
  
  // Test 1: Health check
  if (await test('Server responds', async () => {
    const res = await request('GET', '/');
    if (res.status !== 200 && res.status !== 404) throw new Error('Server not responding');
  })) passed++; else failed++;
  
  // Test 2: Login
  if (await test('Login with valid credentials', async () => {
    const res = await request('POST', '/auth/login', {
      email: 'admin@stockmaster.com',
      password: 'admin123'
    });
    if (res.status !== 200) throw new Error('Login failed');
    if (!res.data.token) throw new Error('No token received');
    authToken = res.data.token;
  })) passed++; else failed++;
  
  // Test 3: Get user info
  if (await test('Get authenticated user info', async () => {
    const res = await request('GET', '/me', null, authToken);
    if (res.status !== 200) throw new Error('Failed to get user info');
    if (!res.data.user) throw new Error('No user data');
  })) passed++; else failed++;
  
  // Test 4: List products
  if (await test('List products', async () => {
    const res = await request('GET', '/products', null, authToken);
    if (res.status !== 200) throw new Error('Failed to list products');
    if (!Array.isArray(res.data)) throw new Error('Response not an array');
  })) passed++; else failed++;
  
  // Test 5: List categories
  if (await test('List categories', async () => {
    const res = await request('GET', '/categories', null, authToken);
    if (res.status !== 200) throw new Error('Failed to list categories');
    if (!Array.isArray(res.data)) throw new Error('Response not an array');
  })) passed++; else failed++;
  
  // Test 6: List warehouses
  if (await test('List warehouses', async () => {
    const res = await request('GET', '/warehouses', null, authToken);
    if (res.status !== 200) throw new Error('Failed to list warehouses');
    if (!Array.isArray(res.data)) throw new Error('Response not an array');
  })) passed++; else failed++;
  
  // Test 7: List operations
  if (await test('List operations', async () => {
    const res = await request('GET', '/operations', null, authToken);
    if (res.status !== 200) throw new Error('Failed to list operations');
    if (!Array.isArray(res.data)) throw new Error('Response not an array');
  })) passed++; else failed++;
  
  // Test 8: Dashboard KPIs
  if (await test('Get dashboard KPIs', async () => {
    const res = await request('GET', '/dashboard/kpis', null, authToken);
    if (res.status !== 200) throw new Error('Failed to get KPIs');
    if (typeof res.data.totalProductsInStock === 'undefined') throw new Error('Invalid KPI data');
  })) passed++; else failed++;
  
  // Test 9: Create product (requires InventoryManager role)
  if (await test('Create new product', async () => {
    const res = await request('POST', '/products', {
      name: 'Test Product',
      sku: 'TEST-001',
      category_id: 1,
      uom_id: 1
    }, authToken);
    if (res.status !== 201) throw new Error('Failed to create product');
  })) passed++; else failed++;
  
  // Test 10: Password reset flow
  if (await test('Request password reset', async () => {
    const res = await request('POST', '/auth/request-reset', {
      email: 'admin@stockmaster.com'
    });
    if (res.status !== 200) throw new Error('Failed to request reset');
  })) passed++; else failed++;
  
  console.log(`\n${'='.repeat(40)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log(`${'='.repeat(40)}\n`);
  
  process.exit(failed > 0 ? 1 : 0);
}

// Wait for server to be ready
setTimeout(() => {
  runTests().catch(err => {
    console.error('Test suite error:', err);
    process.exit(1);
  });
}, 1000);
