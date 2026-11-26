import { route } from '@/server/http/route';
import { listProducts } from '@/server/services/catalog';

export const GET = route({ access: ['admin'] }, async () => ({ products: await listProducts(false) }));
