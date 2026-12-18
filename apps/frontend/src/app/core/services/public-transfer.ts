import { HttpResponse, type HttpInterceptorFn } from '@angular/common/http';
import { ApplicationRef, inject, makeStateKey, REQUEST, TransferState } from '@angular/core';
import { of, tap } from 'rxjs';
import { API_BASE_URL } from './app-environment';

// A request-scoped handoff for anonymous discovery only. Leave live availability,
// private APIs, CMS audit fields and promotion tracking tokens out of the HTML.
const discovery = /^\/(?:releases|currencies|teachers|teachers\/[a-zA-Z0-9_-]+\/profile|bookings\/previews)$/;
const snapshot = makeStateKey<Record<string, unknown>>('publicDiscovery');

export const publicTransfer: HttpInterceptorFn = (request, next) => {
  if (request.method !== 'GET' || request.responseType !== 'json' ||
      !request.url.startsWith(API_BASE_URL + '/') ||
      !discovery.test(request.url.slice(API_BASE_URL.length).split('?')[0]!)) {
    return next(request);
  }
  const state = inject(TransferState);
  if (request.withCredentials || request.credentials === 'include' ||
      request.headers.has('Authorization') || request.headers.has('Cookie')) {
    state.remove(snapshot);
    return next(request);
  }
  const key = request.urlWithParams.slice(API_BASE_URL.length);
  if (inject(REQUEST, { optional: true })) {
    return next(request).pipe(tap(event => {
      if (!(event instanceof HttpResponse) || !event.ok || !event.body) return;
      const value = typeof event.body === 'object' && 'data' in event.body ? event.body.data : event.body;
      if (!value) return;
      const json = JSON.stringify(value);
      if (json.length > 65536 || json.includes('"promotionTracking":')) return;
      state.set(snapshot, { ...state.get(snapshot, {}), [key]: value });
    }));
  }
  if (state.hasKey(snapshot)) {
    const values = state.get(snapshot, {});
    const app = inject(ApplicationRef);
    void app.whenStable().then(() => state.remove(snapshot));
    if (Object.hasOwn(values, key)) {
      const body = values[key];
      delete values[key];
      return of(new HttpResponse({ body, url: request.urlWithParams }));
    }
  }
  return next(request);
};
