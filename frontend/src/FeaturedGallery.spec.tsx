import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FeaturedGallery } from './FeaturedGallery';

afterEach(cleanup);

it('conserva el producto visible si falla la foto de otra diapositiva', async () => {
  const user = userEvent.setup();
  const products = ['Agenda', 'Cuaderno', 'Bolsa'].map((name, index) => ({
    id: String(index),
    name,
    price: 10000,
    stock: 1,
    imageUrl: `https://example.com/${index}.jpg`,
  }));
  render(<FeaturedGallery products={products} />);
  await user.click(
    screen.getByRole('button', { name: 'Producto destacado siguiente' }),
  );

  fireEvent.error(screen.getByAltText('Foto de Agenda'));

  expect(screen.getByRole('img', { name: 'Foto de Cuaderno' })).toBeTruthy();
  expect(screen.getByText('Cuaderno')).toBeTruthy();
  expect(screen.queryByAltText('Foto de Agenda')).toBeNull();
});
