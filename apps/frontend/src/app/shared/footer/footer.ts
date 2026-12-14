import { BrandLogo } from '../brand-mark/brand-logo';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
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
  readonly appearance = input<'default' | 'editorial'>('editorial');
  readonly compact = input(false);
  protected readonly year = new Date().getFullYear();
}
