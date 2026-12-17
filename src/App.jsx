import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import './App.css';

const PERSIST_STORAGE_KEY = 'standalone_ecommerce_state_v1';
const FAKESTORE_API = 'https://fakestoreapi.com/products';
const TAX_RATE = 0.08;

function loadPersistedState() {
  try {
    const raw = localStorage.getItem(PERSIST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

const persisted = loadPersistedState();

const initialStoreState = {
  products: {
    items: [],
    status: 'idle', // 'idle' | 'loading' | 'succeeded' | 'failed'
    error: null,
    selectedProductId: null,
  },
  preferences: {
    searchQuery: persisted?.preferences?.searchQuery || '',
    selectedCategory: persisted?.preferences?.selectedCategory || 'all',
    sortBy: persisted?.preferences?.sortBy || 'default',
    promoCode: persisted?.preferences?.promoCode || '',
    discountRate: persisted?.preferences?.discountRate || 0,
  },
  cart: {
    items: Array.isArray(persisted?.cart?.items) ? persisted.cart.items : [],
  },
  auth: {
    user: persisted?.auth?.user || null,
    error: null,
  },
  orders: {
    history: Array.isArray(persisted?.orders?.history)
      ? persisted.orders.history
      : [],
    latestConfirmation: null,
    status: 'idle',
    error: null,
  },
};

function storeReducer(state, action) {
  switch (action.type) {
    case 'products/fetchStart':
      return {
        ...state,
        products: { ...state.products, status: 'loading', error: null },
      };
    case 'products/fetchSuccess':
      return {
        ...state,
        products: {
          ...state.products,
          status: 'succeeded',
          error: null,
          items: action.payload,
        },
      };
    case 'products/fetchError':
      return {
        ...state,
        products: {
          ...state.products,
          status: 'failed',
          error: action.payload,
        },
      };
    case 'products/select':
      return {
        ...state,
        products: { ...state.products, selectedProductId: action.payload },
      };
    case 'products/clearSelected':
      return {
        ...state,
        products: { ...state.products, selectedProductId: null },
      };

    case 'preferences/setSearch':
      return {
        ...state,
        preferences: { ...state.preferences, searchQuery: action.payload },
      };
    case 'preferences/setCategory':
      return {
        ...state,
        preferences: { ...state.preferences, selectedCategory: action.payload },
      };
    case 'preferences/setSort':
      return {
        ...state,
        preferences: { ...state.preferences, sortBy: action.payload },
      };
    case 'preferences/applyPromo': {
      const code = (action.payload || '').trim().toUpperCase();
      if (code === 'SAVE10') {
        return {
          ...state,
          preferences: { ...state.preferences, promoCode: 'SAVE10', discountRate: 0.1 },
        };
      }
      if (code === 'SAVE20') {
        return {
          ...state,
          preferences: { ...state.preferences, promoCode: 'SAVE20', discountRate: 0.2 },
        };
      }
      return {
        ...state,
        preferences: { ...state.preferences, promoCode: '', discountRate: 0 },
      };
    }
    case 'preferences/clearPromo':
      return {
        ...state,
        preferences: { ...state.preferences, promoCode: '', discountRate: 0 },
      };
    case 'preferences/resetFilters':
      return {
        ...state,
        preferences: {
          ...state.preferences,
          searchQuery: '',
          selectedCategory: 'all',
          sortBy: 'default',
        },
      };

    case 'cart/add': {
      const product = action.payload;
      const existing = state.cart.items.find((i) => i.id === product.id);
      const nextItems = existing
        ? state.cart.items.map((i) =>
            i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
          )
        : [
            ...state.cart.items,
            {
              id: product.id,
              title: product.title,
              price: Number(product.price) || 0,
              image: product.image,
              category: product.category,
              quantity: 1,
            },
          ];
      return { ...state, cart: { items: nextItems } };
    }
    case 'cart/updateQty': {
      const { id, quantity } = action.payload;
      const nextItems =
        quantity <= 0
          ? state.cart.items.filter((i) => i.id !== id)
          : state.cart.items.map((i) =>
              i.id === id ? { ...i, quantity } : i
            );
      return { ...state, cart: { items: nextItems } };
    }
    case 'cart/remove':
      return {
        ...state,
        cart: {
          items: state.cart.items.filter((i) => i.id !== action.payload),
        },
      };
    case 'cart/clear':
      return { ...state, cart: { items: [] } };

    case 'auth/login': {
      const { username, password } = action.payload;
      const cleanUser = (username || '').trim();
      if (!cleanUser || !password) {
        return {
          ...state,
          auth: {
            ...state.auth,
            error: 'Please enter both username and password.',
          },
        };
      }
      return {
        ...state,
        auth: { user: { username: cleanUser, role: 'Customer' }, error: null },
      };
    }
    case 'auth/logout':
      return { ...state, auth: { user: null, error: null } };
    case 'auth/clearError':
      return { ...state, auth: { ...state.auth, error: null } };

    case 'orders/checkoutStart':
      return {
        ...state,
        orders: { ...state.orders, status: 'loading', error: null },
      };
    case 'orders/checkoutSuccess':
      return {
        ...state,
        orders: {
          ...state.orders,
          status: 'succeeded',
          error: null,
          history: [action.payload, ...state.orders.history],
          latestConfirmation: action.payload,
        },
      };
    case 'orders/checkoutError':
      return {
        ...state,
        orders: { ...state.orders, status: 'failed', error: action.payload },
      };
    case 'orders/dismissConfirmation':
      return {
        ...state,
        orders: { ...state.orders, latestConfirmation: null, error: null },
      };

    default:
      return state;
  }
}

function App() {
  const [state, rawDispatch] = useReducer(storeReducer, initialStoreState);

  // Action logger wrapper
  const dispatch = useCallback((action) => {
    if (action?.type) {
      console.log(`[Store Action] ${action.type}`);
    }
    rawDispatch(action);
  }, []);

  const [activeView, setActiveView] = useState('shop'); // 'shop' | 'checkout' | 'orders'
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [promoInput, setPromoInput] = useState(state.preferences.promoCode || '');
  const [promoFeedback, setPromoFeedback] = useState('');
  const [customerName, setCustomerName] = useState(state.auth.user?.username || '');
  const [shippingAddress, setShippingAddress] = useState('');

  const loadProducts = useCallback(async () => {
    dispatch({ type: 'products/fetchStart' });
    try {
      const res = await fetch(FAKESTORE_API);
      if (!res.ok) {
        throw new Error(`Failed to fetch products (Status ${res.status})`);
      }
      const data = await res.json();
      if (!Array.isArray(data)) {
        throw new Error('Unexpected response format from Fake Store API');
      }
      dispatch({ type: 'products/fetchSuccess', payload: data });
    } catch (err) {
      dispatch({
        type: 'products/fetchError',
        payload: err.message || 'Network error while fetching products.',
      });
    }
  }, [dispatch]);

  useEffect(() => {
    if (state.products.status === 'idle') {
      loadProducts();
    }
  }, [state.products.status, loadProducts]);

  useEffect(() => {
    if (state.auth.user?.username && !customerName) {
      setCustomerName(state.auth.user.username);
    }
  }, [state.auth.user, customerName]);

  useEffect(() => {
    try {
      const snapshot = {
        preferences: state.preferences,
        cart: state.cart,
        auth: { user: state.auth.user },
        orders: { history: state.orders.history },
      };
      localStorage.setItem(PERSIST_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage errors
    }
  }, [state.preferences, state.cart, state.auth.user, state.orders.history]);

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(state.products.items.map((p) => p.category).filter(Boolean))
    );
    return ['all', ...unique];
  }, [state.products.items]);

  const visibleProducts = useMemo(() => {
    const { searchQuery, selectedCategory, sortBy } = state.preferences;
    const q = searchQuery.trim().toLowerCase();

    const filtered = state.products.items.filter((p) => {
      const matchesCat =
        selectedCategory === 'all' || p.category === selectedCategory;
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });

    const sorted = [...filtered];
    if (sortBy === 'price-asc') sorted.sort((a, b) => a.price - b.price);
    else if (sortBy === 'price-desc') sorted.sort((a, b) => b.price - a.price);
    else if (sortBy === 'rating-desc') {
      sorted.sort((a, b) => (b.rating?.rate || 0) - (a.rating?.rate || 0));
    }
    return sorted;
  }, [state.products.items, state.preferences]);

  const selectedProduct = useMemo(() => {
    if (!state.products.selectedProductId) return null;
    return (
      state.products.items.find(
        (p) => p.id === state.products.selectedProductId
      ) || null
    );
  }, [state.products.items, state.products.selectedProductId]);

  const pricing = useMemo(() => {
    const items = state.cart.items;
    const discountRate = state.preferences.discountRate;
    const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
    const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const discountAmount = subtotal * discountRate;
    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const taxAmount = discountedSubtotal * TAX_RATE;
    const finalPrice = discountedSubtotal + taxAmount;
    return { totalItems, subtotal, discountAmount, taxAmount, finalPrice };
  }, [state.cart.items, state.preferences.discountRate]);

  const handleLoginSubmit = (e) => {
    e.preventDefault();
    dispatch({
      type: 'auth/login',
      payload: { username: loginUsername, password: loginPassword },
    });
    setLoginPassword('');
  };

  const handleApplyPromo = (e) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (code === 'SAVE10' || code === 'SAVE20') {
      dispatch({ type: 'preferences/applyPromo', payload: code });
      setPromoFeedback(
        `Promo ${code} applied (${code === 'SAVE20' ? '20%' : '10%'} discount).`
      );
    } else {
      dispatch({ type: 'preferences/clearPromo' });
      setPromoFeedback('Invalid code. Try SAVE10 (10%) or SAVE20 (20%).');
    }
  };

  const handleCheckoutSubmit = async (e) => {
    e.preventDefault();
    if (!state.auth.user || state.cart.items.length === 0) return;

    dispatch({ type: 'orders/checkoutStart' });
    await new Promise((r) => setTimeout(r, 500));

    if (!customerName.trim() || !shippingAddress.trim()) {
      dispatch({
        type: 'orders/checkoutError',
        payload: 'Customer name and shipping address are required.',
      });
      return;
    }

    const orderObj = {
      orderId: `ORD-${Date.now().toString().slice(-6)}`,
      createdAt: new Date().toLocaleString('en-GB'),
      status: 'Confirmed',
      customerName: customerName.trim(),
      shippingAddress: shippingAddress.trim(),
      items: state.cart.items,
      pricing,
      promoCode: state.preferences.promoCode || null,
    };

    dispatch({ type: 'orders/checkoutSuccess', payload: orderObj });
    dispatch({ type: 'cart/clear' });
    dispatch({ type: 'preferences/clearPromo' });
    setPromoInput('');
    setShippingAddress('');
    setActiveView('orders');
  };

  const {
    products,
    preferences: { searchQuery, selectedCategory, sortBy, discountRate },
    cart: { items: cartItems },
    auth: { user: authUser, error: authError },
    orders: {
      history: ordersHistory,
      latestConfirmation,
      status: checkoutStatus,
      error: checkoutError,
    },
  } = state;

  return (
    <div className="rtk-app">
      <header className="rtk-header">
        <div className="rtk-brand">
          <h1>E-Commerce Store</h1>
          <span className="rtk-badge">Zero Extra Packages • Fake Store API</span>
        </div>

        <nav className="rtk-nav">
          <button
            type="button"
            className={activeView === 'shop' ? 'nav-pill active' : 'nav-pill'}
            onClick={() => setActiveView('shop')}
          >
            Storefront
          </button>
          <button
            type="button"
            className={activeView === 'checkout' ? 'nav-pill active' : 'nav-pill'}
            onClick={() => setActiveView('checkout')}
          >
            Checkout ({pricing.totalItems})
          </button>
          <button
            type="button"
            className={activeView === 'orders' ? 'nav-pill active' : 'nav-pill'}
            onClick={() => setActiveView('orders')}
          >
            Orders ({ordersHistory.length})
          </button>
        </nav>

        <div className="rtk-auth-box">
          {authUser ? (
            <>
              <span className="user-pill">Hi, {authUser.username}</span>
              <button
                type="button"
                className="btn-logout-sm"
                onClick={() => {
                  dispatch({ type: 'auth/logout' });
                  if (activeView === 'checkout') setActiveView('shop');
                }}
              >
                Logout
              </button>
            </>
          ) : (
            <span className="guest-pill">Guest Session</span>
          )}
        </div>
      </header>

      <main className="rtk-main">
        {latestConfirmation && (
          <section className="confirmation-banner">
            <div>
              <h3>Order Confirmed — {latestConfirmation.orderId}</h3>
              <p>
                Thank you, <strong>{latestConfirmation.customerName}</strong>! Total
                paid: <strong>${latestConfirmation.pricing.finalPrice.toFixed(2)}</strong>{' '}
                ({latestConfirmation.createdAt})
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => dispatch({ type: 'orders/dismissConfirmation' })}
            >
              Dismiss
            </button>
          </section>
        )}

        {activeView === 'shop' && (
          <div className="shop-grid">
            <div className="catalog-column">
              <section className="panel-card controls-card">
                <div className="controls-row">
                  <input
                    type="search"
                    className="search-input"
                    placeholder="Search products by title, category, or description..."
                    value={searchQuery}
                    onChange={(e) =>
                      dispatch({ type: 'preferences/setSearch', payload: e.target.value })
                    }
                  />

                  <select
                    className="select-input"
                    value={selectedCategory}
                    onChange={(e) =>
                      dispatch({ type: 'preferences/setCategory', payload: e.target.value })
                    }
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat === 'all' ? 'All Categories' : cat}
                      </option>
                    ))}
                  </select>

                  <select
                    className="select-input"
                    value={sortBy}
                    onChange={(e) =>
                      dispatch({ type: 'preferences/setSort', payload: e.target.value })
                    }
                  >
                    <option value="default">Sort: Featured</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="rating-desc">Rating: High to Low</option>
                  </select>

                  <button
                    type="button"
                    className="btn-reset"
                    onClick={() => dispatch({ type: 'preferences/resetFilters' })}
                  >
                    Reset
                  </button>
                </div>
              </section>

              {selectedProduct && (
                <section className="panel-card product-detail-card">
                  <div className="detail-header">
                    <span className="cat-tag">{selectedProduct.category}</span>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => dispatch({ type: 'products/clearSelected' })}
                    >
                      Close Details
                    </button>
                  </div>

                  <div className="detail-body">
                    <img
                      src={selectedProduct.image}
                      alt={selectedProduct.title}
                      className="detail-img"
                    />
                    <div>
                      <h2>{selectedProduct.title}</h2>
                      <p className="rating-line">
                        ⭐ {selectedProduct.rating?.rate ?? 'N/A'} (
                        {selectedProduct.rating?.count ?? 0} reviews)
                      </p>
                      <p className="detail-price">
                        ${Number(selectedProduct.price).toFixed(2)}
                      </p>
                      <p className="detail-desc">{selectedProduct.description}</p>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() =>
                          dispatch({ type: 'cart/add', payload: selectedProduct })
                        }
                      >
                        Add to Cart
                      </button>
                    </div>
                  </div>
                </section>
              )}

              <section className="panel-card">
                <div className="section-head">
                  <h2>Products ({visibleProducts.length})</h2>
                  <button type="button" className="btn-ghost" onClick={loadProducts}>
                    Reload API
                  </button>
                </div>

                {products.status === 'loading' && (
                  <div className="state-box">
                    <div className="spinner" aria-hidden="true"></div>
                    <p>Fetching products from Fake Store API...</p>
                  </div>
                )}

                {products.status === 'failed' && (
                  <div className="error-box" role="alert">
                    <p>{products.error}</p>
                    <button type="button" className="btn-primary" onClick={loadProducts}>
                      Retry
                    </button>
                  </div>
                )}

                {products.status === 'succeeded' && visibleProducts.length === 0 && (
                  <div className="state-box">
                    <p>No products match your search or category filter.</p>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => dispatch({ type: 'preferences/resetFilters' })}
                    >
                      Clear Filters
                    </button>
                  </div>
                )}

                {products.status === 'succeeded' && visibleProducts.length > 0 && (
                  <div className="products-grid">
                    {visibleProducts.map((product) => (
                      <article key={product.id} className="product-card">
                        <img
                          src={product.image}
                          alt={product.title}
                          className="product-img"
                          onClick={() =>
                            dispatch({ type: 'products/select', payload: product.id })
                          }
                        />
                        <span className="cat-tag">{product.category}</span>
                        <h3
                          className="product-title"
                          onClick={() =>
                            dispatch({ type: 'products/select', payload: product.id })
                          }
                        >
                          {product.title}
                        </h3>
                        <div className="product-meta">
                          <strong>${Number(product.price).toFixed(2)}</strong>
                          <span>⭐ {product.rating?.rate ?? 'N/A'}</span>
                        </div>
                        <div className="product-actions">
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() =>
                              dispatch({ type: 'products/select', payload: product.id })
                            }
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() =>
                              dispatch({ type: 'cart/add', payload: product })
                            }
                          >
                            Add to Cart
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <aside className="cart-column">
              <section className="panel-card cart-card">
                <h2>Shopping Cart ({pricing.totalItems})</h2>

                {cartItems.length === 0 ? (
                  <p className="empty-cart-text">
                    Your cart is empty. Add products to calculate totals.
                  </p>
                ) : (
                  <div className="cart-items">
                    {cartItems.map((item) => (
                      <div key={item.id} className="cart-item">
                        <img
                          src={item.image}
                          alt={item.title}
                          className="cart-thumb"
                        />
                        <div className="cart-item-info">
                          <h4>{item.title}</h4>
                          <span className="cart-unit">${item.price.toFixed(2)} each</span>
                          <div className="cart-qty-row">
                            <button
                              type="button"
                              onClick={() =>
                                dispatch({
                                  type: 'cart/updateQty',
                                  payload: { id: item.id, quantity: item.quantity - 1 },
                                })
                              }
                            >
                              −
                            </button>
                            <span>{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() =>
                                dispatch({
                                  type: 'cart/updateQty',
                                  payload: { id: item.id, quantity: item.quantity + 1 },
                                })
                              }
                            >
                              +
                            </button>
                            <button
                              type="button"
                              className="btn-remove-link"
                              onClick={() =>
                                dispatch({ type: 'cart/remove', payload: item.id })
                              }
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                        <strong className="cart-line-total">
                          ${(item.price * item.quantity).toFixed(2)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleApplyPromo} className="promo-form">
                  <input
                    type="text"
                    placeholder="Promo (SAVE10 or SAVE20)"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                  />
                  <button type="submit" className="btn-secondary">
                    Apply
                  </button>
                </form>
                {promoFeedback && <p className="promo-feedback">{promoFeedback}</p>}

                <div className="pricing-summary">
                  <div className="price-row">
                    <span>Subtotal</span>
                    <span>${pricing.subtotal.toFixed(2)}</span>
                  </div>
                  <div className="price-row discount">
                    <span>
                      Discount {discountRate > 0 ? `(${discountRate * 100}%)` : ''}
                    </span>
                    <span>−${pricing.discountAmount.toFixed(2)}</span>
                  </div>
                  <div className="price-row">
                    <span>Tax (8%)</span>
                    <span>+${pricing.taxAmount.toFixed(2)}</span>
                  </div>
                  <div className="price-row final">
                    <strong>Final Price</strong>
                    <strong>${pricing.finalPrice.toFixed(2)}</strong>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-primary full-width"
                  disabled={cartItems.length === 0}
                  onClick={() => setActiveView('checkout')}
                >
                  Proceed to Checkout
                </button>
              </section>
            </aside>
          </div>
        )}

        {activeView === 'checkout' && (
          <section className="panel-card checkout-panel">
            <h2>Checkout Workflow</h2>

            {!authUser ? (
              <div className="protected-login-box">
                <h3>Protected Route: Login Required</h3>
                <p>
                  Sign in to simulate an authenticated session and complete your
                  checkout.
                </p>
                {authError && <p className="error-text">{authError}</p>}

                <form onSubmit={handleLoginSubmit} className="login-inline-form">
                  <input
                    type="text"
                    placeholder="Username (e.g., riya)"
                    value={loginUsername}
                    onChange={(e) => {
                      dispatch({ type: 'auth/clearError' });
                      setLoginUsername(e.target.value);
                    }}
                  />
                  <input
                    type="password"
                    placeholder="Password"
                    value={loginPassword}
                    onChange={(e) => {
                      dispatch({ type: 'auth/clearError' });
                      setLoginPassword(e.target.value);
                    }}
                  />
                  <button type="submit" className="btn-primary">
                    Simulated Login
                  </button>
                </form>
              </div>
            ) : cartItems.length === 0 ? (
              <div className="state-box">
                <p>Your cart is empty. Add items before checking out.</p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setActiveView('shop')}
                >
                  Back to Storefront
                </button>
              </div>
            ) : (
              <form onSubmit={handleCheckoutSubmit} className="checkout-form">
                {checkoutError && <p className="error-text">{checkoutError}</p>}

                <div className="field-group">
                  <label htmlFor="co-name">Customer Name</label>
                  <input
                    id="co-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="co-address">Shipping Address</label>
                  <textarea
                    id="co-address"
                    rows="3"
                    placeholder="Enter delivery address"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    required
                  />
                </div>

                <div className="pricing-summary">
                  <div className="price-row">
                    <span>Items ({pricing.totalItems})</span>
                    <span>${pricing.subtotal.toFixed(2)}</span>
                  </div>
                  <div className="price-row discount">
                    <span>Discount</span>
                    <span>−${pricing.discountAmount.toFixed(2)}</span>
                  </div>
                  <div className="price-row">
                    <span>Tax (8%)</span>
                    <span>+${pricing.taxAmount.toFixed(2)}</span>
                  </div>
                  <div className="price-row final">
                    <strong>Final Payable Amount</strong>
                    <strong>${pricing.finalPrice.toFixed(2)}</strong>
                  </div>
                </div>

                <div className="checkout-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setActiveView('shop')}
                  >
                    Back to Cart
                  </button>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={checkoutStatus === 'loading'}
                  >
                    {checkoutStatus === 'loading' ? 'Placing Order...' : 'Place Order'}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        {activeView === 'orders' && (
          <section className="panel-card">
            <h2>Order History ({ordersHistory.length})</h2>

            {ordersHistory.length === 0 ? (
              <div className="state-box">
                <p>No orders placed yet.</p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setActiveView('shop')}
                >
                  Browse Products
                </button>
              </div>
            ) : (
              <div className="orders-list">
                {ordersHistory.map((ord) => (
                  <div key={ord.orderId} className="order-history-card">
                    <div className="order-card-head">
                      <div>
                        <h3>
                          {ord.orderId} •{' '}
                          <span className="order-status">{ord.status}</span>
                        </h3>
                        <p className="order-meta">
                          Customer: <strong>{ord.customerName}</strong> •{' '}
                          {ord.createdAt}
                        </p>
                        <p className="order-meta">Address: {ord.shippingAddress}</p>
                      </div>
                      <strong className="order-total">
                        ${Number(ord.pricing?.finalPrice || 0).toFixed(2)}
                      </strong>
                    </div>

                    <ul className="order-items-mini">
                      {(ord.items || []).map((it) => (
                        <li key={it.id}>
                          {it.title} × {it.quantity} ($
                          {(it.price * it.quantity).toFixed(2)})
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

export default App;