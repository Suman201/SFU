import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { REQUEST, TransferState, makeStateKey } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from './app-environment';
import { publicTransfer } from './public-transfer';

describe('Public discovery transfer', () => {
  const key = makeStateKey<Record<string, unknown>>('publicDiscovery');
  const url = API_BASE_URL + '/teachers';
  function setup(server = false) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([publicTransfer])), provideHttpClientTesting(),
        { provide: REQUEST, useValue: server ? new Request('https://school.example/') : null }
      ]
    });
    return { http: TestBed.inject(HttpClient), api: TestBed.inject(HttpTestingController), state: TestBed.inject(TransferState) };
  }

  it('hands off only small anonymous discovery data, with no headers or tracking links', () => {
    const { http, api, state } = setup(true);
    const read = (path: string, data: object) => {
      http.get(API_BASE_URL + path).subscribe();
      api.expectOne(API_BASE_URL + path).flush({ data, requestId: 'internal-id' });
    };
    read('/bookings/teachers/avery/catalogue', { slots: ['private'] });
    read('/cms/pages/home', { createdByUserId: 'editor' });
    read('/teachers/avery/profile', { promotionTracking: { token: 'private' } });
    read('/teachers', { bio: 'x'.repeat(66000) });
    read('/currencies', { defaultCurrency: 'EUR' });
    expect(state.get(key, {})).toEqual({ '/currencies': { defaultCurrency: 'EUR' } });
    api.verify();
  });

  it('uses the exact query once, then asks the API again', () => {
    const { http, api, state } = setup();
    state.set(key, { '/teachers?limit=12': { total: 4 } });
    http.get(url + '?q=math').subscribe();
    api.expectOne(url + '?q=math').flush({ total: 1 });
    const results: unknown[] = [];
    const read = () => http.get(url, { params: { limit: 12 } }).subscribe(data => results.push(data));
    read();
    api.expectNone(url + '?limit=12');
    read();
    api.expectOne(url + '?limit=12').flush({ total: 5 });
    expect(results).toEqual([{ total: 4 }, { total: 5 }]);
    api.verify();
  });

  it('discards unused guest data on an authenticated request', () => {
    const { http, api, state } = setup();
    state.set(key, { '/teachers': { total: 4 } });
    http.get(url, { headers: { Authorization: 'Bearer test' } }).subscribe();
    api.expectOne(url).flush({ total: 3 });
    expect(state.hasKey(key)).toBeFalse();
    api.verify();
  });
});
