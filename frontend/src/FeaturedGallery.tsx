import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { money } from './api';
import type { Product } from './api';
import { catalogPhoto } from './catalogPhotos';
import { Icon } from './components';

export function FeaturedGallery({ products }: { products: Product[] }) {
  const [selectedId, setSelectedId] = useState<string>();
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const gesture = useRef<{ x: number; y: number; pointer: number } | null>(
    null,
  );
  const collection = products
    .filter((product) => product.stock > 0)
    .flatMap((product) => {
      const photo = catalogPhoto(product);
      return photo && !broken.has(photo.src) ? [{ product, photo }] : [];
    })
    .slice(0, 3);
  if (!collection.length) return null;

  const index = Math.max(
    collection.findIndex(({ product }) => product.id === selectedId),
    0,
  );
  const featured = collection[index].product;
  const rotates = collection.length > 1;
  function step(direction: number) {
    const next = (index + direction + collection.length) % collection.length;
    setSelectedId(collection[next].product.id);
  }

  function startGesture(event: PointerEvent<HTMLDivElement>) {
    if (!rotates || !event.isPrimary || event.button !== 0) return;
    gesture.current = {
      x: event.clientX,
      y: event.clientY,
      pointer: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function finishGesture(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    if (!start || start.pointer !== event.pointerId) return;
    gesture.current = null;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(event.clientY - start.y))
      step(dx < 0 ? 1 : -1);
  }

  return (
    <figure
      className="hero-feature"
      aria-label="Galería de productos destacados"
      onKeyDown={(event) => {
        if (
          rotates &&
          (event.key === 'ArrowRight' || event.key === 'ArrowLeft')
        ) {
          event.preventDefault();
          step(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}
    >
      <div
        className={rotates ? 'feature-stage can-swipe' : 'feature-stage'}
        onPointerDown={startGesture}
        onPointerUp={finishGesture}
        onLostPointerCapture={() => {
          gesture.current = null;
        }}
      >
        {collection.map(({ product, photo }, frame) => (
          <img
            key={product.id}
            src={photo.src}
            alt={photo.description}
            aria-hidden={frame !== index}
            className={frame === index ? 'is-current' : ''}
            fetchPriority={frame === 0 ? 'high' : 'low'}
            referrerPolicy="no-referrer"
            onError={() =>
              setBroken((previous) => new Set(previous).add(photo.src))
            }
            draggable={false}
          />
        ))}
      </div>
      <figcaption>
        <div className="feature-caption">
          <span className="feature-label">Destacado</span>
          <span aria-live="polite" aria-atomic="true">
            <strong key={featured.id}>{featured.name}</strong>
            <span className="feature-price">{money(featured.price)}</span>
          </span>
        </div>
        {rotates && (
          <div className="feature-controls">
            <button
              type="button"
              className="feature-prev"
              aria-label="Producto destacado anterior"
              onClick={() => step(-1)}
            >
              <Icon name="arrow" size={18} />
            </button>
            <button
              type="button"
              aria-label="Producto destacado siguiente"
              onClick={() => step(1)}
            >
              <Icon name="arrow" size={18} />
            </button>
          </div>
        )}
      </figcaption>
    </figure>
  );
}
