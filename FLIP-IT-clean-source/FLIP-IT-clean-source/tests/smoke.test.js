import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let serverProcess;
let baseUrl;
let tempDir;
let output = '';

async function availablePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function request(path, { method = 'GET', body, cookie, csrf } = {}) {
  const headers = { Origin: baseUrl };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['X-CSRF-Token'] = csrf;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  return {
    status: response.status,
    data,
    cookie: response.headers.get('set-cookie')?.split(';')[0] || null,
    headers: response.headers
  };
}

async function waitForServer() {
  const until = Date.now() + 15_000;
  while (Date.now() < until) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {}
    if (serverProcess?.exitCode !== null && serverProcess?.exitCode !== undefined) {
      throw new Error(`Test server exited early.\n${output}`);
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Test server did not become ready.\n${output}`);
}

before(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'flipit-test-'));
  const port = await availablePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, ['src/server.js'], {
    cwd: new URL('..', import.meta.url),
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      DB_PATH: join(tempDir, 'test.sqlite'),
      NODE_ENV: 'test',
      ADMIN_NAME: 'Test Administrator',
      ADMIN_EMAIL: 'admin@test.flipit.local',
      ADMIN_PASSWORD: 'TestAdmin!Password2026'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  serverProcess.stdout.on('data', chunk => { output += chunk.toString(); });
  serverProcess.stderr.on('data', chunk => { output += chunk.toString(); });
  await waitForServer();
});

after(async () => {
  if (serverProcess && serverProcess.exitCode === null) {
    serverProcess.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => serverProcess.once('exit', resolve)),
      new Promise(resolve => setTimeout(resolve, 2500))
    ]);
  }
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

test('customer and administrator lifecycle, inventory safety, and return re-grading', async () => {
  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.database, 'connected');

  const storefront = await request('/');
  assert.equal(storefront.status, 200);
  assert.match(await storefront.headers.get('content-type'), /text\/html/);
  const css = await request('/styles.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  assert.equal(css.headers.get('x-frame-options'), 'DENY');
  assert.match(css.headers.get('content-security-policy'), /frame-ancestors 'none'/);

  const denied = await request('/api/admin/metrics');
  assert.equal(denied.status, 401);

  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@test.flipit.local', password: 'TestAdmin!Password2026' }
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');
  const adminCookie = adminLogin.cookie;
  const adminCsrf = adminLogin.data.csrfToken;

  const register = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'QA Customer', email: 'customer@example.test', password: 'Customer!Password2026', phone: '09171234567' }
  });
  assert.equal(register.status, 201);
  assert.equal(register.data.user.role, 'customer');
  const customerCookie = register.cookie;
  const customerCsrf = register.data.csrfToken;

  const duplicate = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Duplicate Customer', email: 'customer@example.test', password: 'Customer!Password2026' }
  });
  assert.equal(duplicate.status, 409);

  const customerCannotAdmin = await request('/api/admin/metrics', { cookie: customerCookie });
  assert.equal(customerCannotAdmin.status, 403);
  const customerCanAccessOwnOrders = await request('/api/orders', { cookie: customerCookie });
  assert.equal(customerCanAccessOwnOrders.status, 200);
  const adminCannotUseCustomerOrders = await request('/api/orders', { cookie: adminCookie });
  assert.equal(adminCannotUseCustomerOrders.status, 403);

  const bootstrap = await request('/api/bootstrap');
  const pickup = bootstrap.data.fulfillmentMethods.find(item => item.code === 'store_pickup');
  const paymentMethod = bootstrap.data.paymentMethods[0];
  const newPaymentMethod = await request('/api/admin/payment-methods', {
    method: 'POST', cookie: adminCookie, csrf: adminCsrf,
    body: { name: 'QA Approved Transfer', instructions: 'Use only the configured QA payment account.' }
  });
  assert.equal(newPaymentMethod.status, 201);
  const baseCategories = await request('/api/admin/categories', { cookie: adminCookie });
  const builtInCategory = baseCategories.data.categories.find(item => item.is_system === 1);
  assert.ok(builtInCategory);
  const protectedBuiltInDelete = await request(`/api/admin/categories/${builtInCategory.id}`, {
    method: 'DELETE', cookie: adminCookie, csrf: adminCsrf, body: {}
  });
  assert.equal(protectedBuiltInDelete.status, 409);
  assert.equal(protectedBuiltInDelete.data.error.code, 'SYSTEM_CATEGORY');

  const grades = await request('/api/admin/grades', { cookie: adminCookie });
  const grade = grades.data.grades.find(item => item.active);
  const catalog = await request('/api/products?sort=newest');
  assert.equal(catalog.status, 200);
  assert.ok(catalog.data.products.length >= 6);
  const clothing = catalog.data.products.find(item => item.categorySlug === 'clothing');
  const bag = catalog.data.products.find(item => item.categorySlug === 'bags');
  assert.ok(clothing && bag);

  const placed = await request('/api/orders', {
    method: 'POST', cookie: customerCookie, csrf: customerCsrf,
    body: {
      items: [{ productId: clothing.id }, { productId: bag.id }],
      fulfillmentMethodId: pickup.id,
      recipientName: 'QA Customer', phone: '09171234567'
    }
  });
  assert.equal(placed.status, 201);
  assert.equal(placed.data.order.status, 'pending_payment');
  const orderId = placed.data.order.id;
  const orderNo = placed.data.order.orderNo;

  const hiddenClothing = await request(`/api/products/${clothing.slug}`);
  assert.equal(hiddenClothing.status, 404);
  const duplicateOrder = await request('/api/orders', {
    method: 'POST', cookie: customerCookie, csrf: customerCsrf,
    body: { items: [{ productId: clothing.id }], fulfillmentMethodId: pickup.id, recipientName: 'QA Customer', phone: '09171234567' }
  });
  assert.equal(duplicateOrder.status, 409);

  const unpaidFulfillment = await request(`/api/admin/orders/${orderId}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: { status: 'confirmed' }
  });
  assert.equal(unpaidFulfillment.status, 409);
  assert.equal(unpaidFulfillment.data.error.code, 'PAYMENT_NOT_VERIFIED');

  const paymentSubmit = await request(`/api/orders/${orderId}/payment`, {
    method: 'POST', cookie: customerCookie, csrf: customerCsrf,
    body: { paymentMethodId: paymentMethod.id, reference: 'QA-PAYMENT-REFERENCE-2026' }
  });
  assert.equal(paymentSubmit.status, 200);
  assert.match(paymentSubmit.data.message, /No payment has been processed/);
  const doublePaymentSubmit = await request(`/api/orders/${orderId}/payment`, {
    method: 'POST', cookie: customerCookie, csrf: customerCsrf,
    body: { paymentMethodId: paymentMethod.id, reference: 'QA-PAYMENT-REFERENCE-2027' }
  });
  assert.equal(doublePaymentSubmit.status, 409);

  const verifyPayment = await request(`/api/admin/orders/${orderId}/payment`, {
    method: 'POST', cookie: adminCookie, csrf: adminCsrf, body: { status: 'verified' }
  });
  assert.equal(verifyPayment.status, 200);
  const orderConfirmed = await request(`/api/orders/${orderId}`, { cookie: customerCookie });
  assert.equal(orderConfirmed.data.order.status, 'confirmed');

  const deliverOrder = await request(`/api/admin/orders/${orderId}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: { status: 'delivered', pickupInstructions: 'QA pickup handover complete' }
  });
  assert.equal(deliverOrder.status, 200);

  const foreignAccount = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Other Customer', email: 'other@example.test', password: 'Customer!Password2026', phone: '09170000000' }
  });
  const inaccessibleOrder = await request(`/api/orders/${orderId}`, { cookie: foreignAccount.cookie });
  assert.equal(inaccessibleOrder.status, 404);

  const returnRequest = await request(`/api/orders/${orderId}/returns`, {
    method: 'POST', cookie: customerCookie, csrf: customerCsrf,
    body: { productIds: [clothing.id], reason: 'Item differs from its listing', details: 'One item is being returned in the QA test.' }
  });
  assert.equal(returnRequest.status, 201);
  const returnsList = await request('/api/admin/returns', { cookie: adminCookie });
  const returnRow = returnsList.data.returns.find(item => item.order_no === orderNo);
  assert.equal(returnRow.items.length, 1);
  assert.equal(returnRow.items[0].product_id, clothing.id);

  const prematureRestock = await request(`/api/admin/returns/${returnRow.id}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: { status: 'sellable', conditionGradeId: grade.id }
  });
  assert.equal(prematureRestock.status, 409);
  assert.equal(prematureRestock.data.error.code, 'INSPECTION_REQUIRED');

  const markInspection = await request(`/api/admin/returns/${returnRow.id}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: { status: 'inspection', adminNote: 'Item received for inspection.' }
  });
  assert.equal(markInspection.status, 200);
  const regrade = await request(`/api/admin/returns/${returnRow.id}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: { status: 'sellable', conditionGradeId: grade.id, adminNote: 'Re-inspected and assigned a grade.' }
  });
  assert.equal(regrade.status, 200);

  const relisted = await request(`/api/products/${clothing.slug}`);
  const otherItemRemainsSold = await request(`/api/products/${bag.slug}`);
  assert.equal(relisted.status, 200);
  assert.equal(otherItemRemainsSold.status, 404);
  const finalOrder = await request(`/api/orders/${orderId}`, { cookie: customerCookie });
  assert.equal(finalOrder.data.order.status, 'delivered');
  assert.equal(finalOrder.data.order.returns[0].status, 'sellable');

  const productCreate = await request('/api/admin/products', {
    method: 'POST', cookie: adminCookie, csrf: adminCsrf,
    body: {
      title: 'QA Draft Product', sku: 'QA-DRAFT-001', categoryId: clothing.categoryId,
      conditionGradeId: grade.id, price: 123.45, status: 'draft', description: 'Created in the automated test.'
    }
  });
  assert.equal(productCreate.status, 201);
  assert.equal(productCreate.data.product.status, 'draft');
  assert.equal(productCreate.data.product.quantity, 0);

  // Product edits must persist title and SKU changes, and duplicate titles must get safe unique slugs.
  const productId = productCreate.data.product.id;
  const productUpdate = await request(`/api/admin/products/${productId}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: {
      title: 'QA Draft Product Renamed', sku: 'QA-DRAFT-RENAMED',
      categoryId: productCreate.data.product.categoryId,
      conditionGradeId: productCreate.data.product.conditionGradeId,
      price: 125.50, status: 'draft', description: 'Updated product description.',
      refurbishmentNotes: 'Updated inspection notes.'
    }
  });
  assert.equal(productUpdate.status, 200);
  assert.equal(productUpdate.data.product.title, 'QA Draft Product Renamed');
  assert.equal(productUpdate.data.product.sku, 'QA-DRAFT-RENAMED');
  assert.equal(productUpdate.data.product.priceCents, 12550);
  const duplicateTitleProduct = await request('/api/admin/products', {
    method: 'POST', cookie: adminCookie, csrf: adminCsrf,
    body: {
      title: 'QA Draft Product Renamed', sku: 'QA-DRAFT-DUPLICATE-TITLE',
      categoryId: productCreate.data.product.categoryId,
      conditionGradeId: productCreate.data.product.conditionGradeId,
      price: 10, status: 'draft'
    }
  });
  assert.equal(duplicateTitleProduct.status, 201);
  assert.notEqual(duplicateTitleProduct.data.product.slug, productUpdate.data.product.slug);

  // Custom category create/edit/remove and product-reference protection.
  const categoryCreate = await request('/api/admin/categories', {
    method: 'POST', cookie: adminCookie, csrf: adminCsrf,
    body: { name: 'QA Accessories', description: 'Temporary category for QA.' }
  });
  assert.equal(categoryCreate.status, 201);
  const categoryId = categoryCreate.data.categoryId;
  const categoryEdit = await request(`/api/admin/categories/${categoryId}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: { name: 'QA Accessories Updated', description: 'Edited category description.' }
  });
  assert.equal(categoryEdit.status, 200);
  const linkedProduct = await request('/api/admin/products', {
    method: 'POST', cookie: adminCookie, csrf: adminCsrf,
    body: {
      title: 'QA Category Product', sku: 'QA-CATEGORY-001', categoryId,
      conditionGradeId: grade.id, price: 10, status: 'draft', description: 'Keeps the category in use.'
    }
  });
  assert.equal(linkedProduct.status, 201);
  const unsafeCategoryDelete = await request(`/api/admin/categories/${categoryId}`, {
    method: 'DELETE', cookie: adminCookie, csrf: adminCsrf, body: {}
  });
  assert.equal(unsafeCategoryDelete.status, 409);
  assert.equal(unsafeCategoryDelete.data.error.code, 'CATEGORY_IN_USE');
  const deactivateCategory = await request(`/api/admin/categories/${categoryId}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: { name: 'QA Accessories Updated', description: 'Edited category description.', active: false }
  });
  assert.equal(deactivateCategory.status, 200);
  const linkedProductEditAfterCategoryDeactivation = await request(`/api/admin/products/${linkedProduct.data.product.id}`, {
    method: 'PATCH', cookie: adminCookie, csrf: adminCsrf,
    body: {
      title: 'QA Product Still Editable', sku: 'QA-CATEGORY-001-EDITED',
      categoryId, conditionGradeId: grade.id, price: 10, status: 'draft',
      description: 'Editing remains possible with the existing inactive category.'
    }
  });
  assert.equal(linkedProductEditAfterCategoryDeactivation.status, 200);
  assert.equal(linkedProductEditAfterCategoryDeactivation.data.product.categoryId, categoryId);
  assert.equal(linkedProductEditAfterCategoryDeactivation.data.product.title, 'QA Product Still Editable');

  const unusedCategory = await request('/api/admin/categories', {
    method: 'POST', cookie: adminCookie, csrf: adminCsrf,
    body: { name: 'QA Removable Category', description: 'Unused category.' }
  });
  assert.equal(unusedCategory.status, 201);
  const removeUnusedCategory = await request(`/api/admin/categories/${unusedCategory.data.categoryId}`, {
    method: 'DELETE', cookie: adminCookie, csrf: adminCsrf, body: {}
  });
  assert.equal(removeUnusedCategory.status, 200);
  const categoriesAfterDelete = await request('/api/admin/categories', { cookie: adminCookie });
  assert.equal(categoriesAfterDelete.data.categories.some(item => item.id === unusedCategory.data.categoryId), false);

  // Deleting an activity entry must not create another activity entry.
  const activityBeforeDelete = await request('/api/admin/activity', { cookie: adminCookie });
  const categoryCreatedEvent = activityBeforeDelete.data.activity.find(item =>
    item.action === 'category.created' && item.entity_id === unusedCategory.data.categoryId
  );
  assert.ok(categoryCreatedEvent);
  const logCountBeforeDelete = activityBeforeDelete.data.activity.length;
  const deleteActivity = await request(`/api/admin/activity/${categoryCreatedEvent.id}`, {
    method: 'DELETE', cookie: adminCookie, csrf: adminCsrf, body: {}
  });
  assert.equal(deleteActivity.status, 200);
  const activityAfterDelete = await request('/api/admin/activity', { cookie: adminCookie });
  assert.equal(activityAfterDelete.data.activity.some(item => item.id === categoryCreatedEvent.id), false);
  assert.equal(activityAfterDelete.data.activity.some(item => item.action === 'activity.deleted'), false);
  assert.equal(activityAfterDelete.data.activity.length, logCountBeforeDelete - 1);

  // Clear-all permanently empties the activity table and does not log the cleanup action.
  const clearActivity = await request('/api/admin/activity', {
    method: 'DELETE', cookie: adminCookie, csrf: adminCsrf, body: {}
  });
  assert.equal(clearActivity.status, 200);
  assert.ok(clearActivity.data.deletedCount >= 0);
  const activityAfterClear = await request('/api/admin/activity', { cookie: adminCookie });
  assert.equal(activityAfterClear.data.activity.length, 0);

  const metrics = await request('/api/admin/metrics', { cookie: adminCookie });
  assert.equal(metrics.status, 200);
  const reports = await request('/api/admin/reports', { cookie: adminCookie });
  assert.equal(reports.status, 200);

  // Both roles must be able to sign out even if the browser has a stale/missing
  // CSRF token. Logout is same-origin checked and always clears the HttpOnly cookie.
  const adminLogout = await request('/api/auth/logout', { method: 'POST', cookie: adminCookie, body: {} });
  assert.equal(adminLogout.status, 200);
  assert.match(adminLogout.headers.get('set-cookie') || '', /Max-Age=0/);
  const adminSignedOut = await request('/api/auth/me', { cookie: adminCookie });
  assert.equal(adminSignedOut.data.user, null);

  const logout = await request('/api/auth/logout', { method: 'POST', cookie: customerCookie, body: {} });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie') || '', /Max-Age=0/);
  const signedOut = await request('/api/auth/me', { cookie: customerCookie });
  assert.equal(signedOut.data.user, null);
});
