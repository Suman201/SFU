import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RESOURCE_INDEX, resourceUrl } from './resource-index';
import { UiIcon } from '../../shared/ui-icon/ui-icon';
@Component({
  selector: 'sfu-resource-catalogue',
  standalone: true,
  imports: [RouterLink, UiIcon],
  templateUrl: './resource-catalogue.html',
  styleUrl: './resource-catalogue.scss',
})
export class ResourceCatalogue {
  private readonly router = inject(Router);
  protected readonly query = signal('');
  protected readonly audience = signal('All');
  protected readonly audiences = ['All', 'Students', 'Teachers'];
  protected readonly resourceUrl = resourceUrl;
  protected readonly matches = computed(() => {
    const q = this.query().trim().toLowerCase();
    return RESOURCE_INDEX.filter(
      (item) =>
        (this.audience() === 'All' || item.audience === this.audience()) &&
        (!q ||
          [item.title, item.summary, item.category]
            .join(' ')
            .toLowerCase()
            .includes(q)),
    );
  });
  protected readonly groups = computed(() =>
    [
      {
        id: 'getting-started',
        category: 'Getting started',
        title: 'Choose and prepare',
      },
      {
        id: 'subject-guides',
        category: 'Subject guides',
        title: 'Explore a subject',
      },
      {
        id: 'study-skills',
        category: 'Study skills',
        title: 'Build your study routine',
      },
      {
        id: 'teaching-resources',
        category: 'Teaching resources',
        title: 'Prepare your teaching workspace',
      },
    ]
      .map((group) => ({
        ...group,
        items: this.matches().filter(
          (item) => item.category === group.category,
        ),
      }))
      .filter((group) => group.items.length),
  );
  constructor() {
    const document = inject(DOCUMENT),
      route = inject(ActivatedRoute);
    afterNextRender(() => {
      const fragment = route.snapshot.fragment;
      if (fragment)
        document.getElementById(fragment)?.scrollIntoView({ block: 'start' });
    });
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((params) => {
        this.query.set((params.get('q') ?? '').slice(0, 160));
        this.audience.set(
          this.audiences.includes(params.get('audience') ?? '')
            ? params.get('audience')!
            : 'All',
        );
      });
  }
  protected apply(event?: Event): void {
    event?.preventDefault();
    void this.router.navigate([], {
      queryParams: {
        q: this.query().trim() || null,
        audience: this.audience() === 'All' ? null : this.audience(),
      },
      replaceUrl: true,
    });
  }
  protected select(value: string): void {
    this.audience.set(value);
    this.apply();
  }
  protected reset(): void {
    this.query.set('');
    this.audience.set('All');
    this.apply();
  }
}
