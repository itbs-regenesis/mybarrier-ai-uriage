import { route } from '@/server/http/route';
import { Errors } from '@/server/http/errors';
import { ProductUpdateSchema, updateProduct } from '@/server/services/admin';

export const PATCH = route(
  { access: ['admin'], body: ProductUpdateSchema },
  async ({ user, body, params }) => {
    if (!/^[a-zA-Z0-9]{1,32}$/.test(params.key ?? '')) throw Errors.notFound();
    return updateProduct(user.id, params.key!, body);
  },
);
