export function Forbidden() {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-lg bg-surface p-8 text-center text-foreground">
      <h2 className="text-lg font-bold">دسترسی ندارید</h2>
      <p className="text-sm text-foreground-secondary">شما اجازهٔ مشاهدهٔ این بخش را ندارید.</p>
    </div>
  );
}
