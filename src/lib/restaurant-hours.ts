export const DEFAULT_RESTAURANT_TIME_ZONE = "America/Sao_Paulo";

const weekdayIndex: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};
const dayKey = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

function parsePeriod(value: unknown) {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(String(value || "").trim());
  if (!match) return null;
  const [, startHour, startMinute, endHour, endMinute] = match.map(Number);
  if (startHour > 23 || endHour > 23 || startMinute > 59 || endMinute > 59) return null;
  return { opens: startHour * 60 + startMinute, closes: endHour * 60 + endMinute };
}

export function restaurantOpenAt(
  hours: Record<string, unknown> | null,
  instant = new Date(),
  timeZone = DEFAULT_RESTAURANT_TIME_ZONE,
) {
  if (!hours || Object.keys(hours).length === 0) return true;
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(instant)
        .map((part) => [part.type, part.value]),
    );
    const currentDay = weekdayIndex[parts.weekday];
    const currentMinute = Number(parts.hour) * 60 + Number(parts.minute);
    if (!Number.isInteger(currentDay) || !Number.isFinite(currentMinute)) return false;

    const currentPeriod = parsePeriod(hours[dayKey[currentDay]]);
    if (currentPeriod) {
      if (
        (currentPeriod.closes >= currentPeriod.opens &&
          currentMinute >= currentPeriod.opens &&
          currentMinute <= currentPeriod.closes) ||
        (currentPeriod.closes < currentPeriod.opens && currentMinute >= currentPeriod.opens)
      ) {
        return true;
      }
    }

    const previousPeriod = parsePeriod(hours[dayKey[(currentDay + 6) % 7]]);
    return !!(
      previousPeriod &&
      previousPeriod.closes < previousPeriod.opens &&
      currentMinute <= previousPeriod.closes
    );
  } catch {
    return false;
  }
}
