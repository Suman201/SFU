import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SectionNavigation } from './section-navigation';

@Component({ standalone: true, imports: [SectionNavigation], template: `<sfu-section-navigation prefix="test" [items]="items" [active]="active()" (activeChange)="active.set($event)" />` })
class Host {
  readonly items = [{id:'details',label:'Details'}, {id:'security',label:'Security'}, {id:'devices',label:'Devices'}];
  readonly active = signal('details');
}

describe('Settings section navigation', () => {
  it('supports roving focus, wraparound, Home and End with matching panel references', async () => {
    const fixture = TestBed.createComponent(Host); fixture.detectChanges();
    const tabs = Array.from(fixture.nativeElement.querySelectorAll('[role=tab]')) as HTMLButtonElement[];
    expect(tabs.map(tab => tab.tabIndex)).toEqual([0,-1,-1]);
    tabs[0]!.focus(); tabs[0]!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true})); fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe('devices'); expect(document.activeElement).toBe(tabs[2]!);
    tabs[2]!.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true})); fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe('details');
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true})); fixture.detectChanges();
    expect(tabs[2]!.getAttribute('aria-selected')).toBe('true'); expect(tabs[2]!.getAttribute('aria-controls')).toBe('test-panel-devices');
    fixture.destroy();
  });
  it('keeps the narrow-screen chooser in sync with desktop tabs', () => {
    const fixture = TestBed.createComponent(Host); fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    select.value = 'security'; select.dispatchEvent(new Event('change')); fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe('security');
    expect(fixture.nativeElement.querySelector('#test-tab-security').getAttribute('aria-selected')).toBe('true');
    fixture.destroy();
  });
});
