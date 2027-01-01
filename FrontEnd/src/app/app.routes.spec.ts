import { routes } from './app.routes';

describe('Public routes', () => {
  it('registers a public team page before the wildcard route', () => {
    const publicShell = routes.find((route) => route.path === '');
    const children = publicShell?.children ?? [];
    const teamIndex = children.findIndex((route) => route.path === 'team');
    const wildcardIndex = children.findIndex((route) => route.path === '**');

    expect(teamIndex).toBeGreaterThanOrEqual(0);
    expect(teamIndex).toBeLessThan(wildcardIndex);
  });

  it('registers the article detail route before the wildcard route', () => {
    const publicShell = routes.find((route) => route.path === '');
    const children = publicShell?.children ?? [];
    const articleIndex = children.findIndex((route) => route.path === 'blog/:slug');
    const wildcardIndex = children.findIndex((route) => route.path === '**');

    expect(articleIndex).toBeGreaterThanOrEqual(0);
    expect(articleIndex).toBeLessThan(wildcardIndex);
  });

  it('sends retired project addresses to the current one, in each language, ahead of the :slug page', () => {
    const shells = [
      { children: routes.find((route) => route.path === '')?.children ?? [], prefix: '' },
      { children: routes.find((route) => route.path === 'ar')?.children ?? [], prefix: '/ar' },
    ];
    for (const { children, prefix } of shells) {
      const detail = children.findIndex((route) => route.path === 'projects/:slug');
      for (const [from, to] of [
        ['sbc-commercial-office', 'SBC'],
        ['diyari-irqah-residential', 'diyari-al-arid-residential'],
        ['contemporary-duplex-villa-riyadh', 'hana-al-saif-dammam'],
      ]) {
        const retired = children.findIndex((route) => route.path === `projects/${from}`);
        // Absolute and in the same language: a relative target ends on a missing page
        // in either the browser router or the prerender.
        expect(children[retired]).toEqual(
          expect.objectContaining({ pathMatch: 'full', redirectTo: `${prefix}/projects/${to}` }),
        );
        expect(retired).toBeGreaterThanOrEqual(0);
        expect(retired).toBeLessThan(detail);
        // One hop: the new address is not itself redirected.
        expect(children.some((route) => route.path === `projects/${to}`)).toBe(false);
      }
    }
  });
});
