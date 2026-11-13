import { useRef, useState } from 'react';
import { ErrorState, Forbidden } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, messageOf } from '@/api/errors';
import { CONTROL } from '@/features/users/filters';
import { CatalogTabs } from './CatalogTabs';
import { nameError, normalizeName } from './model';
import { useCityProvinces, useCityWrite, useProvinceCities } from './useCatalog';

const DUP = 'این نام در همین استان قبلاً ثبت شده است';

/** One form for add (no city) and edit. Normalises ي/ك and hints on a duplicate name in the province. */
function CityForm({
  provinceId,
  city,
  taken,
  onDone,
  label,
}: {
  provinceId: string;
  city?: { id: string; name: string };
  taken: readonly string[];
  onDone: () => void;
  label: string;
}) {
  const write = useCityWrite(provinceId);
  const [name, setName] = useState(city?.name ?? '');
  const [error, setError] = useState<unknown>(null);
  const busy = useRef(false);
  const n = normalizeName(name);
  const dup = n !== '' && n !== (city ? normalizeName(city.name) : '') && taken.includes(n);
  const err = name === '' && !city ? null : (nameError(name) ?? (dup ? DUP : null));
  const id = `city-${city?.id ?? 'new'}`;

  const submit = async () => {
    if (busy.current || nameError(name) || dup) return;
    if (city && n === normalizeName(city.name)) return onDone();
    busy.current = true;
    setError(null);
    try {
      await write.mutateAsync({ id: city?.id, name: n });
      setName('');
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
    }
  };

  return (
    <form
      aria-label={label}
      noValidate
      className="flex flex-wrap items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>{city ? 'نام شهر' : 'نام شهر جدید'}</Label>
        <Input id={id} value={name} maxLength={80} aria-invalid={err ? true : undefined} aria-describedby={`${id}-m`} onChange={(e) => setName(e.target.value)} />
        <p id={`${id}-m`} role={err ? 'alert' : undefined} className="min-h-4 text-xs text-danger">
          {err ?? ''}
        </p>
      </div>
      <Button type="submit" className="mt-6" size="sm" disabled={write.isPending}>
        {city ? 'ذخیره' : 'افزودن شهر'}
      </Button>
      {city ? (
        <Button className="mt-6" size="sm" variant="outline" onClick={onDone} disabled={write.isPending}>
          انصراف
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="basis-full text-sm text-danger">
          {messageOf(error)}
        </p>
      ) : null}
    </form>
  );
}

export default function CitiesPage() {
  const provinces = useCityProvinces();
  const [provinceId, setProvinceId] = useState('');
  const cities = useProvinceCities(provinceId);
  const [editing, setEditing] = useState<string | null>(null);

  if (provinces.error instanceof ApiError && provinces.error.status === 403) return <Forbidden />;
  const taken = (cities.data ?? []).map((c) => normalizeName(c.name));

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">شهرها</h2>
      <CatalogTabs />
      {provinces.isError ? (
        <ErrorState onRetry={() => void provinces.refetch()} />
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6">
            <div className="flex max-w-sm flex-col gap-1">
              <Label htmlFor="c-province">استان</Label>
              <select
                id="c-province"
                className={CONTROL}
                value={provinceId}
                disabled={provinces.isPending}
                onChange={(e) => {
                  setProvinceId(e.target.value);
                  setEditing(null);
                }}
              >
                <option value="">انتخاب استان</option>
                {(provinces.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            {provinceId === '' ? (
              <p className="text-sm text-foreground-secondary">برای مشاهده و ویرایش شهرها، یک استان انتخاب کنید.</p>
            ) : cities.isError ? (
              <ErrorState onRetry={() => void cities.refetch()} />
            ) : cities.isPending ? (
              <p role="status" className="text-sm text-foreground-secondary">در حال بارگذاری…</p>
            ) : (
              <>
                <CityForm key={provinceId} provinceId={provinceId} taken={taken} onDone={() => undefined} label="افزودن شهر" />
                {cities.data.length === 0 ? (
                  <p className="text-sm text-foreground-secondary">برای این استان شهری ثبت نشده است.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
                    {cities.data.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 px-4 py-2">
                        {editing === c.id ? (
                          <CityForm provinceId={provinceId} city={c} taken={taken} onDone={() => setEditing(null)} label={`ویرایش ${c.name}`} />
                        ) : (
                          <>
                            <span>{c.name}</span>
                            <Button size="sm" variant="outline" aria-label={`ویرایش ${c.name}`} onClick={() => setEditing(c.id)}>
                              ویرایش
                            </Button>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
