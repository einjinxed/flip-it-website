/**
 * Role-aware navigation helpers shared by the FLIP IT browser app and tests.
 * Customer routes must never be used as the landing page for an administrator,
 * and administrator routes must never be used as the landing page for a customer.
 */
export function postLoginDestination(role, requestedPath = '') {
  const fallback = role === 'admin' ? '/admin' : '/account';
  const candidate = typeof requestedPath === 'string' ? requestedPath.trim() : '';
  const safePath = candidate.startsWith('/') && !candidate.startsWith('//') && !candidate.includes('\\')
    ? candidate
    : fallback;

  if (role === 'admin') {
    return safePath === '/admin' || safePath.startsWith('/admin/') ? safePath : '/admin';
  }

  if (role === 'customer') {
    return safePath === '/admin' || safePath.startsWith('/admin/') ? '/account' : safePath;
  }

  return '/login';
}

export function customerAreaRedirect(role) {
  return role === 'admin' ? '/admin' : null;
}

export function adminAreaRedirect(role) {
  if (role === 'admin') return null;
  return role === 'customer' ? '/account' : '/admin';
}
