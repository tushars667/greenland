const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December'
];

export function ordinalDay(day) {
  const n = Number(day);
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

export function formatHotelDate(value) {
  const raw = String(value || '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return String(value || '');
  const [, year, month, day] = match;
  const monthName = MONTHS[Number(month) - 1];
  if (!monthName) return raw;
  return `${ordinalDay(Number(day))} ${monthName} ${year}`;
}

export function formatHotelMonth(value) {
  const raw = String(value || '').slice(0, 7);
  const match = /^(\d{4})-(\d{2})$/.exec(raw);
  if (!match) return String(value || '');
  const [, year, month] = match;
  const monthName = MONTHS[Number(month) - 1];
  return monthName ? `${monthName} ${year}` : raw;
}
