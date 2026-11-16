export function SectionHead({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="flex h-8 items-center justify-between border-b border-ink px-3">
      <h2 className="m-0 text-ui font-semibold text-ink">{title}</h2>
      {meta && <span className="hidden truncate pl-2 text-note text-sub wide:inline">{meta}</span>}
    </div>
  );
}
