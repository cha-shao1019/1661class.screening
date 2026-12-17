const K = 'chalkbridge:';

export const store = {
  get(k, d) {
    try { const v = localStorage.getItem(K + k); return v == null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem(K + k, JSON.stringify(v)); } catch { /* 無痕模式或空間不足時略過 */ }
  }
};

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);

const DEFAULT_COLORS = ['#F2994A', '#1F2328', '#D64545', '#2F6FD0', '#F2C230'];
export function recentColors() { return store.get('colors', DEFAULT_COLORS).slice(0, 5); }
export function pushColor(c) {
  const list = [c, ...recentColors().filter(x => x.toLowerCase() !== c.toLowerCase())].slice(0, 5);
  store.set('colors', list);
  return list;
}

export function defaultSchedule() {
  return {
    periods: [['08:10', '09:00'], ['09:10', '10:00'], ['10:10', '11:00'], ['11:10', '12:00'],
              ['13:10', '14:00'], ['14:10', '15:00'], ['15:10', '16:00'], ['16:10', '17:00']],
    subjects: Array.from({ length: 8 }, () => ['', '', '', '', ''])
  };
}
export function schedule() { return store.get('schedule', defaultSchedule()); }

/** 依課表回傳現在的節次與科目；不在上課時間回傳 null */
export function nowClass(d = new Date()) {
  const s = schedule();
  const day = d.getDay();
  if (day < 1 || day > 5) return null;
  const hm = d.toTimeString().slice(0, 5);
  const i = s.periods.findIndex(([a, b]) => hm >= a && hm <= b);
  if (i < 0) return null;
  return { period: i + 1, subject: (s.subjects[i] && s.subjects[i][day - 1]) || '' };
}

export function classLabel(c) {
  if (!c) return '';
  return c.subject ? `第 ${c.period} 節 ${c.subject}` : `第 ${c.period} 節`;
}

export function toast(msg, ms = 2600) {
  let box = document.querySelector('.toast');
  if (!box) { box = document.createElement('div'); box.className = 'toast'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
  box.textContent = msg;
  box.classList.add('on');
  clearTimeout(box._t);
  box._t = setTimeout(() => box.classList.remove('on'), ms);
}
