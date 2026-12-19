import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { scryptSync, randomBytes } from 'node:crypto';

const dbPath = resolve(process.env.DB_PATH || 'data/flipit.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function initializeDatabase() {
  const schema = readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8');
  db.exec(schema);

  try { db.exec('ALTER TABLE return_requests ADD COLUMN previous_order_status TEXT'); } catch (error) { if (!String(error.message).includes('duplicate column')) throw error; }
  try { db.exec('ALTER TABLE categories ADD COLUMN is_system INTEGER NOT NULL DEFAULT 0'); } catch (error) { if (!String(error.message).includes('duplicate column')) throw error; }

  // Preserve the four built-in categories across upgrades; only custom, unused categories can be hard-deleted.
  db.prepare("UPDATE categories SET is_system=1 WHERE slug IN ('clothing','bags','furniture','home-appliances')").run();

  seedDefaults();
}

function seedDefaults() {
  const categorySeeds = [
    ['Clothing', 'clothing', 'Pre-owned clothing, inspected before listing.'],
    ['Bags', 'bags', 'Bags and accessories ready for another outing.'],
    ['Furniture', 'furniture', 'Furniture pieces reviewed for condition and usability.'],
    ['Home appliances', 'home-appliances', 'Household appliances inspected before resale.']
  ];
  const addCategory = db.prepare('INSERT OR IGNORE INTO categories (name, slug, description, is_system) VALUES (?, ?, ?, 1)');
  categorySeeds.forEach(row => addCategory.run(...row));

  const grades = [
    ['A', 'Like new', 'Sample label only. Replace with the grading criteria approved for FLIP IT.', 1],
    ['B', 'Very good', 'Sample label only. Replace with the grading criteria approved for FLIP IT.', 2],
    ['C', 'Good', 'Sample label only. Replace with the grading criteria approved for FLIP IT.', 3],
    ['R', 'Refurbished', 'Sample label only. Replace with the grading criteria approved for FLIP IT.', 4]
  ];
  const addGrade = db.prepare('INSERT OR IGNORE INTO condition_grades (name, label, description, sort_order, is_demo) VALUES (?, ?, ?, ?, 1)');
  grades.forEach(([name, label, description, sort]) => addGrade.run(name, label, description, sort));

  const methods = [
    ['store_pickup', 'Store pickup', 'Pickup instructions and location are confirmed by the administrator.', 0, 0, 1, 0],
    ['delivery', 'Delivery', 'Delivery fee and courier details are confirmed by the administrator.', null, 1, 1, 1],
    ['furniture_delivery', 'Furniture delivery', 'Special handling and delivery arrangements are confirmed by the administrator.', null, 1, 1, 1]
  ];
  const addFulfillment = db.prepare('INSERT OR IGNORE INTO fulfillment_methods (code,name,description,fee_cents,requires_address,active,is_demo) VALUES (?,?,?,?,?,?,?)');
  methods.forEach(row => addFulfillment.run(...row));

  db.prepare('INSERT OR IGNORE INTO payment_methods (name, instructions, active, sort_order, is_demo) VALUES (?, ?, 1, 1, 1)')
    .run('Manual payment (administrator-confirmed)', 'Payment instructions are not configured yet. The administrator must confirm the accepted payment method and provide instructions before using this option. Do not send money to an unverified account.');

  const settings = [
    ['store_name', process.env.STORE_NAME || 'FLIP IT'],
    ['store_tagline', 'Good things deserve a second life.'],
    ['contact_email', ''],
    ['store_address', ''],
    ['about_copy', 'A more thoughtful way to shop pre-owned and refurbished finds. Every item is reviewed before it is listed.']
  ];
  const addSetting = db.prepare('INSERT OR IGNORE INTO store_settings (setting_key, setting_value) VALUES (?, ?)');
  settings.forEach(row => addSetting.run(...row));

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@flipit.local').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'FlipItAdmin!2026';
  const existingAdmin = db.prepare("SELECT id FROM users WHERE email = ? AND role = 'admin'").get(adminEmail);
  if (!existingAdmin) {
    db.prepare('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)')
      .run(process.env.ADMIN_NAME || 'FLIP IT Administrator', adminEmail, hashPassword(adminPassword), 'admin');
  }

  seedDemoProducts();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
}

function seedDemoProducts() {
  const count = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (count > 0) return;

  const grade = Object.fromEntries(db.prepare('SELECT id, name FROM condition_grades').all().map(r => [r.name, r.id]));
  const category = Object.fromEntries(db.prepare('SELECT id, slug FROM categories').all().map(r => [r.slug, r.id]));
  const samples = [
    ['FIT-0001','everyday-overshirt','Everyday cotton overshirt','clothing','B',129900,'A relaxed everyday layer in a soft cotton blend. Reviewed for visible wear, seams and fastenings.','Cleaned and checked; no repair noted.','https://images.unsplash.com/photo-1637228393246-c38a4b3d2011?auto=format&fit=crop&w=1000&q=82'],
    ['FIT-0002','structured-tote','Structured everyday tote','bags','A',159900,'A structured neutral tote with a roomy interior and practical carry handles.','Inspected for stitching, handles, lining and hardware.','https://images.unsplash.com/photo-1708923780957-b934c19304df?auto=format&fit=crop&w=1000&q=82'],
    ['FIT-0003','studio-chair','Studio wooden chair','furniture','B',249900,'A timeless wooden chair suited to a reading corner or compact dining setup.','Frame and joints checked; surface refreshed.','https://images.unsplash.com/photo-1505843490538-5133c6c7d0e1?auto=format&fit=crop&w=1000&q=82'],
    ['FIT-0004','compact-coffee-maker','Compact coffee maker','home-appliances','R',189900,'A compact coffee maker for a tidy countertop. Review the refurbishment notes for the work recorded.','Demo listing: appliance inspected and function-tested; replace with actual inspection record.','https://images.unsplash.com/photo-1503011510-c0e00592713b?auto=format&fit=crop&w=1000&q=82'],
    ['FIT-0005','weekend-knit','Weekend knit sweater','clothing','A',89900,'A comfortable knit in a versatile neutral tone. A simple wardrobe piece with plenty of life left.','Cleaned and checked for pilling, seams and fabric condition.','https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1000&q=82'],
    ['FIT-0006','espresso-machine','Espresso machine','home-appliances','B',329900,'A countertop espresso machine, listed as a sample refurbished appliance.','Demo listing: function test and safety inspection must be recorded against real stock.','https://images.unsplash.com/photo-1670185534697-e1fdd532c855?auto=format&fit=crop&w=1000&q=82'],
    ['FIT-0007','accent-armchair','Minimal accent armchair','furniture','C',359900,'A simple accent chair with a clean silhouette. Check the condition grade and images before ordering.','Demo listing: fabric and structure review to be confirmed against the actual item.','https://images.unsplash.com/photo-1505843490538-5133c6c7d0e1?auto=format&fit=crop&w=1000&q=82'],
    ['FIT-0008','leather-crossbody','Leather crossbody bag','bags','B',119900,'A compact crossbody bag for daily essentials.','Inspected for straps, stitching, lining and closures.','https://images.unsplash.com/photo-1708923780957-b934c19304df?auto=format&fit=crop&w=1000&q=82']
  ];
  const addProduct = db.prepare(`INSERT INTO products (sku,slug,title,category_id,description,condition_grade_id,price_cents,status,quantity,refurbishment_notes,is_demo)
    VALUES (?,?,?,?,?,?,?,'available',1,?,1)`);
  const addImage = db.prepare('INSERT INTO product_images (product_id,image_path,alt_text,sort_order) VALUES (?,?,?,0)');
  for (const [sku,slug,title,cat,gr,price,description,notes,image] of samples) {
    const result = addProduct.run(sku,slug,title,category[cat],description,grade[gr],price,notes);
    addImage.run(Number(result.lastInsertRowid),image,title);
  }
}

export function logActivity(userId, action, entityType, entityId = null, details = '', ipAddress = '') {
  db.prepare(`INSERT INTO activity_logs (user_id,action,entity_type,entity_id,details,ip_address) VALUES (?,?,?,?,?,?)`)
    .run(userId || null, action, entityType, entityId, String(details).slice(0, 1500), ipAddress);
}
