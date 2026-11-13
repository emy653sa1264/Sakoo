import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { messageOf } from '@/api/errors';
import type { SettingKey, Settings } from '@/api/schemas';
import { useSaveSetting } from './useSettings';

/**
 * One independently saved settings section. Save is disabled while pristine, invalid or pending; a
 * synchronous busy ref makes a double submit send one request. Only this section's key is ever sent.
 */
export function Section<K extends SettingKey>({
  settingKey,
  title,
  dirty,
  valid,
  build,
  sig,
  children,
}: {
  settingKey: K;
  title: string;
  dirty: boolean;
  valid: boolean;
  build: () => Settings[K];
  /** Serialised draft: when it changes, a previous save error is cleared. */
  sig: string;
  children: ReactNode;
}) {
  const save = useSaveSetting(settingKey);
  const busy = useRef(false);
  const { reset, isError } = save;
  useEffect(() => {
    if (isError) reset();
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps -- clear the error only when the user edits

  const submit = async () => {
    if (busy.current || !dirty || !valid) return;
    busy.current = true;
    try {
      await save.mutateAsync(build());
    } catch {
      // surfaced through save.error
    } finally {
      busy.current = false;
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          aria-label={title}
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {children}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!dirty || !valid || save.isPending}>
              ذخیره
            </Button>
            {save.isPending ? (
              <span role="status" className="text-sm text-foreground-secondary">
                در حال ذخیره…
              </span>
            ) : save.isSuccess && !dirty ? (
              <span role="status" className="text-sm text-success-soft-foreground">
                ذخیره شد
              </span>
            ) : null}
          </div>
          {save.isError ? (
            <p role="alert" className="text-sm text-danger">
              {messageOf(save.error)}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

export const FieldMsg = ({ id, text }: { id: string; text: string | null }) => (
  <p id={id} aria-live="polite" className="min-h-4 text-xs text-danger">
    {text ? <span role="alert">{text}</span> : null}
  </p>
);
