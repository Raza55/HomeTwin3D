import { useEffect, useState, type InputHTMLAttributes } from 'react';
import type { LightPosition } from '../types';
import { fineSliderRange } from '../utils/editorControls';

type NumberDraftInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'> & {
  value: number;
  /** Called only with finite values inside min and max; partial input such as "-" or "" stays local. */
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
};

/**
 * Number field that keeps the typed text while it is not a valid number yet,
 * so a field can be cleared or start with a minus sign without the object jumping.
 * Leaving the field with an invalid draft shows the last valid value again.
 */
export function NumberDraftInput({ value, onValueChange, min, max, onBlur, onKeyDown, ...rest }: NumberDraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  // An outside change (gizmo, slider, undo) replaces a draft that no longer matches.
  useEffect(() => {
    setDraft((current) => (current !== null && parseFloat(current) === value ? current : null));
  }, [value]);
  return (
    <input
      {...rest}
      type="number"
      // The phone decimal pad has no minus key, so fields that allow negative values keep the default keyboard.
      inputMode={min !== undefined && min >= 0 ? 'decimal' : undefined}
      min={min}
      max={max}
      value={draft ?? String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const next = parseFloat(raw);
        if (Number.isFinite(next) && (min === undefined || next >= min) && (max === undefined || next <= max)) onValueChange(next);
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        onKeyDown?.(e);
      }}
    />
  );
}

interface SliderNumberRowProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step: number;
  span: number;
  min?: number;
  max?: number;
  fallback?: number;
  color?: string;
  title?: string;
}

export function SliderNumberRow({
  label,
  value,
  onChange,
  step,
  span,
  min,
  max,
  fallback,
  color = 'var(--muted)',
  title,
}: SliderNumberRowProps) {
  const safeValue = Number.isFinite(value) ? value : fallback ?? 0;
  const range = fineSliderRange(safeValue, span, min, max);
  const parse = (raw: string) => {
    const next = parseFloat(raw);
    onChange(Number.isFinite(next) ? next : fallback ?? safeValue);
  };

  return (
    <div className="pos-grid" title={title}>
      <span className="pos-axis" style={{ color }}>{label}</span>
      <input
        type="range"
        className="pos-slider"
        min={range.min}
        max={range.max}
        step={step}
        value={safeValue}
        onChange={(e) => parse(e.target.value)}
      />
      <NumberDraftInput
        className="pos-num"
        min={min}
        max={max}
        step={step}
        value={safeValue}
        onValueChange={onChange}
      />
    </div>
  );
}

interface VectorSliderFieldsProps {
  label: string;
  value: LightPosition;
  onChange: (value: LightPosition) => void;
  step: number;
  span: number;
  min?: number;
  max?: number;
  axisLabels?: Partial<Record<keyof LightPosition, string>>;
  axisColors?: Partial<Record<keyof LightPosition, string>>;
  hideLabel?: boolean;
}

export function VectorSliderFields({
  label,
  value,
  onChange,
  step,
  span,
  min,
  max,
  axisLabels,
  axisColors,
  hideLabel = false,
}: VectorSliderFieldsProps) {
  const update = (axis: keyof LightPosition, next: number) => {
    onChange({ ...value, [axis]: next });
  };

  return (
    <div className="field-group">
      {!hideLabel && <label className="field-label">{label}</label>}
      {(['x', 'y', 'z'] as const).map((axis) => (
        <SliderNumberRow
          key={axis}
          label={axisLabels?.[axis] ?? axis.toUpperCase()}
          value={value[axis]}
          onChange={(next) => update(axis, next)}
          min={min}
          max={max}
          step={step}
          span={span}
          fallback={min !== undefined && min > 0 ? 1 : 0}
          color={axisColors?.[axis]}
        />
      ))}
    </div>
  );
}
