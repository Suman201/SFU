import { Directive, ElementRef, HostListener, inject } from '@angular/core';

/** Give focused table regions consistent horizontal keyboard scrolling in every browser. */
@Directive({ selector: '[sfuTableScroll]', standalone: true, host: { tabindex: '0', role: 'region' } })
export class TableScroll {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  @HostListener('keydown', ['$event'])
  protected scroll(event: KeyboardEvent): void {
    const region = this.element.nativeElement;
    // Links, inputs and other controls inside a table keep their own keyboard behavior.
    if (event.target !== region || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (region.scrollWidth <= region.clientWidth) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    region.scrollBy({ left: event.key === 'ArrowRight' ? 80 : -80, behavior: 'instant' });
    event.preventDefault();
  }
}
