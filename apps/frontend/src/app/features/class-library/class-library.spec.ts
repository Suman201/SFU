import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ClassSessionService } from '../class-session/class-session.service';
import { ClassLibrary } from './class-library';

describe('Class library filters', () => {
  async function setup() {
    const requests: Subject<any>[] = [];
    const service = {
      getClassLibraryFilterOptions: jasmine.createSpy().and.returnValue(of({ courses: [{ id: 'course-1', label: 'Calculus' }], batches: [] })),
      searchClassLibrary: jasmine.createSpy().and.callFake(() => { const request = new Subject<any>(); requests.push(request); return request; }),
      errorMessage: () => 'Search unavailable'
    };
    await TestBed.configureTestingModule({ imports: [ClassLibrary], providers: [
      { provide: AuthService, useValue: { role: signal('student') } },
      { provide: ClassSessionService, useValue: service }
    ] }).overrideComponent(ClassLibrary, { set: { template: '', imports: [] } }).compileComponents();
    const fixture = TestBed.createComponent(ClassLibrary);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance as any, service, requests };
  }

  it('recovers from search errors without losing named options or leaving controls loading', async () => {
    const { component, service, requests } = await setup();
    expect(service.getClassLibraryFilterOptions).toHaveBeenCalledWith(false);
    requests[0]!.error(new Error('offline'));
    expect(component.loading()).toBeFalse();
    expect(component.error()).toBe('Search unavailable');
    component.submit();
    requests[1]!.next({ items: [], total: 0 }); requests[1]!.complete();
    expect(component.error()).toBe('');
    expect(component.loading()).toBeFalse();
    expect(component.filterOptions().courses[0].label).toBe('Calculus');
    expect(service.getClassLibraryFilterOptions).toHaveBeenCalledTimes(1);
  });

  it('cancels an older search so a late response cannot replace the current results', async () => {
    const { component, requests } = await setup();
    component.submit();
    requests[1]!.next({ items: [{ id: 'current' }], total: 1 }); requests[1]!.complete();
    requests[0]!.next({ items: [{ id: 'stale' }], total: 1 });
    expect(component.results().map((item: any) => item.id)).toEqual(['current']);
  });
});
