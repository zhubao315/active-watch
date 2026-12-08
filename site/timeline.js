/* ACTIVE DAILY timeline — vanilla JS over the read-only cross-site index.
 *
 * Contract with tools/build-daily-index.mjs (index_version 1):
 *   days["YYYY-MM-DD"] = {
 *     health?: { wake_day:{...}, calendar_day:{...} },
 *     activities?: [{ event_key, sport, date, distance_km, duration_min,
 *                     elevation_gain_m, avg_heartrate, run_id, name }],
 *     activity_counts?: { running?, cycling?, hiking? }
 *   }
 * Missing values stay missing (rendered "—"); wake-day and calendar-day
 * groups are never merged.
 */

const SITE_URLS = {
  running: 'https://zhubao315.github.io/running/',
  cycling: 'https://zhubao315.github.io/cycling/',
  hiking: 'https://zhubao315.github.io/hiking/',
  health: 'https://zhubao315.github.io/health/',
};

const SPORT_LABEL = { running: '跑步', cycling: '骑行', hiking: '徒步' };
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const PAGE_SIZE = 14;

const state = {
  data: null,
  dates: [], // all dates with ANY content, ascending
  year: 'all',
  month: 'all',
  sport: 'all',
  offset: 0,
};

const $ = (id) => document.getElementById(id);
const fmt = (v, unit = '') => (v === null || v === undefined ? '—' : `${v}${unit}`);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const activityUrl = (act) => {
  // Deep link back to the originating site, pinned to the activity (or day).
  const base = SITE_URLS[act.sport];
  if (!base) return null;
  const params = new URLSearchParams();
  if (act.run_id !== undefined && act.run_id !== null) params.set('run_id', String(act.run_id));
  params.set('date', act.date);
  return `${base}?${params.toString()}`;
};

const healthUrl = (date) => `${SITE_URLS.health}?date=${encodeURIComponent(date)}`;

const filteredDates = () => {
  return state.dates.filter((d) => {
    if (state.year !== 'all' && d.slice(0, 4) !== state.year) return false;
    if (state.month !== 'all' && d.slice(5, 7) !== state.month) return false;
    const day = state.data.days[d] || {};
    const counts = day.activity_counts || {};
    if (state.sport === 'none') {
      const any = (counts.running || 0) + (counts.cycling || 0) + (counts.hiking || 0);
      return any === 0;
    }
    if (state.sport !== 'all') return (counts[state.sport] || 0) > 0;
    return true;
  });
};

const renderDayCard = (date) => {
  const day = state.data.days[date] || {};
  const d = new Date(`${date}T12:00:00`);
  const weekday = WEEKDAYS[d.getDay()];
  const acts = (day.activities || []).filter(
    (a) => state.sport === 'all' || state.sport === 'none' ? true : a.sport === state.sport
  );

  const wake = day.health?.wake_day;
  const cal = day.health?.calendar_day;

  const healthBlock = (label, g, fields) => {
    if (!g) return '';
    const cells = fields
      .map(([key, name, unit]) => {
        const v = g[key];
        const cls = v === null || v === undefined ? 'miss' : '';
        return `<div class="${cls}">${name} <b>${fmt(v, unit)}</b></div>`;
      })
      .join('');
    return `<div class="grp"><div class="grp-label">${label}</div><div class="kv">${cells}</div></div>`;
  };

  const actsBlock = acts.length
    ? `<div class="grp"><div class="grp-label">运动记录 · ${acts.length} 场（距离分运动统计）</div>
        <ul class="acts">${acts
          .map((a) => {
            const url = activityUrl(a);
            const meta = [
              a.distance_km !== null ? `${a.distance_km} km` : null,
              a.duration_min !== null ? `${a.duration_min} min` : null,
              a.elevation_gain_m ? `+${a.elevation_gain_m} m` : null,
              a.avg_heartrate ? `HR ${a.avg_heartrate}` : null,
            ]
              .filter(Boolean)
              .join(' · ');
            const inner = `<span class="sport-tag sport-${esc(a.sport)}">${SPORT_LABEL[a.sport] || esc(a.sport)}</span>
              <span>${esc(a.name || SPORT_LABEL[a.sport] || a.sport)}</span>
              <span class="act-meta">${esc(meta)}</span>`;
            return url
              ? `<li><a href="${esc(url)}" rel="noopener">${inner}</a></li>`
              : `<li><span>${inner}</span></li>`;
          })
          .join('')}</ul></div>`
    : '';

  const healthLinks = wake || cal
    ? `<p class="note"><a href="${esc(healthUrl(date))}" rel="noopener">在健康站查看这一天 →</a></p>`
    : '';

  const empty = !wake && !cal && !acts.length;
  return `<article class="card">
    <div class="day-head">
      <span class="day-date">${date}</span>
      <span class="day-weekday">${weekday}</span>
    </div>
    ${empty ? '<p class="note miss">这一天没有任何记录（缺失保持缺失）。</p>' : ''}
    ${healthBlock('醒来日指标（睡眠 / HRV）', wake, [
      ['sleep_total_min', '睡眠', ' min'],
      ['sleep_score', '睡眠分', ''],
      ['hrv_avg', 'HRV', ' ms'],
    ])}
    ${healthBlock('自然日指标（步数 / 压力 / 静息 / 负荷）', cal, [
      ['steps', '步数', ''],
      ['stress_avg', '压力', ''],
      ['rhr', '静息', ' bpm'],
      ['load_short', '短期负荷', ''],
      ['exercise_min', '运动时长', ' min'],
    ])}
    ${actsBlock}
    ${healthLinks}
  </article>`;
};

const render = () => {
  const dates = filteredDates();
  const page = dates.slice(-PAGE_SIZE - state.offset, dates.length - state.offset || undefined);
  const shown = state.offset === 0 ? dates.slice(-PAGE_SIZE) : page;
  $('days').innerHTML = shown.length
    ? shown
        .slice()
        .reverse()
        .map(renderDayCard)
        .join('')
    : '<article class="card"><p class="note miss">没有符合筛选条件的日期。</p></article>';
  $('prev').disabled = dates.length - state.offset <= PAGE_SIZE;
  $('next').disabled = state.offset === 0;
};

const initYearMonth = () => {
  const years = new Set();
  const months = new Set();
  for (const d of state.dates) {
    years.add(d.slice(0, 4));
    months.add(d.slice(5, 7));
  }
  const yearSel = $('year');
  yearSel.innerHTML =
    '<option value="all">全部</option>' +
    [...years].sort().reverse().map((y) => `<option value="${y}">${y}</option>`).join('');
  const monthSel = $('month');
  for (const m of [...months].sort()) {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = `${Number(m)} 月`;
    monthSel.appendChild(opt);
  }
};

const boot = async () => {
  try {
    const resp = await fetch('../state/daily-index.json', { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    state.data = await resp.json();
  } catch (err) {
    $('days').innerHTML = `<article class="card"><p class="note">索引加载失败：${esc(err.message)}。请先运行 node tools/build-daily-index.mjs。</p></article>`;
    $('foot').textContent = 'ACTIVE DAILY · 只读派生索引';
    return;
  }
  state.dates = Object.keys(state.data.days);
  initYearMonth();
  $('year').addEventListener('change', (e) => { state.year = e.target.value; state.offset = 0; render(); });
  $('month').addEventListener('change', (e) => { state.month = e.target.value; state.offset = 0; render(); });
  $('sport').addEventListener('change', (e) => { state.sport = e.target.value; state.offset = 0; render(); });
  $('today').addEventListener('click', () => { state.offset = 0; state.year = 'all'; state.month = 'all'; $('year').value = 'all'; $('month').value = 'all'; render(); });
  $('prev').addEventListener('click', () => { state.offset += PAGE_SIZE; render(); });
  $('next').addEventListener('click', () => { state.offset = Math.max(0, state.offset - PAGE_SIZE); render(); });
  $('jump').addEventListener('change', (e) => {
    const v = e.target.value;
    if (!v) return;
    if (!state.dates.includes(v) && state.data.days[v]) {
      // a date exists in the index even if filtered out
      state.year = 'all'; state.month = 'all'; state.sport = 'all';
      $('year').value = 'all'; $('month').value = 'all'; $('sport').value = 'all';
      state.offset = 0;
      $('days').innerHTML = renderDayCard(v);
      return;
    }
    state.year = v.slice(0, 4);
    state.month = v.slice(5, 7);
    $('year').value = state.year;
    $('month').value = state.month;
    state.offset = 0;
    render();
  });
  $('foot').textContent =
    `ACTIVE DAILY · 索引 ${state.data.days ? Object.keys(state.data.days).length : 0} 天 · ` +
    `生成于 ${state.data.generated_at ?? '未知'} · 键方案 ${state.data.key_scheme ?? '?'}`;
  render();
};

boot();
