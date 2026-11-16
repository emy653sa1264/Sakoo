import { Check, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SearchableSelectProps {
  options: SelectOption[];
  value?: string;
  onChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Accessible name; defaults to `placeholder`. */
  label?: string;
  id?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  className?: string;
}

/** Popover + filterable list (board 03 province / city picker). */
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder = 'جستجو…',
  emptyText = 'موردی پیدا نشد.',
  label,
  id,
  disabled,
  invalid,
  required,
  className,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={label ?? placeholder}
          aria-invalid={invalid || undefined}
          aria-required={required || undefined}
          disabled={disabled}
          className={cn(
            'flex h-12 w-full items-center justify-between gap-2 rounded-control border border-line bg-white px-4 text-start text-base text-ink outline-none transition-colors',
            'focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60',
            'aria-invalid:border-danger aria-invalid:ring-3 aria-invalid:ring-danger/10',
            className,
          )}
        >
          <span className={cn('truncate', !selected && 'text-ink-2/60')}>{selected?.label ?? placeholder}</span>
          <ChevronDown className="size-4 shrink-0 text-ink-2" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-56 p-0" align="start">
        <Command filter={(_v, search, keywords) => (normalizeSearch((keywords ?? []).join(' ')).includes(normalizeSearch(search)) ? 1 : 0)}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.value}
                  keywords={[o.label]}
                  onSelect={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className="min-h-11"
                >
                  <span className="flex-1">{o.label}</span>
                  <Check className={cn('size-4 text-primary', o.value === value ? 'opacity-100' : 'opacity-0')} aria-hidden="true" />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
