import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Icon } from './components';
import { catalogPhoto } from './catalogPhotos';

type Flight = { x: number; y: number; dx: number; dy: number };
export type CartNotice =
  | {
      id: number;
      kind: 'added';
      productId: string;
      name: string;
      imageUrl?: string | null;
      quantity: number;
      flight?: Flight;
    }
  | { id: number; kind: 'error' | 'success' | 'info'; message: string };

export function flightToCart(
  from: HTMLElement,
  to: HTMLElement | null,
): Flight | undefined {
  if (!to || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    return;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  const x = start.left + start.width / 2;
  const y = start.top + start.height / 2;
  return {
    x,
    y,
    dx: end.left + end.width / 2 - x,
    dy: end.top + end.height / 2 - y,
  };
}

export function CartFeedback({
  notice,
  onDismiss,
}: {
  notice: CartNotice | null;
  onDismiss?: () => void;
}) {
  const [failedFlightId, setFailedFlightId] = useState<number>();
  const added = notice?.kind === 'added' ? notice : null;
  const photo = added && catalogPhoto(added);
  const flight = added?.flight;
  return (
    <>
      {flight && added && (
        <span
          key={added.id}
          aria-hidden="true"
          className="cart-flight"
          style={
            {
              left: flight.x,
              top: flight.y,
              '--dx': `${flight.dx}px`,
              '--dy': `${flight.dy}px`,
            } as CSSProperties
          }
        >
          {photo && failedFlightId !== added.id ? (
            <img
              src={photo.src}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setFailedFlightId(added.id)}
            />
          ) : (
            <Icon name="bag" size={20} />
          )}
        </span>
      )}
      <div className="cart-announcer" role="status" aria-atomic="true">
        {notice && (
          <div className={`cart-toast toast-${notice.kind}`} key={notice.id}>
            <span className="toast-symbol" aria-hidden="true">
              {added || notice.kind === 'success' ? (
                <Icon name="check" />
              ) : notice.kind === 'info' ? (
                'i'
              ) : (
                '!'
              )}
            </span>
            <div>
              {notice.kind === 'added' ? (
                <>
                  <strong>Añadido al carrito</strong>
                  <span>
                    {notice.name} · En tu carrito: {notice.quantity}
                  </span>
                </>
              ) : (
                <strong>{notice.message}</strong>
              )}
            </div>
            {onDismiss && (
              <button
                type="button"
                className="toast-dismiss"
                onClick={onDismiss}
                aria-label="Cerrar aviso"
              >
                ×
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
