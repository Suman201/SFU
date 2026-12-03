import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { AdminFormFeedback } from './admin-form-feedback';

@Component({
  imports: [ReactiveFormsModule, AdminFormFeedback],
  template: `<form [formGroup]="form" (ngSubmit)="save()">
    <admin-form-feedback
      [labels]="{
        name: 'Class group name',
        capacity: 'Capacity',
        schedule: 'Schedule',
      }"
    />
    <input
      formControlName="name"
      aria-label="Class group name"
      aria-describedby="name-hint"
    /><span id="name-hint">Use a recognizable name.</span>
    <input type="number" formControlName="capacity" aria-label="Capacity" />
    <div formArrayName="schedule">
      <div [formGroupName]="0">
        <input formControlName="time" aria-label="Start time" />
      </div>
    </div>
    <button type="submit">Save</button>
  </form>`,
})
class FormHost {
  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: Validators.required,
    }),
    capacity: new FormControl(0, {
      nonNullable: true,
      validators: Validators.min(1),
    }),
    schedule: new FormArray([
      new FormGroup({
        time: new FormControl('10:00', {
          nonNullable: true,
          validators: Validators.required,
        }),
      }),
    ]),
  });
  writes = 0;
  save(): void {
    if (this.form.valid) this.writes++;
  }
}

describe('Admin form feedback', () => {
  it('explains invalid submissions and focuses the first field without changing values', async () => {
    const fixture = TestBed.createComponent(FormHost);
    await fixture.whenStable();
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    const input: HTMLInputElement = form.querySelector(
      '[formControlName="name"]',
    )!;
    expect(document.activeElement).toBe(input);
    expect(fixture.nativeElement.textContent).toContain(
      'Class group name is required.',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Capacity must be 1 or more.',
    );
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain('name-hint ');
    expect(fixture.componentInstance.form.getRawValue().name).toBe('');
    expect(fixture.componentInstance.writes).toBe(0);
  });

  it('clears corrected errors and restores existing field descriptions', async () => {
    const fixture = TestBed.createComponent(FormHost);
    await fixture.whenStable();
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    fixture.componentInstance.form.patchValue({
      name: 'Science',
      capacity: 10,
    });
    fixture.detectChanges();
    await fixture.whenStable();
    const input = form.querySelector<HTMLInputElement>(
      '[formControlName="name"]',
    )!;
    expect(input.getAttribute('aria-describedby')).toBe('name-hint');
    expect(input.hasAttribute('aria-invalid')).toBeFalse();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    form.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(fixture.componentInstance.writes).toBe(1);
  });

  it('links nested schedule errors to the invalid input', async () => {
    const fixture = TestBed.createComponent(FormHost);
    await fixture.whenStable();
    fixture.componentInstance.form.patchValue({
      name: 'Science',
      capacity: 10,
    });
    fixture.componentInstance.form.controls.schedule
      .at(0)
      .controls.time.setValue('');
    fixture.nativeElement
      .querySelector('form')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    const field = fixture.nativeElement.querySelector(
      '[formControlName="time"]',
    );
    expect(document.activeElement).toBe(field);
    expect(fixture.nativeElement.textContent).toContain('Review schedule.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });
});
