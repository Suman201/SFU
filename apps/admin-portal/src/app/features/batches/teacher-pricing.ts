import { inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { FormControl } from '@angular/forms';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';

// Clear the previous unit immediately and ignore responses for a teacher who is no longer selected.
export function selectedTeacherPricing(teacher: FormControl<string>) {
  const api = inject(AdminApiService);
  return toSignal(teacher.valueChanges.pipe(
    distinctUntilChanged(),
    switchMap(id => id ? api.teacherPricing(id).pipe(
      map(({ currency, currencies }) => currencies.includes(currency)
        ? { currency, message: 'Teacher pricing currency · ' + currency }
        : { currency: null, message: 'Ask the teacher to choose an enabled pricing currency.' }),
      startWith({ currency: null, message: 'Loading pricing currency…' }),
      catchError(() => of({ currency: null, message: 'Could not load pricing. Select the teacher again.' })),
    ) : of({ currency: null, message: 'Choose a teacher to see the pricing currency.' })),
  ), { initialValue: { currency: null, message: 'Choose a teacher to see the pricing currency.' } });
}
