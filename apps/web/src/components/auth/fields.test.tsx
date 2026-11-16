import { render, screen } from '@testing-library/react';
import { Input } from '@/components/ui/input';
import { Field } from './fields';

describe('Field required marker', () => {
  it('draws the asterisk with a class, not text, and marks the control aria-required', () => {
    render(
      <Field label="نام" required>
        {(p) => <Input {...p} />}
      </Field>,
    );
    expect(screen.getByLabelText('نام')).toHaveAttribute('aria-required', 'true');
    const label = screen.getByText('نام');
    expect(label.className).toContain("after:content-['*']");
    expect(label).toHaveTextContent(/^نام$/);
  });

  it('leaves optional and plain fields unmarked', () => {
    render(
      <>
        <Field label="لقب" optional>
          {(p) => <Input {...p} />}
        </Field>
        <Field label="شهر">{(p) => <Input {...p} />}</Field>
      </>,
    );
    expect(screen.getByLabelText(/لقب/)).not.toHaveAttribute('aria-required');
    expect(screen.getByText(/لقب/).className).not.toContain('after:content');
    expect(screen.getByLabelText('شهر')).not.toHaveAttribute('aria-required');
  });
});
