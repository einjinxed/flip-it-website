import test from 'node:test';
import assert from 'node:assert/strict';
import { postLoginDestination, customerAreaRedirect, adminAreaRedirect } from '../public/auth-routing.js';

test('administrator sign-in from a customer account page goes to the admin dashboard', () => {
  assert.equal(postLoginDestination('admin', '/account'), '/admin');
});

test('administrator may continue to a requested admin page', () => {
  assert.equal(postLoginDestination('admin', '/admin/products'), '/admin/products');
});

test('customer sign-in from the administrator login page goes to the customer account', () => {
  assert.equal(postLoginDestination('customer', '/admin'), '/account');
});

test('customer can continue to a requested customer order page', () => {
  assert.equal(postLoginDestination('customer', '/orders/17'), '/orders/17');
});

test('login redirects reject unsafe and role-incompatible targets', () => {
  assert.equal(postLoginDestination('admin', '//evil.example'), '/admin');
  assert.equal(postLoginDestination('customer', '/admin/settings'), '/account');
  assert.equal(postLoginDestination('unknown', '/account'), '/login');
});

test('customer-only pages redirect administrators without weakening API authorization', () => {
  assert.equal(customerAreaRedirect('admin'), '/admin');
  assert.equal(customerAreaRedirect('customer'), null);
  assert.equal(customerAreaRedirect(null), null);
});

test('admin-only pages redirect customers to their account and direct guests to /admin', () => {
  assert.equal(adminAreaRedirect('admin'), null);
  assert.equal(adminAreaRedirect('customer'), '/account');
  assert.equal(adminAreaRedirect(null), '/admin');
});

test('the administrator console has one canonical direct entry at /admin', () => {
  assert.equal(adminAreaRedirect(null), '/admin');
  assert.equal(adminAreaRedirect('customer'), '/account');
  assert.equal(adminAreaRedirect('admin'), null);
});
