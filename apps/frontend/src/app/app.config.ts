import { Releases } from './core/services/releases';
import { publicTransfer } from './core/services/public-transfer';
import { appErrorModule } from './core/services/error-module';
import { errorInterceptor } from '@sapiovian/error-ui';
import { ViewportScroller } from '@angular/common';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import {
  provideHttpClient,
  withInterceptors,
  withXhr,
} from '@angular/common/http';
import { provideRouter, withEnabledBlockingInitialNavigation, withInMemoryScrolling } from '@angular/router';
import { authInterceptor } from './core/services/auth.interceptor';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    appErrorModule(),
    provideZonelessChangeDetection(),
    provideAnimationsAsync(),
    provideHttpClient(withXhr(), withInterceptors([errorInterceptor, authInterceptor, publicTransfer])),
    provideAppInitializer(() => inject(Releases).initialize()),
    provideAppInitializer(() => inject(ViewportScroller).setOffset([0, 96])),
    provideRouter(
      routes,
      // Keep server-rendered content on screen while the route bundle loads.
      ...(typeof document !== 'undefined' && document.querySelector('sfu-root[ng-server-context]')
        ? [withEnabledBlockingInitialNavigation()] : []),
      withInMemoryScrolling({
        anchorScrolling: 'enabled',
        scrollPositionRestoration: 'enabled',
      }),
    ),
  ],
};
