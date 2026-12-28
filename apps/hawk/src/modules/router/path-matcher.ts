// Matches a pattern like `/customers/:id` against a url like `/customers/abc`
// and returns `{ params: { id: 'abc' } }` on success, null on miss.

export interface PathMatch {
  params: Record<string, string>;
}

export function matchPath(pattern: string, url: string): PathMatch | null {
  const patternSegments = pattern.split('/').filter(Boolean);
  const urlSegments = url.split('/').filter(Boolean);
  if (patternSegments.length !== urlSegments.length) return null;

  const params: Record<string, string> = {};
  for (let index = 0; index < patternSegments.length; index++) {
    const patternSegment = patternSegments[index];
    const urlSegment = urlSegments[index];
    if (patternSegment.startsWith(':')) {
      params[patternSegment.slice(1)] = decodeURIComponent(urlSegment);
    } else if (patternSegment !== urlSegment) {
      return null;
    }
  }
  return { params };
}
