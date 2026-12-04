import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/services/auth.guards';
import { RoomComponent } from './features/room/room.component';

export const routes: Routes = [
  { path: 'download', loadComponent: () => import('./features/download/download').then(m => m.DesktopDownloadPage) },
  { path: 'teacher/promotions', canActivate: [roleGuard], data: { role: 'teacher' }, loadComponent: () => import('./features/promotions/teacher-promotions').then(m => m.TeacherPromotions) },
  { path: 'teacher/support', canActivate: [roleGuard], data: { role: 'teacher' }, loadComponent: () => import('./features/support/teacher-support').then(m => m.TeacherSupport) },
  { path: 'account', redirectTo: 'account/settings', pathMatch: 'full' },
  { path: 'account/billing', canActivate: [authGuard], loadComponent: () => import('./features/account/billing-centre').then(m => m.BillingCentre) },
  { path: 'account/settings', canActivate: [authGuard], loadComponent: () => import('./features/account/account-settings').then(m => m.AccountSettings) },
  { path: 'account/confirm-email', data: { mode: 'email' }, loadComponent: () => import('./features/account/account-action').then(m => m.AccountAction) },
  { path: 'account/link-provider', data: { mode: 'provider' }, loadComponent: () => import('./features/account/account-action').then(m => m.AccountAction) },
  { path: 'forgot-password', data: { mode: 'request' }, loadComponent: () => import('./features/auth/recovery/password-recovery').then(module => module.PasswordRecovery) },
  { path: 'reset-password', data: { mode: 'reset' }, loadComponent: () => import('./features/auth/recovery/password-recovery').then(module => module.PasswordRecovery) },
  { path: 'auth/social/callback', loadComponent: () => import('./features/auth/social/social-callback').then(module => module.SocialCallback) },
  { path: 'how-it-works', data: { slug: 'how-it-works' }, loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'for-teachers', data: { slug: 'for-teachers' }, loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'classroom', data: { slug: 'classroom' }, loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'pricing', data: { slug: 'pricing' }, loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'lesson-delivery', data: { slug: 'lesson-delivery' }, loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'resources', data: { slug: 'resources' }, loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'resources/:slug', loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'pages/:slug', loadComponent: () => import('./features/cms/public-cms-page').then(module => module.PublicCmsPage) },
  { path: 'whiteboard', loadComponent: () => import('./shared/whiteboard/whiteboard').then((module) => module.Whiteboard) },
  { path: 'calendar', canActivate:[authGuard], loadComponent:()=>import('./features/calendar/calendar').then(m=>m.ClassCalendar)},
  { path: 'desktop', loadChildren: () => import('./features/desktop/desktop.routes').then((module) => module.DESKTOP_CHILD_ROUTES) },
  { path: '', loadComponent: () => import('./features/landing/landing').then((route) => route.Landing) },
  {
    path: 'about',
    data: { slug: 'about' },
    loadComponent: () => import('./features/cms/public-cms-page').then((route) => route.PublicCmsPage)
  },
  {
    path: 'contact-us',
    data: { slug: 'contact-us' },
    loadComponent: () => import('./features/cms/public-cms-page').then((route) => route.PublicCmsPage)
  },
  {
    path: 'faq',
    data: { slug: 'faq' },
    loadComponent: () => import('./features/cms/public-cms-page').then((route) => route.PublicCmsPage)
  },
  {
    path: 'help',
    data: { slug: 'help' },
    loadComponent: () => import('./features/cms/public-cms-page').then((route) => route.PublicCmsPage)
  },
  {
    path: 'terms',
    data: { slug: 'terms' },
    loadComponent: () => import('./features/cms/public-cms-page').then((route) => route.PublicCmsPage)
  },
  {
    path: 'privacy-policy',
    data: { slug: 'privacy-policy' },
    loadComponent: () => import('./features/cms/public-cms-page').then((route) => route.PublicCmsPage)
  },
  {
    path: 'refund-policy',
    data: { slug: 'refund-policy' },
    loadComponent: () => import('./features/cms/public-cms-page').then((route) => route.PublicCmsPage)
  },
  { path: 'login', redirectTo: 'student/login', pathMatch: 'full' },
  {
    path: 'teacher/login',
    canActivate: [guestGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/auth/login/login').then((route) => route.Login)
  },
  {
    path: 'student/login',
    canActivate: [guestGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/auth/login/login').then((route) => route.Login)
  },
  { path: 'register', loadComponent: () => import('./features/auth/register/register').then((route) => route.Register) },
  { path: 'teacher-dashboard', redirectTo: 'teacher/dashboard', pathMatch: 'full' },
  { path: 'teacher-dashboard/batches/:batchId', redirectTo: 'teacher/dashboard/batches/:batchId', pathMatch: 'full' },
  { path: 'teacher-dashboard/batches/:batchId/live-settings', redirectTo: 'teacher/batches/:batchId/live-settings', pathMatch: 'full' },
  {
    path: 'teacher/dashboard',
    canActivate: [roleGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/teacher-dashboard/teacher-dashboard').then((route) => route.TeacherDashboard)
  },
  {
    path: 'teacher/dashboard/batches/:batchId',
    canActivate: [roleGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/teacher-dashboard/batch-details/batch-details').then((route) => route.BatchDetails)
  },
  {
    path: 'teacher/analytics',
    canActivate: [roleGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/teacher-dashboard/analytics/teacher-analytics').then((route) => route.TeacherAnalytics)
  },
  {
    path: 'teacher/profile',
    canActivate: [roleGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/profile/teacher-profile/teacher-profile').then((route) => route.TeacherProfile)
  },
  {
    path: 'teacher/live-settings',
    canActivate: [roleGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/teacher-dashboard/live-settings/teacher-live-settings').then((route) => route.TeacherLiveSettings)
  },
  {
    path: 'teacher/batches/:batchId/live-settings',
    canActivate: [roleGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/teacher-dashboard/live-settings/teacher-live-settings').then((route) => route.TeacherLiveSettings)
  },
  {
    path: 'teachers',
    loadComponent: () => import('./features/profile/teacher-marketplace/teacher-marketplace').then((route) => route.TeacherMarketplace)
  },
  {
    path: 'bookings', canActivate: [authGuard],
    loadComponent: () => import('./features/booking/my-bookings').then(route => route.MyBookings)
  },
  {
    path: 'bookings/:orderId', canActivate: [authGuard],
    loadComponent: () => import('./features/booking/booking-order').then(route => route.BookingOrderPage)
  },
  {
    path: 'teacher/bookings/availability', canActivate: [roleGuard], data: { role: 'teacher' },
    loadComponent: () => import('./features/booking/teacher-bookings').then(route => route.TeacherBookings)
  },
  {
    path: 'teacher/bookings', canActivate: [roleGuard], data: { role: 'teacher' },
    loadComponent: () => import('./features/booking/my-bookings').then(route => route.MyBookings)
  },
  {
    path: 'booking/batches/:batchId',
    loadComponent: () => import('./features/booking/booking').then(route => route.Booking)
  },
  {
    path: 'booking',
    loadComponent: () => import('./features/booking/booking').then((route) => route.Booking)
  },
  {
    path: 'teachers/:teacherId/book',
    loadComponent: () => import('./features/booking/booking').then((route) => route.Booking)
  },
  {
    path: 'teachers/:teacherId',
    loadComponent: () =>
      import('./features/profile/public-teacher-profile/public-teacher-profile').then((route) => route.PublicTeacherProfile)
  },
  {
    path: 'profile',
    redirectTo: 'student/profile',
    pathMatch: 'full'
  },
  {
    path: 'student/payments',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/payments/student-payments/student-payments').then((route) => route.StudentPayments)
  },
  {
    path: 'payments/test-checkout/:paymentId',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/payments/test-checkout/test-checkout').then((route) => route.TestCheckout)
  },
  {
    path: 'payments/:paymentId',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/payments/payment-status/payment-status').then((route) => route.PaymentStatusPage)
  },
  {
    path: 'teacher/earnings',
    canActivate: [roleGuard],
    data: { role: 'teacher' },
    loadComponent: () => import('./features/payments/teacher-earnings/teacher-earnings').then((route) => route.TeacherEarnings)
  },
  {
    path: 'student/explore',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/student/explore/explore').then((route) => route.StudentExplore)
  },
  {
    path: 'student/dashboard',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/student/dashboard/dashboard').then((route) => route.StudentDashboard)
  },
  {
    path: 'student/support',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/student/support/student-support').then((route) => route.StudentSupport)
  },
  {
    path: 'student/progress',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/student/progress/student-progress').then((route) => route.StudentProgress)
  },
  {
    path: 'student/classes/completed',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () =>
      import('./features/student/completed-classes/completed-classes-list').then((route) => route.StudentCompletedClassesList)
  },
  {
    path: 'student/classes/completed/:sessionId',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () =>
      import('./features/student/completed-classes/completed-class-detail').then((route) => route.StudentCompletedClassDetail)
  },
  {
    path: 'class-library',
    canActivate: [authGuard],
    loadComponent: () => import('./features/class-library/class-library').then((route) => route.ClassLibrary)
  },
  {
    path: 'student/assignments/:assignmentId',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/student/assignments/student-assignment-detail').then((route) => route.StudentAssignmentDetail)
  },
  {
    path: 'student/profile',
    canActivate: [roleGuard],
    data: { role: 'student' },
    loadComponent: () => import('./features/profile/student-profile/student-profile').then((route) => route.StudentProfile)
  },
  {
    path: 'sfu-forms',
    canActivate: [authGuard],
    loadChildren: () => import('./features/sfu-forms/sfu-forms.routes').then((routes) => routes.SFU_FORMS_ROUTES)
  },
  {
    path: 'class-session',
    canActivate: [authGuard],
    loadChildren: () => import('./features/class-session/class-session.routes').then((routes) => routes.CLASS_SESSION_ROUTES)
  },
  { path: 'rooms/:roomId', canActivate: [authGuard], component: RoomComponent },
  { path: '**', redirectTo: '' }
];
