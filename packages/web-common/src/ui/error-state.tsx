export interface ErrorStateProps {
  onRetry?: () => void;
}

export function ErrorState({ onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center text-foreground">
      <h2 className="text-lg font-bold">خطایی رخ داد</h2>
      <p className="text-sm text-foreground-secondary">مشکلی پیش آمد؛ لطفاً دوباره تلاش کنید.</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          تلاش دوباره
        </button>
      ) : null}
    </div>
  );
}
