// Seed data script for Stock Master IMS
const { 
  createUser, 
  createCategory, 
  createUom, 
  createWarehouse, 
  createLocation,
  createProduct,
  store
} = require('./store');

console.log('🌱 Seeding database...');

// Create users
if (store.users.length === 0) {
  console.log('Creating users...');
  createUser('admin@stockmaster.com', 'admin123', 'Admin User', 'InventoryManager');
  createUser('staff@stockmaster.com', 'staff123', 'Warehouse Staff', 'WarehouseStaff');
  console.log('✓ Users created');
}

// Create categories
if (store.categories.length === 0) {
  console.log('Creating categories...');
  createCategory('Electronics');
  createCategory('Furniture');
  createCategory('Office Supplies');
  createCategory('Raw Materials');
  console.log('✓ Categories created');
}

// Create UoMs
if (store.uoms.length === 0) {
  console.log('Creating units of measure...');
  createUom('Unit', 1);
  createUom('Box', 12);
  createUom('Pallet', 48);
  createUom('Kg', 1);
  createUom('Liter', 1);
  console.log('✓ UoMs created');
}

// Create warehouses & locations
if (store.warehouses.length === 0) {
  console.log('Creating warehouses...');
  const wh1 = createWarehouse('Main Warehouse', 'WH-MAIN');
  const wh2 = createWarehouse('Distribution Center', 'WH-DC');
  
  console.log('Creating locations...');
  createLocation(wh1.id, 'SHELF-A1', 'Internal');
  createLocation(wh1.id, 'SHELF-A2', 'Internal');
  createLocation(wh1.id, 'SHELF-B1', 'Internal');
  createLocation(wh2.id, 'ZONE-1', 'Internal');
  createLocation(wh2.id, 'ZONE-2', 'Internal');
  console.log('✓ Warehouses and locations created');
}

// Create sample products
if (store.products.length === 0) {
  console.log('Creating sample products...');
  const locations = store.locations.filter(l => !l.virtual);
  
  createProduct({
    name: 'Laptop Dell XPS 15',
    sku: 'ELEC-001',
    category_id: 1,
    uom_id: 1,
    initial_stock: 50,
    initial_location_id: locations[0].id
  });
  
  createProduct({
    name: 'Office Chair Ergonomic',
    sku: 'FURN-001',
    category_id: 2,
    uom_id: 1,
    initial_stock: 30,
    initial_location_id: locations[1].id
  });
  
  createProduct({
    name: 'A4 Paper Box',
    sku: 'SUPP-001',
    category_id: 3,
    uom_id: 2,
    initial_stock: 100,
    initial_location_id: locations[2].id
  });
  
  createProduct({
    name: 'Monitor 27" 4K',
    sku: 'ELEC-002',
    category_id: 1,
    uom_id: 1,
    initial_stock: 20,
    initial_location_id: locations[0].id
  });
  
  createProduct({
    name: 'Standing Desk',
    sku: 'FURN-002',
    category_id: 2,
    uom_id: 1,
    initial_stock: 15,
    initial_location_id: locations[1].id
  });
  
  console.log('✓ Sample products created');
}

console.log('\n✅ Database seeded successfully!');
console.log('\nTest accounts:');
console.log('Manager: admin@stockmaster.com / admin123');
console.log('Staff:   staff@stockmaster.com / staff123');
console.log('\nServer running at http://localhost:8080\n');
