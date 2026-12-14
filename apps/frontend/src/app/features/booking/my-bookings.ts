import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TableScroll } from '../../shared/table-scroll/table-scroll';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import type { BookingOrder } from '@native-sfu/contracts';
import { BookingsApi } from '../../core/services/bookings-api.service';
import { AuthService } from '../../core/services/auth.service';
import { CurrencyService } from '../../core/services/currency.service';
import { Header } from '../../shared/header/header';
import { Footer } from '../../shared/footer/footer';
@Component({
  selector: 'sfu-my-bookings',
  standalone: true,
  imports: [RouterLink, Header, Footer, FormsModule, TableScroll],
  template: ` <sfu-header />
    <main class="booking-page site-page booking-list" id="main-content">
      <div class="list-heading">
        <div><h1>{{ teacher ? 'Lesson bookings' : 'My bookings' }}</h1>
          <p class="booking-help">{{ teacher ? 'Check lesson times, student names and booking status.' : 'Open a booking to join a lesson or review your payment.' }}</p>
        </div>
        <div class="actions">
          @if (teacher) {
            <a class="primary" routerLink="/teacher/bookings/availability"
              >Manage lesson availability</a
            >
          } @else {
            <a class="primary" routerLink="/teachers">Find a lesson</a>
          }
        </div>
      </div>
      @if (error()) {
        <p class="notice error" role="alert">
          {{ error() }}
          <button type="button" (click)="load()">Retry bookings</button>
        </p>
      }
      <section class="data-table-shell">
        <div class="data-table-toolbar">
          <h2>Recent bookings <span class="booking-count">{{ visibleOrders().length }}</span></h2>
          <button
            class="secondary"
            type="button"
            (click)="load()"
            [disabled]="loading()"
          >
            Refresh
          </button>
        </div>
        <form class="data-table-filters" (ngSubmit)="applySearch()">
          <label
            >Find a recent booking<input
              type="search"
              name="query"
              placeholder="Lesson, student or teacher"
              [ngModel]="query()"
              (ngModelChange)="query.set($event)"
          /></label>
          <label
            >Booking status<select
              name="status"
              [ngModel]="filter()"
              (ngModelChange)="filter.set($event)"
            >
              <option value="all">All bookings</option>
              <option value="confirmed">Confirmed</option>
              <option value="open">Awaiting payment or review</option>
              <option value="refunds">Refunds</option>
              <option value="closed">Cancelled or expired</option>
            </select></label
          >
          @if (query().trim() || filter() !== 'all') {
            <button type="button" (click)="resetFilters()">
              Clear filters
            </button>
          }
        </form>
        <div
          class="data-table-wrap"
          sfuTableScroll
          aria-label="Recent bookings table"
          [attr.aria-busy]="loading()"
        >
          <table class="data-table mobile-cards" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">Lesson</th>
                <th role="columnheader" scope="col">
                  {{ teacher ? 'Student' : 'Teacher' }}
                </th>
                <th role="columnheader" scope="col">Date and time</th>
                <th role="columnheader" scope="col">Total</th>
                <th role="columnheader" scope="col">Status</th>
                <th role="columnheader" scope="col">Details</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              @for (item of visibleOrders(); track item.id) {
                <tr role="row">
                  <td role="cell" data-label="Lesson">
                    <strong>{{ item.title }}</strong
                    ><small>{{
                      item.kind === 'batch'
                        ? 'Class enrollment'
                        : 'One-to-one lesson'
                    }}</small>
                  </td>
                  <td role="cell" data-label="Person">
                    {{ teacher ? item.studentName : item.teacherName }}
                  </td>
                  <td role="cell" data-label="Date and time">
                    {{ date(item.startsAt) }}
                  </td>
                  <td role="cell" data-label="Total">
                    {{ money.display(item.price) }}
                  </td>
                  <td role="cell" data-label="Status">
                    <span class="data-pill booking-state" [attr.data-state]="item.status">{{
                      item.status.replaceAll('_', ' ')
                    }}</span>
                  </td>
                  <td role="cell" data-label="Details">
                    <a
                      class="table-action"
                      [routerLink]="['/bookings', item.id]"
                      >View booking</a
                    >
                  </td>
                </tr>
              } @empty {
                <tr role="row">
                  <td colspan="6" role="cell" data-label="Lesson">
                    {{
                      loading()
                        ? 'Loading bookings…'
                        : error()
                          ? 'Your bookings have not loaded. Use Retry bookings above.'
                          : query().trim() || filter() !== 'all'
                            ? 'No bookings match these filters.'
                            : teacher
                              ? 'No reservations yet. Publish a lesson and available times so students can book.'
                              : 'No bookings yet. Find a teacher and choose a lesson time to get started.'
                    }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="data-table-footer">
          {{ visibleOrders().length }} of {{ orders().length }} recent bookings
        </div>
      </section>
    </main>
    <sfu-footer />`,
  styleUrl: './booking.scss',
})
export class MyBookings {
  private readonly api = inject(BookingsApi);
  private readonly destroy = inject(DestroyRef);
  protected readonly money = inject(CurrencyService);
  protected readonly teacher = inject(AuthService).role() === 'teacher';
  protected readonly orders = signal<BookingOrder[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly query = signal('');
  protected readonly filter = signal('all');
  protected readonly visibleOrders = computed(() => {
    const query = this.query().trim().toLocaleLowerCase(),
      filter = this.filter();
    return this.orders().filter(
      (item) =>
        (!query ||
          `${item.title} ${item.teacherName} ${item.studentName}`
            .toLocaleLowerCase()
            .includes(query)) &&
        (filter === 'all' ||
          (filter === 'confirmed' && item.status === 'confirmed') ||
          (filter === 'open' &&
            ['awaiting_payment', 'processing', 'payment_review'].includes(
              item.status,
            )) ||
          (filter === 'refunds' &&
            ['refund_pending', 'refunded'].includes(item.status)) ||
          (filter === 'closed' &&
            ['cancelled', 'expired'].includes(item.status))),
    );
  });
  protected applySearch(): void {
    /* Filters apply as the user types. */
  }
  protected resetFilters(): void {
    this.query.set('');
    this.filter.set('all');
  }
  constructor() {
    this.load();
  }
  protected load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api
      .orders(this.teacher)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe({
        next: (rows) => this.orders.set(rows),
        error: () => this.error.set('Bookings could not be loaded. Try again.'),
      });
  }
  protected date(value: string): string {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }
}
