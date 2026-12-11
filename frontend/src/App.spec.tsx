import {
  render,
  screen,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import App from './App';
import { api } from './api';
import type { Product } from './api';
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  api: vi.fn(),
}));
const request = vi.mocked(api);
const product = {
  id: 'a'.repeat(24),
  name: 'Cuaderno de cálculo',
  price: 12000,
  stock: 3,
};
const user = {
  id: 'b'.repeat(24),
  name: 'Ana',
  email: 'ana@correounivalle.edu.co',
};
function signIn() {
  localStorage.setItem(
    'uv-session',
    JSON.stringify({ token: 'test-token', user }),
  );
}
function recommendations() {
  return { items: [], preferences: { keywords: [] } };
}
beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  request.mockImplementation(async (path) =>
    path.startsWith('/recommendations/') ? recommendations() : [product],
  );
});
afterEach(cleanup);
it('muestra el catálogo y agrega productos al carrito', async () => {
  const browser = userEvent.setup();
  signIn();
  render(<App />);
  await browser.click(
    await screen.findByRole('button', { name: 'Agregar Cuaderno de cálculo' }),
  );
  await browser.click(screen.getByRole('button', { name: 'Carrito 1' }));
  expect(screen.getByRole('dialog', { name: 'Tu carrito' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Confirmar compra simulada' }),
  ).toBeTruthy();
});
it('pide iniciar sesión con el correo institucional antes de mostrar la tienda', async () => {
  const browser = userEvent.setup();
  request.mockImplementation(async (path, body) => {
    if (path === '/auth/login' && body)
      return { token: 'token', user };
    if (path.startsWith('/recommendations/')) return recommendations();
    return [product];
  });
  render(<App />);
  expect(
    screen.getByRole('heading', { name: 'Iniciar sesión' }),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Carrito 0' })).toBeNull();
  const form = screen
    .getByRole('heading', { name: 'Iniciar sesión' })
    .closest('form')!;
  await browser.type(
    within(form).getByLabelText('Correo institucional'),
    user.email,
  );
  await browser.type(within(form).getByLabelText('Contraseña'), 'ClaveLarga123!');
  await browser.click(
    within(form).getByRole('button', { name: 'Entrar a UnivalleShop' }),
  );
  expect(
    await screen.findByRole('button', { name: 'Agregar Cuaderno de cálculo' }),
  ).toBeTruthy();
  expect(request).toHaveBeenCalledWith('/auth/login', {
    email: user.email,
    password: 'ClaveLarga123!',
  });
  expect(JSON.parse(localStorage.getItem('uv-session')!)).toEqual({
    token: 'token',
    user,
  });
});
it('comunica un fallo de API y ofrece reintentar', async () => {
  signIn();
  request.mockRejectedValue(new Error('Servicio no disponible'));
  render(<App />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
});
it('muestra la foto publicada solo en el artículo al que pertenece', async () => {
  const browser = userEvent.setup();
  signIn();
  const imageUrl = 'https://example.com/cuaderno.jpg';
  const sameName = { ...product, id: 'b'.repeat(24), imageUrl: null };
  const created = { ...product, id: 'c'.repeat(24), imageUrl };
  let catalog: Product[] = [sameName];
  request.mockImplementation(async (path, body) => {
    if (path === '/products' && body) {
      catalog = [sameName, created];
      return created;
    }
    if (path === '/products') return catalog;
    if (path.startsWith('/recommendations/')) return recommendations();
    throw new Error(path);
  });
  render(<App />);
  await screen.findByText('Foto no disponible');
  await browser.click(screen.getByRole('button', { name: 'Publicar' }));
  await browser.type(
    screen.getByLabelText('Nombre del producto'),
    created.name,
  );
  await browser.type(
    screen.getByLabelText('Precio en COP'),
    String(created.price),
  );
  await browser.type(
    screen.getByLabelText('Unidades disponibles'),
    String(created.stock),
  );
  await browser.type(
    screen.getByLabelText('Enlace a la foto (opcional)'),
    imageUrl,
  );
  await browser.tab();
  expect(
    screen
      .getByAltText('Vista previa de la foto del artículo')
      .getAttribute('src'),
  ).toBe(imageUrl);
  await browser.click(
    screen.getByRole('button', { name: 'Publicar producto' }),
  );
  expect(request).toHaveBeenCalledWith('/products', {
    name: created.name,
    price: created.price,
    stock: created.stock,
    imageUrl,
  });
  const zoom = await screen.findByRole('button', {
    name: `Ampliar foto de ${created.name}`,
  });
  expect(within(zoom).getByRole('img').getAttribute('src')).toBe(imageUrl);
  expect(screen.getByText('Foto no disponible')).toBeTruthy();
});
it('procesa un pedido y su pago simulado con una clave estable', async () => {
  const browser = userEvent.setup();
  signIn();
  const order = {
    id: '11111111-1111-4111-8111-111111111111',
    userId: user.id,
    productId: product.id,
    productName: product.name,
    unitPrice: product.price,
    total: 12000,
    quantity: 1,
    status: 'created',
    version: 1,
    createdAt: '2026-11-20T12:00:00Z',
  };
  request.mockImplementation(async (path, body) => {
    if (path === '/products') return [product];
    if (path.startsWith('/recommendations/')) return recommendations();
    if (path === '/orders') return body ? order : [order];
    if (path === '/payments')
      return {
        id: 'payment',
        orderId: order.id,
        userId: user.id,
        amount: 12000,
        status: 'approved',
        simulated: true,
      };
    throw new Error(path);
  });
  render(<App />);
  await browser.click(
    await screen.findByRole('button', { name: 'Agregar Cuaderno de cálculo' }),
  );
  await browser.click(screen.getByRole('button', { name: 'Carrito 1' }));
  await browser.click(
    screen.getByRole('button', { name: 'Confirmar compra simulada' }),
  );
  await waitFor(() =>
    expect(screen.getByText('Pago simulado aprobado')).toBeTruthy(),
  );
  expect(request).toHaveBeenCalledWith('/orders', {
    productId: product.id,
    quantity: 1,
  });
  expect(request).toHaveBeenCalledWith('/payments', {
    orderId: order.id,
    idempotencyKey: `checkout_${order.id}`,
  });
  expect(JSON.parse(localStorage.getItem('uv-cart')!)).toEqual([]);
});
it('permite cancelar un pedido y consultar su seguimiento', async () => {
  const browser = userEvent.setup();
  signIn();
  const order = {
    id: '11111111-1111-4111-8111-111111111111',
    userId: user.id,
    productId: product.id,
    productName: product.name,
    unitPrice: product.price,
    total: 12000,
    quantity: 1,
    status: 'created',
    version: 1,
    createdAt: '2026-11-20T12:00:00Z',
  };
  const cancelled = {
    ...order,
    status: 'cancelled',
    version: 2,
    cancellationReason: 'Prueba',
  };
  localStorage.setItem(
    'uv-receipts',
    JSON.stringify([
      {
        order,
        payment: {
          id: 'declined',
          orderId: order.id,
          userId: user.id,
          amount: 12000,
          status: 'declined',
          simulated: true,
        },
      },
    ]),
  );
  localStorage.setItem(
    'uv-cart',
    JSON.stringify([{ product, quantity: 1, orderId: order.id }]),
  );
  request.mockImplementation(async (path) => {
    if (path === '/products') return [product];
    if (path.startsWith('/recommendations/')) return recommendations();
    if (path === '/orders') return [order];
    if (path.endsWith('/cancel')) return cancelled;
    if (path.endsWith('/events'))
      return [
        {
          id: 'event-1',
          aggregateId: order.id,
          version: 1,
          occurredAt: order.createdAt,
          type: 'OrderCreated',
          data: order,
        },
        {
          id: 'event-2',
          aggregateId: order.id,
          version: 2,
          occurredAt: '2026-11-20T13:00:00Z',
          type: 'OrderCancelled',
          data: cancelled,
        },
      ];
    throw new Error(path);
  });
  render(<App />);
  await browser.click(screen.getByRole('button', { name: 'Mis pedidos' }));
  await browser.click(
    await screen.findByRole('button', { name: 'Cancelar pedido' }),
  );
  await waitFor(() =>
    expect(screen.getByText('Cancelado', { exact: true })).toBeTruthy(),
  );
  expect(screen.getByText('Pedido cancelado')).toBeTruthy();
  expect(JSON.parse(localStorage.getItem('uv-cart')!)).toEqual([]);
});
