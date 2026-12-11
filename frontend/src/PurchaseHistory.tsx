import { money } from './api';
import type { Order, Payment } from './api';

export type Receipt = { order: Order; payment?: Payment };

export function purchaseKey(order: Order) {
  return order.purchaseId
    ? `purchase:${order.purchaseId}`
    : `order:${order.id}`;
}

const states = {
  approved: 'Pago simulado aprobado',
  pending: 'Pendiente de pago',
  declined: 'Pago simulado rechazado',
  cancelled: 'Cancelado',
};
const purchaseStates = {
  approved: 'Pagada',
  mixed: 'Pago parcial',
  pending: 'Pago pendiente',
  declined: 'Pago rechazado',
  cancelled: 'Cancelada',
};
function receiptStatus({ order, payment }: Receipt) {
  return order.status === 'cancelled'
    ? 'cancelled'
    : (payment?.status ?? 'pending');
}

export function PurchaseHistory({
  receipts,
  checkedAt,
  checking,
  busy,
  onConsult,
  onPay,
  onCancel,
}: {
  receipts: Receipt[];
  checkedAt: Record<string, string>;
  checking?: string;
  busy: boolean;
  onConsult: (key: string) => void;
  onPay: (order: Order) => void;
  onCancel: (receipt: Receipt) => void;
}) {
  const groups = new Map<string, Receipt[]>();
  for (const receipt of receipts) {
    const key = purchaseKey(receipt.order);
    const lines = groups.get(key) ?? [];
    lines.push(receipt);
    groups.set(key, lines);
  }
  return (
    <div className="receipt-list">
      {Array.from(groups, ([key, lines]) => {
        const { order } = lines[0]!;
        const reference = order.purchaseId ?? order.id;
        const date = lines.reduce(
          (earliest, line) =>
            line.order.createdAt < earliest ? line.order.createdAt : earliest,
          order.createdAt,
        );
        const total = lines.reduce(
          (sum, line) =>
            sum + (line.order.status === 'cancelled' ? 0 : line.order.total),
          0,
        );
        const activeStates = lines
          .map(receiptStatus)
          .filter((state) => state !== 'cancelled');
        const purchaseStatus = !activeStates.length
          ? 'cancelled'
          : activeStates.every((state) => state === 'approved')
            ? 'approved'
            : activeStates.includes('approved')
              ? 'mixed'
              : activeStates.includes('pending')
                ? 'pending'
                : 'declined';
        return (
          <article
            key={key}
            className="panel purchase"
            aria-labelledby={`heading-${key}`}
          >
            <div className="purchase-heading">
              <div>
                <time dateTime={date}>
                  {new Date(date).toLocaleDateString('es-CO')}
                </time>
                <h3 id={`heading-${key}`}>
                  {order.purchaseId ? 'Compra' : 'Pedido'} #
                  {reference.slice(0, 8).toUpperCase()}
                </h3>
              </div>
              <div className="purchase-total">
                {order.purchaseId && (
                  <span className={`pill ${purchaseStatus}`}>
                    {purchaseStates[purchaseStatus]}
                  </span>
                )}
                <span>Total</span>
                <strong>{money(total)}</strong>
              </div>
            </div>
            <ul className="purchase-lines" aria-label="Artículos de la compra">
              {lines.map((receipt) => {
                const item = receipt.order;
                const state = receiptStatus(receipt);
                return (
                  <li key={item.id} className="purchase-line">
                    <div>
                      <h4>{item.productName}</h4>
                      <p>
                        {item.quantity}{' '}
                        {item.quantity === 1 ? 'unidad' : 'unidades'} ·{' '}
                        {money(item.total)}
                      </p>
                      <details className="purchase-reference">
                        <summary>Referencias</summary>
                        <small>Pedido {item.id}</small>
                        {receipt.payment && (
                          <small>Transacción {receipt.payment.id}</small>
                        )}
                      </details>
                    </div>
                    <div className="purchase-line-actions">
                      <span className={`pill ${state}`}>{states[state]}</span>
                      {state === 'pending' && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy}
                          onClick={() => onPay(item)}
                        >
                          Pagar pedido
                        </button>
                      )}
                      {(state === 'pending' || state === 'declined') && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy}
                          onClick={() => onCancel(receipt)}
                        >
                          Cancelar pedido
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="purchase-footer">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => onConsult(key)}
              >
                {checking === key ? 'Consultando…' : 'Consultar estado'}
              </button>
              {checkedAt[key] && (
                <span className="muted">
                  Estado consultado a las {checkedAt[key]}
                </span>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
