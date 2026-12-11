import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, money } from './api';
import type { Product, Profile, Session } from './api';
import { catalogPhoto, isPhotoUrl } from './catalogPhotos';
export type IconName =
  | 'search'
  | 'snow'
  | 'bag'
  | 'grid'
  | 'receipt'
  | 'user'
  | 'plus'
  | 'check'
  | 'arrow'
  | 'image';
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    check: <path d="m5 12 4.5 4.5L19 7" />,
    image: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <circle cx="8.5" cy="9" r="1.2" />
        <path d="m3 17 5-4 3 2 4-5 6 6" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    snow: (
      <>
        <path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17" />
        <path d="m9 4.5 3 2.5 3-2.5M9 19.5l3-2.5 3 2.5" />
      </>
    ),
    bag: (
      <>
        <path d="M5 8h14l1 12H4L5 8Z" />
        <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      </>
    ),
    grid: (
      <>
        <rect x="4" y="4" width="6" height="6" rx="1.5" />
        <rect x="14" y="4" width="6" height="6" rx="1.5" />
        <rect x="4" y="14" width="6" height="6" rx="1.5" />
        <rect x="14" y="14" width="6" height="6" rx="1.5" />
      </>
    ),
    receipt: (
      <>
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
        <path d="M9 8h6M9 12h6" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </>
    ),
    plus: (
      <>
        <path d="M12 5v14M5 12h14" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14M13 6l6 6-6 6" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function ProductCard({
  product,
  onAdd,
  addedId,
}: {
  product: Product;
  onAdd: (p: Product, source: HTMLButtonElement) => void;
  addedId?: number;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const photo = catalogPhoto(product);
  const preview = useRef<HTMLDialogElement>(null);
  const available = product.stock > 0;
  return (
    <article className="product-card">
      {photo && photo.src !== failedSrc ? (
        <>
          <button
            type="button"
            className="product-art photo-trigger"
            aria-label={`Ampliar foto de ${product.name}`}
            onClick={() => preview.current?.showModal()}
          >
            <img
              src={photo.src}
              alt={photo.description}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFailedSrc(photo.src)}
            />
          </button>
          <dialog
            className="photo-dialog"
            aria-label={`Foto de ${product.name}`}
            ref={preview}
            onClick={(event) => {
              if (event.target === event.currentTarget)
                preview.current?.close();
            }}
          >
            <div className="photo-view">
              <div className="photo-heading">
                <h3>{product.name}</h3>
                <form method="dialog">
                  <button aria-label="Cerrar foto" className="close-button">
                    ×
                  </button>
                </form>
              </div>
              <img
                src={photo.src}
                alt={photo.description}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
              {photo.reference && <small>Imagen de referencia</small>}
            </div>
          </dialog>
        </>
      ) : (
        <div className="product-art no-photo">
          <Icon name="image" size={27} />
          <span>Foto no disponible</span>
        </div>
      )}
      <div className="product-info">
        <h3>{product.name}</h3>
        <span className={available ? 'stock-badge' : 'stock-badge sold-out'}>
          {available
            ? `${product.stock} ${product.stock === 1 ? 'disponible' : 'disponibles'}`
            : 'Agotado'}
        </span>
        {product.reason && <p className="reason">{product.reason}</p>}
        <div className="product-bottom">
          <strong>{money(product.price)}</strong>
          <button
            aria-label={`Agregar ${product.name}`}
            className={addedId ? 'add-button is-added' : 'add-button'}
            disabled={!available}
            onClick={(event) => onAdd(product, event.currentTarget)}
          >
            <span key={addedId ?? 'ready'} aria-hidden="true">
              <Icon name={addedId ? 'check' : 'plus'} size={18} />
            </span>
            {addedId ? 'Agregado' : 'Agregar'}
          </button>
        </div>
      </div>
    </article>
  );
}
export function AuthScreen({
  onSession,
  report,
}: {
  onSession: (session: Session) => void;
  report: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const session = await api<Session>('/auth/login', {
        email: data.get('email'),
        password: data.get('password'),
      });
      onSession(session);
      report(`Bienvenido, ${session.user.name}.`);
    } catch (error) {
      report((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = event.currentTarget;
    const data = new FormData(form);
    const credentials = {
      email: String(data.get('email')),
      password: String(data.get('password')),
    };
    try {
      await api<Profile>('/users', {
        name: data.get('name'),
        ...credentials,
      });
      const session = await api<Session>('/auth/login', credentials);
      onSession(session);
      report('Cuenta creada. Ya tienes una sesión iniciada.');
    } catch (error) {
      report((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="auth-shell">
      <div className="auth-intro">
        <span className="eyebrow">Universidad del Valle</span>
        <h1>
          Compra y vende <em>dentro del campus</em>
        </h1>
        <p>
          El acceso está reservado a la comunidad universitaria. Inicia sesión
          con tu correo @correounivalle.edu.co para entrar a la tienda.
        </p>
        <ul>
          <li>Sesión firmada y protegida por el API Gateway.</li>
          <li>Consulta el seguimiento de tus pedidos.</li>
          <li>Administra tus intereses y recomendaciones.</li>
        </ul>
      </div>
      <div className="form-columns auth-forms">
        <form onSubmit={login} className="panel">
          <h3>Iniciar sesión</h3>
          <p>Usa el correo institucional con el que te registraste.</p>
          <label>
            Correo institucional
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="nombre@correounivalle.edu.co"
            />
          </label>
          <label>
            Contraseña
            <input
              name="password"
              type="password"
              required
              maxLength={128}
              autoComplete="current-password"
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? 'Verificando…' : 'Entrar a UnivalleShop'}
          </button>
        </form>
        <form onSubmit={register} className="panel">
          <h3>Crea tu cuenta</h3>
          <p>Solo correos institucionales de la Universidad del Valle.</p>
          <label>
            Nombre
            <input name="name" required maxLength={100} autoComplete="name" />
          </label>
          <label>
            Correo institucional
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="nombre@correounivalle.edu.co"
            />
          </label>
          <label>
            Contraseña
            <input
              name="password"
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
            />
          </label>
          <small>Mínimo 12 caracteres. No se guarda en este navegador.</small>
          <button className="secondary" disabled={busy}>
            {busy ? 'Procesando…' : 'Registrarme'}
          </button>
        </form>
      </div>
    </section>
  );
}
export function PublishForm({
  onPublished,
  report,
}: {
  onPublished: () => void;
  report: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [failedPreview, setFailedPreview] = useState('');
  const showPreview = previewUrl === imageUrl.trim() && isPhotoUrl(previewUrl);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const photo = imageUrl.trim();
    if (photo && !isPhotoUrl(photo)) {
      report('Pega un enlace HTTPS directo a la foto del artículo.');
      return;
    }
    setBusy(true);
    try {
      await api('/products', {
        name: data.get('name'),
        price: Number(data.get('price')),
        stock: Number(data.get('stock')),
        imageUrl: photo || null,
      });
      form.reset();
      setImageUrl('');
      setPreviewUrl('');
      onPublished();
      report(
        'Producto publicado. El índice de búsqueda se actualiza en hasta 30 segundos.',
      );
    } catch (error) {
      report((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel narrow" onSubmit={submit}>
      <label>
        Nombre del producto
        <input
          name="name"
          required
          maxLength={150}
          placeholder="Ej. Cuaderno de cálculo"
        />
      </label>
      <div className="form-columns">
        <label>
          Precio en COP
          <input name="price" type="number" required min="1" step="1" />
        </label>
        <label>
          Unidades disponibles
          <input name="stock" type="number" required min="0" step="1" />
        </label>
      </div>
      <label>
        Enlace a la foto (opcional)
        <input
          name="imageUrl"
          type="url"
          value={imageUrl}
          maxLength={2048}
          placeholder="https://"
          aria-describedby="photo-help"
          onChange={(event) => {
            setImageUrl(event.target.value);
            setFailedPreview('');
          }}
          onBlur={(event) => setPreviewUrl(event.target.value.trim())}
        />
      </label>
      <small id="photo-help">
        Usa un enlace HTTPS directo a una foto del artículo.
      </small>
      {showPreview &&
        (failedPreview === previewUrl ? (
          <p className="notice" role="status">
            No pudimos mostrar la foto. Revisa el enlace.
          </p>
        ) : (
          <img
            className="publish-preview"
            src={previewUrl}
            alt="Vista previa de la foto del artículo"
            referrerPolicy="no-referrer"
            onError={() => setFailedPreview(previewUrl)}
          />
        ))}
      <button className="primary" disabled={busy}>
        {busy ? 'Publicando…' : 'Publicar producto'}
      </button>
    </form>
  );
}
