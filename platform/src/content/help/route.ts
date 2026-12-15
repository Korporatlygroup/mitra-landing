/** Fills {org} and {partner} in a guide route; falls back to the organisation list when the person has none. */
export function resolveHelpRoute(route: string, ids: { business?: string; partner?: string }): string {
  if (route.includes('{org}')) return ids.business ? route.replace('{org}', ids.business) : '/orgs';
  if (route.includes('{partner}')) return ids.partner ? route.replace('{partner}', ids.partner) : '/orgs';
  return route;
}
