import { matchPath } from '../../../src/modules/router/path-matcher';

describe('matchPath', () => {
  it('matches a literal path exactly', () => {
    expect(matchPath('/customers', '/customers')).toEqual({ params: {} });
  });

  it('returns null when segment counts differ', () => {
    expect(matchPath('/customers', '/customers/1')).toBeNull();
    expect(matchPath('/customers/1', '/customers')).toBeNull();
  });

  it('returns null when a literal segment does not match', () => {
    expect(matchPath('/customers', '/widgets')).toBeNull();
  });

  it('extracts a single param', () => {
    expect(matchPath('/customers/:id', '/customers/abc')).toEqual({
      params: { id: 'abc' },
    });
  });

  it('extracts multiple params in order', () => {
    expect(
      matchPath('/widgets/:widget_id/items/:item_id', '/widgets/w1/items/i1'),
    ).toEqual({ params: { widget_id: 'w1', item_id: 'i1' } });
  });

  it('url-decodes param values', () => {
    expect(matchPath('/items/:name', '/items/hello%20world')).toEqual({
      params: { name: 'hello world' },
    });
  });

  it('treats missing leading/trailing slashes consistently', () => {
    expect(matchPath('/customers', 'customers')).toEqual({ params: {} });
    expect(matchPath('/customers/', '/customers')).toEqual({ params: {} });
  });
});
