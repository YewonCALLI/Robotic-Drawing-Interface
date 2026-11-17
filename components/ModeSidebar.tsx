import { useState } from 'react';
import { GROUPS, groupOf } from './modes';

/**
 * Left bar listing each person's folder of patterns. Folders toggle open/closed; picking a
 * pattern opens it. On wide screens it sits beside the stage; on narrow ones it slides over it.
 */
export function ModeSidebar({ mode, onPick }: { mode: string; onPick: (mode: string) => void }) {
  // Every folder starts open so all patterns are visible at a glance.
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const current = groupOf(mode);

  function toggle(group: number) {
    setClosed((c) => {
      const next = new Set(c);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  return (
    <nav aria-label="Patterns" className="h-full w-48 overflow-y-auto bg-white">
      <ul className="m-0 list-none p-0">
        {GROUPS.map((g, i) => {
          const open = !closed.has(i);
          const tabs = g.modes.flatMap((m) => m.tabs);
          return (
            <li key={g.name} className="border-b border-rule-soft">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => toggle(i)}
                className="flex h-9 w-full cursor-pointer items-center gap-1.5 bg-white px-3 text-left text-ui font-semibold text-ink hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent studio:h-8"
              >
                <span aria-hidden className={`inline-block w-3 text-note text-sub transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
                <span className="flex-1">{g.name}</span>
                {!open && current === i && <span aria-hidden className="size-1.5 rounded-full bg-ink" title="Open pattern is in here" />}
                <span className="text-note font-normal text-sub tabular-nums">{tabs.length}</span>
              </button>
              {open && (
                <ul className="m-0 list-none px-0 pt-0 pb-1.5">
                  {tabs.length ? (
                    tabs.map((t) => {
                      const active = mode === t.id;
                      return (
                        <li key={t.id}>
                          <button
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            onClick={() => onPick(t.id)}
                            className={`flex h-8 w-full cursor-pointer items-center truncate pr-3 pl-7.5 text-left text-ui focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent studio:h-7 ${
                              active ? 'bg-ink text-white' : 'bg-white text-ink hover:bg-hover'
                            }`}
                          >
                            {t.label}
                          </button>
                        </li>
                      );
                    })
                  ) : (
                    <li className="py-1 pr-3 pl-7.5 text-note text-sub">No patterns yet</li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
