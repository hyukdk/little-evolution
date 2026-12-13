const OBJECT_MISSIONS = [
  "볼펜", "연필", "지우개", "노트", "키보드", "마우스", "머그컵", "가위", "자", "스테이플러",
  "숟가락", "포크", "젓가락", "접시", "컵", "냄비", "프라이팬", "주걱", "도마", "물병",
  "열쇠", "안경", "시계", "리모컨", "우산", "신발", "책", "가방", "칫솔", "수건",
];

export function getSeoulDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = type => parts.find(part => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function isValidIsoDate(dateText) {
  if (typeof dateText !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
    return false;
  }
  const parsed = new Date(`${dateText}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dateText;
}

export function getDailyObjectForDate(dateText) {
  const dateSeed = Number(dateText.replace(/-/g, "")) % OBJECT_MISSIONS.length;
  return OBJECT_MISSIONS[dateSeed];
}
