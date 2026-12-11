import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  api,
  money,
  loadSession,
  saveSession,
  clearSession,
} from './api';
import type {
  Product,
  Order,
  OrderEvent,
  Payment,
  Session,
} from './api';
import { addToCart, cartTotal, load } from './cart';
import type { CartLine } from './cart';
import { AuthScreen, Icon, ProductCard, PublishForm } from './components';
import { FeaturedGallery } from './FeaturedGallery';
import { CartFeedback, flightToCart } from './CartFeedback';
import type { CartNotice } from './CartFeedback';
type Receipt = { order: Order; payment?: Payment };
type Tab = 'catalog' | 'orders' | 'profile' | 'publish';
export default function App() {
  const [tab, setTab] = useState<Tab>('catalog');
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const profile = session?.user ?? null;
  const profileId = profile?.id;
  const [orders, setOrders] = useState<Order[]>([]);
  const [tracking, setTracking] = useState<Record<string, OrderEvent[]>>({});
  const [cart, setCart] = useState<CartLine[]>(() => load('uv-cart', []));
  const [receipts, setReceipts] = useState<Receipt[]>(() =>
    load('uv-receipts', []),
  );
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [results, setResults] = useState<Product[] | null>(null);
  const [recommendations, setRecommendations] = useState<Product[]>([]);
  const [keywords, setKeywords] = useState('');
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [cartNotice, setCartNotice] = useState<CartNotice | null>(null);
  const cartTarget = useRef<HTMLSpanElement>(null);
  const noticeId = useRef(0);
  const added = cartNotice?.kind === 'added' ? cartNotice : null;
  const searchActive = results !== null;
  const products = results ?? catalog;
  useEffect(() => {
    if (!cartNotice) return;
    const timer = window.setTimeout(
      () => setCartNotice(null),
      cartNotice.kind === 'added' ? 3000 : 6000,
    );
    return () => window.clearTimeout(timer);
  }, [cartNotice]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 7000);
    return () => window.clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    localStorage.setItem('uv-cart', JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    localStorage.setItem('uv-receipts', JSON.stringify(receipts));
  }, [receipts]);
  useEffect(() => {
    const c = new AbortController();
    void api<Product[]>('/products', undefined, c.signal)
      .then(setCatalog)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    setRecommendations([]);
    setKeywords('');
    if (!profileId) return;
    const c = new AbortController();
    void api<{ items: Product[]; preferences: { keywords: string[] } }>(
      `/recommendations/${profileId}`,
      undefined,
      c.signal,
    )
      .then((r) => {
        setRecommendations(r.items);
        setKeywords(r.preferences.keywords.join(', '));
      })
      .catch((e) => {
        if (!c.signal.aborted) setMessage(`Recomendaciones: ${e.message}`);
      });
    return () => c.abort();
  }, [profileId]);
  useEffect(() => {
    const unauthorized = () => {
      setSession(null);
      setOrders([]);
      setTracking({});
      setDrawer(false);
      setTab('catalog');
      setMessage('Tu sesión expiró. Vuelve a iniciar sesión.');
    };
    window.addEventListener('uv-unauthorized', unauthorized);
    return () => window.removeEventListener('uv-unauthorized', unauthorized);
  }, []);
  useEffect(() => {
    if (!profileId || tab !== 'orders') return;
    let active = true;
    void api<Order[]>('/orders')
      .then((list) => {
        if (active) setOrders(list);
      })
      .catch((e) => {
        if (active) setMessage((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [profileId, tab]);
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setCatalog(await api<Product[]>('/products'));
      setResults(null);
      setQuery('');
      setMaxPrice('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  async function search(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ q: query });
      if (maxPrice) params.set('maxPrice', maxPrice);
      const result = await api<{ items: Product[] }>(`/search?${params}`);
      setResults(result.items);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  function add(product: Product, source: HTMLButtonElement) {
    const id = ++noticeId.current;
    setMessage('');
    try {
      const next = addToCart(cart, product);
      if (next === cart) return;
      const quantity = next.find(
        (line) => line.product.id === product.id,
      )!.quantity;
      setCart(next);
      setCartNotice({
        id,
        kind: 'added',
        productId: product.id,
        name: product.name,
        imageUrl: product.imageUrl,
        quantity,
        flight: flightToCart(source, cartTarget.current),
      });
    } catch (e) {
      setCartNotice({ id, kind: 'error', message: (e as Error).message });
    }
  }
  function remember(order: Order, payment?: Payment) {
    setReceipts((current) => [
      { order, payment },
      ...current.filter((r) => r.order.id !== order.id),
    ]);
  }
  async function loadOrders() {
    setOrders(await api<Order[]>('/orders'));
  }
  async function checkout() {
    if (!profile) {
      setDrawer(false);
      setMessage('Inicia sesión antes de continuar.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      for (const line of cart) {
        const order = line.orderId
          ? (await api<{ data: Order }[]>(`/orders/${line.orderId}/events`)).at(
              -1,
            )!.data
          : await api<Order>('/orders', {
              productId: line.product.id,
              quantity: line.quantity,
            });
        // Guardar el ID antes de pagar permite reintentar sin crear otro pedido.
        setCart((current) => {
          const next = current.map((l) =>
            l.product.id === line.product.id ? { ...l, orderId: order.id } : l,
          );
          localStorage.setItem('uv-cart', JSON.stringify(next));
          return next;
        });
        remember(order);
        const payment = await api<Payment>('/payments', {
          orderId: order.id,
          idempotencyKey: `checkout_${order.id}`,
        });
        remember(order, payment);
        if (payment.status !== 'approved')
          throw new Error(
            'El simulador rechazó el pago. Consulta el comprobante en Mis pedidos.',
          );
        setCart((current) =>
          current.filter((l) => l.product.id !== line.product.id),
        );
      }
      setDrawer(false);
      setTab('orders');
      await loadOrders();
      setMessage(
        'Compra de demostración terminada. No se realizó ningún cobro real.',
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function track(orderId: string) {
    setBusy(true);
    try {
      const events = await api<OrderEvent[]>(`/orders/${orderId}/events`);
      setTracking((current) => ({ ...current, [orderId]: events }));
      const latest = events.at(-1)?.data;
      if (latest)
        setOrders((current) =>
          current.map((order) => (order.id === orderId ? latest : order)),
        );
      setMessage('Seguimiento actualizado desde el historial del pedido.');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function cancel(order: Order) {
    setBusy(true);
    try {
      const updated = await api<Order>(`/orders/${order.id}/cancel`, {
        reason: 'Cancelado desde la interfaz de demostración',
      });
      setOrders((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      await track(updated.id);
      setCart((c) => c.filter((l) => l.orderId !== updated.id));
      setMessage('Pedido cancelado.');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function logout() {
    clearSession();
    setSession(null);
    setOrders([]);
    setTracking({});
    setCart([]);
    setReceipts([]);
    setDrawer(false);
    setTab('catalog');
    setMessage('Sesión cerrada.');
  }
  async function saveInterests(event: FormEvent) {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    try {
      await api(`/recommendations/${profile.id}/preferences`, {
        keywords: keywords
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
      });
      const r = await api<{ items: Product[] }>(
        `/recommendations/${profile.id}`,
      );
      setRecommendations(r.items);
      setMessage(
        'Intereses guardados. Tus recomendaciones están actualizadas.',
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const count = cart.reduce((sum, l) => sum + l.quantity, 0);
  return (
    <>
      <div className="holiday-bar">
        <Icon name="snow" size={14} />
        <span>
          Navidad en UnivalleShop · Regala identidad{' '}
          <em>hecha en el campus</em>
        </span>
        <Icon name="snow" size={14} />
      </div>
      <header className="site-header">
        <button
          className="brand"
          onClick={() => setTab('catalog')}
          aria-label="UnivalleShop inicio"
        >
          <img className="brand-mark" src="/univalle-mark.svg" alt="" />
          <span>
            Univalle<span className="brand-light">Shop</span>
          </span>
        </button>
        {session && (
          <nav className="main-nav" aria-label="Navegación principal">
            {(
              [
                ['catalog', 'Explorar', 'grid'],
                ['orders', 'Mis pedidos', 'receipt'],
                ['publish', 'Publicar', 'plus'],
              ] as [Tab, string, 'grid' | 'receipt' | 'plus'][]
            ).map(([key, label, icon]) => (
              <button
                key={key}
                className={tab === key ? 'active' : ''}
                aria-current={tab === key ? 'page' : undefined}
                onClick={() => setTab(key)}
              >
                <Icon name={icon} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        )}
        {session && (
          <div className="header-actions">
            <button
              className={
                tab === 'profile' ? 'account-button active' : 'account-button'
              }
              aria-current={tab === 'profile' ? 'page' : undefined}
              onClick={() => setTab('profile')}
              aria-label={`Mi cuenta: ${profile?.name ?? 'Mi perfil'}`}
            >
              <span className="account-avatar" aria-hidden="true">
                {(profile?.name ?? 'U').slice(0, 1)}
              </span>
              <span className="account-name">
                {profile?.name.split(' ')[0] ?? 'Mi perfil'}
              </span>
            </button>
            <button
              className="cart-button"
              onClick={() => {
                setCartNotice(null);
                setDrawer(true);
              }}
            >
              <Icon name="bag" /> Carrito{' '}
              <span
                key={added?.id ?? 'idle'}
                ref={cartTarget}
                className={added ? 'cart-count-bump' : undefined}
              >
                {count}
              </span>
            </button>
          </div>
        )}
      </header>
      <main>
        {message && (
          <div className="feedback" role="status" aria-live="polite" aria-atomic="true">
            <span>{message}</span>
            <button aria-label="Cerrar aviso" onClick={() => setMessage('')}>
              ×
            </button>
          </div>
        )}
        {!session ? (
          <AuthScreen
            onSession={(next) => {
              saveSession(next);
              setSession(next);
              setTab('catalog');
            }}
            report={setMessage}
          />
        ) : (
          <>
        {tab === 'catalog' && (
          <>
            <section className="hero">
              <div className="hero-flakes" aria-hidden="true">
                <Icon name="snow" size={26} />
                <Icon name="snow" size={18} />
                <Icon name="snow" size={30} />
                <Icon name="snow" size={16} />
                <Icon name="snow" size={22} />
              </div>
              <div className="hero-copy">
                <span className="holiday-tag">
                  <Icon name="snow" size={13} /> Especial de Navidad
                </span>
                <span className="eyebrow">Universidad del Valle</span>
                <h1>
                  El mercado <em>de Univalle</em>
                </h1>
                <p>
                  Encuentra artículos para el campus y vende los que ya no usas
                  a la comunidad universitaria.
                </p>
                <a className="primary" href="#catalogo">
                  Ver catálogo <Icon name="arrow" size={17} />
                </a>
              </div>
              <FeaturedGallery products={catalog} />
            </section>
            <section id="catalogo" className="catalog-section">
              <div className="section-title">
                <div>
                  <h2>
                    {searchActive ? 'Resultados de búsqueda' : 'Catálogo'}
                  </h2>
                </div>
                {!loading && !error && (
                  <span className="count-label">
                    {products.length}{' '}
                    {products.length === 1 ? 'producto' : 'productos'}
                  </span>
                )}
              </div>
              <form className="search-bar" onSubmit={search}>
                <label className="search-input">
                  <span aria-hidden="true">
                    <Icon name="search" />
                  </span>
                  <input
                    aria-label="Buscar productos"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar por nombre"
                    maxLength={100}
                  />
                </label>
                <label className="price-input">
                  <span>COP</span>
                  <input
                    aria-label="Precio máximo"
                    type="number"
                    min="0"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="Precio máximo"
                  />
                </label>
                <button className="primary" disabled={loading}>
                  Buscar
                </button>
                {searchActive && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void refresh()}
                  >
                    Ver todos
                  </button>
                )}
              </form>
              {loading ? (
                <div className="empty" role="status">
                  Buscando tus próximos hallazgos…
                </div>
              ) : error ? (
                <div className="empty error" role="alert">
                  <h3>No pudimos cargar el mercado</h3>
                  <p>{error}</p>
                  <button className="secondary" onClick={() => void refresh()}>
                    Reintentar
                  </button>
                </div>
              ) : products.length ? (
                <div className="product-grid">
                  {products.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      onAdd={add}
                      addedId={added?.productId === p.id ? added.id : undefined}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty">
                  <h3>
                    {searchActive
                      ? 'No encontramos coincidencias'
                      : 'Aún no hay productos'}
                  </h3>
                  <p>
                    {searchActive
                      ? 'Prueba con otro nombre o un precio mayor.'
                      : 'Publica el primer producto para compartirlo con la comunidad.'}
                  </p>
                  {!searchActive && (
                    <button
                      className="primary"
                      onClick={() => setTab('publish')}
                    >
                      Publicar un producto
                    </button>
                  )}
                </div>
              )}
            </section>
            {recommendations.length > 0 && (
              <section>
                <div className="section-title">
                  <h2>Recomendados para ti</h2>
                  <button
                    className="text-button"
                    onClick={() => setTab('profile')}
                  >
                    Editar intereses ↗
                  </button>
                </div>
                <div className="product-grid">
                  {recommendations.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      onAdd={add}
                      addedId={added?.productId === p.id ? added.id : undefined}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        {tab === 'profile' && (
          <section>
            <span className="eyebrow">TU ESPACIO EN LA COMUNIDAD</span>
            <h1 className="page-title">Mi perfil</h1>
            {profile && (
              <div className="form-columns">
                <div className="panel">
                  <div className="avatar">{profile.name.slice(0, 1)}</div>
                  <h2>{profile.name}</h2>
                  <p>{profile.email}</p>
                  <label>
                    ID de usuario
                    <input readOnly value={profile.id} />
                  </label>
                  <p className="notice">
                    Sesión iniciada con correo institucional. El API Gateway
                    valida el token en cada consulta de perfil, pedidos y pagos.
                  </p>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={logout}
                  >
                    Cerrar sesión
                  </button>
                </div>
                <form className="panel" onSubmit={saveInterests}>
                  <h3>¿Qué te interesa?</h3>
                  <p>
                    Personaliza las sugerencias con hasta 10 palabras o frases
                    separadas por comas.
                  </p>
                  <label>
                    Tus intereses
                    <input
                      value={keywords}
                      onChange={(e) => setKeywords(e.target.value)}
                      placeholder="cuaderno, café, cálculo"
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    Guardar intereses
                  </button>
                </form>
              </div>
            )}
          </section>
        )}
        {tab === 'publish' && (
          <section>
            <h1 className="page-title">Publicar un producto</h1>
            <PublishForm
              report={setMessage}
              onPublished={() => {
                void refresh();
                setTab('catalog');
              }}
            />
          </section>
        )}
        {tab === 'orders' && (
          <section>
            <span className="eyebrow">TUS COMPRAS EN LA COMUNIDAD</span>
            <h1 className="page-title">Mis pedidos</h1>
            <p className="muted">
              Pedidos consultados con tu sesión. Cada producto se procesa como
              un pedido independiente y su historial permite seguir el estado.
            </p>
            {orders.length ? (
              <div className="receipt-list">
                {orders.map((order) => {
                  const payment = receipts.find(
                    (receipt) => receipt.order.id === order.id,
                  )?.payment;
                  const events = tracking[order.id];
                  return (
                    <article key={order.id} className="panel receipt">
                      <div>
                        <span className="eyebrow">
                          {new Date(order.createdAt).toLocaleDateString('es-CO')}
                        </span>
                        <h3>{order.productName}</h3>
                        <p>
                          {order.quantity} unidades · {money(order.total)}
                        </p>
                        <small className="mono">Pedido: {order.id}</small>
                        {payment && (
                          <small className="mono">
                            Transacción: {payment.id}
                          </small>
                        )}
                      </div>
                      <div className="receipt-actions">
                        <span className="pill">
                          {order.status === 'cancelled'
                            ? 'Cancelado'
                            : payment?.status === 'approved'
                              ? 'Pago simulado aprobado'
                              : payment?.status === 'declined'
                                ? 'Pago simulado rechazado'
                                : 'Pendiente de pago'}
                        </span>
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => void track(order.id)}
                        >
                          Consultar seguimiento
                        </button>
                        {payment?.status !== 'approved' &&
                          order.status === 'created' && (
                            <button
                              className="text-button"
                              disabled={busy}
                              onClick={() => void cancel(order)}
                            >
                              Cancelar pedido
                            </button>
                          )}
                      </div>
                      {events && (
                        <ol className="tracking" aria-label="Seguimiento del pedido">
                          {events.map((event) => (
                            <li key={event.id}>
                              <strong>
                                {event.type === 'OrderCreated'
                                  ? 'Pedido creado'
                                  : 'Pedido cancelado'}
                              </strong>
                              <span>
                                {new Date(event.occurredAt).toLocaleString(
                                  'es-CO',
                                )}
                              </span>
                              {event.data.cancellationReason && (
                                <small>{event.data.cancellationReason}</small>
                              )}
                            </li>
                          ))}
                        </ol>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty">
                <h3>Aún no tienes pedidos</h3>
                <p>Agrega un producto al carrito para comenzar.</p>
                <button className="primary" onClick={() => setTab('catalog')}>
                  Explorar productos
                </button>
              </div>
            )}
          </section>
        )}
          </>
        )}
      </main>
      <footer>
        <div className="footer-brand">UnivalleShop</div>
        <p>Proyecto académico · Desarrollo de Software 3</p>
        <small>Demostración: pagos simulados, sin cobros reales.</small>
      </footer>
      <CartFeedback notice={cartNotice} />
      {drawer && (
        <div
          className="drawer-overlay"
          onClick={() => {
            if (!busy) setDrawer(false);
          }}
        >
          <aside
            className="cart-drawer"
            role="dialog"
            aria-modal="true"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !busy) setDrawer(false);
              if (event.key !== 'Tab') return;
              const controls =
                event.currentTarget.querySelectorAll<HTMLElement>(
                  'button:not([disabled]),input:not([disabled]),a[href]',
                );
              const first = controls[0];
              const last = controls[controls.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }}
            aria-label="Tu carrito"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-title">
              <h2>
                Tu carrito <span className="muted">({count})</span>
              </h2>
              <button
                autoFocus
                className="close-button"
                disabled={busy}
                aria-label="Cerrar carrito"
                onClick={() => setDrawer(false)}
              >
                ×
              </button>
            </div>
            {cart.length ? (
              <>
                <div className="cart-lines">
                  {cart.map((line) => (
                    <article className="cart-line" key={line.product.id}>
                      <div>
                        <h3>{line.product.name}</h3>
                        <p>{money(line.product.price)} por unidad</p>
                        <label>
                          Cantidad{' '}
                          <input
                            aria-label={`Cantidad de ${line.product.name}`}
                            type="number"
                            min="1"
                            max={Math.min(line.product.stock, 100)}
                            value={line.quantity}
                            disabled={busy || !!line.orderId}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              if (
                                Number.isInteger(n) &&
                                n >= 1 &&
                                n <= Math.min(line.product.stock, 100)
                              )
                                setCart((c) =>
                                  c.map((l) =>
                                    l.product.id === line.product.id
                                      ? { ...l, quantity: n }
                                      : l,
                                  ),
                                );
                            }}
                          />
                        </label>
                        {line.orderId && (
                          <small>
                            Pedido creado; puedes reintentar el pago.
                          </small>
                        )}
                        <button
                          className="text-button"
                          disabled={busy || !!line.orderId}
                          onClick={() =>
                            setCart((c) =>
                              c.filter((l) => l.product.id !== line.product.id),
                            )
                          }
                        >
                          Quitar
                        </button>
                      </div>
                      <strong>
                        {money(line.product.price * line.quantity)}
                      </strong>
                    </article>
                  ))}
                </div>
                <div className="cart-total">
                  <span>Total estimado</span>
                  <strong>{money(cartTotal(cart))}</strong>
                </div>
                <p className="notice">
                  Pago de demostración. Sin tarjetas ni cobros reales. El precio
                  final se confirma con el catálogo al crear cada pedido.
                </p>
                <button
                  className="primary checkout"
                  disabled={busy}
                  onClick={() => void checkout()}
                >
                  {busy
                    ? 'Procesando pedidos…'
                    : profile
                      ? 'Confirmar compra simulada'
                      : 'Continuar con mi perfil'}
                </button>
              </>
            ) : (
              <div className="empty">
                <h3>Aquí empieza tu próximo hallazgo</h3>
                <p>Tu carrito está vacío.</p>
                <button
                  className="primary"
                  onClick={() => {
                    setDrawer(false);
                    setTab('catalog');
                  }}
                >
                  Explorar productos
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
