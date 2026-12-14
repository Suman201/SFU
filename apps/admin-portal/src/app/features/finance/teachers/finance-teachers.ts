import { TableScroll } from '../../../../../../frontend/src/app/shared/table-scroll/table-scroll';
import { AuthService } from '../../../core/services/auth.service';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { TeacherFinanceRow } from '@native-sfu/contracts';
import { FinanceApi, financeError } from '../../../core/services/finance-api.service';
import { FinanceTabs } from '../finance-tabs';
import { initials, money } from '../finance-shared';
import { AdminIcon } from '../../../shared/admin-icon';

@Component({
  selector: 'sfu-finance-teachers',
  standalone: true,
  imports: [TableScroll, FormsModule, RouterLink, FinanceTabs, AdminIcon],
  templateUrl: './finance-teachers.html',
  styleUrl: '../finance.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinanceTeachersPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(FinanceApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly rows = signal<TeacherFinanceRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly q = signal('');
  protected readonly money = money;
  protected readonly initials = initials;
  protected readonly totals = computed(() => {
    const groups = new Map<TeacherFinanceRow['currency'], { gross: number; commission: number; owed: number; paidOut: number }>();
    for (const row of this.rows()) {
      const total = groups.get(row.currency) ?? { gross: 0, commission: 0, owed: 0, paidOut: 0 };
      total.gross += row.grossMinor;
      total.commission += row.commissionMinor;
      total.owed += row.pendingMinor + row.availableMinor + row.reservedMinor + row.frozenMinor;
      total.paidOut += row.paidOutMinor;
      groups.set(row.currency, total);
    }
    return Array.from(groups, ([currency, amounts]) => ({ currency, ...amounts }));
  });

  ngOnInit(): void {
    this.q.set(this.route.snapshot.queryParamMap.get('q') ?? '');
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.teachers({ q: this.q().trim() }).subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(financeError(error, 'Teacher earnings could not be loaded.'));
        this.loading.set(false);
      },
    });
  }

  protected reset(): void {
    this.q.set('');
    this.load();
  }
}
