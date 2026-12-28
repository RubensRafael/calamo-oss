import { isDynamicApiPath } from '../../../src/modules/router/dynamic-api-path';

describe('isDynamicApiPath', () => {
  it('matches /api and nested dynamic routes', () => {
    expect(isDynamicApiPath('/api')).toBe(true);
    expect(isDynamicApiPath('/api/customers')).toBe(true);
    expect(isDynamicApiPath('/api/customers/1')).toBe(true);
  });

  it('does not match dashboard routes', () => {
    expect(isDynamicApiPath('/auth/login')).toBe(false);
    expect(isDynamicApiPath('/projects/abc/objects')).toBe(false);
  });

  it('does not match the legacy path-based slug prefix', () => {
    expect(isDynamicApiPath('/team-project/api/customers')).toBe(false);
  });

  it('does not match paths that merely start with "api"', () => {
    expect(isDynamicApiPath('/apiary')).toBe(false);
    expect(isDynamicApiPath('/api-keys')).toBe(false);
  });
});
