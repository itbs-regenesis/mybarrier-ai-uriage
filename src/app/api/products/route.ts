import { route } from '@/server/http/route';
import { listProducts } from '@/server/services/catalog';

export const GET = route({ access: 'session' }, async () => ({ products: await listProducts(true) }));
