import { route } from '@/server/http/route';
import { listProducts } from '@/server/services/catalog';

export const GET = route({ access: 'public' }, async () => ({ products: await listProducts(true) }));
