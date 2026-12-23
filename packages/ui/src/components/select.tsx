import { Popover } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { cn } from '../utils';

/**
 * Searchable dropdown (Select2 style). Drop-in for a native <select>: same
 * <option> children, same `value` / `onChange(e) => e.target.value` contract.
 */

let labels = { search: 'Search…', empty: 'No matches' };
/** Call from the app root so the search box and empty state follow the UI language. */
export function setSelectLabels(next: Partial<typeof labels>) {
  labels = { ...labels, ...next };
}

interface Opt {
  value: string;
  label: ReactNode;
  text: string;
  disabled: boolean;
}

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return isValidElement<{ children?: ReactNode }>(node) ? textOf(node.props.children) : '';
}

function collect(children: ReactNode, out: Opt[] = []): Opt[] {
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(child)) return;
    if (child.type === Fragment) collect(child.props.children, out);
    else if (child.type === 'option') {
      const text = textOf(child.props.children);
      out.push({ value: String(child.props.value ?? text), label: child.props.children, text, disabled: !!child.props.disabled });
    }
  });
  return out;
}

const fieldBase =
  'w-full rounded-lg border border-border-strong bg-surface text-sm text-fg transition-colors ' +
  'focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring/50 ' +
  'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-70 aria-invalid:border-danger aria-invalid:outline-danger/40';

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'multiple' | 'size'>;

export function Select({ value, onChange, children, className, name, disabled, required, ...rest }: SelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  // On phones, focusing the search box on open would raise the keyboard over the list; tap it to search.
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

  const options = useMemo(() => collect(children), [children]);
  const current = String(value ?? '');
  const selected = options.find((o) => o.value === current);
  const needle = query.trim().toLowerCase();
  const shown = needle ? options.filter((o) => o.text.toLowerCase().includes(needle)) : options;

  useEffect(() => {
    if (open) setActive(Math.max(0, shown.findIndex((o) => o.value === current)));
    // reset the highlight when the list or the open state changes, not on every keystroke of value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, needle]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' }); // optional call: jsdom has no scrollIntoView
  }, [active, open]);

  const choose = (opt: Opt) => {
    if (opt.disabled) return;
    setOpen(false);
    if (opt.value === current) return;
    const target = { value: opt.value, name: name ?? '' };
    onChange?.({ target, currentTarget: target } as unknown as ChangeEvent<HTMLSelectElement>);
  };

  const openWith = (q: string) => {
    setQuery(q);
    setOpen(true);
  };

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openWith('');
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
      e.preventDefault();
      openWith(e.key); // type-ahead, like a native select
    }
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') setActive((i) => Math.min(shown.length - 1, i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(shown.length - 1);
    else if (e.key === 'Enter' && shown[active]) choose(shown[active]);
    else return;
    e.preventDefault();
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setQuery('');
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-required={required || undefined}
          disabled={disabled}
          onKeyDown={onTriggerKey}
          className={cn(fieldBase, 'flex h-10 items-center justify-between gap-2 px-3 text-start', className)}
          {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
        >
          <span className={cn('truncate', (!selected || selected.value === '') && 'text-fg-subtle')}>{selected ? selected.label : ' '}</span>
          <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-fg-subtle transition-transform', open && 'rotate-180')} />
        </button>
      </Popover.Trigger>
      {name && <input type="hidden" name={name} value={current} />}
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onOpenAutoFocus={(e) => touch && e.preventDefault()}
          className="z-[60] w-[var(--radix-popover-trigger-width)] min-w-48 rounded-xl border border-border bg-surface p-1.5 shadow-pop data-[state=open]:animate-slide-up"
        >
          <input
            autoFocus={!touch}
            role="searchbox"
            aria-label={labels.search}
            placeholder={labels.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            className="mb-1.5 h-9 w-full rounded-lg border border-border-strong bg-surface px-2.5 text-sm pointer-coarse:h-10 pointer-coarse:text-base text-fg placeholder:text-fg-subtle focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring/50"
          />
          <ul ref={listRef} role="listbox" className="scrollbar-thin max-h-60 overflow-y-auto overscroll-contain">
            {shown.length === 0 && <li className="px-2.5 py-2 text-sm text-fg-subtle">{labels.empty}</li>}
            {shown.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={o.value === current}
                aria-disabled={o.disabled || undefined}
                onMouseMove={() => setActive(i)}
                onClick={() => choose(o)}
                className={cn(
                  'flex cursor-pointer select-none items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm pointer-coarse:py-3',
                  i === active && 'bg-surface-3',
                  o.disabled && 'pointer-events-none opacity-50',
                  o.value === '' && 'text-fg-subtle',
                )}
              >
                <span className="truncate">{o.label}</span>
                {o.value === current && <Check aria-hidden className="size-4 shrink-0 text-primary" />}
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
