import { provideAppInitializer } from '@angular/core';
import { Releases } from './app/core/services/releases';
import { publicTransfer } from './app/core/services/public-transfer';
import { provideHttpClient, withInterceptors, type HttpInterceptorFn } from '@angular/common/http';
import { REQUEST_CONTEXT, inject, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideServerRendering } from '@angular/platform-server';
import { provideRouter, withEnabledBlockingInitialNavigation } from '@angular/router';
import { throwError } from 'rxjs';
import { SFU_PROTOCOL_HEADER, SFU_PROTOCOL_VERSION } from '@native-sfu/contracts';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { appErrorModule } from './app/core/services/error-module';

// Render as a guest. Incoming cookies, bearer tokens and request hosts never reach the API.
const publicApi: HttpInterceptorFn = (request, next) => {
  const { apiOrigin } = inject(REQUEST_CONTEXT) as { apiOrigin: string };
  const path = request.url;
  const allowed = /^\/api\/v1\/(?:releases|currencies|desktop\/releases|cms\/pages\/[a-z0-9-]+|teaching-catalog|teachers|teachers\/[a-zA-Z0-9_-]+\/profile|bookings\/previews|bookings\/teachers\/[a-zA-Z0-9_-]+\/catalogue)$/;
  if (request.method !== 'GET' || !allowed.test(path)) {
    return throwError(() => new Error('Only public classroom data is available while rendering.'));
  }
  return next(request.clone({
    url: apiOrigin + path,
    credentials: 'omit', redirect: 'error',
    // The optional conversion quote can involve a remote exchange-rate refresh.
    // Keep the original currency visible and let the browser retry if it is slow.
    timeout: path === '/api/v1/currencies' ? 300 : 5000,
    setHeaders: { [SFU_PROTOCOL_HEADER]: String(SFU_PROTOCOL_VERSION) }
  }));
};

export default function bootstrap(context: BootstrapContext) {
  return bootstrapApplication(AppComponent, {
    providers: [
      provideZonelessChangeDetection(), provideServerRendering(), provideNoopAnimations(),
      appErrorModule(), provideHttpClient(withInterceptors([publicTransfer, publicApi])),
      provideAppInitializer(() => inject(Releases).initialize()),
      provideRouter(routes, withEnabledBlockingInitialNavigation())
    ]
  }, context);
}
