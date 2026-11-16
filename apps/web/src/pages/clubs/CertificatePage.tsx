import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BadgeCheck, Copy, Download, Printer, XCircle } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { FormAlert } from '@/components/auth/fields';
import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { clubKeys, fetchCertificate } from '@/features/clubs/api';
import { CertificateCard } from '@/features/clubs/CertificateCard';
import { qrPng } from '@/features/clubs/QrCode';
import { faDate } from '@/lib/format';

const PRINT_CSS = '@page { size: A4 landscape; margin: 10mm; } @media print { body { background: #fff !important; } }';

/** `/certificates/:code` — the holder's (or an admin's) certificate with QR, print/PDF and share. */
export function CertificatePage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const { data: cert, isLoading, error } = useQuery({ queryKey: clubKeys.certificate(code), queryFn: () => fetchCertificate(code) });
  const verifyPath = `/verify-certificate/${encodeURIComponent(code)}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(cert?.qrPayload ?? `${window.location.origin}${verifyPath}`);
      toast.success('لینک استعلام کپی شد.');
    } catch {
      toast.error('کپی انجام نشد.');
    }
  }

  async function downloadQr() {
    if (!cert) return;
    const a = document.createElement('a');
    a.href = await qrPng(cert.qrPayload);
    a.download = `${cert.code}-qr.png`;
    a.click();
  }

  return (
    <div className="min-h-dvh bg-page print:min-h-0 print:bg-white">
      <style>{PRINT_CSS}</style>
      <header className="mx-auto flex max-w-[1100px] items-center justify-between gap-3 px-4 pt-5 sm:px-6 print:hidden">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/app'))}
          className="inline-flex h-10 items-center gap-1.5 rounded-control px-2 text-sm font-bold text-ink hover:bg-white"
        >
          <ArrowRight className="size-4" aria-hidden="true" />
          بازگشت
        </button>
        <Link to="/" aria-label="سِکو، صفحهٔ اصلی">
          <Logo size="sm" />
        </Link>
      </header>

      <main className="mx-auto max-w-[1100px] px-4 py-5 sm:px-6 sm:py-8 print:max-w-none print:p-0">
        {isLoading ? (
          <Skeleton className="h-[520px] rounded-card" />
        ) : error || !cert ? (
          <FormAlert>{error?.message ?? 'گواهی یافت نشد.'}</FormAlert>
        ) : (
          <>
            {cert.status === 'revoked' && (
              <p className="mb-4 flex items-center gap-2 rounded-card bg-danger-50 p-4 text-sm font-bold text-danger print:hidden">
                <XCircle className="size-5 shrink-0" aria-hidden="true" />
                {`این گواهی باطل شده است${cert.revokedAt ? ` (${faDate(cert.revokedAt)})` : ''}.`}
              </p>
            )}
            <CertificateCard cert={cert} />
            <div className="mt-5 flex flex-wrap gap-2 print:hidden">
              <Button onClick={() => window.print()}>
                <Printer data-icon="inline-start" aria-hidden="true" />
                چاپ یا ذخیرهٔ PDF
              </Button>
              <Button variant="outline" onClick={() => void downloadQr()}>
                <Download data-icon="inline-start" aria-hidden="true" />
                دانلود QR
              </Button>
              <Button variant="outline" onClick={() => void copyLink()}>
                <Copy data-icon="inline-start" aria-hidden="true" />
                کپی لینک استعلام
              </Button>
              <Button asChild variant="ghost">
                <Link to={verifyPath}>
                  <BadgeCheck data-icon="inline-start" aria-hidden="true" />
                  صفحهٔ استعلام
                </Link>
              </Button>
            </div>
            <p className="mt-4 text-[13px] text-ink-2 print:hidden">نشان مهارت (مربی) هرگز این قالب را ندارد؛ فقط گواهی‌های کلوب حرفه‌ای با شماره و QR صادر می‌شوند.</p>
          </>
        )}
      </main>
    </div>
  );
}

export default CertificatePage;
