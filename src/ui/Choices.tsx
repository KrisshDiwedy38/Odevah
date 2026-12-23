interface Props<T extends string | number> {
  label: string;
  className: string;
  options: readonly T[];
  value: T | null;
  onChange: (value: T) => void;
}

// A row of buttons where one is selected.
export function Choices<T extends string | number>({ label, className, options, value, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className={className}>
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>
          {option}
        </button>
      ))}
    </div>
  );
}
