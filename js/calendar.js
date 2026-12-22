// Calendar module
import { collection, query, where, getDocs, doc, setDoc, deleteDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { db, formatDateKey, parseDate, getLocalDate } from './db.js';
import { currentUser, showToast } from './auth.js';
import { initStats, updateStats } from './stats.js';
import { loadUserConfig, saveUserConfig, importBackup, exportToJSON, exportToCSV, deleteAccount } from './settings.js';

// Status definitions
export const STATUSES = {
  school: { label: 'School', desc: 'Went to school', color: 'var(--school)', key: '1' },
  leave: { label: 'Leave', desc: 'Absent, personal', color: 'var(--leave)', key: '2' },
  holiday: { label: 'Holiday', desc: 'School closed', color: 'var(--holiday)', key: '3' },
  half: { label: 'Half day', desc: 'Counts as 0.5', color: 'var(--half)', key: '4' },
  sick: { label: 'Sick leave', desc: 'Absent, unwell', color: 'var(--sick)', key: '5' },
  exam: { label: 'Exam day', desc: 'Counts as present', color: 'var(--exam)', key: '6' }
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// State
let currentYear, currentMonth;
let selectedDateKey = null;
export let daysData = {}; // { 'YYYY-MM-DD': { s: 'school', n: 'note', updatedAt } }
export let userConfig = { target: 75, sat: 'second' };

// Elements
const calendarEl = document.getElementById('calendar');
const monthTitle = document.getElementById('monthTitle');
const prevMonthBtn = document.getElementById('prevMonth');
const nextMonthBtn = document.getElementById('nextMonth');
const todayBtn = document.getElementById('todayBtn');
const legendEl = document.getElementById('legend');

// Settings elements
const targetInput = document.getElementById('targetInput');
const satInput = document.getElementById('satInput');
const settingsBtn = document.getElementById('settingsBtn');
const settingsModal = document.getElementById('settingsModal');
const settingsCloseBtn = document.getElementById('settingsCloseBtn');
const importText = document.getElementById('importText');
const overwriteCheck = document.getElementById('overwriteCheck');
const importBtn = document.getElementById('importBtn');
const exportJSONBtn = document.getElementById('exportJSONBtn');
const exportCSVBtn = document.getElementById('exportCSVBtn');
const deleteAccountBtn = document.getElementById('deleteAccountBtn');

// Drawer elements
const scrim = document.getElementById('scrim');
const drawer = document.getElementById('drawer');
const drawerTitle = document.getElementById('drawerTitle');
const drawerSub = document.getElementById('drawerSub');
const statusOpts = document.getElementById('statusOpts');
const noteInput = document.getElementById('noteInput');
const clearBtn = document.getElementById('clearBtn');
const doneBtn = document.getElementById('doneBtn');

let noteDebounceTimer = null;

// Initialize calendar
export async function initCalendar() {
  const today = new Date();
  currentYear = today.getFullYear();
  currentMonth = today.getMonth();
  
  // Render legend
  legendEl.innerHTML = Object.entries(STATUSES)
    .map(([key, { label, color }]) => 
      `<span><i style="background:${color}"></i>${label}</span>`
    )
    .join('');
  
  // Load user config
  userConfig = await loadUserConfig();
  targetInput.value = userConfig.target;
  satInput.value = userConfig.sat;
  
  // Load user's days data
  await loadDaysData();
  
  // Initialize stats
  initStats(daysData, userConfig);
  
  // Render calendar
  renderCalendar();
  
  // Initialize admin panel if admin
  import('./admin.js').then(module => {
    module.initAdmin();
  }).catch(err => {
    console.log('Admin module not needed or failed to load:', err);
  });
  
  // Event listeners
  prevMonthBtn.addEventListener('click', () => changeMonth(-1));
  nextMonthBtn.addEventListener('click', () => changeMonth(1));
  todayBtn.addEventListener('click', goToToday);
  calendarEl.addEventListener('click', handleCellClick);
  scrim.addEventListener('click', closeDrawer);
  doneBtn.addEventListener('click', closeDrawer);
  clearBtn.addEventListener('click', clearDay);
  statusOpts.addEventListener('click', handleStatusClick);
  noteInput.addEventListener('input', handleNoteInput);
  
  // Settings event listeners
  targetInput.addEventListener('change', handleConfigChange);
  satInput.addEventListener('change', handleConfigChange);
  settingsBtn.addEventListener('click', () => settingsModal.classList.add('on'));
  settingsCloseBtn.addEventListener('click', () => settingsModal.classList.remove('on'));
  importBtn.addEventListener('click', handleImport);
  exportJSONBtn.addEventListener('click', handleExportJSON);
  exportCSVBtn.addEventListener('click', handleExportCSV);
  deleteAccountBtn.addEventListener('click', handleDeleteAccount);
  
  // Keyboard shortcuts
  document.addEventListener('keydown', handleKeyboard);
  
  console.log('Calendar initialized');
}

// Load user's days data
async function loadDaysData() {
  if (!currentUser) return;
  
  try {
    const daysRef = collection(db, 'users', currentUser.uid, 'days');
    const snapshot = await getDocs(daysRef);
    
    daysData = {};
    snapshot.forEach(doc => {
      daysData[doc.id] = doc.data();
    });
    
    console.log(`Loaded ${snapshot.size} days`);
  } catch (error) {
    console.error('Error loading days:', error);
    showToast('Failed to load attendance data');
  }
}

// Check if a date is an off day (weekend)
function isOffDay(date, satRule = userConfig.sat) {
  const dayOfWeek = date.getDay();
  
  // Sunday is always off
  if (dayOfWeek === 0) return true;
  
  // Saturday logic
  if (dayOfWeek === 6) {
    if (satRule === 'all') return true;
    if (satRule === 'none') return false;
    // 'second' - 2nd Saturday (dates 8-14)
    const dateNum = date.getDate();
    return dateNum >= 8 && dateNum <= 14;
  }
  
  return false;
}

// Render calendar grid
function renderCalendar(direction = 0) {
  monthTitle.textContent = `${MONTH_NAMES[currentMonth]} ${currentYear}`;
  
  // Slide animation
  if (direction !== 0) {
    calendarEl.style.setProperty('--dx', `${direction * 22}px`);
    calendarEl.classList.remove('swap');
    void calendarEl.offsetWidth; // Force reflow
    calendarEl.classList.add('swap');
  }
  
  const firstDay = new Date(currentYear, currentMonth, 1);
  const lastDay = new Date(currentYear, currentMonth + 1, 0);
  const daysInMonth = lastDay.getDate();
  const startDayOfWeek = firstDay.getDay();
  
  const today = new Date();
  const todayKey = getLocalDate(today);
  
  let html = '';
  
  // Empty cells before first day
  for (let i = 0; i < startDayOfWeek; i++) {
    html += '<div class="cell empty"></div>';
  }
  
  // Days of month
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(currentYear, currentMonth, day);
    const dateKey = formatDateKey(date);
    const dayData = daysData[dateKey];
    const status = dayData?.s;
    
    const isOff = isOffDay(date);
    const isToday = dateKey === todayKey;
    const isSelected = dateKey === selectedDateKey;
    const hasNote = dayData?.n;
    
    const classes = ['cell'];
    if (isOff) classes.push('wk');
    if (isToday) classes.push('today');
    if (isSelected) classes.push('sel');
    
    const statusAttr = status ? ` data-s="${status}" style="--c:${STATUSES[status].color};--i:${day + startDayOfWeek}"` : ` style="--i:${day + startDayOfWeek}"`;
    const statusLabel = status ? STATUSES[status].label : '';
    const noteIndicator = hasNote ? '<i class="nt"></i>' : '';
    
    html += `<button class="${classes.join(' ')}" data-key="${dateKey}"${statusAttr}>
      <span class="n">${day}</span>
      <span class="t">${statusLabel}</span>
      ${noteIndicator}
    </button>`;
  }
  
  calendarEl.innerHTML = html;
  
  // Update stats
  updateStats(daysData, userConfig);
}

// Change month
function changeMonth(delta) {
  currentMonth += delta;
  if (currentMonth < 0) {
    currentMonth = 11;
    currentYear--;
  } else if (currentMonth > 11) {
    currentMonth = 0;
    currentYear++;
  }
  renderCalendar(delta);
}

// Go to today
function goToToday() {
  const today = new Date();
  currentYear = today.getFullYear();
  currentMonth = today.getMonth();
  renderCalendar(1);
  
  // Open today's drawer
  const todayKey = getLocalDate(today);
  openDrawer(todayKey);
}

// Handle cell click
function handleCellClick(e) {
  const cell = e.target.closest('.cell');
  if (!cell || cell.classList.contains('empty')) return;
  
  const dateKey = cell.dataset.key;
  if (dateKey) openDrawer(dateKey);
}

// Open drawer for a date
function openDrawer(dateKey) {
  selectedDateKey = dateKey;
  const date = parseDate(dateKey);
  const dayData = daysData[dateKey] || {};
  
  // Update drawer title
  drawerTitle.textContent = date.toLocaleDateString('en-IN', { 
    weekday: 'long', 
    day: 'numeric', 
    month: 'long' 
  });
  
  const isOff = isOffDay(date);
  drawerSub.textContent = isOff 
    ? 'Weekend (off day by your settings)' 
    : 'Pick what happened this day';
  
  // Render status options
  statusOpts.innerHTML = Object.entries(STATUSES)
    .map(([key, { label, desc, color, key: kbd }], i) => {
      const isActive = dayData.s === key;
      return `<button class="opt ${isActive ? 'on' : ''}" data-status="${key}" style="--c:${color};--i:${i}">
        <b>${label}<kbd>${kbd}</kbd></b>
        <small>${desc}</small>
      </button>`;
    })
    .join('');
  
  // Set note
  noteInput.value = dayData.n || '';
  
  // Show drawer
  drawer.classList.add('on');
  scrim.classList.add('on');
  
  // Update selected cell
  document.querySelectorAll('.cell').forEach(c => 
    c.classList.toggle('sel', c.dataset.key === dateKey)
  );
}

// Close drawer
function closeDrawer() {
  drawer.classList.remove('on');
  scrim.classList.remove('on');
  selectedDateKey = null;
  
  document.querySelectorAll('.cell.sel').forEach(c => c.classList.remove('sel'));
}

// Handle status button click
function handleStatusClick(e) {
  const btn = e.target.closest('.opt');
  if (!btn || !selectedDateKey) return;
  
  const status = btn.dataset.status;
  setStatus(status);
}

// Set status for selected day
async function setStatus(status) {
  if (!selectedDateKey || !currentUser) return;
  
  const currentData = daysData[selectedDateKey] || {};
  
  // Toggle: if clicking the same status, clear it
  const newStatus = currentData.s === status ? null : status;
  
  try {
    if (!newStatus && !currentData.n) {
      // No status and no note - delete the doc
      await deleteDay(selectedDateKey);
      showToast('Cleared');
    } else {
      // Save with new status
      await saveDay(selectedDateKey, newStatus, currentData.n);
      showToast(newStatus ? STATUSES[newStatus].label + ' saved' : 'Status cleared');
    }
    
    // Re-render drawer and calendar
    openDrawer(selectedDateKey);
    renderCalendar();
  } catch (error) {
    console.error('Error setting status:', error);
    showToast('Failed to save');
  }
}

// Handle note input (debounced)
function handleNoteInput(e) {
  if (!selectedDateKey || !currentUser) return;
  
  clearTimeout(noteDebounceTimer);
  noteDebounceTimer = setTimeout(async () => {
    const note = e.target.value.trim();
    const currentData = daysData[selectedDateKey] || {};
    
    try {
      if (!currentData.s && !note) {
        // No status and no note - delete
        await deleteDay(selectedDateKey);
      } else {
        // Save with note
        await saveDay(selectedDateKey, currentData.s, note);
      }
      
      // Update note indicator in calendar
      renderCalendar();
    } catch (error) {
      console.error('Error saving note:', error);
      showToast('Failed to save note');
    }
  }, 600);
}

// Save day to Firestore
async function saveDay(dateKey, status, note) {
  if (!currentUser) return;
  
  const dayRef = doc(db, 'users', currentUser.uid, 'days', dateKey);
  const data = {
    uid: currentUser.uid,
    date: dateKey,
    updatedAt: serverTimestamp()
  };
  
  if (status) data.s = status;
  if (note) data.n = note.substring(0, 300); // Max 300 chars
  
  await setDoc(dayRef, data);
  
  // Update local cache
  daysData[dateKey] = { ...data };
}

// Delete day from Firestore
async function deleteDay(dateKey) {
  if (!currentUser) return;
  
  const dayRef = doc(db, 'users', currentUser.uid, 'days', dateKey);
  await deleteDoc(dayRef);
  
  // Update local cache
  delete daysData[dateKey];
}

// Clear selected day
async function clearDay() {
  if (!selectedDateKey) return;
  
  try {
    await deleteDay(selectedDateKey);
    showToast('Cleared');
    closeDrawer();
    renderCalendar();
  } catch (error) {
    console.error('Error clearing day:', error);
    showToast('Failed to clear');
  }
}

// Handle config change
async function handleConfigChange() {
  const newTarget = Math.min(100, Math.max(1, parseInt(targetInput.value) || 75));
  const newSat = satInput.value;
  
  targetInput.value = newTarget;
  
  userConfig = { target: newTarget, sat: newSat };
  
  try {
    await saveUserConfig(userConfig);
    renderCalendar();
    showToast('Settings saved');
  } catch (error) {
    console.error('Error saving config:', error);
    showToast('Failed to save settings');
  }
}

// Handle import
async function handleImport() {
  const text = importText.value.trim();
  if (!text) {
    showToast('Please paste backup text');
    return;
  }
  
  const overwrite = overwriteCheck.checked;
  
  if (!confirm(`Import attendance data? ${overwrite ? 'Existing dates will be overwritten.' : 'Conflicting dates will be skipped.'}`)) {
    return;
  }
  
  try {
    importBtn.disabled = true;
    importBtn.textContent = 'Importing...';
    
    const result = await importBackup(text, overwrite);
    
    // Reload data
    await loadDaysData();
    userConfig = result.config;
    targetInput.value = userConfig.target;
    satInput.value = userConfig.sat;
    
    renderCalendar();
    settingsModal.classList.remove('on');
    showToast(`Imported ${result.imported} days`);
    importText.value = '';
  } catch (error) {
    console.error('Import error:', error);
    showToast('Import failed: ' + error.message);
  } finally {
    importBtn.disabled = false;
    importBtn.textContent = 'Import';
  }
}

// Handle export JSON
async function handleExportJSON() {
  try {
    exportJSONBtn.disabled = true;
    exportJSONBtn.textContent = 'Exporting...';
    
    const json = await exportToJSON();
    
    // Download
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-backup-${getLocalDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    
    showToast('Exported to JSON');
  } catch (error) {
    console.error('Export error:', error);
    showToast('Export failed');
  } finally {
    exportJSONBtn.disabled = false;
    exportJSONBtn.textContent = 'Export JSON';
  }
}

// Handle export CSV
async function handleExportCSV() {
  try {
    exportCSVBtn.disabled = true;
    exportCSVBtn.textContent = 'Exporting...';
    
    const csv = await exportToCSV();
    
    // Download
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${getLocalDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    
    showToast('Exported to CSV');
  } catch (error) {
    console.error('Export error:', error);
    showToast('Export failed');
  } finally {
    exportCSVBtn.disabled = false;
    exportCSVBtn.textContent = 'Export CSV';
  }
}

// Handle delete account
async function handleDeleteAccount() {
  const confirm1 = confirm('⚠️ WARNING: This will permanently delete your account and ALL attendance data. This CANNOT be undone. Are you absolutely sure?');
  if (!confirm1) return;
  
  const confirm2 = confirm('This is your last chance. Type OK in the next dialog to confirm deletion.');
  if (!confirm2) return;
  
  const typed = prompt('Type OK (in capital letters) to confirm account deletion:');
  if (typed !== 'OK') {
    showToast('Deletion cancelled');
    return;
  }
  
  try {
    deleteAccountBtn.disabled = true;
    deleteAccountBtn.textContent = 'Deleting...';
    
    await deleteAccount();
    
    // User will be signed out automatically by auth state change
    showToast('Account deleted');
  } catch (error) {
    console.error('Delete account error:', error);
    showToast('Deletion failed: ' + error.message);
    deleteAccountBtn.disabled = false;
    deleteAccountBtn.textContent = 'Delete My Account and All Data';
  }
}

// Keyboard shortcuts
function handleKeyboard(e) {
  // Ignore if typing in input/textarea
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  
  if (e.key === 'Escape') {
    closeDrawer();
    return;
  }
  
  if (e.key === 'ArrowLeft') {
    changeMonth(-1);
    return;
  }
  
  if (e.key === 'ArrowRight') {
    changeMonth(1);
    return;
  }
  
  // Status shortcuts (1-6)
  if (selectedDateKey) {
    const statusEntry = Object.entries(STATUSES).find(([_, v]) => v.key === e.key);
    if (statusEntry) {
      setStatus(statusEntry[0]);
    }
  }
}
