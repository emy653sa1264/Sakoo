import { useState, type ReactNode } from 'react';
import { ErrorState, Forbidden } from '@sakko/web-common';
import { cn } from '@/lib/utils';
import { ApiError } from '@/api/errors';
import type { Settings } from '@/api/schemas';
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

const PANELS = (s: Settings): { id: TabId; node: ReactNode }[] => [
  { id: 'documents', node: <DocumentLimitsForm value={s['documents.limits']} /> },
  {
    id: 'sms',
    node: (
      <>
        <SmsLimitsForm value={s['sms.limits']} />
        <SmsTemplatesForm value={s['sms.templates']} />
      </>
    ),
  },
  { id: 'contact', node: <ContactForm value={s['contact.info']} /> },
  { id: 'app', node: <VersionForm value={s['app.versionPolicy']} /> },
  { id: 'otp', node: <OtpView value={s['otp.limits']} /> },
];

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
          <div
            role="tablist"
            aria-label="بخش‌های تنظیمات"
            className="flex flex-wrap gap-2"
            onKeyDown={(e) => {
              const i = TABS.findIndex((t) => t.id === tab);
              // The panel is RTL (unless an ancestor says otherwise): ArrowRight goes to the PREVIOUS tab.
              const rtl = (e.currentTarget.closest('[dir]') as HTMLElement | null)?.dir !== 'ltr';
              let next = -1;
              if (e.key === 'ArrowRight') next = i + (rtl ? -1 : 1);
              else if (e.key === 'ArrowLeft') next = i + (rtl ? 1 : -1);
              else if (e.key === 'Home') next = 0;
              else if (e.key === 'End') next = TABS.length - 1;
              else return;
              e.preventDefault();
              const target = TABS[(next + TABS.length) % TABS.length];
              setTab(target.id);
              document.getElementById(`tab-${target.id}`)?.focus();
            }}
          >
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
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
          {/* All panels stay mounted (hidden) so unsaved drafts survive tab switches. */}
          {PANELS(s).map(({ id, node }) => (
            <div key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={tab !== id} className="flex flex-col gap-4">
              {node}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
