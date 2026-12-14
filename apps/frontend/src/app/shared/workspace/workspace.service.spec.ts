import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { WorkspaceService } from './workspace.service';

describe('Workspace presentation boundaries', () => {
  let events: Subject<NavigationEnd>;
  const role = signal<string | null>('student');
  let workspace: WorkspaceService;
  const visit = (path: string) => events.next(new NavigationEnd(1, path, path));
  beforeEach(() => {
    role.set('student');
    events = new Subject();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { role } },
        { provide: Router, useValue: { url: '/', events } },
      ],
    });
    workspace = TestBed.inject(WorkspaceService);
  });
  it('uses workspace chrome for signed-in learning and account routes', () => {
    for (const path of [
      '/student/dashboard',
      '/student/assignments/abc',
      '/calendar',
      '/class-library',
      '/bookings/abc',
      '/payments/owned-payment',
      '/account/settings',
      '/account/billing?source=booking',
    ]) {
      visit(path);
      expect(workspace.active()).withContext(path).toBeTrue();
    }
  });
  it('keeps public discovery and booking selection outside workspace chrome', () => {
    for (const path of [
      '/',
      '/teachers',
      '/teachers/abc',
      '/teachers/abc/book',
      '/booking/batches/abc',
      '/resources',
      '/student/login',
      '/teacher/login',
      '/account/confirm-email',
    ]) {
      visit(path);
      expect(workspace.active()).withContext(path).toBeFalse();
    }
  });
  it('preserves the dedicated desktop, classroom and whiteboard layouts', () => {
    for (const path of [
      '/desktop/upcoming',
      '/desktop/calendar',
      '/class-session/student',
      '/class-session/teacher',
      '/rooms/abc',
      '/whiteboard',
      '/payments/test-checkout/owned-payment',
    ]) {
      visit(path);
      expect(workspace.active()).withContext(path).toBeFalse();
    }
  });
  it('supports teaching pages without changing route authorization', () => {
    role.set('teacher');
    visit('/teacher/dashboard/batches/abc');
    expect(workspace.active()).toBeTrue();
  });
  it('removes workspace presentation on sign-out or non-learning roles', () => {
    visit('/account/billing');
    role.set(null);
    expect(workspace.active()).toBeFalse();
    role.set('admin');
    expect(workspace.active()).toBeFalse();
  });
});
