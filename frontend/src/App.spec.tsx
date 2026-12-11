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
import { ApiError, api } from './api';
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  api: vi.fn(),
}));
const request = vi.mocked(api);
const profile = {
  id: 'b'.repeat(24),
  name: 'Ana',
  email: 'ana@correounivalle.edu.co',
};
const customer = `/users/${profile.id}`;
const product = {
  id: 'a'.repeat(24),
  name: 'Cuaderno de cálculo',
  price: 12000,
  stock: 3,
};
beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  request.mockResolvedValue([product]);
});
afterEach(cleanup);
it('muestra el catálogo y agrega productos al carrito', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(
    await screen.findByRole('button', { name: 'Agregar Cuaderno de cálculo' }),
  );
  await user.click(screen.getByRole('button', { name: 'Carrito 1' }));
  expect(screen.getByRole('dialog', { name: 'Tu carrito' })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Continuar con mi perfil' }),
  ).toBeTruthy();
});
it('comunica un fallo de API y ofrece reintentar', async () => {
  request.mockRejectedValue(new Error('Servicio no disponible'));
  render(<App />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
});
it('muestra la foto publicada solo en el artículo al que pertenece', async () => {
  const user = userEvent.setup();
  const imageUrl = 'https://example.com/cuaderno.jpg';
  const sameName = { ...product, id: 'b'.repeat(24), imageUrl: null };
  const created = {
    ...product,
    id: 'c'.repeat(24),
    imageUrl,
    category: 'Papelería',
    description: 'Cuaderno de espiral',
  };
  request
    .mockResolvedValueOnce([sameName])
    .mockResolvedValueOnce(created)
    .mockResolvedValueOnce([sameName, created]);
  render(<App />);
  await screen.findByText('Foto no disponible');
  await user.click(screen.getByRole('button', { name: 'Publicar' }));
  await user.type(screen.getByLabelText('Nombre del producto'), created.name);
  await user.type(screen.getByLabelText('Categoría'), created.category);
  await user.type(screen.getByLabelText('Descripción'), created.description);
  await user.type(
    screen.getByLabelText('Precio en COP'),
    String(created.price),
  );
  await user.type(
    screen.getByLabelText('Unidades disponibles'),
    String(created.stock),
  );
  await user.type(
    screen.getByLabelText('Enlace a la foto (opcional)'),
    imageUrl,
  );
  await user.tab();
  expect(
    screen
      .getByAltText('Vista previa de la foto del artículo')
      .getAttribute('src'),
  ).toBe(imageUrl);
  await user.click(screen.getByRole('button', { name: 'Publicar producto' }));
  expect(request).toHaveBeenCalledWith('/products', {
    name: created.name,
    price: created.price,
    stock: created.stock,
    category: created.category,
    description: created.description,
    imageUrl,
  });
  const zoom = await screen.findByRole('button', {
    name: `Ampliar foto de ${created.name}`,
  });
  expect(within(zoom).getByRole('img').getAttribute('src')).toBe(imageUrl);
  expect(screen.getByText('Cuaderno de espiral')).toBeTruthy();
  expect(screen.getByText('Foto no disponible')).toBeTruthy();
});
it('procesa un pedido y su pago simulado con una clave estable', async () => {
  const user = userEvent.setup();
  localStorage.setItem('uv-profile', JSON.stringify(profile));
  const order = {
    id: '11111111-1111-4111-8111-111111111111',
    purchaseId: '44444444-4444-4444-8444-444444444444',
    productName: product.name,
    total: 12000,
    quantity: 1,
    status: 'created',
    createdAt: '2026-11-20T12:00:00Z',
  };
  request.mockImplementation(async (path, body) => {
    if (path === '/products') return [product];
    if (path === customer) return profile;
    if (path === `${customer}/orders` || path === `${customer}/payments`)
      return [];
    if (path === `${customer}/cart`)
      return body ? [{ product, quantity: 1 }] : [];
    if (path === `${customer}/cart/purchase`)
      return [{ product, quantity: 1, purchaseId: order.purchaseId }];
    if (path === `${customer}/cart/checkout`) return order;
    if (path === `${customer}/cart/finish`) return [];
    if (path.startsWith('/recommendations/'))
      return { items: [], preferences: { keywords: [] } };
    if (path === '/payments')
      return {
        id: 'payment',
        orderId: order.id,
        amount: 12000,
        status: 'approved',
        simulated: true,
      };
    throw new Error(path);
  });
  render(<App />);
  const add = await screen.findByRole('button', {
    name: 'Agregar Cuaderno de cálculo',
  });
  await waitFor(() => expect((add as HTMLButtonElement).disabled).toBe(false));
  await user.click(add);
  await user.click(await screen.findByRole('button', { name: 'Carrito 1' }));
  await user.click(
    screen.getByRole('button', { name: 'Confirmar compra simulada' }),
  );
  await waitFor(() =>
    expect(screen.getByText('Pago simulado aprobado')).toBeTruthy(),
  );
  expect(request).toHaveBeenCalledWith('/payments', {
    orderId: order.id,
    idempotencyKey: `checkout_${order.id}`,
  });
  expect(request).toHaveBeenCalledWith(`${customer}/cart/purchase`, {});
  expect(request).toHaveBeenCalledWith(`${customer}/cart/checkout`, {
    productId: product.id,
  });
  expect(request).toHaveBeenCalledWith(`${customer}/cart/finish`, {
    orderId: order.id,
  });
  expect(JSON.parse(localStorage.getItem('uv-cart')!)).toEqual([]);
});

it('agrupa los artículos de una compra y consulta también los pagos nuevos', async () => {
  const user = userEvent.setup();
  localStorage.setItem('uv-profile', JSON.stringify(profile));
  const purchaseId = '44444444-4444-4444-8444-444444444444';
  const orders = [
    {
      id: 'first',
      purchaseId,
      productName: 'Cuaderno',
      total: 12000,
      quantity: 1,
      status: 'created',
      createdAt: '2026-11-20T12:00:00.000Z',
    },
    {
      id: 'second',
      purchaseId,
      productName: 'Bolsa',
      total: 9000,
      quantity: 1,
      status: 'created',
      createdAt: '2026-11-20T12:00:01.000Z',
    },
  ];
  let paymentApproved = false;
  request.mockImplementation(async (path) => {
    if (path === customer) return profile;
    if (path === `${customer}/orders`) return orders;
    if (path === `${customer}/payments`)
      return paymentApproved
        ? [
            {
              id: 'payment',
              orderId: 'first',
              status: 'approved',
              simulated: true,
            },
          ]
        : [];
    if (path === `${customer}/cart`) return [];
    if (path.startsWith('/recommendations/'))
      return { items: [], preferences: { keywords: [] } };
    return [product];
  });
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Mis pedidos' }));
  const purchase = await screen.findByRole('article', {
    name: 'Compra #44444444',
  });
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(within(purchase).getByText('Cuaderno', { exact: true })).toBeTruthy();
  expect(within(purchase).getByText('Bolsa', { exact: true })).toBeTruthy();
  expect(within(purchase).getByText(/21\.000/)).toBeTruthy();
  paymentApproved = true;
  await user.click(
    within(purchase).getByRole('button', { name: 'Consultar estado' }),
  );
  expect(
    await within(purchase).findByText('Pago simulado aprobado'),
  ).toBeTruthy();
  expect(within(purchase).getByText('Pago parcial')).toBeTruthy();
  expect(within(purchase).getByText(/Estado consultado a las/)).toBeTruthy();
});

it('permite cancelar un pedido cuyo pago simulado fue rechazado', async () => {
  const user = userEvent.setup();
  const order = {
    id: '11111111-1111-4111-8111-111111111111',
    productName: product.name,
    total: 12000,
    quantity: 1,
    status: 'created',
    createdAt: '2026-11-20T12:00:00Z',
  };
  localStorage.setItem('uv-profile', JSON.stringify(profile));
  request.mockImplementation(async (path) => {
    if (path === customer) return profile;
    if (path === `${customer}/orders`) return [order];
    if (path === `${customer}/payments`)
      return [
        {
          id: 'declined',
          orderId: order.id,
          status: 'declined',
          simulated: true,
        },
      ];
    if (path === `${customer}/cart`)
      return [{ product, quantity: 1, orderId: order.id }];
    if (path === `${customer}/cart/finish`) return [];
    if (path.startsWith('/recommendations/'))
      return { items: [], preferences: { keywords: [] } };
    return path.endsWith('/cancel')
      ? { ...order, status: 'cancelled' }
      : [product];
  });
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Mis pedidos' }));
  await user.click(
    await screen.findByRole('button', { name: 'Cancelar pedido' }),
  );
  await waitFor(() =>
    expect(screen.getByText('Cancelado', { exact: true })).toBeTruthy(),
  );
  expect(JSON.parse(localStorage.getItem('uv-cart')!)).toEqual([]);
});

it('solicita recuperar o crear el perfil si la base temporal ya no lo tiene', async () => {
  localStorage.setItem('uv-profile', JSON.stringify(profile));
  request.mockImplementation(async (path) => {
    if (path === customer) throw new ApiError(404, 'Usuario no encontrado');
    return [product];
  });
  render(<App />);
  expect(
    await screen.findByRole('heading', { name: 'Crea tu perfil' }),
  ).toBeTruthy();
  expect(
    screen.getByText(/Tu perfil anterior ya no está disponible/),
  ).toBeTruthy();
  expect(localStorage.getItem('uv-profile')).toBe('null');
  expect(request).not.toHaveBeenCalledWith(
    `/recommendations/${profile.id}`,
    undefined,
    expect.anything(),
  );
});
