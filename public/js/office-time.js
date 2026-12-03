export const OFFICE_TIME_ZONE = 'Asia/Baku';

const officeTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: OFFICE_TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function officeTimeAt(epoch = Date.now(), overnight = false) {
  const parts = Object.fromEntries(officeTime.formatToParts(epoch)
    .filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  const minute = Number(parts.hour) * 60 + Number(parts.minute) + Number(parts.second) / 60;
  const onShift = parts.weekday !== 'Sat' && parts.weekday !== 'Sun' && minute >= 9 * 60 && minute < 19 * 60;
  return { minute, shift: onShift ? 'day' : overnight ? 'overnight' : 'after-hours' };
}
