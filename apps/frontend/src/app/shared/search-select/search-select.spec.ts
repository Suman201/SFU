import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SearchSelect } from './search-select';

@Component({ standalone: true, imports: [SearchSelect], template: '<sfu-search-select label="Course" emptyLabel="All courses" [options]="options()" [value]="value()" (valueChange)="value.set($event)" />' })
class Host {
  readonly value = signal('algebra');
  readonly options = signal([{ id: 'algebra', label: 'Algebra' }, { id: 'calculus', label: 'Calculus' }]);
}

describe('SearchSelect', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const key = async (key: string) => { input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await fixture.whenStable(); };
    const search = async (value: string) => { input.value = value; input.dispatchEvent(new Event('input')); await fixture.whenStable(); };
    return { fixture, input, key, search };
  }

  it('searches names without emitting partial or arbitrary IDs, and selects with the keyboard', async () => {
    const { fixture, input, search, key } = await setup();
    await search('calc');
    expect(fixture.componentInstance.value()).toBe('algebra');
    expect(fixture.nativeElement.querySelectorAll('[role=option]').length).toBe(1);
    await key('ArrowDown');
    expect(input.getAttribute('aria-activedescendant')).toBeTruthy();
    await key('Enter');
    expect(fixture.componentInstance.value()).toBe('calculus');
    expect(input.value).toBe('Calculus');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('restores the selected name on Escape and blur, and clears through the all option', async () => {
    const { fixture, input, search, key } = await setup();
    await search('not a course');
    await key('Home');
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    await key('Enter');
    expect(fixture.componentInstance.value()).toBe('algebra');
    await key('Escape');
    expect(input.value).toBe('Algebra');
    await search('unfinished');
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(input.value).toBe('Algebra');
    await key('ArrowDown');
    await key('Enter');
    expect(fixture.componentInstance.value()).toBe('');
  });

  it('supports ArrowUp and reflects a selection loaded before its options', async () => {
    const { fixture, input, key } = await setup();
    await key('ArrowUp');
    await key('Enter');
    expect(fixture.componentInstance.value()).toBe('calculus');
    fixture.componentInstance.options.set([]);
    await fixture.whenStable();
    expect(input.value).toBe('Selection unavailable');
    fixture.componentInstance.options.set([{ id: 'calculus', label: 'Advanced calculus' }]);
    await fixture.whenStable();
    expect(input.value).toBe('Advanced calculus');
  });
});
