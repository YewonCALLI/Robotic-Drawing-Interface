import type { ComponentProps } from 'react';

/** React 19: `ref` passes through as a normal prop. */
type Props = ComponentProps<'button'> & {
  /** Filled black: the primary action, or a selected toggle. */
  filled?: boolean;
};

export function Button({ filled = false, className = '', type = 'button', ...rest }: Props) {
  const tone = filled ? 'bg-ink text-white enabled:hover:bg-ink-hover' : 'bg-white text-ink enabled:hover:bg-hover';
  return (
    <button
      type={type}
      className={`inline-flex h-9 cursor-pointer items-center justify-center whitespace-nowrap rounded-md border border-ink px-3 text-ui focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-30 studio:h-8 ${tone} ${className}`}
      {...rest}
    />
  );
}
