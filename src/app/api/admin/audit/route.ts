import { route } from '@/server/http/route';
import { auditEntries } from '@/server/services/admin';

export const GET = route({ access: ['admin'] }, async () => ({ entries: await auditEntries() }));
