import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subject, of } from 'rxjs';
import { AdminLookupService } from '../core/services/admin-lookup.service';
import { AdminRecordPicker } from './admin-record-picker';

@Component({ standalone: true, imports: [ReactiveFormsModule, AdminRecordPicker], template: '<admin-record-picker kind="teacher" label="Teacher" [formControl]="teacher" />' })
class Host { readonly teacher = new FormControl('old-id', { nonNullable: true }); }

describe('admin record picker', () => {
  const scope = signal('first');
  const allowed = signal(true);
  let lookup: jasmine.SpyObj<AdminLookupService>;
  beforeEach(() => {
    scope.set('first'); allowed.set(true);
    lookup = jasmine.createSpyObj('AdminLookupService', ['scopeKey', 'canSearch', 'resolve', 'search']);
    lookup.scopeKey.and.callFake(() => scope());
    lookup.canSearch.and.callFake(() => allowed());
    lookup.resolve.and.returnValue(of({ id: 'old-id', label: 'Original teacher' }));
    lookup.search.and.returnValue(of([{ id: 'new-id', label: 'Avery Lane', sublabel: 'avery@example.test' }]));
    TestBed.configureTestingModule({ providers: [{ provide: AdminLookupService, useValue: lookup }] });
  });
  it('integrates with forms, preserves the ID during typing, and emits only a chosen record', async () => {
    const fixture = TestBed.createComponent(Host); await fixture.whenStable();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    expect(input.value).toBe('Original teacher');
    input.value = 'Avery'; input.dispatchEvent(new Event('input'));
    await new Promise(resolve => setTimeout(resolve, 300)); await fixture.whenStable();
    expect(fixture.componentInstance.teacher.value).toBe('old-id');
    expect(input.value).toBe('Avery');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); await fixture.whenStable();
    expect(input.value).toBe('Original teacher');
    input.value = 'Avery'; input.dispatchEvent(new Event('input'));
    await new Promise(resolve => setTimeout(resolve, 300)); await fixture.whenStable();
    fixture.nativeElement.querySelector('[role=option]').click(); await fixture.whenStable();
    expect(fixture.componentInstance.teacher.value).toBe('new-id');
    expect(input.value).toContain('Avery Lane');
    expect(lookup.resolve).toHaveBeenCalledTimes(1);
    fixture.componentInstance.teacher.disable(); await fixture.whenStable();
    expect(input.disabled).toBeTrue();
  });
  it('cancels queued searches and clears names when directory access changes, without dropping the saved ID', async () => {
    const fixture = TestBed.createComponent(Host); await fixture.whenStable();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    const pending = new Subject<any>(); lookup.search.and.returnValue(pending);
    input.click(); await fixture.whenStable();
    input.value = 'private'; input.dispatchEvent(new Event('input'));
    scope.set('second'); allowed.set(false); await fixture.whenStable();
    pending.next([{ id: 'private-id', label: 'Private name' }]);
    await new Promise(resolve => setTimeout(resolve, 300)); await fixture.whenStable();
    expect(input.disabled).toBeTrue();
    expect(input.value).toBe('Selection unavailable');
    expect(fixture.componentInstance.teacher.value).toBe('old-id');
    expect(lookup.search).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).not.toContain('Private name');
    (fixture.nativeElement.querySelector('admin-record-picker > button') as HTMLButtonElement).click(); await fixture.whenStable();
    expect(fixture.componentInstance.teacher.value).toBe('');
  });
});
