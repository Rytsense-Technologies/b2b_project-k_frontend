// WIRE-16: in development the API host follows the page's loopback host, so cookies stay same-site.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApiBaseUrl } from './apiConfig';

const onPage = (hostname, protocol = 'http:') => vi.stubGlobal('window', { location: { hostname, protocol } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('getApiBaseUrl', () => {
  it('uses port 8000 on the same loopback host as the page', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
    onPage('127.0.0.1');
    expect(getApiBaseUrl()).toBe('http://127.0.0.1:8000/api/v1');
    onPage('localhost');
    expect(getApiBaseUrl()).toBe('http://localhost:8000/api/v1');
  });

  it('moves a loopback env URL onto the page host', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://localhost:8000/api/v1');
    onPage('127.0.0.1');
    expect(getApiBaseUrl()).toBe('http://127.0.0.1:8000/api/v1');
  });

  it('keeps a relative env URL (the same-origin dev proxy)', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', '/api/v1');
    onPage('127.0.0.1');
    expect(getApiBaseUrl()).toBe('/api/v1');
  });

  it('a deployed HTTPS domain still uses the same-origin proxy', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://localhost:8000/api/v1');
    onPage('app.example.com', 'https:');
    expect(getApiBaseUrl()).toBe('/api/v1');
  });
});
