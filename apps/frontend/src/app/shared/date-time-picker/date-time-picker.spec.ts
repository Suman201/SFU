import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { DateTimePicker } from './date-time-picker';

@Component({
  standalone: true,
  imports: [DateTimePicker, ReactiveFormsModule, FormsModule],
  template: `
    <form>
      <label for="date">Invoice date</label>
      <input sfuDateTime id="date" type="date" [formControl]="date" min="2026-10-02" max="2026-10-20" required>
      <label>Lesson time<input sfuDateTime type="time" name="time" [(ngModel)]="time" step="300" min="09:00" max="17:00"></label>
      <label>Due date<input sfuDateTime type="datetime-local" [value]="due()" (input)="update($event)"></label>
      @if (extra()) { <input sfuDateTime aria-label="Optional date" type="date"> }
      <fieldset [disabled]="locked()"><input sfuDateTime aria-label="Restricted date" type="date"></fieldset>
    </form>`,
})
class Host {
  date = new FormControl('2026-10-04');
  time = '10:30';
  due = signal('2026-10-25T01:30');
  extra = signal(false);
  locked = signal(true);
  update(event: Event) { this.due.set((event.target as HTMLInputElement).value); }
}

describe('Shared WTS date/time integration', () => {
  let fixture: ComponentFixture<Host>;
  const dialog = () => document.querySelector<HTMLDivElement>('.sfu-date-dialog')!;
  const action = (label: string) => Array.from(dialog().querySelectorAll('.sfu-date-dialog__actions button')).find(b => b.textContent === label)! as HTMLButtonElement;
  const day = (value: string) => dialog().querySelector<HTMLButtonElement>(`button[data-date="${value}"]`)!;
  const open = (index = 0) => fixture.nativeElement.querySelectorAll('.sfu-date-input__trigger')[index].click();

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
  });
  afterEach(() => fixture.destroy());

  it('applies canonical date strings to reactive forms and respects date bounds', () => {
    open();
    expect(dialog().matches(':popover-open')).toBeTrue();
    expect(dialog().getAttribute('aria-label')).toBe('Choose Invoice date');
    expect(day('2026-10-01').disabled).toBeTrue();
    day('2026-10-06').click();
    expect(action('Apply').disabled).toBeFalse();
    expect(fixture.componentInstance.date.value).toBe('2026-10-04');
    action('Apply').click();
    expect(fixture.componentInstance.date.value).toBe('2026-10-06');
    expect(document.querySelector('.sfu-date-dialog')).toBeNull();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#date'));
  });

  it('cancels a draft without changing the form and allows clearing required fields', () => {
    open();
    day('2026-10-06').click();
    action('Cancel').click();
    expect(fixture.componentInstance.date.value).toBe('2026-10-04');
    open();
    action('Clear').click();
    expect(fixture.componentInstance.date.value).toBe('');
    expect(fixture.componentInstance.date.hasError('required')).toBeTrue();
  });

  it('preserves time-only ngModel values and native second-based step constraints', async () => {
    open(1);
    expect(dialog().querySelector('.wts-date-time-picker__calendar')?.hasAttribute('hidden')).toBeTrue();
    expect(dialog().querySelectorAll('.wts-date-time-picker__dropdown-button').length).toBe(2);
    action('Apply').click();
    await fixture.whenStable();
    expect(fixture.componentInstance.time).toBe('10:30');
    const input = fixture.nativeElement.querySelector('input[type="time"]') as HTMLInputElement;
    input.value = '10:32';
    open(1);
    expect(action('Apply').disabled).toBeTrue();
    action('Cancel').click();
  });

  it('keeps wall-clock datetime values unchanged, including ambiguous DST times', () => {
    open(2);
    action('Apply').click();
    expect(fixture.componentInstance.due()).toBe('2026-10-25T01:30');
  });

  it('reads programmatic form changes on opening and prevents disabled edits', async () => {
    fixture.componentInstance.date.setValue('2026-10-15');
    fixture.detectChanges();
    open();
    expect(day('2026-10-15').getAttribute('aria-selected')).toBe('true');
    fixture.componentInstance.date.disable();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector('.sfu-date-dialog')).toBeNull();
    expect(fixture.nativeElement.querySelector('.sfu-date-input__trigger').disabled).toBeTrue();
  });

  it('supports the keyboard shortcut and Escape cancellation', () => {
    const input = fixture.nativeElement.querySelector('#date') as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    day('2026-10-06').click();
    dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(document.querySelector('.sfu-date-dialog')).toBeNull();
    expect(fixture.componentInstance.date.value).toBe('2026-10-04');
  });

  it('removes dynamically destroyed wrappers and an open dialog', async () => {
    fixture.componentInstance.extra.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.nativeElement.querySelector('input[aria-label="Optional date"]').nextElementSibling.click();
    fixture.componentInstance.extra.set(false);
    fixture.detectChanges();
    expect(document.querySelector('.sfu-date-dialog')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.sfu-date-input').length).toBe(4);
  });

  it('respects disabled permission fieldsets, including changes while choosing', async () => {
    const input = fixture.nativeElement.querySelector('input[aria-label="Restricted date"]') as HTMLInputElement;
    expect((input.nextElementSibling as HTMLButtonElement).disabled).toBeTrue();
    fixture.componentInstance.locked.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    (input.nextElementSibling as HTMLButtonElement).click();
    expect(dialog().matches(':popover-open')).toBeTrue();
    fixture.componentInstance.locked.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.querySelector('.sfu-date-dialog')).toBeNull();
    expect(input.value).toBe('');
  });

  it('provides calendar rows and full date names after navigation', async () => {
    open();
    expect(dialog().querySelectorAll('[role="row"]').length).toBe(6);
    expect(day('2026-10-04').getAttribute('aria-label')).toContain('4 October 2026');
    const next = dialog().querySelector<HTMLButtonElement>('button[aria-label="Next month"]')!;
    next.click();
    await fixture.whenStable();
    expect(dialog().querySelectorAll('[role="grid"] > [role="row"]').length).toBe(6);
    expect(day('2026-11-04').closest('[role="row"]')).not.toBeNull();
  });

  it('retains keyboard focus when arrow navigation rerenders the calendar', async () => {
    open();
    day('2026-10-04').focus();
    day('2026-10-04').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(document.activeElement).toBe(day('2026-10-05'));
    day('2026-10-05').click();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await fixture.whenStable();
    expect(document.activeElement).toBe(day('2026-10-05'));
  });

  it('revalidates a draft when date bounds change while the picker is open', async () => {
    open();
    expect(action('Apply').disabled).toBeFalse();
    fixture.nativeElement.querySelector('#date').setAttribute('min', '2026-10-10');
    await fixture.whenStable();
    expect(action('Apply').disabled).toBeTrue();
    expect(fixture.componentInstance.date.value).toBe('2026-10-04');
  });

  it('disables out-of-range and off-step dates before they can be selected', async () => {
    const input = fixture.nativeElement.querySelector('#date') as HTMLInputElement;
    input.step = '2';
    open();
    expect(day('2026-10-01').disabled).toBeTrue();
    expect(day('2026-10-21').disabled).toBeTrue();
    expect(day('2026-10-05').disabled).toBeTrue();
    day('2026-10-05').click();
    expect(day('2026-10-04').getAttribute('aria-selected')).toBe('true');
    day('2026-10-06').click();
    action('Apply').click();
    expect(fixture.componentInstance.date.value).toBe('2026-10-06');
  });
});
