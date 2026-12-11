import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'univalleshop:public';

/** Marca una ruta como accesible sin token de sesión. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
