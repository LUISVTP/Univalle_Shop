import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CartFeedback } from './CartFeedback';
import type { CartNotice } from './CartFeedback';

afterEach(cleanup);

it('muestra el icono del carrito si falla la imagen de la animación', () => {
  const notice: CartNotice = {
    id: 1,
    kind: 'added',
    productId: '1',
    name: 'Cuaderno',
    imageUrl: 'https://example.com/cuaderno.jpg',
    quantity: 1,
    flight: { x: 2, y: 4, dx: 8, dy: 16 },
  };
  const { container, rerender } = render(<CartFeedback notice={notice} />);
  const flightImage = container.querySelector('.cart-flight img');
  expect(flightImage).not.toBeNull();

  fireEvent.error(flightImage!);

  expect(container.querySelector('.cart-flight img')).toBeNull();
  expect(container.querySelector('.cart-flight svg')).not.toBeNull();
  expect(screen.getByRole('status').textContent).toContain(
    'Añadido al carrito',
  );

  rerender(<CartFeedback notice={{ ...notice, id: 2 }} />);
  expect(container.querySelector('.cart-flight img')).not.toBeNull();
});
