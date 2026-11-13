import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { isValidIranianNationalId, normalizeDigits } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { messageOf } from '@/api/errors';
import { safeNext } from './safe-next';
import { useAuth } from './useAuth';

const schema = z.object({
  nationalId: z.string().refine(isValidIranianNationalId, 'کد ملی معتبر نیست'),
  password: z.string().min(1, 'رمز عبور را وارد کنید'),
});
type Values = z.infer<typeof schema>;

export default function LoginPage() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { nationalId: '', password: '' } });

  if (user) return <Navigate to={next} replace />;

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      await login(v.nationalId, v.password);
    } catch (e) {
      setServerError(messageOf(e));
    }
  });

  const nid = register('nationalId');

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>ورود به پنل مدیریت</CardTitle>
        </CardHeader>
        <CardContent>
          {/* method=post: credentials can never end up in the URL even if JS fails to attach */}
          <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="nationalId">کد ملی</Label>
              <Input
                id="nationalId"
                dir="ltr"
                inputMode="numeric"
                autoComplete="username"
                aria-invalid={!!errors.nationalId}
                aria-describedby={errors.nationalId ? 'nationalId-error' : undefined}
                {...nid}
                onChange={(e) => {
                  setValue('nationalId', normalizeDigits(e.target.value), { shouldDirty: true });
                }}
              />
              {errors.nationalId ? (
                <p id="nationalId-error" role="alert" className="text-sm text-danger-soft-foreground">
                  {errors.nationalId.message}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">رمز عبور</Label>
              <Input
                id="password"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
              />
              {errors.password ? (
                <p id="password-error" role="alert" className="text-sm text-danger-soft-foreground">
                  {errors.password.message}
                </p>
              ) : null}
            </div>
            {serverError ? (
              <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-soft-foreground">
                {serverError}
              </p>
            ) : null}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'در حال ورود…' : 'ورود'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
