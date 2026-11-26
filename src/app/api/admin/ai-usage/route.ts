import { route } from '@/server/http/route';
import { aiUsageReport } from '@/server/services/admin';

export const GET = route({ access: ['admin'] }, async () => aiUsageReport());
