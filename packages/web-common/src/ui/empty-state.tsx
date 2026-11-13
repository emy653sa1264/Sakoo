export interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center text-foreground">
      <h2 className="text-lg font-bold">{title}</h2>
      {description ? <p className="text-sm text-foreground-secondary">{description}</p> : null}
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
