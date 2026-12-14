import type { Page } from '@playwright/test';

/** Read-only inspection of the rendered form and card surface, without values. */
export async function auditControls(page: Page) {
  // Native selects show :focus-visible after keyboard use; a programmatic
  // focus following a theme-button click does not simulate that state.
  await page.keyboard.press('Tab');
  return page.evaluate(async () => {
    const visible = (el: Element) => {
      const bounds = el.getBoundingClientRect();
      return bounds.width > 0 && bounds.height > 0 && getComputedStyle(el).visibility !== 'hidden' &&
        (typeof el.checkVisibility !== 'function' || el.checkVisibility());
    };
    const root = document.querySelector('main') ?? document.body;
    const fields = Array.from(root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input:not([type="hidden"]), select, textarea')).filter(visible);
    const originalFocus = document.activeElement as HTMLElement | null;
    const originalScroll = { left: scrollX, top: scrollY };
    const labelText = (label: HTMLLabelElement) => {
      const copy = label.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('input, select, textarea, button').forEach(control => control.remove());
      return copy.textContent?.trim() ?? '';
    };
    const name = (el: HTMLElement) => el.getAttribute('aria-label') ||
      (el.getAttribute('aria-labelledby')?.split(/\s+/).map(id => document.getElementById(id)?.textContent?.trim() ?? '').join(' ')) ||
      ('labels' in el ? Array.from((el as HTMLInputElement).labels ?? []).map(labelText).join(' ') : '') ||
      el.getAttribute('name') || el.id || el.className;
    const style = (el: Element) => {
      const s = getComputedStyle(el);
      return [s.borderColor, s.outlineStyle, s.outlineColor, s.boxShadow, s.backgroundColor].join('|');
    };
    const controls = [];
    for (const el of fields) {
      const bounds = el.getBoundingClientRect(), css = getComputedStyle(el);
      const type = el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase();
      const isText = !['radio', 'checkbox', 'range', 'color', 'file', 'button', 'submit'].includes(type);
      let focusChanges: boolean | null = null;
      let focused: boolean | null = null;
      let focusStyles: { before: string; after: string } | null = null;
      if (isText && !el.disabled && !('readOnly' in el && el.readOnly)) {
        el.blur();
        await new Promise(resolve => setTimeout(resolve, 20));
        const before = style(el) + style(el.parentElement!);
        el.focus({ preventScroll: true });
        await new Promise(resolve => setTimeout(resolve, 180));
        focused = document.activeElement === el;
        const after = style(el) + style(el.parentElement!);
        focusChanges = before !== after;
        if (!focusChanges) focusStyles = { before, after };
      }
      controls.push({
        name: name(el).replace(/\s+/g, ' ').trim().slice(0, 150), type,
        disabled: el.disabled, fontSize: parseFloat(css.fontSize),
        width: Math.round(bounds.width), height: Math.round(bounds.height),
        focused, focusChanges, focusStyles,
        dateAdapter: ['date', 'time', 'datetime-local'].includes(type) ? !!el.closest('.sfu-date-input') : null,
      });
    }
    originalFocus?.focus?.({ preventScroll: true });
    scrollTo(originalScroll);
    const cards = Array.from(root.querySelectorAll<HTMLElement>('[class*="card"]')).filter(el =>
      visible(el) && Array.from(el.classList).some(token => token === 'card' || token.endsWith('-card')),
    ).map(el => {
      const css = getComputedStyle(el), bounds = el.getBoundingClientRect();
      return {
        kind: el.className,
        heading: el.querySelector('h1,h2,h3,h4,strong')?.textContent?.trim().slice(0, 100) ?? '',
        width: Math.round(bounds.width),
        horizontalClip: ['hidden', 'clip'].includes(css.overflowX) && el.scrollWidth > el.clientWidth + 2,
        verticalClip: ['hidden', 'clip'].includes(css.overflowY) && el.scrollHeight > el.clientHeight + 2,
      };
    });
    return { width: innerWidth, theme: document.documentElement.getAttribute('data-theme'), controls, cards };
  });
}
