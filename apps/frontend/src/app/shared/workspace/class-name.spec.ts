import { displayClassName } from './class-name';
describe('Class display names', () => {
  it('omits a generated booking reference from a lesson label', () => {
    expect(
      displayClassName(
        'Algebra practice · b5baed54-7aa9-43ad-91d7-3f26a1dd63b0',
      ),
    ).toBe('Algebra practice');
  });
  it('keeps the session number in generated class resource descriptions', () => {
    expect(displayClassName('Algebra · b5baed54-7aa9-43ad-91d7-3f26a1dd63b0 session 12')).toBe('Algebra session 12');
  });
  it('preserves teacher-authored cohort labels', () => {
    expect(displayClassName('Algebra · Year 2026')).toBe('Algebra · Year 2026');
  });
  it('preserves embedded references and similar ordinary suffixes', () => {
    expect(displayClassName('Class AB-123 · Summer')).toBe(
      'Class AB-123 · Summer',
    );
  });
});
