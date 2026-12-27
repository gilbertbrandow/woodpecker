import { selectionSummary } from '../../lib/selectionSummary'
import type * as React from "react";
import { useState, useCallback, useMemo } from "react";
import { ChevronsUpDown, type LucideIcon } from "lucide-react";
import type { Subset } from "../../lib/api";
import { Popover, PopoverAnchor, PopoverTrigger, PopoverContent } from "../ui/popover";
import { Drawer, DrawerContent, DrawerTrigger } from "../ui/drawer";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "../ui/command";
import { useAuth } from "../../context/auth";
import { useLockedSubsets } from "../../hooks/useLockedSubsets";
import { useIsMobile } from "../../hooks/use-mobile";
import { SubsetPickerItem, type SubsetPickerOption } from "./SubsetPickerItem";
import { cn } from "../../lib/utils";
import { SelectorTrigger } from "../SelectorTrigger";

const NO_DISABLED_IDS: number[] = [];

const DISPLAY_LIMIT = 50;

interface SubsetPickerListProps<T extends SubsetPickerOption> {
  options: T[];
  value: Pick<SubsetPickerOption, "id">[];
  disabledIds?: number[];
  onToggle: (subset: T) => void;
  focusSearch?: boolean;
  loading?: boolean;
}

export function SubsetPickerList<T extends SubsetPickerOption>({
  options,
  value,
  disabledIds = NO_DISABLED_IDS,
  onToggle,
  focusSearch = true,
  loading = false,
}: SubsetPickerListProps<T>): React.ReactElement {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [trainedOnly, setTrainedOnly] = useState(false);
  const [createdByMe, setCreatedByMe] = useState(false);

  const selectedIds = new Set(value.map((s) => s.id));

  const filtered = options
    .filter((s) => !trainedOnly || s.hasTrained === true)
    .filter((s) => !createdByMe || s.ownedBy.id === user?.id)
    .filter((s) => s.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      const tA = a.lockedAt ? new Date(a.lockedAt).getTime() : 0;
      const tB = b.lockedAt ? new Date(b.lockedAt).getTime() : 0;
      return tB - tA;
    });

  const displayed = filtered.slice(0, DISPLAY_LIMIT);
  const overflow = filtered.length - DISPLAY_LIMIT;

  const filterBtn = (active: boolean, onClick: () => void, children: React.ReactNode) => (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md border px-2 py-0.5 text-xs transition-colors",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border text-muted-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  );

  return (
    <Command shouldFilter={false}>
      <CommandInput
        placeholder="Search subsets…"
        value={search}
        onValueChange={setSearch}
        // eslint-disable-next-line jsx-a11y-x/no-autofocus -- focus moves into the editor the user just opened
        autoFocus={focusSearch}
      />
      <div className="flex flex-wrap gap-1.5 border-b px-3 py-2">
        {filterBtn(trainedOnly, () => { setTrainedOnly((v) => !v); }, "Trained by me")}
        {filterBtn(createdByMe, () => { setCreatedByMe((v) => !v); }, "Created by me")}
      </div>
      <CommandList>
        {displayed.length === 0 ? (
          <CommandEmpty>{loading ? "Loading subsets…" : "No subsets found."}</CommandEmpty>
        ) : (
          <CommandGroup>
            {displayed.map((s) => {
              const isSelected = selectedIds.has(s.id);
              const isDisabled = disabledIds.includes(s.id);
              return (
                <CommandItem
                  key={s.id}
                  value={String(s.id)}
                  onSelect={() => {
                    if (!isDisabled) onToggle(s);
                  }}
                  disabled={isDisabled}
                  className={cn(
                    isSelected && "bg-accent",
                    isDisabled && "opacity-50 cursor-not-allowed",
                  )}
                >
                  <SubsetPickerItem subset={s} selected={isSelected} />
                </CommandItem>
              );
            })}
            {overflow > 0 && (
              <div className="px-3 py-2 text-center text-xs text-muted-foreground">
                {overflow} more — refine your search
              </div>
            )}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}

interface SubsetPickerSurfaceProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: React.ReactElement<{ onClick?: () => void }>;
  anchorIsTrigger: boolean;
  options: Subset[];
  value: Subset[];
  disabledIds?: number[];
  onToggle: (subset: Subset) => void;
}

export function SubsetPickerSurface({
  open,
  onOpenChange,
  anchor,
  anchorIsTrigger,
  options,
  value,
  disabledIds = NO_DISABLED_IDS,
  onToggle,
}: SubsetPickerSurfaceProps): React.ReactElement {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        {anchorIsTrigger ? <DrawerTrigger asChild>{anchor}</DrawerTrigger> : anchor}
        <DrawerContent className="max-h-[85dvh]">
          <div className="overflow-hidden px-2 pb-4">
            <SubsetPickerList
              options={options}
              value={value}
              disabledIds={disabledIds}
              onToggle={onToggle}
              focusSearch={false}
            />
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {anchorIsTrigger ? (
        <PopoverTrigger asChild>{anchor}</PopoverTrigger>
      ) : (
        <PopoverAnchor asChild>{anchor}</PopoverAnchor>
      )}
      <PopoverContent className="w-96 max-w-[calc(100vw-2rem)] p-0" align="start">
        <SubsetPickerList
          options={options}
          value={value}
          disabledIds={disabledIds}
          onToggle={onToggle}
          focusSearch
        />
      </PopoverContent>
    </Popover>
  );
}

interface SubsetSelectorProps {
  value: Subset[];
  onChange: (subsets: Subset[]) => void;
  options: Subset[];
  disabledIds?: number[];
  disabled?: boolean;
  placeholder?: string;
  label?: string;
  startIcon?: LucideIcon;
}

export function SubsetSelector({
  value,
  onChange,
  options,
  disabledIds = NO_DISABLED_IDS,
  disabled = false,
  placeholder = "Select subsets",
  label,
  startIcon: StartIcon,
}: SubsetSelectorProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const selectedIds = useMemo(() => new Set(value.map((s) => s.id)), [value]);

  const toggle = useCallback(
    (subset: Subset) => {
      const isSelected = selectedIds.has(subset.id);
      onChange(isSelected ? value.filter((s) => s.id !== subset.id) : [...value, subset]);
    },
    [value, onChange, selectedIds],
  );

  const triggerLabel = label ?? selectionSummary(value, (s) => s.name, "subsets") ?? placeholder;

  return (
    <SubsetPickerSurface
      open={open}
      onOpenChange={setOpen}
      anchorIsTrigger
      options={options}
      value={value}
      disabledIds={disabledIds}
      onToggle={toggle}
      anchor={
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex h-8 w-fit items-center gap-2 rounded-md border border-input bg-background px-2.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50",
            open && "border-ring ring-1 ring-ring",
            !label && value.length > 0 ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {StartIcon && <StartIcon className="h-3.5 w-3.5 shrink-0" />}
          <span>{triggerLabel}</span>
          {!StartIcon && <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" />}
        </button>
      }
    />
  );
}

interface SubsetFilterProps {
  value: SubsetPickerOption[];
  onChange: (items: SubsetPickerOption[]) => void;
}

export function SubsetFilterContent({ value, onChange }: SubsetFilterProps): React.ReactElement {
  const { subsets, loading } = useLockedSubsets();

  const toggle = (subset: SubsetPickerOption): void => {
    const isSelected = value.some((v) => v.id === subset.id);
    onChange(isSelected ? value.filter((v) => v.id !== subset.id) : [...value, subset]);
  };

  return <SubsetPickerList options={subsets} value={value} onToggle={toggle} loading={loading} />;
}

export function SubsetFilterSelector({
  value,
  onChange,
  disabled = false,
  className,
}: SubsetFilterProps & { disabled?: boolean; className?: string }): React.ReactElement {
  const [open, setOpen] = useState(false);

  const label = selectionSummary(value, (s) => s.name, "subsets");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SelectorTrigger open={open} disabled={disabled} className={className}>
          {label ? (
            <span className="text-foreground">{label}</span>
          ) : (
            <span className="text-muted-foreground">All subsets</span>
          )}
        </SelectorTrigger>
      </PopoverTrigger>
      <PopoverContent className="w-96 max-w-[calc(100vw-2rem)] p-0" align="start">
        <SubsetFilterContent value={value} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}
