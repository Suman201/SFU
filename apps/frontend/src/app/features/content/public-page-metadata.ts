import { DestroyRef, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

/** Scoped to a public page so its metadata does not leak into account screens. */
@Injectable()
export class PublicPageMetadata {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly previousTitle = this.title.getTitle();
  private readonly previousDescription = this.meta.getTag('name="description"')?.content;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.title.setTitle(this.previousTitle);
      if (this.previousDescription !== undefined) this.meta.updateTag({ name: 'description', content: this.previousDescription });
      else this.meta.removeTag('name="description"');
    });
  }

  set(title: string, description: string): void {
    this.title.setTitle(`${title} | Sapiovian`);
    this.meta.updateTag({ name: 'description', content: description });
  }
}
