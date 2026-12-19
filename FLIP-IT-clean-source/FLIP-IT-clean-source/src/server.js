import http from 'node:http';
import { readFile, writeFile, mkdir, stat, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve, normalize, relative, isAbsolute } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { db, initializeDatabase, hashPassword, logActivity } from './db.js';
import {
  createSession, findSession, revokeSession, verifyPassword, parseCookies,
  requireCsrf, isSafeOrigin, sessionCookie, clearSessionCookie, sha256
} from './security.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC = join(ROOT, 'public');
const UPLOADS = join(ROOT, 'storage', 'uploads');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const SESSION_DAYS = Math.max(1, Number(process.env.SESSION_DAYS || 7));
const MAX_BODY = 7 * 1024 * 1024;
const loginAttempts = new Map();

initializeDatabase();
await mkdir(UPLOADS, { recursive: true });

const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8'
};

function json(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(data));
}
function ok(res, data = {}, status = 200) { json(res, status, { success: true, ...data }); }
function fail(res, status, message, code = 'REQUEST_FAILED') { json(res, status, { success: false, error: { code, message } }); }
function text(value, max = 1000) { return String(value ?? '').trim().slice(0, max); }
function money(value) { return Number.isInteger(value) && value >= 0 ? value : null; }
function userFrom(session) {
  if (!session) return null;
  return { id: session.id, name: session.name, email: session.email, phone: session.phone || '', address: session.address || '', role: session.role, csrfToken: session.csrf_token };
}
function auth(req, res, role) {
  const token = parseCookies(req.headers.cookie || '').flipit_session;
  const session = findSession(token);
  if (!session) { fail(res, 401, 'Please sign in to continue.', 'AUTH_REQUIRED'); return null; }
  if (role && session.role !== role) { fail(res, 403, 'You do not have permission to access this area.', 'FORBIDDEN'); return null; }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (!isSafeOrigin(req)) { fail(res, 403, 'Request origin could not be verified.', 'BAD_ORIGIN'); return null; }
    if (!requireCsrf(req, session)) { fail(res, 403, 'Your security token has expired. Refresh the page and try again.', 'CSRF_FAILED'); return null; }
  }
  return { session, token, user: userFrom(session) };
}
async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('The submitted file or form is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error('The request body is not valid JSON.'), { status: 400 }); }
}
function productSelect(where = '') {
  return `SELECT p.*, c.name AS category_name, c.slug AS category_slug, g.label AS condition_label, g.name AS condition_code,
    (SELECT image_path FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.sort_order,pi.id LIMIT 1) AS image_url
    FROM products p JOIN categories c ON c.id=p.category_id JOIN condition_grades g ON g.id=p.condition_grade_id ${where}`;
}
function getProduct(id) { return db.prepare(productSelect('WHERE p.id=?')).get(id); }
function publicProduct(row) {
  if (!row) return null;
  return {
    id: row.id, sku: row.sku, slug: row.slug, title: row.title, categoryId: row.category_id,
    category: row.category_name, categorySlug: row.category_slug, description: row.description,
    conditionGradeId: row.condition_grade_id, condition: row.condition_label, priceCents: row.price_cents,
    status: row.status, quantity: row.quantity, refurbishmentNotes: row.refurbishment_notes,
    image: row.image_url || '', isDemo: !!row.is_demo, createdAt: row.created_at
  };
}
function createSlug(value) {
  return text(value, 100).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0, 85) || `item-${Date.now()}`;
}
function uniqueProductSlug(value, excludeProductId = null) {
  const base = createSlug(value);
  let candidate = base;
  let suffix = 2;
  while (true) {
    const existing = db.prepare('SELECT id FROM products WHERE slug=?').get(candidate);
    if (!existing || existing.id === excludeProductId) return candidate;
    candidate = `${base.slice(0, Math.max(1, 80 - String(suffix).length))}-${suffix}`;
    suffix += 1;
  }
}
function makeOrderNumber() {
  const date = new Date();
  const ymd = `${date.getFullYear()}${String(date.getMonth()+1).padStart(2,'0')}${String(date.getDate()).padStart(2,'0')}`;
  return `FI-${ymd}-${randomBytes(3).toString('hex').toUpperCase()}`;
}
async function saveImage(dataUrl, label = 'image') {
  if (typeof dataUrl !== 'string' || dataUrl.length > 6_500_000) throw new Error(`${label} must be a valid image under 5 MB.`);
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error(`${label} must be a JPEG, PNG or WebP image.`);
  const mime = match[1] === 'jpg' ? 'jpeg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 5 * 1024 * 1024) throw new Error(`${label} must be no larger than 5 MB.`);
  const valid = (mime === 'jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
    (mime === 'png' && buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ||
    (mime === 'webp' && buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP');
  if (!valid) throw new Error(`${label} file contents do not match the selected image type.`);
  const ext = mime === 'jpeg' ? '.jpg' : `.${mime}`;
  const filename = `${randomBytes(16).toString('hex')}${ext}`;
  await writeFile(join(UPLOADS, filename), buffer, { flag: 'wx' });
  return `/uploads/${filename}`;
}
function latestPayment(orderId) {
  return db.prepare(`SELECT p.*, pm.name AS payment_method FROM payments p JOIN payment_methods pm ON pm.id=p.payment_method_id
    WHERE p.order_id=? ORDER BY p.id DESC LIMIT 1`).get(orderId) || null;
}
function orderRow(row, includeCustomer = false) {
  const payment = latestPayment(row.id);
  const items = db.prepare(`SELECT oi.*, p.slug, (SELECT image_path FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.sort_order,pi.id LIMIT 1) AS image
    FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=?`).all(row.id);
  const returns = db.prepare('SELECT id,status,reason,created_at,updated_at FROM return_requests WHERE order_id=? ORDER BY created_at DESC').all(row.id);
  const result = {
    id: row.id, orderNo: row.order_no, status: row.status, returns, subtotalCents: row.subtotal_cents,
    deliveryFeeCents: row.delivery_fee_cents, totalCents: row.total_cents,
    fulfillment: row.fulfillment_name, fulfillmentCode: row.fulfillment_code,
    recipientName: row.recipient_name, phone: row.phone, address: row.delivery_address,
    customerNote: row.customer_note, adminNote: row.admin_note,
    placedAt: row.placed_at, updatedAt: row.updated_at,
    payment: payment ? { id:payment.id, method:payment.payment_method, amountCents:payment.amount_cents, reference:payment.reference, proofPath:payment.proof_path, notes:payment.notes, status:payment.status, createdAt:payment.created_at } : null,
    delivery: row.courier !== undefined ? { courier:row.courier, trackingNumber:row.tracking_number, status:row.delivery_status, scheduledAt:row.scheduled_at, pickupInstructions:row.pickup_instructions, adminNotes:row.delivery_notes } : null,
    items: items.map(i => ({ productId:i.product_id, sku:i.sku_snapshot, title:i.title_snapshot, priceCents:i.price_cents, slug:i.slug, image:i.image }))
  };
  if (includeCustomer) result.customer = { id:row.user_id, name:row.customer_name, email:row.customer_email, phone:row.customer_phone };
  return result;
}
const orderJoin = `SELECT o.*, fm.name AS fulfillment_name, fm.code AS fulfillment_code, d.courier,d.tracking_number,d.status AS delivery_status,d.scheduled_at,d.pickup_instructions,d.admin_notes AS delivery_notes
  FROM orders o JOIN fulfillment_methods fm ON fm.id=o.fulfillment_method_id LEFT JOIN deliveries d ON d.order_id=o.id`;

async function serveApi(req, res, url) {
  const path = url.pathname;
  const method = req.method;
  const ip = req.socket.remoteAddress || '';

  if (method === 'GET' && path === '/api/health') return ok(res, { status:'healthy', database:'connected' });

  if (method === 'GET' && path === '/api/bootstrap') {
    const settings = Object.fromEntries(db.prepare('SELECT setting_key,setting_value FROM store_settings').all().map(s => [s.setting_key,s.setting_value]));
    const categories = db.prepare('SELECT id,name,slug,description FROM categories WHERE active=1 ORDER BY name').all();
    const grades = db.prepare('SELECT id,name,label,description FROM condition_grades WHERE active=1 ORDER BY sort_order,id').all();
    const fulfillmentMethods = db.prepare('SELECT id,code,name,description,fee_cents,requires_address FROM fulfillment_methods WHERE active=1 ORDER BY id').all();
    const paymentMethods = db.prepare('SELECT id,name,instructions FROM payment_methods WHERE active=1 ORDER BY sort_order,id').all();
    return ok(res, { settings, categories, grades, fulfillmentMethods, paymentMethods });
  }

  if (method === 'GET' && path === '/api/auth/me') {
    const token = parseCookies(req.headers.cookie || '').flipit_session;
    const session = findSession(token);
    return ok(res, { user:userFrom(session) });
  }

  if (method === 'POST' && path === '/api/auth/register') {
    if (!isSafeOrigin(req)) return fail(res,403,'Request origin could not be verified.','BAD_ORIGIN');
    const body = await readJson(req);
    const name = text(body.name,100), email = text(body.email,190).toLowerCase(), password = String(body.password || '');
    if (name.length < 2) return fail(res,422,'Please enter your full name.','VALIDATION');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res,422,'Enter a valid email address.','VALIDATION');
    if (password.length < 10 || password.length > 128) return fail(res,422,'Your password must be at least 10 characters long.','VALIDATION');
    try {
      const result = db.prepare('INSERT INTO users (name,email,password_hash,phone,address,role) VALUES (?,?,?,?,?,?)')
        .run(name,email,hashPassword(password),text(body.phone,40),text(body.address,500),'customer');
      const userId = Number(result.lastInsertRowid);
      const session = createSession(userId,SESSION_DAYS);
      logActivity(userId,'customer.registered','user',userId,'Customer account created',ip);
      const user=db.prepare('SELECT * FROM users WHERE id=?').get(userId);
      return json(res,201,{ success:true,user:userFrom({ ...user,csrf_token:session.csrfToken }),csrfToken:session.csrfToken },{ 'Set-Cookie':sessionCookie(session.token,SESSION_DAYS*86400) });
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) return fail(res,409,'An account with this email already exists.','EMAIL_EXISTS');
      throw error;
    }
  }

  if (method === 'POST' && path === '/api/auth/login') {
    if (!isSafeOrigin(req)) return fail(res,403,'Request origin could not be verified.','BAD_ORIGIN');
    const body = await readJson(req);
    const key = `${ip}:${text(body.email,190).toLowerCase()}`;
    const attempts = loginAttempts.get(key) || { count:0, last:Date.now() };
    if (Date.now() - attempts.last > 15 * 60 * 1000) attempts.count = 0;
    if (attempts.count >= 8) return fail(res,429,'Too many sign-in attempts. Please wait 15 minutes and try again.','RATE_LIMITED');
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(text(body.email,190).toLowerCase());
    if (!user || !verifyPassword(String(body.password || ''),user.password_hash)) {
      attempts.count++; attempts.last=Date.now(); loginAttempts.set(key,attempts);
      return fail(res,401,'Email or password is incorrect.','INVALID_CREDENTIALS');
    }
    loginAttempts.delete(key);
    const session = createSession(user.id,SESSION_DAYS);
    logActivity(user.id,'auth.login','user',user.id,'Signed in',ip);
    return json(res,200,{ success:true,user:userFrom({ ...user,csrf_token:session.csrfToken }),csrfToken:session.csrfToken },{ 'Set-Cookie':sessionCookie(session.token,SESSION_DAYS*86400) });
  }


  if (method === 'POST' && path === '/api/auth/logout') {
    // Logout is intentionally idempotent and does not depend on a CSRF token:
    // it only destroys the caller's own HttpOnly session cookie. The same-origin
    // check still prevents cross-origin requests from using this endpoint.
    if (!isSafeOrigin(req)) return fail(res,403,'Request origin could not be verified.','BAD_ORIGIN');
    const token = parseCookies(req.headers.cookie || '').flipit_session;
    const session = findSession(token);
    if (session) {
      revokeSession(token);
      logActivity(session.id,'auth.logout','user',session.id,'Signed out',ip);
    }
    // Clear the cookie even if the session already expired or was revoked, so
    // users can always recover from a stale browser session.
    return json(res,200,{success:true},{'Set-Cookie':clearSessionCookie()});
  }

  if (path === '/api/auth/profile' && method === 'PATCH') {
    const a = auth(req,res,'customer'); if (!a) return;
    const body = await readJson(req);
    const name=text(body.name,100), phone=text(body.phone,40), address=text(body.address,500);
    if (name.length<2) return fail(res,422,'Please enter your name.','VALIDATION');
    db.prepare('UPDATE users SET name=?,phone=?,address=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(name,phone,address,a.user.id);
    logActivity(a.user.id,'customer.profile_updated','user',a.user.id,'Updated account details',ip);
    const user=db.prepare('SELECT * FROM users WHERE id=?').get(a.user.id);
    const session=db.prepare('SELECT csrf_token FROM sessions WHERE token_hash=?').get(sha256(a.token));
    return ok(res,{user:userFrom({...user,csrf_token:session.csrf_token})});
  }

  if (method === 'GET' && path === '/api/categories') {
    return ok(res,{categories:db.prepare('SELECT id,name,slug,description FROM categories WHERE active=1 ORDER BY name').all()});
  }

  if (method === 'GET' && path === '/api/products') {
    const q=text(url.searchParams.get('q'),100), category=text(url.searchParams.get('category'),80), grade=text(url.searchParams.get('grade'),40);
    const sort=url.searchParams.get('sort') || 'featured';
    let where='WHERE p.status=\'available\' AND p.quantity=1 AND c.active=1 AND g.active=1';
    const args=[];
    if(q){where+=' AND (p.title LIKE ? ESCAPE \'\\\' OR p.description LIKE ? ESCAPE \'\\\' OR p.sku LIKE ? ESCAPE \'\\\')';const needle=`%${q.replace(/[\\%_]/g,'\\$&')}%`;args.push(needle,needle,needle);}
    if(category){where+=' AND c.slug=?';args.push(category);}
    if(grade){where+=' AND g.name=?';args.push(grade);}
    let order='p.created_at DESC,p.id DESC';
    if(sort==='price_low') order='p.price_cents ASC,p.id DESC';
    if(sort==='price_high') order='p.price_cents DESC,p.id DESC';
    if(sort==='newest') order='p.created_at DESC,p.id DESC';
    if(sort==='name') order='p.title COLLATE NOCASE ASC';
    const rows=db.prepare(`${productSelect(where)} ORDER BY ${order}`).all(...args);
    return ok(res,{products:rows.map(publicProduct),total:rows.length});
  }

  const productMatch=path.match(/^\/api\/products\/([a-z0-9-]+)$/);
  if(method==='GET' && productMatch){
    const row=db.prepare(`${productSelect('WHERE p.slug=? AND p.status=\'available\'')}`).get(productMatch[1]);
    if(!row)return fail(res,404,'This item is no longer available.','NOT_FOUND');
    const images=db.prepare('SELECT image_path,alt_text FROM product_images WHERE product_id=? ORDER BY sort_order,id').all(row.id);
    return ok(res,{product:{...publicProduct(row),images}});
  }

  if (method === 'POST' && path === '/api/orders') {
    const a=auth(req,res,'customer'); if(!a)return;
    const body=await readJson(req);
    const requested=Array.isArray(body.items)?body.items:[];
    if(!requested.length || requested.length>12) return fail(res,422,'Your cart must contain between 1 and 12 items.','VALIDATION');
    const methodRow=db.prepare('SELECT * FROM fulfillment_methods WHERE id=? AND active=1').get(Number(body.fulfillmentMethodId));
    if(!methodRow)return fail(res,422,'Choose an available fulfillment method.','VALIDATION');
    const ids=[...new Set(requested.map(item=>Number(item.productId)).filter(Number.isInteger))];
    if(ids.length!==requested.length)return fail(res,422,'Your cart contains an invalid item.','VALIDATION');
    const items=[];
    for(const id of ids){
      const row=db.prepare(`${productSelect('WHERE p.id=? AND p.status=\'available\' AND p.quantity=1')}`).get(id);
      if(!row)return fail(res,409,'One or more items in your cart are no longer available. Please refresh your cart.','ITEM_UNAVAILABLE');
      items.push(row);
    }
    const hasFurniture=items.some(item=>item.category_slug==='furniture');
    if(hasFurniture && methodRow.code!=='furniture_delivery')return fail(res,422,'Furniture items require the furniture delivery option.','FULFILLMENT_MISMATCH');
    if(!hasFurniture && methodRow.code==='furniture_delivery')return fail(res,422,'Furniture delivery is only available for orders containing furniture.','FULFILLMENT_MISMATCH');
    const recipient=text(body.recipientName || a.user.name,100), phone=text(body.phone || a.user.phone,40), address=text(body.deliveryAddress || a.user.address,500);
    if(recipient.length<2 || phone.length<7)return fail(res,422,'Please provide a recipient name and a valid contact number.','VALIDATION');
    if(methodRow.requires_address && address.length<8)return fail(res,422,'Please provide a complete delivery address.','VALIDATION');
    const subtotal=items.reduce((sum,p)=>sum+p.price_cents,0);
    const fee=methodRow.fee_cents===null?null:Number(methodRow.fee_cents);
    const status=fee===null?'awaiting_quote':'pending_payment';
    const total=fee===null?null:subtotal+fee;
    const orderNo=makeOrderNumber();
    try{
      db.exec('BEGIN IMMEDIATE');
      const created=db.prepare(`INSERT INTO orders (order_no,user_id,status,fulfillment_method_id,subtotal_cents,delivery_fee_cents,total_cents,recipient_name,phone,delivery_address,customer_note)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(orderNo,a.user.id,status,methodRow.id,subtotal,fee,total,recipient,phone,methodRow.requires_address?address:null,text(body.customerNote,1000));
      const orderId=Number(created.lastInsertRowid);
      const addItem=db.prepare('INSERT INTO order_items (order_id,product_id,sku_snapshot,title_snapshot,price_cents) VALUES (?,?,?,?,?)');
      const reserve=db.prepare("UPDATE products SET status='reserved',quantity=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='available' AND quantity=1");
      for(const item of items){
        addItem.run(orderId,item.id,item.sku,item.title,item.price_cents);
        const result=reserve.run(item.id);
        if(result.changes!==1) throw new Error('A product was just reserved by another customer. Refresh your cart and try again.');
      }
      db.prepare('INSERT INTO deliveries (order_id,status) VALUES (?,?)').run(orderId,methodRow.code==='store_pickup'?'pickup_pending':'awaiting_arrangement');
      db.exec('COMMIT');
      logActivity(a.user.id,'order.placed','order',orderId,`Placed ${orderNo}`,ip);
      const row=db.prepare(`${orderJoin} WHERE o.id=?`).get(orderId);
      return ok(res,{order:orderRow(row),message:fee===null?'Your order is reserved. The administrator will confirm the delivery fee before payment.':'Your order has been placed.'},201);
    }catch(error){db.exec('ROLLBACK');if(error.message.includes('reserved by another'))return fail(res,409,error.message,'ITEM_UNAVAILABLE');throw error;}
  }

  if(method==='GET' && path==='/api/orders'){
    const a=auth(req,res,'customer');if(!a)return;
    const rows=db.prepare(`${orderJoin} WHERE o.user_id=? ORDER BY o.placed_at DESC`).all(a.user.id);
    return ok(res,{orders:rows.map(row=>orderRow(row))});
  }

  const orderPath=path.match(/^\/api\/orders\/(\d+)$/);
  if(method==='GET' && orderPath){
    const a=auth(req,res,'customer');if(!a)return;
    const row=db.prepare(`${orderJoin} WHERE o.id=? AND o.user_id=?`).get(Number(orderPath[1]),a.user.id);
    if(!row)return fail(res,404,'Order not found.','NOT_FOUND');
    return ok(res,{order:orderRow(row)});
  }

  const paymentPath=path.match(/^\/api\/orders\/(\d+)\/payment$/);
  if(method==='POST' && paymentPath){
    const a=auth(req,res,'customer');if(!a)return;
    const body=await readJson(req), orderId=Number(paymentPath[1]);
    const order=db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(orderId,a.user.id);
    if(!order)return fail(res,404,'Order not found.','NOT_FOUND');
    if(order.total_cents===null)return fail(res,409,'The administrator must confirm the delivery fee before payment can be submitted.','QUOTE_REQUIRED');
    if(order.status!=='pending_payment')return fail(res,409,'Payment details are already under review or this order is not awaiting payment.','INVALID_ORDER_STATUS');
    const methodRow=db.prepare('SELECT * FROM payment_methods WHERE id=? AND active=1').get(Number(body.paymentMethodId));
    if(!methodRow)return fail(res,422,'Choose an available payment option.','VALIDATION');
    const reference=text(body.reference,120);
    if(reference.length<4)return fail(res,422,'Enter a payment reference or submission note.','VALIDATION');
    const proofPath=null;
    db.prepare(`INSERT INTO payments (order_id,payment_method_id,amount_cents,reference,proof_path,notes,status) VALUES (?,?,?,?,?,?,'under_review')`)
      .run(orderId,methodRow.id,order.total_cents,reference,proofPath,text(body.notes,700));
    db.prepare("UPDATE orders SET status='payment_review',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(orderId);
    logActivity(a.user.id,'payment.submitted','order',orderId,`Payment details submitted using ${methodRow.name}`,ip);
    return ok(res,{message:'Payment details submitted for administrator verification. No payment has been processed by this website.'});
  }

  const returnPath=path.match(/^\/api\/orders\/(\d+)\/returns$/);
  if(method==='POST' && returnPath){
    const a=auth(req,res,'customer');if(!a)return;
    const body=await readJson(req), orderId=Number(returnPath[1]);
    const order=db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(orderId,a.user.id);
    if(!order)return fail(res,404,'Order not found.','NOT_FOUND');
    if(!['delivered','completed'].includes(order.status))return fail(res,409,'Return requests can only be submitted for delivered or completed orders.','INVALID_ORDER_STATUS');
    const requestedIds=[...new Set((Array.isArray(body.productIds)?body.productIds:[]).map(Number).filter(Number.isInteger))];
    const orderItems=db.prepare('SELECT product_id FROM order_items WHERE order_id=?').all(orderId).map(item=>item.product_id);
    if(!requestedIds.length || requestedIds.some(id=>!orderItems.includes(id)))return fail(res,422,'Choose at least one item from this order to return.','VALIDATION');
    const reason=text(body.reason,120), details=text(body.details,1200);
    if(reason.length<3)return fail(res,422,'Please select a return reason.','VALIDATION');
    const already=db.prepare(`SELECT r.id FROM return_requests r JOIN return_request_items ri ON ri.return_request_id=r.id
      WHERE ri.product_id IN (${requestedIds.map(()=>'?').join(',')}) AND r.status NOT IN ('rejected') LIMIT 1`).get(...requestedIds);
    if(already)return fail(res,409,'One or more selected items already have a return request on this order.','RETURN_EXISTS');
    const created=db.prepare('INSERT INTO return_requests (order_id,user_id,reason,details,previous_order_status) VALUES (?,?,?,?,?)')
      .run(orderId,a.user.id,reason,details,order.status);
    const returnId=Number(created.lastInsertRowid), addItem=db.prepare('INSERT INTO return_request_items (return_request_id,product_id) VALUES (?,?)');
    requestedIds.forEach(productId=>addItem.run(returnId,productId));
    db.prepare("UPDATE orders SET status='return_requested',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(orderId);
    logActivity(a.user.id,'return.requested','return',returnId,`Return requested for ${order.order_no} (${requestedIds.length} item(s))`,ip);
    return ok(res,{message:'Your return request has been submitted for review.'},201);
  }

  // Administrator API
  if(path.startsWith('/api/admin/')){
    const a=auth(req,res,'admin');if(!a)return;
    if(method==='GET' && path==='/api/admin/metrics'){
      const metrics={
        products:db.prepare("SELECT COUNT(*) AS value FROM products WHERE status NOT IN ('archived')").get().value,
        available:db.prepare("SELECT COUNT(*) AS value FROM products WHERE status='available'").get().value,
        reserved:db.prepare("SELECT COUNT(*) AS value FROM products WHERE status='reserved'").get().value,
        sold:db.prepare("SELECT COUNT(*) AS value FROM products WHERE status='sold'").get().value,
        customers:db.prepare("SELECT COUNT(*) AS value FROM users WHERE role='customer'").get().value,
        orders:db.prepare('SELECT COUNT(*) AS value FROM orders').get().value,
        needsPaymentReview:db.prepare("SELECT COUNT(*) AS value FROM orders WHERE status='payment_review'").get().value,
        openReturns:db.prepare("SELECT COUNT(*) AS value FROM return_requests WHERE status IN ('pending','approved','inspection')").get().value,
        revenueCents:db.prepare("SELECT COALESCE(SUM(total_cents),0) AS value FROM orders WHERE status IN ('confirmed','processing','ready_for_pickup','out_for_delivery','delivered','completed','returned','refunded')").get().value
      };
      const recent=db.prepare(`${orderJoin} JOIN users u ON u.id=o.user_id WHERE 1=1 ORDER BY o.placed_at DESC LIMIT 7`).all();
      const categories=db.prepare(`SELECT c.name,COUNT(p.id) AS count FROM categories c LEFT JOIN products p ON p.category_id=c.id AND p.status!='archived' GROUP BY c.id ORDER BY c.name`).all();
      return ok(res,{metrics,recentOrders:recent.map(r=>orderRow(r,true)),categoryCounts:categories});
    }
    if(method==='GET' && path==='/api/admin/products'){
      const rows=db.prepare(`${productSelect('WHERE 1=1')} ORDER BY p.updated_at DESC,p.id DESC`).all();
      return ok(res,{products:rows.map(publicProduct)});
    }
    if(method==='POST' && path==='/api/admin/products'){
      const body=await readJson(req);
      const title=text(body.title,140),description=text(body.description,3000),price=Math.round(Number(body.price)*100);
      const categoryId=Number(body.categoryId),gradeId=Number(body.conditionGradeId),status=body.status||'available';
      if(title.length<3 || !Number.isSafeInteger(price) || price<0 || !['draft','available','unavailable'].includes(status) || !db.prepare('SELECT id FROM categories WHERE id=? AND active=1').get(categoryId) || !db.prepare('SELECT id FROM condition_grades WHERE id=? AND active=1').get(gradeId))return fail(res,422,'Enter a valid product name, price, category, condition grade and availability.','VALIDATION');
      const sku=text(body.sku,40).toUpperCase() || `FIT-${Date.now().toString().slice(-8)}-${randomBytes(2).toString('hex').toUpperCase()}`;
      const slug=uniqueProductSlug(body.slug || title);
      const notes=text(body.refurbishmentNotes,1500);
      let imagePath='';if(body.imageDataUrl)imagePath=await saveImage(body.imageDataUrl,'Product photo');
      try{
        const result=db.prepare(`INSERT INTO products (sku,slug,title,category_id,description,condition_grade_id,price_cents,status,quantity,refurbishment_notes,is_demo)
          VALUES (?,?,?,?,?,?,?,?,?,?,0)`).run(sku,slug,title,categoryId,description,gradeId,price,status,status==='available'?1:0,notes);
        const id=Number(result.lastInsertRowid);
        if(imagePath)db.prepare('INSERT INTO product_images (product_id,image_path,alt_text) VALUES (?,?,?)').run(id,imagePath,title);
        logActivity(a.user.id,'product.created','product',id,`Created ${sku}`,ip);
        return ok(res,{product:publicProduct(getProduct(id))},201);
      }catch(error){if(String(error.message).includes('UNIQUE'))return fail(res,409,'The SKU or product URL is already in use.','DUPLICATE_PRODUCT');throw error;}
    }
    const productAdminPath=path.match(/^\/api\/admin\/products\/(\d+)$/);
    if(method==='PATCH' && productAdminPath){
      const body=await readJson(req),id=Number(productAdminPath[1]),old=getProduct(id);
      if(!old)return fail(res,404,'Product not found.','NOT_FOUND');
      const title=text(body.title ?? old.title,140),description=text(body.description ?? old.description,3000),price=Math.round(Number(body.price ?? (old.price_cents/100))*100);
      const sku=text(body.sku ?? old.sku,40).toUpperCase() || old.sku;
      const categoryId=Number(body.categoryId ?? old.category_id),gradeId=Number(body.conditionGradeId ?? old.condition_grade_id);
      const status=body.status || old.status;
      if(!['draft','available','reserved','sold','archived','unavailable'].includes(status))return fail(res,422,'Invalid product status.','VALIDATION');
      if(status==='available' && old.status==='reserved')return fail(res,409,'This item is reserved by an open order. Cancel or resolve that order before making it available.','ITEM_RESERVED');
      if(status==='available' && old.status==='sold' && old.quantity===0 && body.restockConfirmed!==true)return fail(res,409,'Confirm that the returned item has been re-inspected before making it available.','RESTOCK_CONFIRMATION_REQUIRED');
      if(title.length<3 || !Number.isSafeInteger(price)||price<0||!db.prepare('SELECT id FROM categories WHERE id=?').get(categoryId)||!db.prepare('SELECT id FROM condition_grades WHERE id=?').get(gradeId))return fail(res,422,'Enter valid product details.','VALIDATION');
      let quantity=old.quantity;
      if(status==='available')quantity=1;
      if(['sold','reserved','archived','unavailable','draft'].includes(status))quantity=0;
      const slug=title===old.title?old.slug:uniqueProductSlug(title,id);
      // Save a replacement image first, then atomically replace the product's image
      // records. Previously, the new image was merely appended with the same sort
      // order, so the older image (lower ID) remained the primary image forever.
      const replacementImagePath=body.imageDataUrl?await saveImage(body.imageDataUrl,'Product photo'):'';
      const previousImages=replacementImagePath?db.prepare('SELECT image_path FROM product_images WHERE product_id=?').all(id):[];
      try{
        db.exec('BEGIN IMMEDIATE');
        db.prepare(`UPDATE products SET sku=?,title=?,slug=?,category_id=?,description=?,condition_grade_id=?,price_cents=?,status=?,quantity=?,refurbishment_notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
          .run(sku,title,slug,categoryId,description,gradeId,price,status,quantity,text(body.refurbishmentNotes ?? old.refurbishment_notes,1500),id);
        if(replacementImagePath){
          db.prepare('DELETE FROM product_images WHERE product_id=?').run(id);
          db.prepare('INSERT INTO product_images (product_id,image_path,alt_text,sort_order) VALUES (?,?,?,0)').run(id,replacementImagePath,title);
        }
        db.exec('COMMIT');
      }catch(error){
        try{db.exec('ROLLBACK');}catch{}
        if(replacementImagePath){
          const filename=replacementImagePath.slice('/uploads/'.length);
          if(/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(filename))await unlink(join(UPLOADS,filename)).catch(()=>{});
        }
        if(String(error.message).includes('UNIQUE'))return fail(res,409,'That SKU is already assigned to another product. Choose a different SKU.','DUPLICATE_PRODUCT');
        throw error;
      }
      if(replacementImagePath){
        for(const previous of previousImages){
          if(typeof previous.image_path!=='string'||!previous.image_path.startsWith('/uploads/'))continue;
          const filename=previous.image_path.slice('/uploads/'.length);
          if(/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(filename))await unlink(join(UPLOADS,filename)).catch(()=>{});
        }
      }
      logActivity(a.user.id,'product.updated','product',id,`Updated ${sku}`,ip);
      return ok(res,{product:publicProduct(getProduct(id))});
    }
    if(method==='POST' && productAdminPath && path.endsWith('/archive')){
      const id=Number(productAdminPath[1]);
      const old=getProduct(id);if(!old)return fail(res,404,'Product not found.','NOT_FOUND');
      if(['reserved','sold'].includes(old.status))return fail(res,409,'Reserved or sold products cannot be archived from this screen.','INVALID_PRODUCT_STATUS');
      db.prepare("UPDATE products SET status='archived',quantity=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(id);
      logActivity(a.user.id,'product.archived','product',id,`Archived ${old.sku}`,ip);
      return ok(res,{message:'Product archived.'});
    }
    if(method==='GET' && path==='/api/admin/orders'){
      const rows=db.prepare(`${orderJoin} JOIN users u ON u.id=o.user_id ORDER BY o.placed_at DESC`).all();
      return ok(res,{orders:rows.map(r=>orderRow(r,true))});
    }
    const adminOrderPath=path.match(/^\/api\/admin\/orders\/(\d+)$/);
    if(method==='PATCH' && adminOrderPath){
      const body=await readJson(req),id=Number(adminOrderPath[1]);
      const order=db.prepare('SELECT * FROM orders WHERE id=?').get(id);if(!order)return fail(res,404,'Order not found.','NOT_FOUND');
      const allowed=['awaiting_quote','pending_payment','payment_review','confirmed','processing','ready_for_pickup','out_for_delivery','delivered','completed','cancelled','return_requested','returned','refunded'];
      const status=body.status || order.status;if(!allowed.includes(status))return fail(res,422,'Invalid order status.','VALIDATION');
      const verified=db.prepare("SELECT id FROM payments WHERE order_id=? AND status='verified' ORDER BY id DESC LIMIT 1").get(id);
      if(['confirmed','processing','ready_for_pickup','out_for_delivery','delivered','completed'].includes(status)&&!verified)return fail(res,409,'Payment must be verified before the order can proceed to fulfillment.','PAYMENT_NOT_VERIFIED');
      let fee=order.delivery_fee_cents,total=order.total_cents;
      if(body.deliveryFee!==undefined){fee=Math.round(Number(body.deliveryFee)*100);if(!Number.isSafeInteger(fee)||fee<0)return fail(res,422,'Enter a valid delivery fee.','VALIDATION');total=order.subtotal_cents+fee;}
      if(status==='pending_payment' && total===null)return fail(res,409,'Set the delivery fee before moving this order to payment.','QUOTE_REQUIRED');
      db.exec('BEGIN IMMEDIATE');
      db.prepare('UPDATE orders SET status=?,delivery_fee_cents=?,total_cents=?,admin_note=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
        .run(status,fee,total,text(body.adminNote ?? order.admin_note,1500),id);
      if(status==='confirmed'){
        db.prepare("UPDATE products SET status='sold',quantity=0,updated_at=CURRENT_TIMESTAMP WHERE id IN (SELECT product_id FROM order_items WHERE order_id=?) AND status='reserved'").run(id);
      }
      if(status==='cancelled'){
        db.prepare("UPDATE products SET status='available',quantity=1,updated_at=CURRENT_TIMESTAMP WHERE id IN (SELECT product_id FROM order_items WHERE order_id=?) AND status='reserved'").run(id);
      }
      db.prepare(`UPDATE deliveries SET courier=?,tracking_number=?,scheduled_at=?,pickup_instructions=?,admin_notes=?,updated_at=CURRENT_TIMESTAMP WHERE order_id=?`)
        .run(text(body.courier ?? '',120),text(body.trackingNumber ?? '',120),body.scheduledAt ? text(body.scheduledAt,40) : null,text(body.pickupInstructions ?? '',700),text(body.deliveryNotes ?? '',1000),id);
      db.exec('COMMIT');
      logActivity(a.user.id,'order.updated','order',id,`Status changed to ${status}`,ip);
      const row=db.prepare(`${orderJoin} WHERE o.id=?`).get(id);
      return ok(res,{order:orderRow(row)});
    }
    const verifyPayPath=path.match(/^\/api\/admin\/orders\/(\d+)\/payment$/);
    if(method==='POST' && verifyPayPath){
      const body=await readJson(req),id=Number(verifyPayPath[1]);
      const pay=db.prepare("SELECT * FROM payments WHERE order_id=? AND status='under_review' ORDER BY id DESC LIMIT 1").get(id);
      if(!pay)return fail(res,404,'There is no payment awaiting verification for this order.','PAYMENT_NOT_FOUND');
      const status=body.status;
      if(!['verified','rejected'].includes(status))return fail(res,422,'Choose verified or rejected.','VALIDATION');
      db.exec('BEGIN IMMEDIATE');
      db.prepare('UPDATE payments SET status=?,verified_by=?,verified_at=CURRENT_TIMESTAMP WHERE id=?').run(status,a.user.id,pay.id);
      db.prepare('UPDATE orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status==='verified'?'confirmed':'pending_payment',id);
      if(status==='verified')db.prepare("UPDATE products SET status='sold',quantity=0,updated_at=CURRENT_TIMESTAMP WHERE id IN (SELECT product_id FROM order_items WHERE order_id=?) AND status='reserved'").run(id);
      db.exec('COMMIT');
      logActivity(a.user.id,`payment.${status}`,'order',id,`Payment ${status}`,ip);
      return ok(res,{message:status==='verified'?'Payment marked as verified. Order confirmed for fulfillment.':'Payment submission rejected. Customer may submit corrected details.'});
    }
    if(method==='GET' && path==='/api/admin/returns'){
      const rows=db.prepare(`SELECT r.*,o.order_no,o.status AS order_status,u.name AS customer_name,u.email AS customer_email
        FROM return_requests r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC`).all();
      const returns=rows.map(row=>({...row,items:db.prepare(`SELECT ri.product_id,ri.disposition,oi.title_snapshot,oi.sku_snapshot,oi.price_cents
        FROM return_request_items ri JOIN order_items oi ON oi.order_id=? AND oi.product_id=ri.product_id
        WHERE ri.return_request_id=? ORDER BY ri.id`).all(row.order_id,row.id)}));
      return ok(res,{returns});
    }
    const adminReturnPath=path.match(/^\/api\/admin\/returns\/(\d+)$/);
    if(method==='PATCH' && adminReturnPath){
      const body=await readJson(req),id=Number(adminReturnPath[1]);
      const request=db.prepare('SELECT * FROM return_requests WHERE id=?').get(id);if(!request)return fail(res,404,'Return request not found.','NOT_FOUND');
      const status=body.status;
      if(!['approved','rejected','inspection','sellable','not_sellable','refund_recorded'].includes(status))return fail(res,422,'Invalid return status.','VALIDATION');
      if(['sellable','not_sellable'].includes(status) && request.status!=='inspection')return fail(res,409,'Mark the return as received and under inspection before recording its re-inspection outcome.','INSPECTION_REQUIRED');
      if(status==='sellable' && !db.prepare('SELECT id FROM condition_grades WHERE id=? AND active=1').get(Number(body.conditionGradeId)))return fail(res,422,'Choose the condition grade assigned after re-inspection.','VALIDATION');
      const returnItems=db.prepare('SELECT product_id FROM return_request_items WHERE return_request_id=?').all(id);
      if(['sellable','not_sellable'].includes(status) && returnItems.some(item=>db.prepare("SELECT id FROM products WHERE id=? AND status='sold'").get(item.product_id)===undefined))return fail(res,409,'One or more returned items are no longer marked sold. Review the inventory record before continuing.','INVENTORY_CONFLICT');
      if(!returnItems.length)return fail(res,409,'This return has no selected items to process.','EMPTY_RETURN');
      db.exec('BEGIN IMMEDIATE');
      db.prepare('UPDATE return_requests SET status=?,admin_note=?,regraded_condition_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
        .run(status,text(body.adminNote ?? request.admin_note,1500),status==='sellable'?Number(body.conditionGradeId):null,id);
      if(status==='sellable'){
        const update=db.prepare("UPDATE products SET status='available',quantity=1,condition_grade_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='sold'");
        const disposition=db.prepare("UPDATE return_request_items SET disposition='sellable' WHERE return_request_id=? AND product_id=?");
        for(const item of returnItems){update.run(Number(body.conditionGradeId),item.product_id);disposition.run(id,item.product_id);}
      }
      if(status==='not_sellable'){
        const update=db.prepare("UPDATE products SET status='unavailable',quantity=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='sold'");
        const disposition=db.prepare("UPDATE return_request_items SET disposition='not_sellable' WHERE return_request_id=? AND product_id=?");
        for(const item of returnItems){update.run(item.product_id);disposition.run(id,item.product_id);}
      }
      if(['sellable','not_sellable','rejected'].includes(status)){
        const remaining=db.prepare(`SELECT COUNT(*) AS count FROM order_items oi JOIN products p ON p.id=oi.product_id
          WHERE oi.order_id=? AND p.status='sold'`).get(request.order_id).count;
        const nextStatus=remaining===0?'returned':(request.previous_order_status||'completed');
        db.prepare('UPDATE orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(nextStatus,request.order_id);
      }
      if(status==='refund_recorded'){
        const amount=Math.round(Number(body.refundAmount)*100);
        if(!Number.isSafeInteger(amount)||amount<0){db.exec('ROLLBACK');return fail(res,422,'Enter a valid refund amount.','VALIDATION');}
        db.prepare(`INSERT INTO refunds (return_request_id,amount_cents,method,reference,status,processed_by) VALUES (?,?,?,?,?,?)
          ON CONFLICT(return_request_id) DO UPDATE SET amount_cents=excluded.amount_cents,method=excluded.method,reference=excluded.reference,status=excluded.status,processed_by=excluded.processed_by`)
          .run(id,amount,text(body.refundMethod,100),text(body.refundReference,120),'recorded',a.user.id);
        const orderTotal=db.prepare('SELECT total_cents FROM orders WHERE id=?').get(request.order_id)?.total_cents;
        const nextStatus=orderTotal!==null && amount>=orderTotal?'refunded':(request.previous_order_status||'completed');
        db.prepare('UPDATE orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(nextStatus,request.order_id);
      }
      db.exec('COMMIT');
      logActivity(a.user.id,`return.${status}`,'return',id,`Return ${status}`,ip);
      return ok(res,{message:'Return record updated. Any refund recorded here is an administrative record; no money is moved by the website.'});
    }
    if(method==='GET' && path==='/api/admin/customers'){
      const customers=db.prepare(`SELECT u.id,u.name,u.email,u.phone,u.address,u.created_at,COUNT(o.id) AS order_count,COALESCE(SUM(CASE WHEN o.status IN ('confirmed','processing','ready_for_pickup','out_for_delivery','delivered','completed','returned','refunded') THEN o.total_cents ELSE 0 END),0) AS value_cents
        FROM users u LEFT JOIN orders o ON o.user_id=u.id WHERE u.role='customer' GROUP BY u.id ORDER BY u.created_at DESC`).all();
      return ok(res,{customers});
    }
    if(method==='GET' && path==='/api/admin/categories')return ok(res,{categories:db.prepare(`SELECT c.*,
      (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id) AS product_count
      FROM categories c ORDER BY c.name`).all()});
    if(method==='POST' && path==='/api/admin/categories'){
      const b=await readJson(req),name=text(b.name,70),description=text(b.description,300),slug=createSlug(name);
      if(name.length<2)return fail(res,422,'Enter a category name.','VALIDATION');
      try{
        const r=db.prepare('INSERT INTO categories (name,slug,description,is_system) VALUES (?,?,?,0)').run(name,slug,description);
        const id=Number(r.lastInsertRowid);logActivity(a.user.id,'category.created','category',id,name,ip);
        return ok(res,{message:'Category added.',categoryId:id},201);
      }catch(e){if(String(e.message).includes('UNIQUE'))return fail(res,409,'That category name or URL already exists.','DUPLICATE');throw e;}
    }
    const categoryPath=path.match(/^\/api\/admin\/categories\/(\d+)$/);
    if(method==='PATCH' && categoryPath){
      const b=await readJson(req),id=Number(categoryPath[1]),old=db.prepare('SELECT * FROM categories WHERE id=?').get(id);
      if(!old)return fail(res,404,'Category not found.','NOT_FOUND');
      const name=text(b.name??old.name,70),slug=createSlug(name),description=text(b.description??old.description,300);
      const active=b.active===undefined?old.active:(b.active===false?0:1);
      if(name.length<2)return fail(res,422,'Enter a category name.','VALIDATION');
      try{
        db.prepare('UPDATE categories SET name=?,slug=?,description=?,active=? WHERE id=?').run(name,slug,description,active,id);
        logActivity(a.user.id,'category.updated','category',id,name,ip);
        return ok(res,{message:'Category updated.'});
      }catch(e){if(String(e.message).includes('UNIQUE'))return fail(res,409,'Another category already uses that name or URL.','DUPLICATE');throw e;}
    }
    if(method==='DELETE' && categoryPath){
      const id=Number(categoryPath[1]),category=db.prepare('SELECT * FROM categories WHERE id=?').get(id);
      if(!category)return fail(res,404,'Category not found.','NOT_FOUND');
      if(category.is_system)return fail(res,409,'Built-in categories cannot be permanently removed. You can deactivate them instead.','SYSTEM_CATEGORY');
      const linked=db.prepare('SELECT COUNT(*) AS count FROM products WHERE category_id=?').get(id).count;
      if(linked>0)return fail(res,409,`This category is used by ${linked} product record(s). Deactivate it instead so existing inventory remains intact.`,'CATEGORY_IN_USE');
      db.prepare('DELETE FROM categories WHERE id=?').run(id);
      logActivity(a.user.id,'category.deleted','category',id,`Removed category: ${category.name}`,ip);
      return ok(res,{message:'Category removed.'});
    }
    if(method==='GET' && path==='/api/admin/grades')return ok(res,{grades:db.prepare('SELECT * FROM condition_grades ORDER BY sort_order,id').all()});
    if(method==='POST' && path==='/api/admin/grades'){
      const b=await readJson(req),name=text(b.name,40),label=text(b.label,70),description=text(b.description,300);
      if(name.length<1||label.length<2)return fail(res,422,'Enter a grade code and label.','VALIDATION');
      try{db.prepare('INSERT INTO condition_grades (name,label,description,sort_order,is_demo) VALUES (?,?,?,?,0)').run(name,label,description,Number(b.sortOrder)||0);return ok(res,{message:'Condition grade added.'},201);}catch(e){if(String(e.message).includes('UNIQUE'))return fail(res,409,'That grade code already exists.','DUPLICATE');throw e;}
    }
    const gradePath=path.match(/^\/api\/admin\/grades\/(\d+)$/);
    if(method==='PATCH' && gradePath){const b=await readJson(req),id=Number(gradePath[1]),label=text(b.label,70);if(label.length<2)return fail(res,422,'Enter a condition grade label.','VALIDATION');const result=db.prepare('UPDATE condition_grades SET label=?,description=?,sort_order=?,active=? WHERE id=?').run(label,text(b.description,300),Number(b.sortOrder)||0,b.active===false?0:1,id);if(!result.changes)return fail(res,404,'Condition grade not found.','NOT_FOUND');logActivity(a.user.id,'grade.updated','condition_grade',id,label,ip);return ok(res,{message:'Condition grade updated.'});}
    if(method==='POST' && path==='/api/admin/payment-methods'){
      const body=await readJson(req),name=text(body.name,100),instructions=text(body.instructions,500);
      if(name.length<2)return fail(res,422,'Enter a payment method name.','VALIDATION');
      try{
        const result=db.prepare('INSERT INTO payment_methods (name,instructions,active,sort_order,is_demo) VALUES (?,?,1,?,0)')
          .run(name,instructions,db.prepare('SELECT COALESCE(MAX(sort_order),0)+1 AS next FROM payment_methods').get().next);
        const id=Number(result.lastInsertRowid);logActivity(a.user.id,'payment_method.created','payment_method',id,name,ip);
        return ok(res,{message:'Payment option added.'},201);
      }catch(error){if(String(error.message).includes('UNIQUE'))return fail(res,409,'That payment option already exists.','DUPLICATE');throw error;}
    }
    if(method==='GET' && path==='/api/admin/settings'){
      const settings=Object.fromEntries(db.prepare('SELECT setting_key,setting_value FROM store_settings').all().map(s=>[s.setting_key,s.setting_value]));
      const paymentMethods=db.prepare('SELECT * FROM payment_methods ORDER BY sort_order,id').all();
      const fulfillmentMethods=db.prepare('SELECT * FROM fulfillment_methods ORDER BY id').all();
      return ok(res,{settings,paymentMethods,fulfillmentMethods});
    }
    if(method==='PATCH' && path==='/api/admin/settings'){
      const b=await readJson(req);
      const allowed=['store_name','store_tagline','contact_email','store_address','about_copy'];
      const up=db.prepare('INSERT INTO store_settings (setting_key,setting_value,updated_at) VALUES (?,?,CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP');
      for(const key of allowed){if(b[key]!==undefined)up.run(key,text(b[key],key==='about_copy'?1000:250));}
      if(Array.isArray(b.paymentMethods)){
        const update=db.prepare('UPDATE payment_methods SET name=?,instructions=?,active=?,sort_order=? WHERE id=?');
        for(const m of b.paymentMethods){if(Number.isInteger(Number(m.id))&&text(m.name,100).length>1)update.run(text(m.name,100),text(m.instructions,500),m.active?1:0,Number(m.sortOrder)||0,Number(m.id));}
      }
      if(Array.isArray(b.fulfillmentMethods)){
        const update=db.prepare('UPDATE fulfillment_methods SET name=?,description=?,fee_cents=?,active=? WHERE id=?');
        for(const m of b.fulfillmentMethods){if(Number.isInteger(Number(m.id))&&text(m.name,100).length>1){const fee=m.fee===''||m.fee===null||m.fee===undefined?null:Math.round(Number(m.fee)*100);update.run(text(m.name,100),text(m.description,500),fee,m.active?1:0,Number(m.id));}}
      }
      logActivity(a.user.id,'settings.updated','settings',null,'Updated store configuration',ip);
      return ok(res,{message:'Store settings saved.'});
    }
    if(method==='GET' && path==='/api/admin/activity'){
      const rows=db.prepare(`SELECT a.*,u.name AS user_name,u.email AS user_email FROM activity_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 120`).all();
      return ok(res,{activity:rows});
    }
    if(method==='DELETE' && path==='/api/admin/activity'){
      // Activity-log maintenance is intentionally not logged to the same table;
      // otherwise deleting entries would continuously create new entries.
      const result=db.prepare('DELETE FROM activity_logs').run();
      return ok(res,{message:`Cleared ${result.changes} activity ${result.changes===1?'entry':'entries'}.`,deletedCount:result.changes});
    }
    const activityPath=path.match(/^\/api\/admin\/activity\/(\d+)$/);
    if(method==='DELETE' && activityPath){
      const id=Number(activityPath[1]);
      const result=db.prepare('DELETE FROM activity_logs WHERE id=?').run(id);
      if(!result.changes)return fail(res,404,'Activity entry not found.','NOT_FOUND');
      // Do not log deletion of an activity row back into this same activity table.
      return ok(res,{message:'Activity entry permanently deleted.'});
    }
    if(method==='GET' && path==='/api/admin/reports'){
      const sales=db.prepare(`SELECT substr(placed_at,1,7) AS month,COUNT(*) AS orders,COALESCE(SUM(total_cents),0) AS revenue_cents
        FROM orders WHERE status IN ('confirmed','processing','ready_for_pickup','out_for_delivery','delivered','completed','returned','refunded') AND total_cents IS NOT NULL GROUP BY month ORDER BY month DESC LIMIT 6`).all().reverse();
      const inventory=db.prepare(`SELECT c.name AS category,COUNT(p.id) AS count FROM categories c LEFT JOIN products p ON p.category_id=c.id AND p.status IN ('available','reserved','sold','unavailable') GROUP BY c.id ORDER BY c.name`).all();
      const best=db.prepare(`SELECT p.title,COUNT(oi.id) AS units,SUM(oi.price_cents) AS gross_cents FROM products p JOIN order_items oi ON oi.product_id=p.id JOIN orders o ON o.id=oi.order_id WHERE o.status NOT IN ('cancelled','awaiting_quote','pending_payment','payment_review') GROUP BY p.id ORDER BY units DESC LIMIT 8`).all();
      return ok(res,{sales,inventory,bestSellers:best});
    }
    return fail(res,404,'Administrator endpoint not found.','NOT_FOUND');
  }

  return fail(res,404,'API endpoint not found.','NOT_FOUND');
}

async function serveStatic(req,res,url){
  let pathname=decodeURIComponent(url.pathname);
  if(pathname==='/')pathname='/index.html';
  if(pathname.startsWith('/api/'))return false;
  if(pathname.startsWith('/uploads/')){
    const name=pathname.slice('/uploads/'.length);
    if(!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(name)){res.writeHead(404);res.end('Not found');return true;}
    const file=join(UPLOADS,name);
    try{const data=await readFile(file);res.writeHead(200,{'Content-Type':mimeTypes[extname(file)],'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});res.end(data);}catch{res.writeHead(404);res.end('Not found');}
    return true;
  }
  let filePath=normalize(join(PUBLIC,pathname));
  const publicRelative=relative(PUBLIC,filePath);
  if(publicRelative.startsWith('..') || isAbsolute(publicRelative)){res.writeHead(403);res.end('Forbidden');return true;}
  try{
    let info=await stat(filePath);
    if(info.isDirectory())filePath=join(filePath,'index.html');
    const ext=extname(filePath).toLowerCase();
    if(!mimeTypes[ext]){res.writeHead(404);res.end('Not found');return true;}
    const data=await readFile(filePath);
    res.writeHead(200,{'Content-Type':mimeTypes[ext],'Cache-Control':['.html','.js','.css'].includes(ext)?'no-cache':'public, max-age=86400','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
    res.end(data);return true;
  }catch{
    // The client-side router serves known application routes from the same shell.
    if(!extname(pathname)){
      const html=await readFile(join(PUBLIC,'index.html'));
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
      res.end(html);return true;
    }
    res.writeHead(404);res.end('Not found');return true;
  }
}

const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https://images.unsplash.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  try{
    const url=new URL(req.url,`http://${req.headers.host||'localhost'}`);
    if(url.pathname.startsWith('/api/')){
      res.setHeader('Cache-Control','no-store');
      if(req.method==='OPTIONS'){res.writeHead(204,{'Allow':'GET,POST,PATCH,DELETE,OPTIONS'});return res.end();}
      await serveApi(req,res,url);return;
    }
    if(req.method==='GET'||req.method==='HEAD'){await serveStatic(req,res,url);return;}
    res.writeHead(405,{'Allow':'GET, HEAD'});res.end('Method not allowed');
  }catch(error){
    console.error('[FLIP IT]',error);
    if(!res.headersSent)fail(res,error.status||500,error.status?error.message:'Something went wrong. Please try again.','SERVER_ERROR');
    else res.end();
  }
});

server.listen(PORT,HOST,()=>{
  const adminEmail=process.env.ADMIN_EMAIL||'admin@flipit.local';
  console.log(`\nFLIP IT is running at http://${HOST}:${PORT}`);
  console.log(`Database: ${resolve(process.env.DB_PATH||'data/flipit.sqlite')}`);
  if(process.env.NODE_ENV!=='production')console.log(`Local admin: ${adminEmail} | password is set by ADMIN_PASSWORD in .env (default: FlipItAdmin!2026)`);
  console.log('Press Ctrl+C to stop.\n');
});
