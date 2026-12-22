// Stats display module
import { calculateStats, calculateTarget, calculateStreak } from './calc.js';
import { formatDateKey } from './db.js';

let currentMode = 'month'; // 'month' or 'all'
let daysData = {};
let userConfig = { target: 75, sat: 'second' };

// Elements
const tabMonth = document.getElementById('tabMonth');
const tabAll = document.getElementById('tabAll');
const ringFg = document.getElementById('ringFg');
const ringPct = document.getElementById('ringPct');
const statsMsg = document.getElementById('statsMsg');
const statsEl = document.getElementById('stats');
const streakEl = document.getElementById('streak');

// Initialize stats
export function initStats(data, config) {
  daysData = data;
  userConfig = config;
  
  tabMonth.addEventListener('click', () => setMode('month'));
  tabAll.addEventListener('click', () => setMode('all'));
  
  updateStats();
}

// Update stats when data changes
export function updateStats(data, config) {
  if (data) daysData = data;
  if (config) userConfig = config;
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  let startDate, endDate;
  
  if (currentMode === 'month') {
    // This month
    startDate = new Date(today.getFullYear(), today.getMonth(), 1);
    endDate = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  } else {
    // All time (first entry to today)
    const keys = Object.keys(daysData).sort();
    if (keys.length === 0) {
      renderEmptyStats();
      return;
    }
    startDate = parseDate(keys[0]);
    endDate = today;
  }
  
  const stats = calculateStats(daysData, startDate, endDate, userConfig.sat);
  const target = calculateTarget(stats.attended, stats.held, userConfig.target);
  const streak = calculateStreak(daysData, today);
  
  renderStats(stats, target, streak);
}

// Set mode (month/all)
function setMode(mode) {
  currentMode = mode;
  tabMonth.classList.toggle('on', mode === 'month');
  tabAll.classList.toggle('on', mode === 'all');
  updateStats();
}

// Render stats
function renderStats(stats, target, streak) {
  // Ring chart
  const pct = Math.round(stats.percentage);
  animateNumber(ringPct, pct, '%');
  
  const offset = 314.16 * (1 - stats.percentage / 100);
  ringFg.style.strokeDashoffset = offset;
  
  // Ring color
  if (stats.held === 0) {
    ringFg.style.stroke = 'var(--acc)';
  } else if (stats.percentage >= userConfig.target) {
    ringFg.style.stroke = 'var(--school)';
  } else {
    ringFg.style.stroke = 'var(--leave)';
  }
  
  // Message
  let message = 'Nothing marked yet.';
  if (stats.held > 0) {
    if (target.canMiss !== null) {
      const days = target.canMiss === 1 ? 'day' : 'days';
      message = `You can still miss <b>${target.canMiss}</b> more ${days} and stay above ${userConfig.target}%.`;
    } else {
      const days = target.needInARow === 1 ? 'day' : 'days';
      message = `Below ${userConfig.target}%. Attend <b>${target.needInARow}</b> straight ${days} to recover.`;
    }
    
    if (stats.unmarkedWorkingDays > 0) {
      const days = stats.unmarkedWorkingDays === 1 ? 'day' : 'days';
      message += `<br><span style='color:var(--holiday)'>${stats.unmarkedWorkingDays} past working ${days} unmarked, not counted.</span>`;
    }
  }
  statsMsg.innerHTML = message;
  
  // Stats cards
  const cards = [
    { label: 'Went to school', value: stats.counts.school + stats.counts.exam + stats.counts.half, color: 'school' },
    { label: 'Leaves', value: stats.counts.leave + stats.counts.sick + stats.counts.half, color: 'leave' },
    { label: 'Holidays', value: stats.counts.holiday, color: 'holiday' },
    { label: 'Working days', value: stats.held, color: 'half' }
  ];
  
  statsEl.innerHTML = cards
    .map((card, i) => `
      <div class="st" style="--c:var(--${card.color})">
        <b data-index="${i}">${card.value}</b>
        <span>${card.label}</span>
      </div>
    `)
    .join('');
  
  // Animate card numbers
  statsEl.querySelectorAll('b').forEach((el, i) => {
    animateNumber(el, cards[i].value);
  });
  
  // Streak
  const streakDays = streak === 1 ? 'day' : 'days';
  streakEl.innerHTML = `Current school streak: <b style='color:var(--tx);font-size:20px'>${streak}</b> ${streakDays} (weekends and holidays do not break it).`;
}

// Render empty stats
function renderEmptyStats() {
  ringPct.textContent = '0%';
  ringFg.style.strokeDashoffset = '314.16';
  ringFg.style.stroke = 'var(--acc)';
  statsMsg.textContent = 'Nothing marked yet.';
  statsEl.innerHTML = '';
  streakEl.innerHTML = 'Current school streak: <b style="color:var(--tx);font-size:20px">0</b> days (weekends and holidays do not break it).';
}

// Animate number count-up
function animateNumber(el, targetValue, suffix = '') {
  const startValue = parseFloat(el.dataset.value) || 0;
  el.dataset.value = targetValue;
  
  const isInteger = Number.isInteger(targetValue);
  const duration = 600;
  const startTime = performance.now();
  
  function update(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    
    // Ease out cubic
    const eased = 1 - Math.pow(1 - progress, 3);
    const currentValue = startValue + (targetValue - startValue) * eased;
    
    el.textContent = (isInteger ? Math.round(currentValue) : currentValue.toFixed(1)) + suffix;
    
    if (progress < 1) {
      requestAnimationFrame(update);
    }
  }
  
  requestAnimationFrame(update);
}

// Parse date key
function parseDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
