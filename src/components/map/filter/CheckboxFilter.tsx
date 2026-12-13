'use client';

interface CheckboxOption {
  value: string;
  label: string;
}

interface CheckboxFilterProps {
  label: string;
  options: CheckboxOption[];
  selectedValues: Set<string>;
  onToggle: (value: string)=> void;
  onSelectAll?: (selected: boolean)=> void;
}

const CheckboxFilter = ({
  label,
  options,
  selectedValues,
  onToggle,
  onSelectAll,
}: CheckboxFilterProps) => {
  const allSelected = options.every((opt) => selectedValues.has(opt.value));
  const noneSelected = options.every((opt) => !selectedValues.has(opt.value));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-main">{label}</label>
        {onSelectAll && (
          <button
            type="button"
            onClick={() => onSelectAll(!allSelected)}
            className="text-xs max-md:min-h-10 max-md:px-2 text-gray-2 hover:text-accent-text transition-colors"
          >
            {allSelected ? '전체 해제' : '전체 선택'}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const isSelected = selectedValues.has(option.value);
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onToggle(option.value)}
              className={`px-3 py-1.5 max-md:min-h-10 text-sm rounded-lg border transition-all duration-200 ${
                isSelected
                  ? 'bg-accent-tint text-accent-text border-accent-1'
                  : 'bg-background text-gray-2 border-gray-7 hover:border-primary hover:text-accent-text'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {noneSelected && (
        <p className="text-xs text-warning">{'최소 1개 이상 선택해주세요'}</p>
      )}
    </div>
  );
};

export default CheckboxFilter;

