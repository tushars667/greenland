'use client';

import { formatHotelDate, formatHotelMonth } from '../../lib/date-format.js';

export function PrettyDateField({ label, value, onChange, min, max, className = '' }) {
  return (
    <div className={`field ${className}`.trim()}>
      {label && <label>{label}</label>}
      <div className="pretty-date-control">
        <div className="input pretty-date-display" aria-hidden="true">
          <span>{value ? formatHotelDate(value) : 'Select date'}</span>
          <span className="pretty-date-icon">▣</span>
        </div>
        <input
          className="pretty-date-native"
          type="date"
          aria-label={label || 'Select date'}
          value={value || ''}
          min={min}
          max={max}
          onChange={onChange}
        />
      </div>
    </div>
  );
}

export function PrettyMonthField({ label, value, onChange, className = '' }) {
  return (
    <div className={`field ${className}`.trim()}>
      {label && <label>{label}</label>}
      <div className="pretty-date-control">
        <div className="input pretty-date-display" aria-hidden="true">
          <span>{value ? formatHotelMonth(value) : 'Select month'}</span>
          <span className="pretty-date-icon">▣</span>
        </div>
        <input
          className="pretty-date-native"
          type="month"
          aria-label={label || 'Select month'}
          value={value || ''}
          onChange={onChange}
        />
      </div>
    </div>
  );
}
