import { Releases as ReleaseState } from '../../core/services/releases';
import { BrandLogo } from '../brand-mark/brand-logo';
import { inject, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'sfu-footer',
  host: { '[class.editorial]': "appearance() === 'editorial'" },
  standalone: true,
  imports: [BrandLogo, RouterLink],
  templateUrl: './footer.html',
  styleUrl: './footer.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class Footer {
  protected readonly releases = inject(ReleaseState);
  readonly appearance = input<'default' | 'editorial'>('editorial');
  readonly compact = input(false);
  protected readonly year = new Date().getFullYear();
}
