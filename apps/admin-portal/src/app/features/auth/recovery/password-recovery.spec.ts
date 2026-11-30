import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminPasswordRecovery } from './password-recovery';

describe('Admin public account recovery', () => {
  it('renders the shared recovery form and its router links without an authenticated session', async () => {
    await TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'forgot-password', data: { mode: 'request' }, component: AdminPasswordRecovery }]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/forgot-password');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('sfu-account-recovery-form')).toBeTruthy();
    expect(page.textContent).toContain('Forgot your password?');
    expect(page.querySelector('a[href="/login"]')).toBeTruthy();
  });
});
