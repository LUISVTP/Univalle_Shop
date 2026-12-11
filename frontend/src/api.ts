export interface Product {
  id: string;
  name: string;
  price: number;
  stock: number;
  imageUrl?: string | null;
  reason?: string;
}
export interface Profile {
  id: string;
  name: string;
  email: string;
  createdAt?: string;
}
export interface Session {
  token: string;
  user: Profile;
}
export interface Order {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  status: 'created' | 'cancelled';
  version: number;
  createdAt: string;
  cancellationReason?: string;
}
export interface OrderEvent {
  id: string;
  aggregateId: string;
  version: number;
  occurredAt: string;
  type: 'OrderCreated' | 'OrderCancelled';
  data: Order;
}
export interface Payment {
  id: string;
  orderId: string;
  userId: string;
  amount: number;
  status: 'approved' | 'declined';
  simulated: true;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
const SESSION_KEY = 'uv-session';
export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    return session?.token && session.user?.id ? session : null;
  } catch {
    return null;
  }
}
export function saveSession(session: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}
export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}
export function authToken(): string | null {
  return loadSession()?.token ?? null;
}
export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const token = authToken();
  const response = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) {
      clearSession();
      window.dispatchEvent(new Event('uv-unauthorized'));
    }
    throw new ApiError(
      typeof data.message === 'string'
        ? data.message
        : `Error ${response.status}`,
      response.status,
    );
  }
  return data as T;
}
export const money = (value: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value);
