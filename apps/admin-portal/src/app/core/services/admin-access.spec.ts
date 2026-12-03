import type { AuthService } from './auth.service';
import { canVisitAdmin } from './admin-access';

function reader(
  ...permissions: string[]
): Pick<AuthService, 'can' | 'isSuperAdmin'> {
  return {
    can: (permission: string) => permissions.includes(permission),
    isSuperAdmin: () => false,
  };
}

describe('Admin route permissions with fragments', () => {
  it('keeps permitted teaching deep links and skip targets available', () => {
    const auth = reader('admin:teaching:read');
    for (const url of [
      '/class-sessions#workspace-content',
      '/batches/example?view=list#workspace-content',
    ])
      expect(canVisitAdmin(auth, url)).toBeTrue();
  });
  it('continues to deny financial and staff links regardless of fragments', () => {
    const auth = reader('admin:teaching:read');
    for (const url of [
      '/finance#workspace-content',
      '/finance/payments?search=lesson#workspace-content',
      '/staff#workspace-content',
    ])
      expect(canVisitAdmin(auth, url)).toBeFalse();
  });
  it('uses content or finance permission for promotion deep links', () => {
    expect(
      canVisitAdmin(
        reader('admin:content:read'),
        '/promotion-commerce#workspace-content',
      ),
    ).toBeTrue();
    expect(
      canVisitAdmin(
        reader('admin:finance:read'),
        '/promotion-commerce?tab=orders#workspace-content',
      ),
    ).toBeTrue();
    expect(
      canVisitAdmin(
        reader('admin:teaching:read'),
        '/promotion-commerce#workspace-content',
      ),
    ).toBeFalse();
  });
});
