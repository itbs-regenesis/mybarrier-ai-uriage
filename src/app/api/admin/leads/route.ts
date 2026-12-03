import { route } from '@/server/http/route';
import { LeadFilterSchema, listLeads } from '@/server/services/leads';

export const GET = route({ access: 'admin', query: LeadFilterSchema }, async ({ query }) => listLeads(query));
