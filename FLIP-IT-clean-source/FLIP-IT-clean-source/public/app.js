import { postLoginDestination } from './auth-routing.js';
const app = document.querySelector('#app');
const toastRegion = document.querySelector('#toast-region');
const CART_KEY = 'flipit_cart_v1';
const money = cents => `₱${(Number(cents || 0) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const asLocalDate = value => value ? new Date(value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z')) : null;
const dateFormat = value => { const date = asLocalDate(value); return date ? date.toLocaleDateString('en-PH', { year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Manila' }) : '—'; };
const dateTimeFormat = value => { const date = asLocalDate(value); return date ? date.toLocaleString('en-PH', { year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Manila' }) : '—'; };
const iconPaths = {
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bag:'<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  arrow:'<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  close:'<path d="m18 6-12 12M6 6l12 12"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  heart:'<path d="M20.8 8.6c0 5.2-8.8 10-8.8 10s-8.8-4.8-8.8-10a4.8 4.8 0 0 1 8.8-2.5 4.8 4.8 0 0 1 8.8 2.5Z"/>',
  shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  truck:'<path d="M3 6h11v12H3zM14 10h4l3 3v5h-7z"/><circle cx="7.5" cy="18.5" r="1.5"/><circle cx="17.5" cy="18.5" r="1.5"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.5-2L20 12M4 12l2.9 5a7 7 0 0 0 11.5-2"/>',
  box:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  archive:'<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
  chart:'<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 5-7"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z" transform="translate(-1 -1) scale(1.08)"/>',
  logout:'<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
};
const icon = (name, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.box}</svg>`;

let state = { user:null, csrfToken:'', bootstrap:null, products:[], cart:readCart(), routeBusy:false };
let currentAdminData = {};

function readCart(){ try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; } }
function saveCart(){ localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); }
function cartCount(){ return state.cart.reduce((sum,item)=>sum+1,0); }
function toast(message, type='success'){
  const node=document.createElement('div');node.className=`toast toast-${type}`;node.textContent=message;toastRegion.append(node);
  setTimeout(()=>{node.classList.add('toast-out');setTimeout(()=>node.remove(),250);},3400);
}
function navigate(path){ history.pushState({},'',path); render(); window.scrollTo({top:0,behavior:'auto'}); }
async function api(path, options={}){
  const headers={...(options.headers||{})};
  if(options.body!==undefined){headers['Content-Type']='application/json';}
  if(options.method && options.method!=='GET' && state.csrfToken)headers['X-CSRF-Token']=state.csrfToken;
  let response;
  try{response=await fetch(path,{...options,headers,credentials:'same-origin',body:options.body===undefined?undefined:JSON.stringify(options.body)});}
  catch{throw new Error('Could not connect to FLIP IT. Make sure the local server is running.');}
  const data=await response.json().catch(()=>({success:false,error:{message:'The server returned an invalid response.'}}));
  if(!response.ok||data.success===false)throw new Error(data.error?.message || 'Something went wrong.');
  return data;
}
function img(url,alt='',className=''){
  const safe=escapeHtml(url||'/assets/product-fallback.svg');
  return `<img class="${className}" src="${safe}" alt="${escapeHtml(alt)}" loading="lazy" onerror="this.onerror=null;this.src='/assets/product-fallback.svg'">`;
}
function logo(dark=false){return `<a class="brand ${dark?'brand-dark':''}" href="/" data-link aria-label="FLIP IT home"><img src="/assets/flipit-mark.png" alt="" width="35" height="34"><span>FLIP<span class="brand-dot">.</span>IT</span></a>`;}
function pageTop(){return `<div class="announcement"><span>THOUGHTFUL FINDS. BETTER SECOND LIVES.</span><span>One-of-a-kind finds, inspected before listing.</span></div>`;}
function header(){
  const accountHref=state.user?.role==='admin'?'/admin':'/account';
  const accountLabel=state.user?.role==='admin'?'Admin':state.user?state.user.name.split(' ')[0]:'Account';
  return `${pageTop()}<header class="site-header"><div class="header-inner">${logo()}<nav class="main-nav" aria-label="Main navigation"><a href="/shop" data-link>Shop all</a><a href="/shop?category=clothing" data-link>Clothing</a><a href="/shop?category=bags" data-link>Bags</a><a href="/shop?category=furniture" data-link>Furniture</a><a href="/shop?category=home-appliances" data-link>Home & appliances</a></nav><div class="header-actions"><a class="header-icon" href="${accountHref}" data-link aria-label="${state.user?.role==='admin'?'Administrator dashboard':'Account'}">${icon('user',19)}<span class="header-action-label">${escapeHtml(accountLabel)}</span></a><a class="header-icon cart-link" href="/checkout" data-link aria-label="Shopping bag">${icon('bag',19)}<span class="header-action-label">Bag</span><span class="cart-count">${cartCount()}</span></a><button class="menu-toggle" data-action="toggle-menu" aria-label="Toggle menu">${icon('menu',22)}</button></div></div><div class="mobile-nav" id="mobile-nav"><a href="/shop" data-link>Shop all</a><a href="/shop?category=clothing" data-link>Clothing</a><a href="/shop?category=bags" data-link>Bags</a><a href="/shop?category=furniture" data-link>Furniture</a><a href="/shop?category=home-appliances" data-link>Home & appliances</a></div></header>`;
}
function footer(){return `<footer class="site-footer"><div class="footer-main"><div class="footer-brand">${logo(true)}<p>Good things deserve a second life.<br>Pre-owned and refurbished finds, thoughtfully presented.</p></div><div><p class="footer-title">Explore</p><a href="/shop" data-link>Shop all</a><a href="/shop?category=clothing" data-link>Clothing</a><a href="/shop?category=furniture" data-link>Furniture</a></div><div><p class="footer-title">Your account</p><a href="/account" data-link>My account</a><a href="/checkout" data-link>Shopping bag</a></div><div><p class="footer-title">A more thoughtful way to shop</p><p class="footer-note">Every item is individually listed. Condition and refurbishment notes are shown before you make a decision.</p></div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} FLIP IT. All rights reserved.</span><span>PRE-OWNED, NOT SECOND-BEST.</span></div></footer>`;}
function shell(content,{admin=false,hideFooter=false}={}){app.innerHTML=`${admin?'':header()}${content}${!admin&&!hideFooter?footer():''}`;}
function conditionPill(product){return `<span class="condition-pill">${escapeHtml(product.condition||'Condition to be confirmed')}</span>`;}
function productCard(p){return `<article class="product-card"><a class="product-card-image" href="/product/${encodeURIComponent(p.slug)}" data-link>${img(p.image,p.title)}<span class="product-image-tag">${escapeHtml(p.condition||'Inspected')}</span></a><div class="product-card-copy"><div class="product-card-meta"><span>${escapeHtml(p.category)}</span><span>${escapeHtml(p.sku)}</span></div><a class="product-card-title" href="/product/${encodeURIComponent(p.slug)}" data-link>${escapeHtml(p.title)}</a><div class="product-card-bottom"><span class="product-price">${money(p.priceCents)}</span><button class="add-icon" data-action="add-cart" data-id="${p.id}" aria-label="Add ${escapeHtml(p.title)} to bag">${icon('plus',17)}</button></div></div></article>`;}
function sectionHeading(kicker,title,copy='',right=''){return `<div class="section-heading"><div><p class="eyebrow">${kicker}</p><h2>${title}</h2>${copy?`<p class="section-copy">${copy}</p>`:''}</div>${right}</div>`;}

async function homePage(){
  const data=await api('/api/products?sort=newest');state.products=data.products;
  const features=data.products.slice(0,4);
  const categories=state.bootstrap?.categories||[];
  return `<main><section class="hero"><div class="hero-copy"><div class="hero-kicker"><span class="hero-kicker-line"></span> THE SECOND-LIFE MARKETPLACE</div><h1>Good things<br>deserve a <em>second</em><br>life.</h1><p class="hero-lede">A fresh find is even better when it comes with a past. Discover pre-owned and refurbished pieces chosen to be loved again.</p><div class="hero-actions"><a class="button button-primary" href="/shop" data-link>Explore the collection ${icon('arrow',16)}</a><a class="text-link" href="#how-it-works" data-link>How FLIP IT works</a></div><div class="hero-proof"><span class="proof-check">${icon('check',14)}</span><span>Each item has its own story — and its own condition details.</span></div></div><div class="hero-visual"><img src="https://images.unsplash.com/photo-1637228393246-c38a4b3d2011?auto=format&fit=crop&w=1500&q=88" alt="A curated second-hand clothing and home goods shop" class="hero-photo"><div class="hero-visual-caption"><span>FIND SOMETHING<br>WORTH KEEPING</span><span class="caption-arrow">↗</span></div><div class="hero-stamp">GOOD<br>AGAIN<br><b>↻</b></div></div><div class="hero-bottom-label"><span>01 / CONSIDERED FINDS</span><span>SHOP A LITTLE DIFFERENTLY</span></div></section>
  <section class="value-strip"><div><span class="value-index">01</span><strong>One of a kind</strong><span>Unique pieces, individually listed.</span></div><div><span class="value-index">02</span><strong>Condition made clear</strong><span>Review the grade and item notes.</span></div><div><span class="value-index">03</span><strong>Ready for another life</strong><span>Pre-owned, cleaned or restored as needed.</span></div></section>
  <section class="home-section category-section"><div class="section-heading"><div><p class="eyebrow">MAKE ROOM FOR A GOOD FIND</p><h2>Something for every kind of home.</h2><p class="section-copy">Browse the categories and find the piece you didn't know you needed.</p></div><a href="/shop" class="text-link" data-link>View everything ${icon('arrow',15)}</a></div><div class="category-grid">${categories.map((c,i)=>`<a class="category-tile category-${i}" href="/shop?category=${c.slug}" data-link><span class="category-number">0${i+1}</span><span class="category-name">${escapeHtml(c.name)}</span><span class="category-arrow">↗</span><span class="category-photo category-photo-${i}"></span></a>`).join('')}</div></section>
  <section class="home-section featured-section">${sectionHeading('THE CURRENT EDIT','Good finds, just added.','A few standouts from the latest collection.','<a href="/shop" class="text-link" data-link>Shop all finds '+icon('arrow',15)+'</a>')}<div class="product-grid">${features.map(productCard).join('')}</div></section>
  <section class="home-story" id="how-it-works"><div class="story-image">${img('https://images.unsplash.com/photo-1708923780957-b934c19304df?auto=format&fit=crop&w=1200&q=84','Thoughtfully displayed pre-owned bags and accessories')}</div><div class="story-copy"><p class="eyebrow">A LITTLE MORE THOUGHT BEHIND EVERY FIND</p><h2>Not just second-hand.<br><em>Second chance.</em></h2><p>FLIP IT gives pre-owned and refurbished products a place to be discovered again. Items are reviewed, cleaned or repaired when needed, graded and listed with the details you need to shop with confidence.</p><div class="story-steps"><div><span>01</span><div><strong>We inspect</strong><p>Each item is reviewed before it is listed.</p></div></div><div><span>02</span><div><strong>We prepare</strong><p>Cleaning and refurbishment notes are recorded where applicable.</p></div></div><div><span>03</span><div><strong>You rediscover</strong><p>Browse the details, choose your find and give it another life.</p></div></div></div><a class="button button-outline" href="/shop" data-link>Find your next favourite ${icon('arrow',16)}</a></div></section>
  <section class="home-last-cta"><div><p class="eyebrow">THE NEXT GOOD THING IS OUT THERE</p><h2>Make your next find<br>a little more meaningful.</h2></div><a href="/shop" class="button button-light" data-link>Start browsing ${icon('arrow',16)}</a></section></main>`;
}

async function shopPage(){
  const params=new URLSearchParams(location.search),q=params.get('q')||'',category=params.get('category')||'',sort=params.get('sort')||'featured',grade=params.get('grade')||'';
  const qs=new URLSearchParams();if(q)qs.set('q',q);if(category)qs.set('category',category);if(sort)qs.set('sort',sort);if(grade)qs.set('grade',grade);
  const data=await api('/api/products?'+qs.toString());state.products=data.products;
  return `<main class="page-container shop-page"><div class="breadcrumb"><a href="/" data-link>Home</a><span>/</span><span>Shop all</span></div><div class="shop-intro"><div><p class="eyebrow">THE FLIP IT COLLECTION</p><h1>Good finds.<br><em>Fresh starts.</em></h1></div><p>Every piece has its own character. Take a closer look at condition, product details and refurbishment notes before making it yours.</p></div><form class="shop-toolbar" id="shop-filters"><div class="shop-search">${icon('search',18)}<input type="search" name="q" value="${escapeHtml(q)}" placeholder="Search the collection" aria-label="Search products"><button type="submit">Search</button></div><div class="filter-controls"><label><span>Category</span><select name="category"><option value="">All categories</option>${(state.bootstrap?.categories||[]).map(c=>`<option value="${c.slug}" ${category===c.slug?'selected':''}>${escapeHtml(c.name)}</option>`).join('')}</select></label><label><span>Condition</span><select name="grade"><option value="">All conditions</option>${(state.bootstrap?.grades||[]).map(g=>`<option value="${escapeHtml(g.name)}" ${grade===g.name?'selected':''}>${escapeHtml(g.label)}</option>`).join('')}</select></label><label><span>Sort by</span><select name="sort"><option value="featured" ${sort==='featured'?'selected':''}>Featured</option><option value="newest" ${sort==='newest'?'selected':''}>Newest</option><option value="price_low" ${sort==='price_low'?'selected':''}>Price: low to high</option><option value="price_high" ${sort==='price_high'?'selected':''}>Price: high to low</option><option value="name" ${sort==='name'?'selected':''}>Name</option></select></label></div></form><div class="shop-result-head"><span>${data.total} ${data.total===1?'find':'finds'} available</span>${q?`<span>Results for “${escapeHtml(q)}” <a href="/shop" data-link>Clear</a></span>`:''}</div>${data.products.length?`<div class="product-grid">${data.products.map(productCard).join('')}</div>`:`<div class="empty-state"><div class="empty-mark">${icon('search',25)}</div><h3>No finds just yet.</h3><p>Try a different search or clear one of the filters.</p><a class="button button-outline" href="/shop" data-link>Clear filters</a></div>`}</main>`;
}

async function productPage(slug){
  const {product:p}=await api(`/api/products/${encodeURIComponent(slug)}`);
  const related=(await api(`/api/products?category=${encodeURIComponent(p.categorySlug)}&sort=newest`)).products.filter(x=>x.id!==p.id).slice(0,3);
  return `<main class="page-container product-page"><div class="breadcrumb"><a href="/" data-link>Home</a><span>/</span><a href="/shop" data-link>Shop</a><span>/</span><span>${escapeHtml(p.title)}</span></div><div class="product-detail"><div class="product-detail-image">${img(p.image,p.title,'detail-main-image')}<div class="detail-image-label">ONE OF A KIND · ${escapeHtml(p.sku)}</div></div><div class="product-detail-info"><p class="eyebrow">${escapeHtml(p.category)} / INDIVIDUALLY LISTED</p><h1>${escapeHtml(p.title)}</h1><p class="detail-price">${money(p.priceCents)}</p><div class="detail-rule"></div><div class="detail-grade"><div><span class="detail-label">CONDITION</span><strong>${escapeHtml(p.condition)}</strong></div><span class="condition-dot"></span></div><p class="detail-description">${escapeHtml(p.description)}</p><div class="detail-notes"><span class="detail-label">INSPECTION & REFURBISHMENT NOTES</span><p>${escapeHtml(p.refurbishmentNotes||'No additional refurbishment information was recorded for this item.')}</p></div><div class="detail-actions"><button class="button button-primary" data-action="add-cart" data-id="${p.id}">Add to bag ${icon('bag',16)}</button><a href="/checkout" class="button button-outline" data-link>View bag</a></div><div class="detail-assurance"><div>${icon('shield',18)}<span>Product condition is shown before purchase.</span></div><div>${icon('box',18)}<span>Delivery or pickup arrangements are confirmed during checkout.</span></div></div><p class="single-item-note">This is an individually listed pre-owned item. Availability can change once an order is placed.</p></div></div>${related.length?`<section class="related-section">${sectionHeading('KEEP LOOKING','More worth discovering.','','<a href="/shop" class="text-link" data-link>See all items '+icon('arrow',15)+'</a>')}<div class="product-grid">${related.map(productCard).join('')}</div></section>`:''}</main>`;
}

function adminCustomerAccessPage(){
  const name=state.user?.name||'FLIP IT Administrator';
  const email=state.user?.email||'';
  return `<main class="page-container role-gate-page"><div class="breadcrumb"><a href="/" data-link>Home</a><span>/</span><span>Account access</span></div><section class="role-gate-card"><div class="role-gate-icon">${icon('shield',25)}</div><p class="eyebrow">SEPARATE ACCOUNT TYPES</p><h1>You're signed in as an administrator.</h1><p class="role-gate-intro">The account currently open is for managing the FLIP IT store. Customer features such as shopping checkout, order tracking, and personal order history require a separate customer account.</p><div class="role-gate-identity"><span>Current session</span><strong>${escapeHtml(name)}</strong><small>Administrator${email?` · ${escapeHtml(email)}`:''}</small></div><div class="role-gate-actions"><a class="button button-outline" href="/admin" data-link>Return to admin dashboard</a><button class="button button-primary" type="button" data-action="logout-for-customer">Sign out and continue as customer ${icon('arrow',16)}</button></div><p class="role-gate-note">Signing out ends this administrator session. You can then sign in with an existing customer account or choose <strong>Create an account</strong>. Customer registration always creates a customer-only account; customers cannot create, switch into, or access administrator accounts. Use a different email address if your administrator email is already registered.</p></section></main>`;
}

function authPage(register=false){
  const next=new URLSearchParams(location.search).get('next')|| (location.pathname.startsWith('/admin')?'/admin':(['/checkout','/account'].includes(location.pathname)?location.pathname:'/account'));
  return `<main class="auth-page"><div class="auth-side"><div class="auth-side-art"></div><div class="auth-side-content"><p class="eyebrow">A BETTER WAY TO DISCOVER</p><h1>Good things<br>find their<br><em>way back.</em></h1><p>Join the FLIP IT community and keep track of the pieces you bring home.</p></div></div><div class="auth-form-wrap"><div class="auth-form-inner">${logo()}<p class="eyebrow">${register?'CREATE YOUR ACCOUNT':'WELCOME BACK'}</p><h2>${register?'A good find starts here.':'Your next good find awaits.'}</h2><p class="auth-subtitle">${register?'Create an account to place orders and follow every update.':'Sign in to manage your orders and account details.'}</p><form id="auth-form" class="form-stack"><input type="hidden" name="next" value="${escapeHtml(next)}">${register?`<label>Full name<input name="name" autocomplete="name" required minlength="2" placeholder="Your full name"></label>`:''}<label>Email address<input name="email" type="email" autocomplete="email" required placeholder="you@example.com"></label>${register?`<label>Contact number <span class="optional-label">Optional</span><input name="phone" type="tel" autocomplete="tel" placeholder="09XX XXX XXXX"></label>`:''}<label>Password<input name="password" type="password" autocomplete="${register?'new-password':'current-password'}" required minlength="${register?'10':'1'}" placeholder="${register?'At least 10 characters':'Enter your password'}"></label><button class="button button-primary button-full" type="submit">${register?'Create account':'Sign in'} ${icon('arrow',16)}</button><p class="form-feedback" id="auth-feedback"></p></form><p class="auth-switch">${register?'Already have an account?':'New to FLIP IT?'} <a href="${register?'/login':'/register'}" data-link>${register?'Sign in':'Create an account'}</a></p><a class="auth-back" href="/" data-link>← Back to the store</a></div></div></main>`;
}

async function checkoutPage(){
  if(!state.user)return authPage(false);
  const products=[];
  for(const item of state.cart){try{const r=await api(`/api/products/${encodeURIComponent(item.slug)}`);products.push(r.product);}catch{}}
  state.cart=products.map(p=>({id:p.id,slug:p.slug,title:p.title,priceCents:p.priceCents,image:p.image,categorySlug:p.categorySlug}));saveCart();
  if(!products.length)return `<main class="page-container"><div class="breadcrumb"><a href="/shop" data-link>Shop</a><span>/</span><span>Your bag</span></div><div class="empty-state bag-empty"><div class="empty-mark">${icon('bag',25)}</div><h2>Your bag is taking a little break.</h2><p>There are no items in it right now. Your next great find could be one click away.</p><a class="button button-primary" href="/shop" data-link>Explore the collection ${icon('arrow',16)}</a></div></main>`;
  const hasFurniture=products.some(p=>p.categorySlug==='furniture');
  const methods=(state.bootstrap?.fulfillmentMethods||[]).filter(m=>m.code==='store_pickup'||(hasFurniture?m.code==='furniture_delivery':m.code==='delivery'));
  const subtotal=products.reduce((s,p)=>s+p.priceCents,0);
  return `<main class="page-container checkout-page"><div class="breadcrumb"><a href="/shop" data-link>Shop</a><span>/</span><span>Checkout</span></div><div class="checkout-heading"><p class="eyebrow">ALMOST YOURS</p><h1>Make it <em>official.</em></h1><p>Confirm your details and preferred fulfillment method. Delivery fees, where applicable, are confirmed by the FLIP IT administrator.</p></div><div class="checkout-layout"><form id="checkout-form" class="checkout-form"><section class="checkout-section"><div class="checkout-section-heading"><span>01</span><div><h2>Contact details</h2><p>Where should we reach you?</p></div></div><div class="field-grid"><label>Recipient name<input name="recipientName" required value="${escapeHtml(state.user.name)}"></label><label>Contact number<input name="phone" required value="${escapeHtml(state.user.phone||'')}" placeholder="09XX XXX XXXX"></label></div></section><section class="checkout-section"><div class="checkout-section-heading"><span>02</span><div><h2>How would you like to receive it?</h2><p>${hasFurniture?'This cart contains furniture, so furniture delivery or store pickup is available.':'Choose one of the currently available fulfillment methods.'}</p></div></div><div class="choice-list">${methods.map((m,i)=>`<label class="choice-card"><input type="radio" name="fulfillmentMethodId" value="${m.id}" ${i===0?'checked':''}><span class="choice-indicator"></span><span class="choice-main"><strong>${escapeHtml(m.name)}</strong><small>${escapeHtml(m.description)}</small></span><span class="choice-fee">${m.fee_cents===null?'Fee to be confirmed':m.fee_cents===0?'No added fee':money(m.fee_cents)}</span></label>`).join('')}</div><label class="address-field" id="delivery-address-field">Delivery address<textarea name="deliveryAddress" rows="3" placeholder="House number, street, barangay, city, province">${escapeHtml(state.user.address||'')}</textarea><small>Required for delivery. Store pickup instructions are provided by the administrator.</small></label></section><section class="checkout-section"><div class="checkout-section-heading"><span>03</span><div><h2>Anything we should know?</h2><p>Optional notes about your order.</p></div></div><textarea name="customerNote" rows="3" placeholder="Add a note for the FLIP IT team"></textarea></section><button class="button button-primary button-full" type="submit">Place order · ${money(subtotal)} ${icon('arrow',16)}</button><p class="checkout-disclaimer">Placing an order reserves the one-of-a-kind items. Payment is not collected by this website. Any submitted payment reference is reviewed by an administrator.</p></form><aside class="order-summary"><p class="eyebrow">YOUR SELECTION</p><h2>Order summary <span>${products.length.toString().padStart(2,'0')}</span></h2><div class="summary-items">${products.map(p=>`<div class="summary-item">${img(p.image,p.title)}<div><strong>${escapeHtml(p.title)}</strong><span>${escapeHtml(p.category)} · ${escapeHtml(p.condition)}</span></div><b>${money(p.priceCents)}</b><button class="remove-cart-item" type="button" data-action="remove-cart" data-id="${p.id}" aria-label="Remove ${escapeHtml(p.title)}">Remove</button></div>`).join('')}</div><div class="summary-total"><span>Subtotal</span><strong>${money(subtotal)}</strong></div><div class="summary-total"><span>Delivery fee</span><span>To be confirmed</span></div><div class="summary-total summary-grand"><span>Estimated total</span><strong>${money(subtotal)}<small> + any confirmed delivery fee</small></strong></div><div class="summary-safe">${icon('shield',18)}<span>Clear product information and administrator-verified payment records.</span></div></aside></div></main>`;
}

async function customerAccountPage(){
  if(!state.user)return authPage(false);
  const {orders}=await api('/api/orders');
  const statusNames={awaiting_quote:'Delivery quote pending',pending_payment:'Awaiting payment',payment_review:'Payment under review',confirmed:'Confirmed',processing:'Processing',ready_for_pickup:'Ready for pickup',out_for_delivery:'Out for delivery',delivered:'Delivered',completed:'Completed',cancelled:'Cancelled',return_requested:'Return requested',returned:'Returned',refunded:'Refund recorded'};
  return `<main class="page-container account-page"><div class="breadcrumb"><a href="/" data-link>Home</a><span>/</span><span>My account</span></div><div class="account-heading"><div><p class="eyebrow">YOUR FLIP IT SPACE</p><h1>Good to see you,<br><em>${escapeHtml(state.user.name.split(' ')[0])}.</em></h1><p>Keep your details up to date and follow your finds from checkout to delivery.</p></div><button class="button button-outline" data-action="logout">Sign out ${icon('logout',16)}</button></div><div class="account-grid"><section class="account-panel"><div class="panel-heading"><div><p class="eyebrow">YOUR DETAILS</p><h2>Personal information</h2></div></div><form id="profile-form" class="form-stack"><label>Full name<input name="name" required value="${escapeHtml(state.user.name)}"></label><label>Email address<input value="${escapeHtml(state.user.email)}" disabled></label><label>Contact number<input name="phone" value="${escapeHtml(state.user.phone||'')}" placeholder="09XX XXX XXXX"></label><label>Default address<textarea name="address" rows="3" placeholder="Your address">${escapeHtml(state.user.address||'')}</textarea></label><button class="button button-primary" type="submit">Save details</button></form></section><section class="account-panel orders-panel"><div class="panel-heading"><div><p class="eyebrow">YOUR RECENT ACTIVITY</p><h2>Order history <span class="count-chip">${orders.length}</span></h2></div><a href="/shop" data-link class="text-link">Shop more ${icon('arrow',14)}</a></div>${orders.length?`<div class="order-list">${orders.map(o=>`<a class="order-row" href="/orders/${o.id}" data-link><div><strong>${escapeHtml(o.orderNo)}</strong><span>${dateFormat(o.placedAt)} · ${o.items.length} ${o.items.length===1?'item':'items'}</span></div><div class="order-row-end"><span class="status-pill status-${o.status}">${escapeHtml(statusNames[o.status]||o.status)}</span><strong>${o.totalCents===null?'Fee pending':money(o.totalCents)}</strong></div></a>`).join('')}</div>`:`<div class="mini-empty"><p>You haven't placed an order yet.</p><a href="/shop" data-link>Find your first piece ${icon('arrow',14)}</a></div>`}</section></div></main>`;
}

async function customerOrderPage(id){
  if(!state.user)return authPage(false);
  const {order:o}=await api(`/api/orders/${id}`);
  const stages=['pending_payment','confirmed','processing','out_for_delivery','delivered'];
  const statusNames={awaiting_quote:'Delivery quote pending',pending_payment:'Awaiting payment',payment_review:'Payment under review',confirmed:'Confirmed',processing:'Processing',ready_for_pickup:'Ready for pickup',out_for_delivery:'Out for delivery',delivered:'Delivered',completed:'Completed',cancelled:'Cancelled',return_requested:'Return requested',returned:'Returned',refunded:'Refund recorded'};
  const canPay=o.status==='pending_payment'&&o.totalCents!==null;
  const canReturn=['delivered','completed'].includes(o.status);
  return `<main class="page-container order-detail-page"><div class="breadcrumb"><a href="/account" data-link>My account</a><span>/</span><span>${escapeHtml(o.orderNo)}</span></div><div class="order-detail-heading"><div><p class="eyebrow">ORDER DETAILS</p><h1>${escapeHtml(o.orderNo)}</h1><p>Placed ${dateFormat(o.placedAt)}</p></div><span class="status-pill status-${o.status}">${escapeHtml(statusNames[o.status]||o.status)}</span></div><div class="order-detail-grid"><section class="account-panel"><div class="panel-heading"><div><p class="eyebrow">YOUR ITEMS</p><h2>What you found</h2></div></div><div class="summary-items">${o.items.map(p=>`<div class="summary-item">${img(p.image,p.title)}<div><strong>${escapeHtml(p.title)}</strong><span>${escapeHtml(p.sku)}</span></div><b>${money(p.priceCents)}</b></div>`).join('')}</div><div class="summary-total"><span>Subtotal</span><strong>${money(o.subtotalCents)}</strong></div><div class="summary-total"><span>${escapeHtml(o.fulfillment)}</span><span>${o.deliveryFeeCents===null?'To be confirmed':money(o.deliveryFeeCents)}</span></div><div class="summary-total summary-grand"><span>Total</span><strong>${o.totalCents===null?'Awaiting delivery quote':money(o.totalCents)}</strong></div><div class="order-meta"><div><span>Recipient</span><strong>${escapeHtml(o.recipientName)}</strong></div><div><span>Contact</span><strong>${escapeHtml(o.phone)}</strong></div>${o.address?`<div><span>Delivery address</span><strong>${escapeHtml(o.address)}</strong></div>`:''}<div><span>Fulfillment</span><strong>${escapeHtml(o.fulfillment)}</strong></div></div>${o.delivery?.trackingNumber?`<div class="tracking-box"><span class="detail-label">TRACKING NUMBER</span><strong>${escapeHtml(o.delivery.trackingNumber)}</strong><span>${escapeHtml(o.delivery.courier||'Courier to be confirmed')}</span></div>`:''}${o.delivery?.pickupInstructions?`<div class="tracking-box"><span class="detail-label">PICKUP INFORMATION</span><p>${escapeHtml(o.delivery.pickupInstructions)}</p></div>`:''}</section><aside class="order-actions-column"><section class="account-panel"><p class="eyebrow">ORDER PROGRESS</p><h2>Where things stand</h2><div class="progress-list">${[['confirmed','Order confirmed'],['processing','Being prepared'],[o.fulfillmentCode==='store_pickup'?'ready_for_pickup':'out_for_delivery',o.fulfillmentCode==='store_pickup'?'Ready for pickup':'Out for delivery'],['delivered','Delivered']].map(([s,label],i)=>`<div class="progress-item ${['confirmed','processing','ready_for_pickup','out_for_delivery','delivered','completed'].includes(o.status)&&(['confirmed','processing','ready_for_pickup','out_for_delivery','delivered'].indexOf(o.status)>=['confirmed','processing','ready_for_pickup','out_for_delivery','delivered'].indexOf(s)||o.status==='completed')?'is-done':''}"><span class="progress-dot">${icon('check',12)}</span><div><strong>${label}</strong><span>${i===0&&o.status==='payment_review'?'Waiting for payment verification':'Status updates appear here when confirmed by the administrator.'}</span></div></div>`).join('')}</div>${o.status==='awaiting_quote'?`<p class="inline-notice">Your delivery fee is not yet set. The administrator will update the order total before payment can be submitted.</p>`:''}${canPay?`<form id="payment-form" class="form-stack compact-form"><p class="eyebrow">PAYMENT SUBMISSION</p><h3>Submit payment details</h3><label>Payment option<select name="paymentMethodId" required>${(state.bootstrap?.paymentMethods||[]).map(p=>`<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}</select></label><div class="payment-instructions">${escapeHtml(state.bootstrap?.paymentMethods?.[0]?.instructions||'Payment instructions must be confirmed by the administrator.')}</div><label>Reference / submission note<input name="reference" required minlength="4" placeholder="Enter your reference or note"></label><label>Additional note<textarea name="notes" rows="2" placeholder="Optional"></textarea></label><button class="button button-primary button-full" type="submit">Submit for verification</button><small>Recording payment details does not transfer money. An administrator must verify the submission.</small></form>`:''}${canReturn?`<form id="return-form" class="form-stack compact-form"><p class="eyebrow">RETURN REQUEST</p><h3>Need to request a return?</h3><fieldset class="return-item-choices"><legend>Select the item(s) you want to return</legend>${o.items.map(p=>`<label><input type="checkbox" name="productIds" value="${p.productId}"><span>${escapeHtml(p.title)} <small>${money(p.priceCents)}</small></span></label>`).join('')}</fieldset><label>Reason<select name="reason" required><option value="">Select a reason</option><option>Item differs from its listing</option><option>Item arrived damaged</option><option>Incorrect item received</option><option>Other concern</option></select></label><label>Tell us more<textarea name="details" rows="3" placeholder="Describe the issue"></textarea></label><button class="button button-outline button-full" type="submit">Submit return request</button><small>Return requests are reviewed by the administrator. Eligibility and refund decisions follow the business policy.</small></form>`:''}${o.returns?.length?`<div class="payment-state"><span class="detail-label">RETURN REQUESTS</span>${o.returns.map(r=>`<p><strong>${escapeHtml(r.status.replaceAll('_',' '))}</strong> · ${escapeHtml(r.reason)} · ${dateFormat(r.created_at)}</p>`).join('')}</div>`:''}${o.payment?`<div class="payment-state"><span class="detail-label">PAYMENT STATUS</span><strong>${escapeHtml(o.payment.status.replace('_',' '))}</strong><span>${escapeHtml(o.payment.method)} · ${escapeHtml(o.payment.reference)}</span></div>`:''}</section></aside></div></main>`;
}

function adminSidebar(active){
  const nav=[['/admin','Overview','chart'],['/admin/products','Products & inventory','box'],['/admin/orders','Orders & fulfillment','bag'],['/admin/returns','Returns & refunds','refresh'],['/admin/customers','Customers','users'],['/admin/reports','Reports','chart'],['/admin/settings','Store settings','settings'],['/admin/activity','Activity log','clock']];
  return `<aside class="admin-sidebar"><div class="admin-brand-row">${logo()}<span class="admin-label">ADMIN</span></div><div class="admin-profile"><div class="admin-avatar">${escapeHtml((state.user?.name||'A').split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase())}</div><div><strong>${escapeHtml(state.user?.name||'Administrator')}</strong><span>Administrator</span></div></div><p class="admin-nav-label">WORKSPACE</p><nav class="admin-nav">${nav.map(([path,label,ic])=>`<a href="${path}" data-link class="${active===path?'active':''}">${icon(ic,17)}<span>${label}</span>${path==='/admin/orders'?'':path==='/admin/returns'?'':''}</a>`).join('')}</nav><div class="admin-sidebar-bottom"><a href="/" data-link>${icon('arrow',16)}<span>View storefront</span></a><button type="button" data-action="logout" aria-label="Sign out of administrator account">${icon('logout',16)}<span>Sign out</span></button></div></aside>`;
}
function adminShell(content,active){
  shell(`<div class="admin-layout">${adminSidebar(active)}<div class="admin-main"><header class="admin-topbar"><div><span class="admin-mobile-label">FLIP IT / ADMIN</span><strong>${escapeHtml(active==='/admin'?'Overview':active.split('/').pop().replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()))}</strong></div><div class="admin-topbar-right"><span class="admin-top-status"><i></i> Local workspace</span><a href="/" data-link>Storefront ↗</a><button type="button" class="admin-signout-button" data-action="logout" aria-label="Sign out of administrator account">${icon('logout',15)}<span>Sign out</span></button></div></header><main class="admin-content">${content}</main><footer class="admin-footer">FLIP IT ADMINISTRATION <span>·</span> LOCAL MANAGEMENT CONSOLE</footer></div></div>`,{admin:true});
}
function statCard(label,value,sub,iconName){return `<div class="stat-card"><div class="stat-card-top"><span>${label}</span><span class="stat-icon">${icon(iconName,17)}</span></div><strong>${value}</strong><small>${sub}</small></div>`;}
async function adminDashboard(){
  const {metrics,recentOrders,categoryCounts}=await api('/api/admin/metrics');currentAdminData={metrics,recentOrders,categoryCounts};
  const statusText=o=>o.status.replaceAll('_',' ');
  const max=Math.max(1,...categoryCounts.map(c=>c.count));
  adminShell(`<div class="admin-welcome"><div><p class="eyebrow">BUSINESS OVERVIEW</p><h1>Good morning, ${escapeHtml(state.user.name.split(' ')[0])}.</h1><p>Here's the current picture of your FLIP IT store.</p></div><a href="/admin/products?new=1" class="button button-primary" data-link>${icon('plus',16)} Add a product</a></div><div class="admin-stat-grid">${statCard('Listed products',metrics.products,'Across all active records','box')}${statCard('Available now',metrics.available,'Ready to be ordered','check')}${statCard('Orders',metrics.orders,'All recorded orders','bag')}${statCard('Recorded sales',money(metrics.revenueCents),'Verified payments only','chart')}</div>${(metrics.needsPaymentReview||metrics.openReturns)?`<div class="admin-alert-strip">${metrics.needsPaymentReview?`<a href="/admin/orders" data-link><b>${metrics.needsPaymentReview}</b> payment${metrics.needsPaymentReview>1?'s':''} awaiting verification →</a>`:''}${metrics.openReturns?`<a href="/admin/returns" data-link><b>${metrics.openReturns}</b> return${metrics.openReturns>1?'s':''} need attention →</a>`:''}</div>`:''}<div class="admin-dashboard-grid"><section class="admin-panel"><div class="admin-panel-heading"><div><p class="eyebrow">LATEST ACTIVITY</p><h2>Recent orders</h2></div><a href="/admin/orders" data-link>View all ${icon('arrow',14)}</a></div>${recentOrders.length?`<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th></tr></thead><tbody>${recentOrders.map(o=>`<tr><td><b>${escapeHtml(o.orderNo)}</b><small>${dateFormat(o.placedAt)}</small></td><td>${escapeHtml(o.customer.name)}</td><td>${o.totalCents===null?'Pending quote':money(o.totalCents)}</td><td><span class="status-pill status-${o.status}">${escapeHtml(statusText(o))}</span></td></tr>`).join('')}</tbody></table></div>`:`<div class="admin-empty">No orders have been placed yet.</div>`}</section><section class="admin-panel"><div class="admin-panel-heading"><div><p class="eyebrow">STOCK SNAPSHOT</p><h2>By category</h2></div><a href="/admin/products" data-link>Inventory ${icon('arrow',14)}</a></div><div class="category-bars">${categoryCounts.map(c=>`<div class="category-bar"><div><span>${escapeHtml(c.name)}</span><b>${c.count}</b></div><div class="bar-track"><i style="width:${Math.round(c.count/max*100)}%"></i></div></div>`).join('')}</div><div class="inventory-quick-links"><div><span>Reserved</span><b>${metrics.reserved}</b></div><div><span>Sold</span><b>${metrics.sold}</b></div><div><span>Customers</span><b>${metrics.customers}</b></div></div></section></div><div class="admin-data-note">Sample products and grading labels are clearly marked as demonstration records. Replace them with approved FLIP IT inventory and grading criteria before launch.</div>`,'/admin');
}

async function adminProductsPage(){
  const [{products},{categories},{grades}]=await Promise.all([api('/api/admin/products'),api('/api/admin/categories'),api('/api/admin/grades')]);
  currentAdminData={products,categories,grades};
  const productRows=products.map(p=>`<tr><td><div class="product-admin-cell">${img(p.image,p.title)}<div><b>${escapeHtml(p.title)}</b><small>${escapeHtml(p.sku)}</small></div></div></td><td>${escapeHtml(p.category)}</td><td>${escapeHtml(p.condition)}</td><td>${money(p.priceCents)}</td><td><span class="status-pill status-${p.status}">${escapeHtml(p.status)}</span></td><td><div class="table-actions"><button class="icon-button" data-action="edit-product" data-id="${p.id}" aria-label="Edit product">${icon('edit',16)}</button><button class="icon-button" data-action="archive-product" data-id="${p.id}" ${['sold','reserved','archived'].includes(p.status)?'disabled':''} aria-label="Archive product">${icon('archive',16)}</button></div></td></tr>`).join('');
  const defaultCategoryId=categories.find(c=>c.active)?.id;
  const defaultGradeId=grades.find(g=>g.active)?.id;
  const categoryOptions=categories.map(c=>`<option value="${c.id}" data-active="${c.active?'1':'0'}" ${c.id===defaultCategoryId?'selected':''}>${escapeHtml(c.name)}${c.active?'':' (inactive)'}</option>`).join('');
  const gradeOptions=grades.map(g=>`<option value="${g.id}" data-active="${g.active?'1':'0'}" ${g.id===defaultGradeId?'selected':''}>${escapeHtml(g.label)}${g.active?'':' (inactive)'}</option>`).join('');
  adminShell(`<div class="admin-page-heading"><div><p class="eyebrow">CATALOG MANAGEMENT</p><h1>Products & inventory</h1><p>Add, update and manage each individually listed product.</p></div><button class="button button-primary" data-action="new-product">${icon('plus',16)} Add product</button></div><section class="admin-panel product-editor-panel" id="product-editor" hidden><div class="admin-panel-heading"><div><p class="eyebrow">PRODUCT RECORD</p><h2 id="product-editor-title">Add a product</h2></div><button type="button" class="icon-button" data-action="close-editor" aria-label="Close">${icon('close',18)}</button></div><form id="product-form" class="admin-form-grid" novalidate><input type="hidden" name="id"><label>Product name<input name="title" required minlength="3" placeholder="e.g. Everyday cotton overshirt"></label><label>SKU <span class="optional-label">Auto-generated if blank</span><input name="sku" maxlength="40" placeholder="FIT-0009"></label><label>Category<select name="categoryId" required>${categoryOptions}</select></label><label>Condition grade<select name="conditionGradeId" required>${gradeOptions}</select></label><label>Price (PHP)<input name="price" type="number" min="0" step="0.01" required placeholder="0.00"></label><label>Status<select name="status"><option value="available">Available</option><option value="draft">Draft</option><option value="unavailable">Unavailable</option><option value="reserved">Reserved</option><option value="sold">Sold</option><option value="archived">Archived</option></select></label><label class="span-two">Description<textarea name="description" rows="3" placeholder="Describe the item"></textarea></label><label class="span-two">Inspection & refurbishment notes<textarea name="refurbishmentNotes" rows="2" placeholder="Record the cleaning, repair or inspection notes"></textarea></label><label class="span-two upload-field">Product photo <span class="optional-label">JPEG, PNG or WebP · max 5 MB</span><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"><span class="photo-preview" id="photo-preview">No new photo selected</span></label><div class="form-actions span-two"><button class="button button-primary" type="submit">Save product</button><button class="button button-muted" type="button" data-action="close-editor">Cancel</button><span id="product-form-feedback" class="form-feedback" role="status" aria-live="polite"></span></div></form></section><div class="admin-filter-row"><div class="admin-search">${icon('search',16)}<input id="product-search" placeholder="Search by name or SKU"></div><span>${products.length} records</span></div><section class="admin-panel"><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Condition</th><th>Price</th><th>Availability</th><th>Actions</th></tr></thead><tbody id="product-table-body">${productRows||'<tr><td colspan="6" class="table-empty">No product records found.</td></tr>'}</tbody></table></div></section><div class="admin-data-note">Seeded example listings are marked as demonstration records. Update descriptions, photos, condition grades and prices to match actual inspected inventory.</div>`,'/admin/products');

  // Bind product saving directly to this form. This avoids depending on the global
  // delegated submit handler and makes the save path explicit after SPA re-renders.
  const productForm = document.querySelector('#product-form');
  if (productForm) {
    productForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await saveProductForm(productForm);
    });
  }
}

async function adminOrdersPage(){
  const {orders}=await api('/api/admin/orders');currentAdminData.orders=orders;
  const statusOptions=['awaiting_quote','pending_payment','payment_review','confirmed','processing','ready_for_pickup','out_for_delivery','delivered','completed','cancelled'];
  const rows=orders.map(o=>`<tr><td><b>${escapeHtml(o.orderNo)}</b><small>${dateFormat(o.placedAt)}</small></td><td>${escapeHtml(o.customer.name)}<small>${escapeHtml(o.customer.email)}</small></td><td>${o.items.length} item${o.items.length===1?'':'s'}<small>${escapeHtml(o.fulfillment)}</small></td><td>${o.totalCents===null?'Quote pending':money(o.totalCents)}</td><td><span class="status-pill status-${o.status}">${escapeHtml(o.status.replaceAll('_',' '))}</span></td><td><button class="button button-small button-outline" data-action="toggle-order" data-id="${o.id}">Manage</button></td></tr><tr class="order-manage-row" id="order-manage-${o.id}" hidden><td colspan="6"><div class="order-manage-card"><div><h3>${escapeHtml(o.orderNo)}</h3><p>${o.items.map(i=>escapeHtml(i.title)).join(' · ')}</p><p>${escapeHtml(o.customer.name)} · ${escapeHtml(o.customer.email)} · ${escapeHtml(o.phone)}</p></div><form class="order-manage-form" data-order-id="${o.id}"><label>Order status<select name="status">${statusOptions.map(s=>`<option value="${s}" ${o.status===s?'selected':''}>${s.replaceAll('_',' ')}</option>`).join('')}</select></label><label>Delivery fee (PHP) <span class="optional-label">Leave blank if not yet quoted</span><input name="deliveryFee" type="number" min="0" step="0.01" value="${o.deliveryFeeCents===null?'':(o.deliveryFeeCents/100).toFixed(2)}"></label><label>Courier / handler<input name="courier" value="${escapeHtml(o.delivery?.courier||'')}"></label><label>Tracking number<input name="trackingNumber" value="${escapeHtml(o.delivery?.trackingNumber||'')}"></label><label>Scheduled date<input name="scheduledAt" type="date" value="${o.delivery?.scheduledAt?escapeHtml(o.delivery.scheduledAt.slice(0,10)):''}"></label><label>Pickup instructions<input name="pickupInstructions" value="${escapeHtml(o.delivery?.pickupInstructions||'')}"></label><label class="span-two">Customer-facing admin note<textarea name="adminNote" rows="2">${escapeHtml(o.adminNote||'')}</textarea></label><label class="span-two">Internal delivery notes<textarea name="deliveryNotes" rows="2">${escapeHtml(o.delivery?.adminNotes||'')}</textarea></label><div class="form-actions span-two"><button class="button button-primary" type="submit">Save order updates</button><span class="form-feedback"></span></div></form>${o.payment?`<div class="payment-review-box"><div><b>Payment submission</b><span>${escapeHtml(o.payment.method)} · ${escapeHtml(o.payment.reference)} · ${money(o.payment.amountCents)}</span><small>${escapeHtml(o.payment.notes||'No additional note.')}</small><span class="status-pill status-${o.payment.status}">${escapeHtml(o.payment.status)}</span></div>${o.payment.status==='under_review'?`<div class="payment-review-actions"><button class="button button-small button-primary" data-action="verify-payment" data-id="${o.id}" data-status="verified">Verify payment</button><button class="button button-small button-muted" data-action="verify-payment" data-id="${o.id}" data-status="rejected">Reject</button></div>`:''}</div>`:`<div class="payment-review-box no-payment"><span>No payment submission recorded.</span></div>`}</div></td></tr>`).join('');
  adminShell(`<div class="admin-page-heading"><div><p class="eyebrow">ORDER DESK</p><h1>Orders & fulfillment</h1><p>Verify payment before confirming orders for fulfillment.</p></div><span class="admin-count-label">${orders.length} total orders</span></div><div class="admin-filter-row"><div class="admin-search">${icon('search',16)}<input id="order-search" placeholder="Search order, customer or email"></div><span>Payment verification is manual</span></div><section class="admin-panel"><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Items / method</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody id="order-table-body">${rows||'<tr><td colspan="6" class="table-empty">No orders yet.</td></tr>'}</tbody></table></div></section><div class="admin-data-note">Delivery pricing and logistics details are not assumed. Add the confirmed fee, courier, tracking or pickup instructions before changing the relevant order status.</div>`,'/admin/orders');
}

async function adminReturnsPage(){
  const {returns}=await api('/api/admin/returns');const grades=(await api('/api/admin/grades')).grades;
  currentAdminData={returns,grades};
  const cards=returns.map(r=>`<article class="return-card"><div class="return-card-head"><div><p class="eyebrow">RETURN ${String(r.id).padStart(4,'0')}</p><h3>${escapeHtml(r.order_no)}</h3><span>${escapeHtml(r.customer_name)} · ${escapeHtml(r.customer_email)}</span></div><span class="status-pill status-${r.status}">${escapeHtml(r.status.replaceAll('_',' '))}</span></div><div class="return-product-line"><strong>${escapeHtml((r.items||[]).map(item=>item.title_snapshot).join(', ')||'Order items')}</strong><span>${dateFormat(r.created_at)}</span></div><p class="return-reason"><b>${escapeHtml(r.reason)}</b><br>${escapeHtml(r.details||'No additional details supplied.')}</p>${r.admin_note?`<p class="return-note">Previous note: ${escapeHtml(r.admin_note)}</p>`:''}<form class="return-manage-form" data-return-id="${r.id}"><div class="return-fields"><label>Review status<select name="status"><option value="approved">Approve for return inspection</option><option value="rejected">Reject request</option><option value="inspection">Received / under inspection</option><option value="sellable">Re-inspected — sellable</option><option value="not_sellable">Re-inspected — not sellable</option><option value="refund_recorded">Refund recorded</option></select></label><label>Re-inspected grade<select name="conditionGradeId"><option value="">Select grade if sellable</option>${grades.filter(g=>g.active).map(g=>`<option value="${g.id}">${escapeHtml(g.label)}</option>`).join('')}</select></label></div><div class="return-fields"><label>Refund amount (PHP) <span class="optional-label">Only for refund record</span><input name="refundAmount" type="number" min="0" step="0.01"></label><label>Refund method / reference<input name="refundMethod" placeholder="Method or note" ></label></div><label>Administrator note<textarea name="adminNote" rows="2" placeholder="Review details and re-inspection findings">${escapeHtml(r.admin_note||'')}</textarea></label><button class="button button-outline button-small" type="submit">Update return</button><span class="form-feedback"></span></form></article>`).join('');
  adminShell(`<div class="admin-page-heading"><div><p class="eyebrow">AFTER-SALES DESK</p><h1>Returns & refunds</h1><p>Review requests, record re-inspection and update inventory outcomes.</p></div><span class="admin-count-label">${returns.filter(r=>['pending','approved','inspection'].includes(r.status)).length} open requests</span></div>${cards?`<div class="return-grid">${cards}</div>`:`<div class="admin-panel admin-empty-large">No return requests have been submitted.</div>`}<div class="admin-data-note">Mark an item sellable only after re-inspection and re-grading. The website records a refund but does not send money or connect to a payment gateway.</div>`,'/admin/returns');
}

async function adminCustomersPage(){
  const {customers}=await api('/api/admin/customers');currentAdminData.customers=customers;
  adminShell(`<div class="admin-page-heading"><div><p class="eyebrow">CUSTOMER RECORDS</p><h1>Customers</h1><p>Customer details and order history summaries.</p></div><span class="admin-count-label">${customers.length} customers</span></div><div class="admin-filter-row"><div class="admin-search">${icon('search',16)}<input id="customer-search" placeholder="Search name or email"></div></div><section class="admin-panel"><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Customer</th><th>Contact</th><th>Address</th><th>Orders</th><th>Recorded value</th><th>Joined</th></tr></thead><tbody id="customer-table-body">${customers.map(c=>`<tr><td><b>${escapeHtml(c.name)}</b><small>#${c.id}</small></td><td>${escapeHtml(c.email)}<small>${escapeHtml(c.phone||'No phone recorded')}</small></td><td>${escapeHtml(c.address||'Not provided')}</td><td>${c.order_count}</td><td>${money(c.value_cents)}</td><td>${dateFormat(c.created_at)}</td></tr>`).join('')||'<tr><td colspan="6" class="table-empty">No customer accounts yet.</td></tr>'}</tbody></table></div></section><div class="admin-data-note">Customer information is visible only to administrators in this protected area.</div>`,'/admin/customers');
}

async function adminReportsPage(){
  const {sales,inventory,bestSellers}=await api('/api/admin/reports');currentAdminData={sales,inventory,bestSellers};
  const max=Math.max(1,...sales.map(s=>s.revenue_cents));
  adminShell(`<div class="admin-page-heading"><div><p class="eyebrow">BUSINESS INTELLIGENCE</p><h1>Sales & inventory reports</h1><p>Figures are generated from orders with verified payments.</p></div></div><div class="report-grid"><section class="admin-panel report-panel"><div class="admin-panel-heading"><div><p class="eyebrow">REVENUE OVER TIME</p><h2>Monthly recorded sales</h2></div></div>${sales.length?`<div class="sales-chart">${sales.map(s=>`<div class="sales-bar-column"><span>${money(s.revenue_cents)}</span><div class="sales-bar-track"><i style="height:${Math.max(5,Math.round(s.revenue_cents/max*100))}%"></i></div><small>${escapeHtml(s.month)}</small></div>`).join('')}</div>`:`<div class="admin-empty">No verified sales to report yet.</div>`}</section><section class="admin-panel report-panel"><div class="admin-panel-heading"><div><p class="eyebrow">PRODUCT MIX</p><h2>Inventory by category</h2></div></div><div class="report-category-list">${inventory.map(c=>`<div><span>${escapeHtml(c.category)}</span><strong>${c.count}</strong></div>`).join('')||'<p>No inventory records.</p>'}</div></section></div><section class="admin-panel report-panel best-seller-panel"><div class="admin-panel-heading"><div><p class="eyebrow">MOST ORDERED</p><h2>Product movement</h2></div></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Units in orders</th><th>Gross item value</th></tr></thead><tbody>${bestSellers.map(p=>`<tr><td><b>${escapeHtml(p.title)}</b></td><td>${p.units}</td><td>${money(p.gross_cents)}</td></tr>`).join('')||'<tr><td colspan="3" class="table-empty">No order item history yet.</td></tr>'}</tbody></table></div></section><div class="admin-data-note">Reports use recorded order values and status history. They are not audited accounting statements; fees, shipping expenses and external gateway transactions are not included.</div>`,'/admin/reports');
}

async function adminSettingsPage(){
  const data=await api('/api/admin/settings'),categories=(await api('/api/admin/categories')).categories,grades=(await api('/api/admin/grades')).grades;
  currentAdminData={settings:data.settings,paymentMethods:data.paymentMethods,fulfillmentMethods:data.fulfillmentMethods,categories,grades};
  adminShell(`<div class="admin-page-heading"><div><p class="eyebrow">STORE CONFIGURATION</p><h1>Settings</h1><p>Configure store information, payment options, fulfillment and product classifications.</p></div></div><form id="settings-form" class="admin-panel settings-form"><div class="settings-section-heading"><div><p class="eyebrow">01 / BRAND INFORMATION</p><h2>Store details</h2></div></div><div class="admin-form-grid"><label>Store name<input name="store_name" value="${escapeHtml(data.settings.store_name||'FLIP IT')}"></label><label>Tagline<input name="store_tagline" value="${escapeHtml(data.settings.store_tagline||'')}"></label><label>Contact email<input name="contact_email" type="email" value="${escapeHtml(data.settings.contact_email||'')}"></label><label>Store address<input name="store_address" value="${escapeHtml(data.settings.store_address||'')}"></label><label class="span-two">About the store<textarea name="about_copy" rows="3">${escapeHtml(data.settings.about_copy||'')}</textarea></label></div><div class="settings-section-heading"><div><p class="eyebrow">02 / CUSTOMER PAYMENT OPTIONS</p><h2>Payment methods</h2><p>These options are manual records. No gateway is connected.</p></div></div><div class="settings-method-list">${data.paymentMethods.map(p=>`<div class="settings-method-row"><input type="hidden" name="paymentId" value="${p.id}"><label>Method name<input name="paymentName" value="${escapeHtml(p.name)}"></label><label>Instructions<textarea name="paymentInstructions" rows="2">${escapeHtml(p.instructions||'')}</textarea></label><label class="checkbox-label"><input type="checkbox" name="paymentActive" ${p.active?'checked':''}> Active</label></div>`).join('')}</div><div class="settings-section-heading"><div><p class="eyebrow">03 / FULFILLMENT OPTIONS</p><h2>Delivery & pickup</h2><p>Leave fee blank when it must be confirmed per order.</p></div></div><div class="settings-method-list">${data.fulfillmentMethods.map(m=>`<div class="settings-method-row fulfillment-row"><input type="hidden" name="fulfillmentId" value="${m.id}"><label>Method name<input name="fulfillmentName" value="${escapeHtml(m.name)}"></label><label>Description<textarea name="fulfillmentDescription" rows="2">${escapeHtml(m.description||'')}</textarea></label><label>Fee (PHP)<input name="fulfillmentFee" type="number" min="0" step="0.01" value="${m.fee_cents===null?'':(m.fee_cents/100).toFixed(2)}" placeholder="Quote per order"></label><label class="checkbox-label"><input type="checkbox" name="fulfillmentActive" ${m.active?'checked':''}> Active</label></div>`).join('')}</div><button class="button button-primary" type="submit">Save store settings</button><span class="form-feedback" id="settings-feedback"></span></form><section class="admin-panel payment-add-panel"><div class="admin-panel-heading"><div><p class="eyebrow">ADD AN ACCEPTED OPTION</p><h2>Additional payment method</h2><p>Only add a method after its payment instructions have been confirmed.</p></div></div><form id="payment-method-form" class="inline-add-form payment-method-add"><input name="name" required minlength=2 placeholder="e.g. Approved e-wallet"><input name="instructions" placeholder="Customer instructions"><button class="button button-small button-outline">Add method</button></form></section><div class="settings-duo"><section class="admin-panel"><div class="admin-panel-heading"><div><p class="eyebrow">04 / PRODUCT CATEGORIES</p><h2>Categories</h2><p>Edit category details, deactivate categories, or remove unused custom categories.</p></div></div><div class="settings-list category-settings-list">${categories.map(c=>`<div class="settings-list-row"><div class="settings-list-main"><b>${escapeHtml(c.name)}</b><small>${c.active?'Active':'Inactive'} · ${c.product_count||0} product(s)${c.is_system?' · Built-in':''}</small></div><div class="settings-list-actions"><button type="button" class="settings-toggle" data-action="edit-category" data-id="${c.id}">Edit</button><button type="button" class="settings-toggle" data-action="toggle-category" data-id="${c.id}">${c.active?'Deactivate':'Activate'}</button>${c.is_system?'':`<button type="button" class="settings-toggle settings-danger" data-action="delete-category" data-id="${c.id}">Remove</button>`}</div></div>`).join('')||'<div class="settings-list-row"><span>No categories added yet.</span></div>'}</div><form id="category-form" class="inline-add-form category-editor-form"><input type="hidden" name="id" value=""><input name="name" placeholder="New category name" required minlength="2"><input name="description" placeholder="Short description"><div class="category-form-actions"><button class="button button-small button-outline" type="submit">Add category</button><button class="button button-small button-muted" type="button" data-action="cancel-category-edit" hidden>Cancel</button></div></form></section><section class="admin-panel"><div class="admin-panel-heading"><div><p class="eyebrow">05 / CONDITION GRADES</p><h2>Grading labels</h2></div></div><div class="settings-list">${grades.map(g=>`<div><span>${escapeHtml(g.label)}</span><small>${g.is_demo?'Sample label':'Custom label'} · ${g.active?'Active':'Inactive'} <button type="button" class="settings-toggle" data-action="toggle-grade" data-id="${g.id}">${g.active?'Deactivate':'Activate'}</button></small></div>`).join('')}</div><form id="grade-form" class="inline-add-form"><input name="name" placeholder="Code" required><input name="label" placeholder="Grade label" required><input name="description" placeholder="Description"><button class="button button-small button-outline">Add</button></form></section></div><div class="admin-data-note">Seeded condition labels are provisional examples, not confirmed FLIP IT policy. Replace their descriptions and labels with the approved grading framework. Configure accepted payment methods and actual store/pickup details before inviting real customers.</div>`,'/admin/settings');
}

async function adminActivityPage(){
  const {activity}=await api('/api/admin/activity');
  adminShell(`<div class="admin-page-heading activity-page-heading"><div><p class="eyebrow">AUDIT TRAIL</p><h1>System activity</h1><p>Recent account, product, order and store configuration events.</p></div><div class="activity-heading-actions"><span class="admin-count-label">${activity.length} ${activity.length===1?'entry':'entries'} shown</span>${activity.length?'<button type="button" class="settings-toggle settings-danger" data-action="clear-activity-logs">Clear all logs</button>':''}</div></div><section class="admin-panel"><div class="admin-table-wrap"><table class="admin-table activity-table"><thead><tr><th>Event</th><th>Actor</th><th>Record</th><th>Details</th><th>Time (Philippines)</th><th>Actions</th></tr></thead><tbody>${activity.map(a=>`<tr><td><span class="activity-event">${escapeHtml(a.action)}</span></td><td><div class="activity-actor"><strong>${escapeHtml(a.user_name||'System')}</strong>${a.user_email?`<span>${escapeHtml(a.user_email)}</span>`:''}</div></td><td><span class="activity-record-type">${escapeHtml(a.entity_type)}</span>${a.entity_id?`<span class="activity-record-id">#${escapeHtml(a.entity_id)}</span>`:''}</td><td class="activity-details">${escapeHtml(a.details||'—')}</td><td><time class="activity-time" datetime="${escapeHtml(a.created_at||'')}">${dateTimeFormat(a.created_at)}</time></td><td><button type="button" class="settings-toggle settings-danger" data-action="delete-activity-log" data-id="${a.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="6" class="table-empty">No activity recorded.</td></tr>'}</tbody></table></div><p class="activity-retention-note">Delete individual entries or clear the entire log. Log maintenance is not added back into this activity list.</p></section>`, '/admin/activity');
}

async function adminLoginPage(){return authPage(false).replace('WELCOME BACK','ADMINISTRATOR ACCESS').replace('Your next good find awaits.','Sign in to manage FLIP IT.').replace('Join the FLIP IT community and keep track of the pieces you bring home.','Protected access for authorized FLIP IT administrators.').replace('New to FLIP IT? <a href="/register" data-link>Create an account</a>','').replace('<a class="auth-back" href="/" data-link>← Back to the store</a>','<a class="auth-back" href="/" data-link>← Back to the store</a>');}

async function render(){
  if(state.routeBusy)return;state.routeBusy=true;
  try{
    if(!state.bootstrap){const b=await api('/api/bootstrap');state.bootstrap=b;}
    if(!state.user){const me=await api('/api/auth/me');state.user=me.user;state.csrfToken=me.user?.csrfToken||'';}
    const path=location.pathname;
    if(path==='/'){shell(await homePage());}
    else if(path==='/shop'){shell(await shopPage());}
    else if(path.startsWith('/product/')){shell(await productPage(decodeURIComponent(path.split('/')[2]||'')));}
    else if(path==='/login'){
      if(state.user?.role==='admin')shell(adminCustomerAccessPage());
      else if(state.user?.role==='customer'){history.replaceState({},'','/account');shell(await customerAccountPage());}
      else shell(authPage(false));
    }
    else if(path==='/register'){
      if(state.user?.role==='admin')shell(adminCustomerAccessPage());
      else if(state.user?.role==='customer'){history.replaceState({},'','/account');shell(await customerAccountPage());}
      else shell(authPage(true));
    }
    else if(path==='/checkout'){
      if(state.user?.role==='admin')shell(adminCustomerAccessPage());
      else shell(await checkoutPage());
    }
    else if(path==='/account'){
      if(state.user?.role==='admin')shell(adminCustomerAccessPage());
      else shell(await customerAccountPage());
    }
    else if(path.startsWith('/orders/')){
      if(state.user?.role==='admin')shell(adminCustomerAccessPage());
      else shell(await customerOrderPage(Number(path.split('/')[2])));
    }
    else if(path==='/admin/login'){
      // Compatibility alias only. The single administrator entry point is /admin.
      if(state.user?.role==='admin'){history.replaceState({},'','/admin');await adminDashboard();}
      else if(state.user?.role==='customer'){history.replaceState({},'','/account');shell(await customerAccountPage());}
      else{history.replaceState({},'','/admin');shell(await adminLoginPage());}
    }
    else if(path.startsWith('/admin')){
      if(state.user?.role==='customer'){
        history.replaceState({},'','/account');
        shell(await customerAccountPage());
      } else if(!state.user){
        // Keep /admin as the only public administrator entry URL. Preserve an
        // intended admin destination in the query string, never in a public nav link.
        const requested=path==='/admin'?'':path;
        history.replaceState({},'',requested?`/admin?next=${encodeURIComponent(requested)}`:'/admin');
        shell(await adminLoginPage());
      } else if(path==='/admin')await adminDashboard();
      else if(path==='/admin/products'){await adminProductsPage();if(new URLSearchParams(location.search).get('new')==='1')openProductEditor();}
      else if(path==='/admin/orders')await adminOrdersPage();
      else if(path==='/admin/returns')await adminReturnsPage();
      else if(path==='/admin/customers')await adminCustomersPage();
      else if(path==='/admin/reports')await adminReportsPage();
      else if(path==='/admin/settings')await adminSettingsPage();
      else if(path==='/admin/activity')await adminActivityPage();
      else{adminShell('<div class="admin-panel admin-empty-large">This page could not be found.</div>','/admin');}
    }
    else{shell(`<main class="page-container"><div class="empty-state"><h1>We couldn't find that page.</h1><p>Let's get you back to the good finds.</p><a class="button button-primary" href="/shop" data-link>Browse the collection</a></div></main>`);}
  }catch(error){
    console.error(error);shell(`<main class="page-container"><div class="error-state"><p class="eyebrow">A SMALL DETOUR</p><h1>That didn't go as planned.</h1><p>${escapeHtml(error.message)}</p><button class="button button-primary" data-action="retry">Try again</button></div></main>`);
  }finally{state.routeBusy=false;}
}

function setProductOptionAvailability(form, fieldName, selectedId=null){
  const select=form.elements[fieldName];
  if(!select)return;
  for(const option of select.options){
    const inactive=option.dataset.active==='0';
    option.disabled=inactive && Number(option.value)!==Number(selectedId);
  }
  if(selectedId!==null && selectedId!==undefined)select.value=String(selectedId);
}
function setProductStatusOptions(form, selectedStatus='available', isNew=false){
  const select=form.elements.status;
  if(!select)return;
  select.querySelectorAll('option[data-legacy-status]').forEach(option=>option.remove());
  if(isNew){select.value='available';return;}
  if(selectedStatus && !Array.from(select.options).some(option=>option.value===selectedStatus)){
    const option=document.createElement('option');
    option.value=selectedStatus;
    option.textContent=`${selectedStatus.charAt(0).toUpperCase()}${selectedStatus.slice(1)} (current status)`;
    option.dataset.legacyStatus='1';
    select.append(option);
  }
  select.value=selectedStatus||'available';
}
function openProductEditor(){
  const panel=document.querySelector('#product-editor');
  const form=document.querySelector('#product-form');
  if(!panel||!form){toast('The product editor could not be opened. Refresh the page and try again.','error');return;}
  form.reset();
  form.elements.id.value='';
  setProductOptionAvailability(form,'categoryId');
  setProductOptionAvailability(form,'conditionGradeId');
  setProductStatusOptions(form,'available',true);
  const title=document.querySelector('#product-editor-title');
  if(title)title.textContent='Add a product';
  const preview=document.querySelector('#photo-preview');
  if(preview)preview.textContent='No new photo selected';
  const feedback=document.querySelector('#product-form-feedback');
  if(feedback)feedback.textContent='';
  panel.hidden=false;
  panel.scrollIntoView({behavior:'smooth',block:'start'});
  form.querySelector('[name="title"]')?.focus({preventScroll:true});
}

async function signOut(destination='/', successMessage='You have signed out.'){
  const buttons=[...document.querySelectorAll('[data-action="logout"], [data-action="logout-for-customer"]')];
  const labels=buttons.map(button=>({button,label:button.innerHTML}));
  for(const {button} of labels){button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Signing out…';}
  try{
    // The server performs an idempotent same-origin logout and clears the HttpOnly
    // session cookie. We only clear the browser's user state after it confirms.
    await api('/api/auth/logout',{method:'POST',body:{}});
    state.user=null;
    state.csrfToken='';
    currentAdminData={};
    toast(successMessage,'info');
    navigate(destination);
  }catch(error){
    for(const {button,label} of labels){button.disabled=false;button.removeAttribute('aria-busy');button.innerHTML=label;}
    toast(`Could not sign out: ${error.message}`,'error');
  }
}

// SPA navigation keeps the project dependency-free while retaining normal links and browser history.
document.addEventListener('click',async event=>{
  const anchor=event.target.closest('a[data-link]');
  if(anchor && anchor.getAttribute('href')?.startsWith('#'))return;
  if(anchor && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey){event.preventDefault();navigate(anchor.getAttribute('href'));return;}
  const button=event.target.closest('[data-action]');if(!button)return;
  const action=button.dataset.action;
  if(action==='toggle-menu'){document.querySelector('#mobile-nav')?.classList.toggle('is-open');return;}
  if(action==='retry'){render();return;}
  if(action==='remove-cart'){
    const id=Number(button.dataset.id);state.cart=state.cart.filter(item=>item.id!==id);saveCart();toast('Item removed from your bag.');await render();return;
  }
  if(action==='toggle-category'){
    const item=(currentAdminData.categories||[]).find(x=>x.id===Number(button.dataset.id));if(!item)return;
    try{await api(`/api/admin/categories/${item.id}`,{method:'PATCH',body:{name:item.name,description:item.description,active:!item.active}});state.bootstrap=null;toast(item.active?'Category deactivated.':'Category activated.');await adminSettingsPage();}catch(e){toast(e.message,'error');}return;
  }
  if(action==='edit-category'){
    const item=(currentAdminData.categories||[]).find(x=>x.id===Number(button.dataset.id));
    const form=document.querySelector('#category-form');if(!item||!form)return;
    form.elements.id.value=item.id;form.elements.name.value=item.name;form.elements.description.value=item.description||'';
    const submit=form.querySelector('button[type="submit"]');if(submit)submit.textContent='Save changes';
    const cancel=form.querySelector('[data-action="cancel-category-edit"]');if(cancel)cancel.hidden=false;
    form.scrollIntoView({behavior:'smooth',block:'center'});form.elements.name.focus();return;
  }
  if(action==='cancel-category-edit'){
    const form=document.querySelector('#category-form');if(form){form.reset();form.elements.id.value='';const submit=form.querySelector('button[type="submit"]');if(submit)submit.textContent='Add category';const cancel=form.querySelector('[data-action="cancel-category-edit"]');if(cancel)cancel.hidden=true;}return;
  }
  if(action==='delete-category'){
    const id=Number(button.dataset.id),item=(currentAdminData.categories||[]).find(x=>x.id===id);if(!item)return;
    if(!confirm(`Remove the category “${item.name}”? Categories that contain products cannot be permanently removed; you can deactivate those instead.`))return;
    try{const result=await api(`/api/admin/categories/${id}`,{method:'DELETE',body:{}});state.bootstrap=null;toast(result.message||'Category removed.');await adminSettingsPage();}catch(e){toast(e.message,'error');}return;
  }
  if(action==='toggle-grade'){
    const item=(currentAdminData.grades||[]).find(x=>x.id===Number(button.dataset.id));if(!item)return;
    try{await api(`/api/admin/grades/${item.id}`,{method:'PATCH',body:{label:item.label,description:item.description,sortOrder:item.sort_order,active:!item.active}});toast(item.active?'Condition grade deactivated.':'Condition grade activated.');await adminSettingsPage();}catch(e){toast(e.message,'error');}return;
  }
  if(action==='add-cart'){
    const id=Number(button.dataset.id);let p=state.products.find(x=>x.id===id);
    if(!p){const source=currentAdminData.products||[];p=source.find(x=>x.id===id);}
    if(!p){try{const all=await api('/api/products');p=all.products.find(x=>x.id===id);}catch{}}
    if(p){if(state.cart.some(x=>x.id===p.id)){toast('That one is already in your bag.','info');}else{state.cart.push({id:p.id,slug:p.slug,title:p.title,priceCents:p.priceCents,image:p.image,categorySlug:p.categorySlug});saveCart();toast(`${p.title} added to your bag.`);document.querySelectorAll('.cart-count').forEach(el=>el.textContent=cartCount());}}
    else toast('This item is no longer available.','error');return;
  }
  if(action==='logout-for-customer'){
    await signOut('/login?next=%2Faccount','Administrator session ended. Sign in with or create a customer account.');
    return;
  }
  if(action==='logout'){
    await signOut('/','You have signed out.');
    return;
  }
  if(action==='new-product'){openProductEditor();return;}
  if(action==='close-editor'){
    const panel=document.querySelector('#product-editor');if(panel)panel.hidden=true;return;
  }
  if(action==='edit-product'){
    const p=(currentAdminData.products||[]).find(x=>x.id===Number(button.dataset.id));if(!p)return;
    const panel=document.querySelector('#product-editor'),form=document.querySelector('#product-form');
    if(!panel||!form){toast('The product editor could not be opened. Refresh the page and try again.','error');return;}
    form.reset();
    form.elements.id.value=p.id;
    form.elements.title.value=p.title;
    form.elements.sku.value=p.sku;
    setProductOptionAvailability(form,'categoryId',p.categoryId);
    setProductOptionAvailability(form,'conditionGradeId',p.conditionGradeId);
    setProductStatusOptions(form,p.status,false);
    form.elements.price.value=(p.priceCents/100).toFixed(2);
    form.elements.description.value=p.description||'';
    form.elements.refurbishmentNotes.value=p.refurbishmentNotes||'';
    document.querySelector('#product-editor-title').textContent='Edit product';
    document.querySelector('#photo-preview').textContent='Leave empty to keep the current image.';
    const feedback=document.querySelector('#product-form-feedback');if(feedback)feedback.textContent='';
    panel.hidden=false;
    panel.scrollIntoView({behavior:'smooth',block:'start'});
    form.querySelector('[name="title"]')?.focus({preventScroll:true});
    return;
  }
  if(action==='archive-product'){
    const id=Number(button.dataset.id);if(!confirm('Archive this product? It will no longer appear in the storefront.'))return;
    try{await api(`/api/admin/products/${id}/archive`,{method:'POST',body:{}});toast('Product archived.');await adminProductsPage();}catch(e){toast(e.message,'error');}return;
  }
  if(action==='delete-activity-log'){
    const id=Number(button.dataset.id);if(!confirm('Permanently delete this activity entry? This cannot be undone.'))return;
    try{const result=await api(`/api/admin/activity/${id}`,{method:'DELETE',body:{}});toast(result.message||'Activity entry deleted.');await adminActivityPage();}catch(e){toast(e.message,'error');}return;
  }
  if(action==='clear-activity-logs'){
    if(!confirm('Permanently delete ALL activity log entries? This cannot be undone.'))return;
    try{const result=await api('/api/admin/activity',{method:'DELETE',body:{}});toast(result.message||'Activity log cleared.');await adminActivityPage();}catch(e){toast(e.message,'error');}return;
  }
  if(action==='toggle-order'){
    const row=document.querySelector(`#order-manage-${button.dataset.id}`);if(row)row.hidden=!row.hidden;return;
  }
  if(action==='verify-payment'){
    const id=Number(button.dataset.id),status=button.dataset.status;
    const message=status==='verified'?'Verify this payment submission? The product will be marked sold and the order confirmed.':'Reject this payment submission? The customer can submit corrected details.';
    if(!confirm(message))return;
    try{await api(`/api/admin/orders/${id}/payment`,{method:'POST',body:{status}});toast(status==='verified'?'Payment verified. Order confirmed.':'Payment rejected.');await adminOrdersPage();}catch(e){toast(e.message,'error');}return;
  }
});

async function saveProductForm(form) {
  const saveButton = form.querySelector('button[type="submit"]');
  const feedback = form.querySelector('#product-form-feedback');
  const originalLabel = saveButton?.textContent || 'Save product';
  if (saveButton) { saveButton.disabled = true; saveButton.textContent = 'Saving…'; }
  if (feedback) { feedback.textContent = 'Saving product…'; feedback.dataset.state = 'saving'; }

  try {
    const fd = new FormData(form);
    const values = Object.fromEntries(fd.entries());
    const existingId = Number(values.id) || 0;
    const existing = existingId ? (currentAdminData.products || []).find(p => p.id === existingId) : null;
    const title = String(values.title || '').trim();
    const price = Number(values.price);
    const categoryId = Number(values.categoryId) || existing?.categoryId || 0;
    const conditionGradeId = Number(values.conditionGradeId) || existing?.conditionGradeId || 0;
    const status = values.status || existing?.status || 'available';

    if (title.length < 3) throw new Error('Product name must be at least 3 characters.');
    if (values.price === '' || !Number.isFinite(price) || price < 0) throw new Error('Enter a valid product price (zero or more).');
    if (!categoryId) throw new Error('Choose a product category.');
    if (!conditionGradeId) throw new Error('Choose a product condition grade.');

    let imageDataUrl = '';
    const file = form.querySelector('input[name="photo"]')?.files?.[0];
    if (file) imageDataUrl = await fileToDataUrl(file);

    const body = {
      title,
      sku: String(values.sku || '').trim(),
      categoryId,
      conditionGradeId,
      price,
      status,
      description: values.description || '',
      refurbishmentNotes: values.refurbishmentNotes || '',
      imageDataUrl
    };

    if (existingId) {
      body.id = existingId;
      if (existing?.status === 'sold' && body.status === 'available') {
        body.restockConfirmed = confirm('Confirm the returned item has been re-inspected and re-graded before restocking?');
      }
      const result = await api(`/api/admin/products/${existingId}`, { method: 'PATCH', body });
      if (!result.product) throw new Error('The server did not confirm the product update. Refresh the page and check the product list.');
      toast('Product changes saved successfully.');
    } else {
      const result = await api('/api/admin/products', { method: 'POST', body });
      if (!result.product) throw new Error('The server did not confirm the new product. Refresh the page and check the product list.');
      toast('Product added successfully.');
    }

    history.replaceState({}, '', '/admin/products');
    await adminProductsPage();
  } catch (error) {
    console.error('[FLIP IT] Product save failed:', error);
    if (feedback) {
      feedback.textContent = `Save failed: ${error.message || 'Unknown error. Please try again.'}`;
      feedback.dataset.state = 'error';
    }
    toast(error.message || 'Product could not be saved.', 'error');
  } finally {
    // The product form may have been replaced after a successful save. Only re-enable
    // the original button if it is still attached to the page.
    if (saveButton?.isConnected) {
      saveButton.disabled = false;
      saveButton.textContent = originalLabel;
    }
  }
}

document.addEventListener('submit',async event=>{
  const form=event.target;if(!form.matches('form') || form.id==='product-form')return;event.preventDefault();
  const fd=new FormData(form);const values=Object.fromEntries(fd.entries());const button=form.querySelector('button[type="submit"]');const original=button?.textContent;if(button){button.disabled=true;button.dataset.original=original;}
  const feedback=form.querySelector('.form-feedback');if(feedback)feedback.textContent='';
  try{
    if(form.id==='shop-filters'){
      const params=new URLSearchParams();for(const [key,value] of fd)if(value)params.set(key,value);navigate('/shop?'+params.toString());return;
    }
    if(form.id==='auth-form'){
      const register=location.pathname==='/register';
      const result=await api(register?'/api/auth/register':'/api/auth/login',{method:'POST',body:register?{name:values.name,email:values.email,password:values.password,phone:values.phone}:{email:values.email,password:values.password}});
      state.user=result.user;state.csrfToken=result.csrfToken||result.user?.csrfToken||'';
      const next=postLoginDestination(state.user.role, values.next || '');
      toast(register?'Your account is ready.':'Welcome back.');navigate(next);return;
    }
    if(form.id==='checkout-form'){
      if(!values.fulfillmentMethodId)throw new Error('Choose a fulfillment method.');
      const items=state.cart.map(x=>({productId:x.id}));
      const result=await api('/api/orders',{method:'POST',body:{items,fulfillmentMethodId:Number(values.fulfillmentMethodId),recipientName:values.recipientName,phone:values.phone,deliveryAddress:values.deliveryAddress,customerNote:values.customerNote}});
      state.cart=[];saveCart();toast(result.message||'Order placed.');navigate(`/orders/${result.order.id}`);return;
    }
    if(form.id==='profile-form'){
      const result=await api('/api/auth/profile',{method:'PATCH',body:{name:values.name,phone:values.phone,address:values.address}});state.user=result.user;state.csrfToken=result.user.csrfToken||state.csrfToken;toast('Your details have been saved.');shell(await customerAccountPage());return;
    }
    if(form.id==='payment-form'){
      const result=await api(`/api/orders/${location.pathname.split('/')[2]}/payment`,{method:'POST',body:{paymentMethodId:Number(values.paymentMethodId),reference:values.reference,notes:values.notes}});toast(result.message);await render();return;
    }
    if(form.id==='return-form'){
      const result=await api(`/api/orders/${location.pathname.split('/')[2]}/returns`,{method:'POST',body:{reason:values.reason,details:values.details,productIds:fd.getAll('productIds').map(Number)}});toast(result.message);await render();return;
    }
    if(form.id==='product-form'){
      const existingId=Number(values.id)||0;
      const existing=existingId?(currentAdminData.products||[]).find(x=>x.id===existingId):null;
      const title=String(values.title||'').trim();
      const price=Number(values.price);
      const categoryId=Number(values.categoryId)||existing?.categoryId||0;
      const conditionGradeId=Number(values.conditionGradeId)||existing?.conditionGradeId||0;
      const status=values.status||existing?.status||'available';
      if(title.length<3)throw new Error('Product name must be at least 3 characters.');
      if(values.price===''||!Number.isFinite(price)||price<0)throw new Error('Enter a valid product price (zero or more).');
      if(!categoryId)throw new Error('Choose a product category.');
      if(!conditionGradeId)throw new Error('Choose a product condition grade.');
      const saveButton=form.querySelector('button[type="submit"]');
      const productFeedback=form.querySelector('.form-feedback');
      if(productFeedback)productFeedback.textContent='Saving product…';
      if(saveButton){saveButton.disabled=true;saveButton.textContent='Saving…';}
      let imageDataUrl='';
      const file=form.querySelector('input[name="photo"]')?.files?.[0];
      if(file)imageDataUrl=await fileToDataUrl(file);
      const body={title,sku:String(values.sku||'').trim(),categoryId,conditionGradeId,price,status,description:values.description||'',refurbishmentNotes:values.refurbishmentNotes||'',imageDataUrl};
      if(existingId){
        body.id=existingId;
        if(existing?.status==='sold'&&body.status==='available')body.restockConfirmed=confirm('Confirm the returned item has been re-inspected and re-graded before restocking?');
        await api(`/api/admin/products/${existingId}`,{method:'PATCH',body});
        toast('Product changes saved successfully.');
      }else{
        await api('/api/admin/products',{method:'POST',body});
        toast('Product added successfully.');
      }
      history.replaceState({},'', '/admin/products');
      await adminProductsPage();
      return;
    }
    if(form.matches('.order-manage-form')){
      const id=Number(form.dataset.orderId);const body={status:values.status,deliveryFee:values.deliveryFee===''?undefined:values.deliveryFee, courier:values.courier,trackingNumber:values.trackingNumber,scheduledAt:values.scheduledAt,pickupInstructions:values.pickupInstructions,adminNote:values.adminNote,deliveryNotes:values.deliveryNotes};
      await api(`/api/admin/orders/${id}`,{method:'PATCH',body});toast('Order details updated.');await adminOrdersPage();return;
    }
    if(form.matches('.return-manage-form')){
      const id=Number(form.dataset.returnId);const body={status:values.status,conditionGradeId:Number(values.conditionGradeId)||undefined,refundAmount:values.refundAmount,refundMethod:values.refundMethod,refundReference:values.refundReference,adminNote:values.adminNote};
      await api(`/api/admin/returns/${id}`,{method:'PATCH',body});toast('Return record updated.');await adminReturnsPage();return;
    }
    if(form.id==='settings-form'){
      const paymentIds=fd.getAll('paymentId'),paymentNames=fd.getAll('paymentName'),paymentInstructions=fd.getAll('paymentInstructions'),paymentActive=Array.from(form.querySelectorAll('[name="paymentActive"]')).map(x=>x.checked);
      const fulfillmentIds=fd.getAll('fulfillmentId'),fulfillmentNames=fd.getAll('fulfillmentName'),fulfillmentDescriptions=fd.getAll('fulfillmentDescription'),fulfillmentFees=fd.getAll('fulfillmentFee'),fulfillmentActive=Array.from(form.querySelectorAll('[name="fulfillmentActive"]')).map(x=>x.checked);
      const body={store_name:values.store_name,store_tagline:values.store_tagline,contact_email:values.contact_email,store_address:values.store_address,about_copy:values.about_copy,
        paymentMethods:paymentIds.map((id,i)=>({id,name:paymentNames[i],instructions:paymentInstructions[i],active:paymentActive[i],sortOrder:i})),
        fulfillmentMethods:fulfillmentIds.map((id,i)=>({id,name:fulfillmentNames[i],description:fulfillmentDescriptions[i],fee:fulfillmentFees[i],active:fulfillmentActive[i]}))};
      const result=await api('/api/admin/settings',{method:'PATCH',body});toast(result.message);state.bootstrap=null;await adminSettingsPage();return;
    }
    if(form.id==='payment-method-form'){
      await api('/api/admin/payment-methods',{method:'POST',body:{name:values.name,instructions:values.instructions}});toast('Payment option added.');await adminSettingsPage();return;
    }
    if(form.id==='category-form'){
      const id=Number(values.id)||0;
      if(id){await api(`/api/admin/categories/${id}`,{method:'PATCH',body:{name:values.name,description:values.description}});toast('Category updated.');}
      else{await api('/api/admin/categories',{method:'POST',body:{name:values.name,description:values.description}});toast('Category added.');}
      state.bootstrap=null;await adminSettingsPage();return;
    }
    if(form.id==='grade-form'){
      await api('/api/admin/grades',{method:'POST',body:{name:values.name,label:values.label,description:values.description}});toast('Condition grade added.');await adminSettingsPage();return;
    }
  }catch(error){if(feedback)feedback.textContent=error.message;toast(error.message,'error');}
  finally{if(button){button.disabled=false;button.textContent=button.dataset.original||original;}}
});

function fileToDataUrl(file){return new Promise((resolve,reject)=>{if(file.size>5*1024*1024)return reject(new Error('Choose an image smaller than 5 MB.'));if(!['image/jpeg','image/png','image/webp'].includes(file.type))return reject(new Error('Choose a JPEG, PNG or WebP image.'));const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read this image file.'));reader.readAsDataURL(file);});}

document.addEventListener('change',event=>{
  if(event.target.matches('#shop-filters select')){const form=document.querySelector('#shop-filters');const fd=new FormData(form);const params=new URLSearchParams();for(const [k,v] of fd)if(v)params.set(k,v);navigate('/shop?'+params.toString());}
  if(event.target.matches('#product-form [name="photo"]')){const file=event.target.files[0];const preview=document.querySelector('#photo-preview');if(preview)preview.textContent=file?`${file.name} · ${(file.size/1024/1024).toFixed(2)} MB`:'No new photo selected';}
  if(event.target.matches('[name="fulfillmentMethodId"]')){
    const method=state.bootstrap?.fulfillmentMethods.find(m=>m.id===Number(event.target.value));const field=document.querySelector('#delivery-address-field');if(field)field.hidden=!method?.requires_address;
  }
});

document.addEventListener('input',event=>{
  if(event.target.id==='product-search'){
    const q=event.target.value.toLowerCase();document.querySelectorAll('#product-table-body tr:not(.order-manage-row)').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(q));
  }
  if(event.target.id==='order-search'){
    const q=event.target.value.toLowerCase();document.querySelectorAll('#order-table-body tr').forEach(row=>{if(row.classList.contains('order-manage-row'))return;const match=row.textContent.toLowerCase().includes(q);row.hidden=!match;const id=row.querySelector('[data-action="toggle-order"]')?.dataset.id;const details=id&&document.querySelector(`#order-manage-${id}`);if(details&&!match)details.hidden=true;});
  }
  if(event.target.id==='customer-search'){
    const q=event.target.value.toLowerCase();document.querySelectorAll('#customer-table-body tr').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(q));
  }
});

window.addEventListener('popstate',()=>render());

// Display the correct delivery-address controls after the checkout page has rendered.
const originalRender=render;
render().then(()=>{
  const method=document.querySelector('[name="fulfillmentMethodId"]:checked');
  if(method){const selected=state.bootstrap?.fulfillmentMethods.find(m=>m.id===Number(method.value));const field=document.querySelector('#delivery-address-field');if(field)field.hidden=!selected?.requires_address;}
});
