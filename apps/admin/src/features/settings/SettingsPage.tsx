import { useState } from 'react';
import { ErrorState, Forbidden } from '@sakko/web-common';
import { cn } from '@/lib/utils';
import { ApiError } from '@/api/errors';
import DocumentLimitsForm from './DocumentLimitsForm';
import { ContactForm, OtpView, VersionForm } from './OtherForms';
import SmsLimitsForm from './SmsLimitsForm';
import SmsTemplatesForm from './SmsTemplatesForm';
import { useSettings } from './useSettings';

const TABS = [
  { id: 'documents', label: 'مدارک' },
  { id: 'sms', label: 'پیامک' },
  { id: 'contact', label: 'تماس' },
  { id: 'app', label: 'برنامه' },
  { id: 'otp', label: 'OTP' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function SettingsPage() {
  const q = useSettings();
  const [tab, setTab] = useState<TabId>('documents');

  if (q.error instanceof ApiError && q.error.status === 403) return <Forbidden />;
  const s = q.data;

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">تنظیمات</h2>
      {q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !s ? (
        <p role="status" className="text-sm text-foreground-secondary">در حال بارگذاری…</p>
      ) : (
        <>
          <div role="tablist" aria-label="بخش‌های تنظیمات" className="flex flex-wrap gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`panel-${t.id}`}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  tab === t.id ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
                )}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
            {tab === 'documents' ? <DocumentLimitsForm value={s['documents.limits']} /> : null}
            {tab === 'sms' ? (
              <>
                <SmsLimitsForm value={s['sms.limits']} />
                <SmsTemplatesForm value={s['sms.templates']} />
              </>
            ) : null}
            {tab === 'contact' ? <ContactForm value={s['contact.info']} /> : null}
            {tab === 'app' ? <VersionForm value={s['app.versionPolicy']} /> : null}
            {tab === 'otp' ? <OtpView value={s['otp.limits']} /> : null}
          </div>
        </>
      )}
    </div>
  );
}
