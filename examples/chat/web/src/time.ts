const time = new Intl.DateTimeFormat('ja', { hour: 'numeric', minute: '2-digit' });
const date = new Intl.DateTimeFormat('ja', { month: 'long', day: 'numeric', weekday: 'short' });
const short = new Intl.DateTimeFormat('ja', { month: 'numeric', day: 'numeric' });

const startOfToday = () => new Date().setHours(0, 0, 0, 0);
export const isSameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
export const timeOf = (at: number) => time.format(at);
export const dayOf = (at: number) => (at >= startOfToday() ? '今日' : date.format(at));
export const recentOf = (at: number) => (at >= startOfToday() ? time.format(at) : short.format(at));
