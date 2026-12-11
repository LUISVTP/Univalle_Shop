import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, api, money } from './api';
import type { Product, Profile, Order, Payment } from './api';
import { addToCart, cartTotal, load } from './cart';
import type { CartLine } from './cart';
import { Icon, ProductCard, ProfileForm, PublishForm } from './components';
import { FeaturedGallery } from './FeaturedGallery';
import { CartFeedback, flightToCart } from './CartFeedback';
import type { CartNotice } from './CartFeedback';
import { PurchaseHistory, purchaseKey } from './PurchaseHistory';
import type { Receipt } from './PurchaseHistory';
type Tab = 'catalog' | 'orders' | 'profile' | 'publish';
const customerPath = (profileId: string) => `/users/${profileId}`;
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'No pudimos completar la operación.';

async function orderHistory(
  profileId: string,
  signal?: AbortSignal,
): Promise<Receipt[]> {
  const path = customerPath(profileId);
  const [orders, payments] = await Promise.all([
    api<Order[]>(`${path}/orders`, undefined, signal),
    api<Payment[]>(`${path}/payments`, undefined, signal),
  ]);
  const byOrder = new Map(
    payments.map((payment) => [payment.orderId, payment]),
  );
  return orders.map((order) => ({ order, payment: byOrder.get(order.id) }));
}
export default function App() {
  const [tab, setTab] = useState<Tab>('catalog');
  const [profile, setProfile] = useState<Profile | null>(() =>
    load('uv-profile', null),
  );
  const activeProfile = useRef(profile?.id);
  const changeProfile = useCallback((next: Profile | null) => {
    activeProfile.current = next?.id;
    setProfile(next);
  }, []);
  const [guestCart, setGuestCart] = useState<CartLine[]>(() =>
    load('uv-cart', []),
  );
  const [savedCart, setSavedCart] = useState<{
    userId: string;
    lines: CartLine[];
  }>();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [checkedAt, setCheckedAt] = useState<Record<string, string>>({});
  const [checkingPurchase, setCheckingPurchase] = useState<string>();
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [results, setResults] = useState<Product[] | null>(null);
  const [recommendations, setRecommendations] = useState<Product[]>([]);
  const [keywords, setKeywords] = useState('');
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cartChanging, setCartChanging] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [cartNotice, setCartNotice] = useState<CartNotice | null>(null);
  const cartTarget = useRef<HTMLSpanElement>(null);
  const noticeId = useRef(0);
  const changingCart = useRef(false);
  const added = cartNotice?.kind === 'added' ? cartNotice : null;
  const searchActive = results !== null;
  const categories = Array.from(
    new Set(
      catalog.flatMap((product) =>
        product.category ? [product.category] : [],
      ),
    ),
  ).sort((a, b) => a.localeCompare(b, 'es-CO'));
  const products = (results ?? catalog).filter(
    (product) => !category || product.category === category,
  );
  const profileId = profile?.id;
  const cartReady = !profileId || savedCart?.userId === profileId;
  const cart = profileId
    ? cartReady
      ? (savedCart?.lines ?? [])
      : []
    : guestCart;
  const notify = useCallback(
    (message: string, kind: 'error' | 'success' | 'info' = 'info') => {
      setCartNotice({ id: ++noticeId.current, kind, message });
    },
    [],
  );
  const expireProfile = useCallback(() => {
    changeProfile(null);
    setTab('profile');
    notify(
      'Tu perfil anterior ya no está disponible. Recupera o crea un perfil para continuar.',
    );
  }, [changeProfile, notify]);
  useEffect(() => {
    if (!cartNotice) return;
    const timer = window.setTimeout(
      () => setCartNotice(null),
      cartNotice.kind === 'added'
        ? 3000
        : cartNotice.kind === 'error'
          ? 9000
          : 6500,
    );
    return () => window.clearTimeout(timer);
  }, [cartNotice]);
  useEffect(() => {
    localStorage.setItem('uv-profile', JSON.stringify(profile));
  }, [profile]);
  useEffect(() => {
    localStorage.setItem('uv-cart', JSON.stringify(guestCart));
  }, [guestCart]);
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
    setReceipts([]);
    setCheckedAt({});
    setHistoryError('');
    setHistoryLoading(!!profileId);
    setSavedCart(undefined);
    if (!profileId) return;
    const c = new AbortController();
    const path = customerPath(profileId);
    void api<Profile>(path, undefined, c.signal)
      .then(async () => {
        const readCart = async () => {
          try {
            let lines = await api<CartLine[]>(
              `${path}/cart`,
              undefined,
              c.signal,
            );
            const guest = load<CartLine[]>('uv-cart', []);
            if (guest.length) {
              let skipped = false;
              for (const line of guest) {
                if (line.orderId) continue;
                try {
                  lines = await api<CartLine[]>(
                    `${path}/cart`,
                    {
                      productId: line.product.id,
                      quantity: line.quantity,
                      mode: 'merge',
                    },
                    c.signal,
                  );
                } catch (error) {
                  if (
                    !(error instanceof ApiError) ||
                    ![404, 409].includes(error.status)
                  )
                    throw error;
                  skipped = true;
                }
              }
              if (c.signal.aborted) return;
              setGuestCart([]);
              if (skipped)
                notify(
                  'Algunos artículos del carrito anterior ya no están disponibles.',
                );
            }
            if (!c.signal.aborted) setSavedCart({ userId: profileId, lines });
          } catch (error) {
            if (!c.signal.aborted) notify(errorMessage(error), 'error');
          }
        };
        await Promise.allSettled([
          readCart(),
          orderHistory(profileId, c.signal)
            .then((data) => {
              if (!c.signal.aborted) setReceipts(data);
            })
            .catch((error) => {
              if (!c.signal.aborted) setHistoryError(errorMessage(error));
            })
            .finally(() => {
              if (!c.signal.aborted) setHistoryLoading(false);
            }),
          api<{ items: Product[]; preferences: { keywords: string[] } }>(
            `/recommendations/${profileId}`,
            undefined,
            c.signal,
          )
            .then((r) => {
              if (!c.signal.aborted) {
                setRecommendations(r.items);
                setKeywords(r.preferences.keywords.join(', '));
              }
            })
            .catch((error) => {
              if (!c.signal.aborted) notify(errorMessage(error), 'error');
            }),
        ]);
      })
      .catch((error) => {
        if (c.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) expireProfile();
        else {
          setHistoryError(errorMessage(error));
          setHistoryLoading(false);
          notify(errorMessage(error), 'error');
        }
      });
    return () => c.abort();
  }, [profileId, expireProfile, notify]);
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setCatalog(await api<Product[]>('/products'));
      setResults(null);
      setQuery('');
      setMaxPrice('');
      setCategory('');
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
      const current = new Map(
        catalog.map((product) => [product.id, product.stock]),
      );
      setResults(
        result.items.map((product) => ({
          ...product,
          stock: current.get(product.id) ?? product.stock,
        })),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  async function reloadStock() {
    try {
      const next = await api<Product[]>('/products');
      setCatalog(next);
      const stock = new Map(next.map((product) => [product.id, product.stock]));
      setResults(
        (previous) =>
          previous?.map((product) => ({
            ...product,
            stock: stock.get(product.id) ?? product.stock,
          })) ?? null,
      );
      setRecommendations((previous) =>
        previous.flatMap((product) => {
          const quantity = stock.get(product.id);
          return quantity === 0
            ? []
            : [{ ...product, stock: quantity ?? product.stock }];
        }),
      );
    } catch {
      // A completed checkout is independent of a failed catalog refresh.
    }
  }
  async function changeCart(
    product: Product,
    quantity: number,
    mode: 'set' | 'add',
    source?: HTMLButtonElement,
  ) {
    if (changingCart.current || busy) return;
    if (!cartReady) {
      notify('El carrito del perfil aún se está sincronizando.');
      return;
    }
    if (mode === 'add' && product.stock <= 0) return;
    const flight = source && flightToCart(source, cartTarget.current);
    changingCart.current = true;
    setCartChanging(true);
    try {
      let lines: CartLine[];
      if (profileId) {
        lines = await api<CartLine[]>(`${customerPath(profileId)}/cart`, {
          productId: product.id,
          quantity,
          mode,
        });
        setSavedCart({ userId: profileId, lines });
      } else {
        lines =
          mode === 'add'
            ? addToCart(guestCart, product)
            : guestCart.flatMap((line) =>
                line.product.id !== product.id
                  ? [line]
                  : quantity
                    ? [{ ...line, quantity }]
                    : [],
              );
        setGuestCart(lines);
      }
      if (mode === 'add') {
        const line = lines.find((item) => item.product.id === product.id);
        if (line)
          setCartNotice({
            id: ++noticeId.current,
            kind: 'added',
            productId: product.id,
            name: product.name,
            imageUrl: product.imageUrl,
            quantity: line.quantity,
            flight,
          });
      }
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      changingCart.current = false;
      setCartChanging(false);
    }
  }
  function remember(order: Order, payment?: Payment) {
    setReceipts((current) =>
      [
        {
          order,
          payment:
            payment ??
            current.find((receipt) => receipt.order.id === order.id)?.payment,
        },
        ...current.filter((r) => r.order.id !== order.id),
      ].sort(
        (a, b) =>
          b.order.createdAt.localeCompare(a.order.createdAt) ||
          b.order.id.localeCompare(a.order.id),
      ),
    );
  }
  async function finishCart(userId: string, orderId: string) {
    const lines = await api<CartLine[]>(`${customerPath(userId)}/cart/finish`, {
      orderId,
    });
    setSavedCart({ userId, lines });
  }
  async function payOrder(userId: string, order: Order) {
    remember(order);
    const payment = await api<Payment>('/payments', {
      orderId: order.id,
      idempotencyKey: `checkout_${order.id}`,
    });
    remember(order, payment);
    if (payment.status !== 'approved')
      throw new Error(
        'El simulador rechazó el pago. Puedes cancelar el pedido desde Mis pedidos.',
      );
    await finishCart(userId, order.id);
  }
  async function checkout() {
    if (!profileId) {
      setDrawer(false);
      setTab('profile');
      notify('Crea o recupera un perfil para continuar.');
      return;
    }
    if (changingCart.current || !cartReady) return;
    setBusy(true);
    try {
      const prepared = await api<CartLine[]>(
        `${customerPath(profileId)}/cart/purchase`,
        {},
      );
      setSavedCart({ userId: profileId, lines: prepared });
      if (!prepared.length) {
        notify('El carrito ya está vacío.');
        return;
      }
      const selected = prepared.filter(
        (line) => line.purchaseId || line.orderId,
      );
      if (!selected.length)
        throw new Error('El carrito cambió. Vuelve a confirmar la compra.');
      const orders: Order[] = [];
      for (const line of selected) {
        const order = await api<Order>(
          `${customerPath(profileId)}/cart/checkout`,
          { productId: line.product.id },
        );
        if (order.status === 'cancelled') await finishCart(profileId, order.id);
        else {
          remember(order);
          orders.push(order);
        }
      }
      for (const order of orders) await payOrder(profileId, order);
      setDrawer(false);
      setTab('orders');
      notify(
        selected.length === prepared.length
          ? 'Compra simulada completada'
          : 'Compra procesada. Quedan artículos nuevos en el carrito.',
        'success',
      );
    } catch (error) {
      const lines = await api<CartLine[]>(
        `${customerPath(profileId)}/cart`,
      ).catch(() => null);
      if (lines) setSavedCart({ userId: profileId, lines });
      notify(errorMessage(error), 'error');
    } finally {
      void reloadStock();
      setBusy(false);
    }
  }
  async function consult(key: string) {
    if (!profileId || busy) return;
    setBusy(true);
    setCheckingPurchase(key);
    try {
      const next = await orderHistory(profileId);
      if (activeProfile.current !== profileId) return;
      setReceipts(next);
      if (!next.some((receipt) => purchaseKey(receipt.order) === key)) {
        notify('La compra ya no aparece en tu historial.');
        return;
      }
      const time = new Date().toLocaleTimeString('es-CO', {
        hour: 'numeric',
        minute: '2-digit',
      });
      setCheckedAt((current) => ({ ...current, [key]: time }));
      notify('Estado de la compra actualizado', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setCheckingPurchase(undefined);
      setBusy(false);
    }
  }
  async function cancel(receipt: Receipt) {
    if (!profileId) return;
    setBusy(true);
    try {
      const order = await api<Order>(`/orders/${receipt.order.id}/cancel`, {
        reason: 'Cancelado desde la interfaz de demostración',
      });
      remember(order, receipt.payment);
      await finishCart(profileId, order.id);
      notify('Pedido cancelado', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      void reloadStock();
      setBusy(false);
    }
  }
  async function resumePayment(order: Order) {
    if (!profileId) return;
    setBusy(true);
    try {
      await payOrder(profileId, order);
      notify('Pago simulado aprobado', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }
  async function reloadHistory() {
    if (!profileId) return;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const next = await orderHistory(profileId);
      if (activeProfile.current === profileId) setReceipts(next);
    } catch (error) {
      if (activeProfile.current === profileId)
        setHistoryError(errorMessage(error));
    } finally {
      if (activeProfile.current === profileId) setHistoryLoading(false);
    }
  }
  async function reloadCart() {
    if (!profileId) return;
    try {
      const lines = await api<CartLine[]>(`${customerPath(profileId)}/cart`);
      if (activeProfile.current === profileId)
        setSavedCart({ userId: profileId, lines });
    } catch (error) {
      if (activeProfile.current === profileId)
        notify(errorMessage(error), 'error');
    }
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
      notify('Intereses guardados. Recomendaciones actualizadas.', 'success');
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        try {
          await api<Profile>(customerPath(profile.id));
        } catch (profileError) {
          if (profileError instanceof ApiError && profileError.status === 404) {
            expireProfile();
            return;
          }
        }
      }
      notify(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }
  const count = cart.reduce((sum, l) => sum + l.quantity, 0);
  return (
    <>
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
        <nav aria-label="Navegación principal">
          {(
            [
              ['catalog', 'Explorar', 'grid'],
              ['orders', 'Mis pedidos', 'receipt'],
              ['profile', profile?.name.split(' ')[0] ?? 'Mi perfil', 'user'],
              ['publish', 'Publicar', 'plus'],
            ] as [Tab, string, 'grid' | 'receipt' | 'user' | 'plus'][]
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
        <button
          className="cart-button"
          onClick={() => {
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
      </header>
      <main>
        {tab === 'catalog' && (
          <>
            <section className="hero">
              <div className="hero-copy">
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
                    placeholder="Buscar artículos"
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
              {categories.length > 0 && (
                <div
                  className="category-filters"
                  aria-label="Categorías del catálogo"
                  role="group"
                >
                  {['', ...categories].map((value) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={category === value}
                      onClick={() => setCategory(value)}
                    >
                      {value || 'Todas las categorías'}
                    </button>
                  ))}
                </div>
              )}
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
                      onAdd={(product, source) =>
                        void changeCart(product, 1, 'add', source)
                      }
                      cartBusy={cartChanging || !cartReady || busy}
                      addedId={added?.productId === p.id ? added.id : undefined}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty">
                  <h3>
                    {searchActive || category
                      ? 'No encontramos coincidencias'
                      : 'Aún no hay productos'}
                  </h3>
                  <p>
                    {searchActive || category
                      ? 'Prueba otra categoría, palabra o rango de precio.'
                      : 'Publica el primer producto para compartirlo con la comunidad.'}
                  </p>
                  {!searchActive && !category && (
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
                      onAdd={(product, source) =>
                        void changeCart(product, 1, 'add', source)
                      }
                      cartBusy={cartChanging || !cartReady || busy}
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
            {profile ? (
              <div className="form-columns">
                <div className="panel">
                  <div className="avatar">{profile.name.slice(0, 1)}</div>
                  <h2>{profile.name}</h2>
                  <p>{profile.email}</p>
                  <label>
                    ID de demostración
                    <input readOnly value={profile.id} />
                  </label>
                  <p className="notice">
                    Perfil de demostración, sin sesión autenticada. Guarda este
                    ID para recuperarlo.
                  </p>
                  <button
                    className="secondary"
                    disabled={busy || cartChanging}
                    onClick={() => {
                      changeProfile(null);
                      notify('Perfil desvinculado de este navegador.');
                    }}
                  >
                    Cambiar de perfil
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
            ) : (
              <ProfileForm onProfile={changeProfile} report={notify} />
            )}
          </section>
        )}
        {tab === 'publish' && (
          <section>
            <h1 className="page-title">Publicar un producto</h1>
            <PublishForm
              report={notify}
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
            <div className="order-heading">
              <h1 className="page-title">Mis pedidos</h1>
              {profile && (
                <button
                  className="secondary"
                  disabled={busy || historyLoading}
                  onClick={() => void reloadHistory()}
                >
                  Actualizar historial
                </button>
              )}
            </div>
            {historyLoading ? (
              <div className="empty" role="status">
                Cargando tus pedidos…
              </div>
            ) : historyError ? (
              <div className="empty error" role="alert">
                <p>{historyError}</p>
                <button
                  className="secondary"
                  onClick={() => void reloadHistory()}
                >
                  Reintentar
                </button>
              </div>
            ) : receipts.length ? (
              <PurchaseHistory
                receipts={receipts}
                checkedAt={checkedAt}
                checking={checkingPurchase}
                busy={busy}
                onConsult={(key) => void consult(key)}
                onPay={(order) => void resumePayment(order)}
                onCancel={(receipt) => void cancel(receipt)}
              />
            ) : (
              <div className="empty">
                <h3>
                  {profile ? 'Aún no tienes pedidos' : 'Consulta tus pedidos'}
                </h3>
                <p>
                  {profile
                    ? 'Agrega un producto al carrito para comenzar.'
                    : 'Recupera tu perfil para ver el historial de compras.'}
                </p>
                <button
                  className="primary"
                  onClick={() => setTab(profile ? 'catalog' : 'profile')}
                >
                  {profile ? 'Explorar productos' : 'Ir a mi perfil'}
                </button>
              </div>
            )}
          </section>
        )}
      </main>
      <footer>
        <div className="footer-brand">UnivalleShop</div>
        <p>Proyecto académico · Desarrollo de Software 3</p>
        <small>Demostración: pagos simulados, sin cobros reales.</small>
      </footer>
      <CartFeedback notice={cartNotice} onDismiss={() => setCartNotice(null)} />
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
            {!cartReady ? (
              <div className="empty">
                <p>El carrito del perfil se está sincronizando.</p>
                <button className="secondary" onClick={() => void reloadCart()}>
                  Cargar carrito
                </button>
              </div>
            ) : cart.length ? (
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
                            max={Math.min(
                              catalog.find(
                                (product) => product.id === line.product.id,
                              )?.stock ?? line.product.stock,
                              100,
                            )}
                            value={line.quantity}
                            disabled={busy || cartChanging || !!line.orderId}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              const product =
                                catalog.find(
                                  (item) => item.id === line.product.id,
                                ) ?? line.product;
                              if (
                                Number.isInteger(n) &&
                                n >= 1 &&
                                n <= Math.min(product.stock, 100)
                              )
                                void changeCart(product, n, 'set');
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
                          disabled={busy || cartChanging || !!line.orderId}
                          onClick={() =>
                            void changeCart(line.product, 0, 'set')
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
                  disabled={busy || cartChanging}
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
