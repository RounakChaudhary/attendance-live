// Admin dashboard module
import { collection, query, where, getDocs, doc, getDoc, setDoc, deleteDoc, serverTimestamp, collectionGroup } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { db } from './db.js';
import { currentUser, isAdmin } from './auth.js';
import { showToast } from './auth.js';
import { calculateStats, isOffDay } from './calc.js';
import { getLocalDateString } from './db.js';

let cachedUserStats = null;
let cachedHolidays = null;
let cachedClasses = null;

// Initialize admin panel
export function initAdmin() {
  console.log('initAdmin called, isAdmin:', isAdmin);
  
  if (!isAdmin) {
    console.log('Not admin, skipping admin panel init');
    return;
  }
  
  const adminPanel = document.getElementById('adminPanel');
  console.log('Admin panel element:', adminPanel);
  
  if (adminPanel) {
    adminPanel.classList.remove('hidden');
    console.log('✅ Admin panel shown');
  } else {
    console.error('❌ Admin panel element not found!');
  }
  
  // Set up event listeners
  document.getElementById('adminUsersTab')?.addEventListener('click', () => switchAdminTab('users'));
  document.getElementById('adminHolidaysTab')?.addEventListener('click', () => switchAdminTab('holidays'));
  document.getElementById('adminClassesTab')?.addEventListener('click', () => switchAdminTab('classes'));
  
  document.getElementById('refreshUsersBtn')?.addEventListener('click', loadAllUsers);
  document.getElementById('exportAllBtn')?.addEventListener('click', exportAllUsers);
  
  document.getElementById('addHolidayBtn')?.addEventListener('click', showAddHolidayModal);
  document.getElementById('saveHolidayBtn')?.addEventListener('click', saveHoliday);
  document.getElementById('cancelHolidayBtn')?.addEventListener('click', () => {
    document.getElementById('holidayModal').classList.add('hidden');
  });
  
  document.getElementById('addClassBtn')?.addEventListener('click', showAddClassModal);
  document.getElementById('saveClassBtn')?.addEventListener('click', saveClass);
  document.getElementById('cancelClassBtn')?.addEventListener('click', () => {
    document.getElementById('classModal').classList.add('hidden');
  });
  
  document.getElementById('closeUserModalBtn')?.addEventListener('click', () => {
    document.getElementById('userModal').classList.add('hidden');
  });
  
  // Load initial data
  switchAdminTab('users');
}

// Switch admin tabs
function switchAdminTab(tab) {
  ['users', 'holidays', 'classes'].forEach(t => {
    document.getElementById(`adminUsersTab`)?.classList.toggle('on', t === 'users');
    document.getElementById(`adminHolidaysTab`)?.classList.toggle('on', t === 'holidays');
    document.getElementById(`adminClassesTab`)?.classList.toggle('on', t === 'classes');
    document.getElementById(`admin${t.charAt(0).toUpperCase() + t.slice(1)}Section`)?.classList.toggle('hidden', t !== tab);
  });
  
  if (tab === 'users') loadAllUsers();
  if (tab === 'holidays') loadHolidays();
  if (tab === 'classes') loadClasses();
}

// Load all users with current month stats
async function loadAllUsers() {
  const tbody = document.getElementById('usersTableBody');
  const loading = document.getElementById('usersLoading');
  const refreshBtn = document.getElementById('refreshUsersBtn');
  
  if (!tbody || !loading) return;
  
  loading.classList.remove('hidden');
  refreshBtn.disabled = true;
  tbody.innerHTML = '';
  
  try {
    // Get current month range
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const startDate = getLocalDateString(new Date(year, month, 1));
    const endDate = getLocalDateString(new Date(year, month + 1, 0));
    
    // Load all users
    const usersSnap = await getDocs(collection(db, 'users'));
    
    // Load all days for current month using collection group query
    const daysQuery = query(
      collectionGroup(db, 'days'),
      where('date', '>=', startDate),
      where('date', '<=', endDate)
    );
    const daysSnap = await getDocs(daysQuery);
    
    // Group days by user
    const daysByUser = {};
    daysSnap.forEach(doc => {
      const data = doc.data();
      if (!daysByUser[data.uid]) {
        daysByUser[data.uid] = {};
      }
      daysByUser[data.uid][data.date] = data;
    });
    
    // Build user stats
    const userStats = [];
    usersSnap.forEach(userDoc => {
      const userData = userDoc.data();
      const userDays = daysByUser[userDoc.id] || {};
      
      const cfg = userData.cfg || { target: 75, sat: 'second' };
      const stats = calculateStats(userDays, year, month, cfg);
      
      userStats.push({
        uid: userDoc.id,
        name: userData.name || 'Unknown',
        email: userData.email || '',
        photoURL: userData.photoURL || '',
        classId: userData.classId || null,
        cfg,
        stats,
        lastActive: userData.lastActive
      });
    });
    
    // Cache for export
    cachedUserStats = userStats;
    
    // Sort by name
    userStats.sort((a, b) => a.name.localeCompare(b.name));
    
    // Render table
    if (userStats.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--mut)">No users found</td></tr>';
    } else {
      userStats.forEach(user => {
        const row = document.createElement('tr');
        row.style.cursor = 'pointer';
        row.addEventListener('click', () => viewUser(user.uid));
        
        const belowTarget = user.stats.pct < user.cfg.target;
        const pctClass = belowTarget ? 'below-target' : '';
        
        row.innerHTML = `
          <td>
            <div style="display:flex; align-items:center; gap:8px">
              <img src="${user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=7c5cff&color=fff`}" 
                   style="width:32px; height:32px; border-radius:50%; border:2px solid var(--line)">
              <div>
                <div style="font-weight:600">${escapeHtml(user.name)}</div>
                <div style="font-size:12px; color:var(--mut)">${escapeHtml(user.email)}</div>
              </div>
            </div>
          </td>
          <td>${user.classId ? escapeHtml(user.classId) : '<span style="color:var(--mut)">—</span>'}</td>
          <td class="${pctClass}">${user.stats.pct.toFixed(1)}%</td>
          <td>${user.stats.held}</td>
          <td>${user.cfg.target}%</td>
          <td style="color:var(--mut); font-size:13px">${user.lastActive ? formatDate(user.lastActive) : '—'}</td>
        `;
        
        tbody.appendChild(row);
      });
    }
    
  } catch (error) {
    console.error('Error loading users:', error);
    showToast('Failed to load users');
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--leave)">Error: ${error.message}</td></tr>`;
  } finally {
    loading.classList.add('hidden');
    refreshBtn.disabled = false;
  }
}

// View user details
async function viewUser(uid) {
  const modal = document.getElementById('userModal');
  const loading = document.getElementById('userModalLoading');
  const content = document.getElementById('userModalContent');
  
  modal.classList.remove('hidden');
  loading.classList.remove('hidden');
  content.classList.add('hidden');
  
  try {
    // Load user data
    const userDoc = await getDoc(doc(db, 'users', uid));
    if (!userDoc.exists()) {
      throw new Error('User not found');
    }
    
    const userData = userDoc.data();
    const cfg = userData.cfg || { target: 75, sat: 'second' };
    
    // Load all days for this user
    const daysQuery = query(collection(db, 'users', uid, 'days'));
    const daysSnap = await getDocs(daysQuery);
    
    const days = {};
    daysSnap.forEach(doc => {
      days[doc.id] = doc.data();
    });
    
    // Calculate all-time stats
    const stats = calculateStats(days, null, null, cfg);
    
    // Render user info
    document.getElementById('userModalName').textContent = userData.name || 'Unknown';
    document.getElementById('userModalEmail').textContent = userData.email || '';
    document.getElementById('userModalPhoto').src = userData.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(userData.name || 'User')}&background=7c5cff&color=fff`;
    
    // Render stats
    const belowTarget = stats.pct < cfg.target;
    document.getElementById('userModalStats').innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Attendance</div>
        <div class="stat-value ${belowTarget ? 'below-target' : ''}">${stats.pct.toFixed(1)}%</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Working Days</div>
        <div class="stat-value">${stats.held}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Target</div>
        <div class="stat-value">${cfg.target}%</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Streak</div>
        <div class="stat-value">${stats.streak}</div>
      </div>
    `;
    
    // Render recent days (last 30)
    const sortedDates = Object.keys(days).sort().reverse().slice(0, 30);
    const daysHtml = sortedDates.map(date => {
      const day = days[date];
      const statusClass = day.s || 'unmarked';
      const statusLabel = day.s ? day.s.charAt(0).toUpperCase() + day.s.slice(1) : 'Unmarked';
      return `
        <div class="user-day">
          <div class="user-day-date">${formatDate(new Date(date))}</div>
          <div class="user-day-status status-${statusClass}">${statusLabel}</div>
          ${day.n ? `<div class="user-day-note">${escapeHtml(day.n)}</div>` : ''}
        </div>
      `;
    }).join('');
    
    document.getElementById('userModalDays').innerHTML = daysHtml || '<div style="color:var(--mut); text-align:center; padding:20px">No attendance records</div>';
    
  } catch (error) {
    console.error('Error loading user:', error);
    showToast('Failed to load user details');
    content.innerHTML = `<div style="color:var(--leave); text-align:center; padding:40px">Error: ${error.message}</div>`;
  } finally {
    loading.classList.add('hidden');
    content.classList.remove('hidden');
  }
}

// Export all users to CSV
function exportAllUsers() {
  if (!cachedUserStats) {
    showToast('Load users first');
    return;
  }
  
  const now = new Date();
  const monthName = now.toLocaleString('default', { month: 'long', year: 'numeric' });
  
  let csv = 'Name,Email,Class,Attendance %,Working Days,Target %,Below Target\n';
  
  cachedUserStats.forEach(user => {
    const belowTarget = user.stats.pct < user.cfg.target ? 'Yes' : 'No';
    csv += `"${user.name}","${user.email}","${user.classId || ''}",${user.stats.pct.toFixed(1)},${user.stats.held},${user.cfg.target},${belowTarget}\n`;
  });
  
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `attendance-all-users-${monthName.replace(' ', '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  
  showToast('Exported all users');
}

// Load holidays
async function loadHolidays() {
  const container = document.getElementById('holidaysList');
  const loading = document.getElementById('holidaysLoading');
  
  if (!container || !loading) return;
  
  loading.classList.remove('hidden');
  container.innerHTML = '';
  
  try {
    const holidaysSnap = await getDocs(collection(db, 'holidays'));
    const holidays = [];
    
    holidaysSnap.forEach(doc => {
      holidays.push({ id: doc.id, ...doc.data() });
    });
    
    cachedHolidays = holidays;
    
    holidays.sort((a, b) => a.date.localeCompare(b.date));
    
    if (holidays.length === 0) {
      container.innerHTML = '<div style="color:var(--mut); text-align:center; padding:20px">No holidays</div>';
    } else {
      holidays.forEach(holiday => {
        const item = document.createElement('div');
        item.className = 'holiday-item';
        item.innerHTML = `
          <div>
            <div style="font-weight:600">${escapeHtml(holiday.name)}</div>
            <div style="font-size:13px; color:var(--mut)">${formatDate(new Date(holiday.date))} ${holiday.classId ? `• Class: ${escapeHtml(holiday.classId)}` : '• All users'}</div>
          </div>
          <button class="ib" onclick="window.deleteHoliday('${holiday.id}')">Delete</button>
        `;
        container.appendChild(item);
      });
    }
    
  } catch (error) {
    console.error('Error loading holidays:', error);
    showToast('Failed to load holidays');
    container.innerHTML = `<div style="color:var(--leave); text-align:center; padding:20px">Error: ${error.message}</div>`;
  } finally {
    loading.classList.add('hidden');
  }
}

// Show add holiday modal
function showAddHolidayModal() {
  const modal = document.getElementById('holidayModal');
  document.getElementById('holidayDate').value = getLocalDateString(new Date());
  document.getElementById('holidayName').value = '';
  document.getElementById('holidayClass').value = '';
  modal.classList.remove('hidden');
}

// Save holiday
async function saveHoliday() {
  const date = document.getElementById('holidayDate').value;
  const name = document.getElementById('holidayName').value.trim();
  const classId = document.getElementById('holidayClass').value.trim() || null;
  
  if (!date || !name) {
    showToast('Date and name required');
    return;
  }
  
  try {
    await setDoc(doc(collection(db, 'holidays')), {
      date,
      name,
      classId,
      createdAt: serverTimestamp()
    });
    
    document.getElementById('holidayModal').classList.add('hidden');
    showToast('Holiday added');
    loadHolidays();
  } catch (error) {
    console.error('Error saving holiday:', error);
    showToast('Failed to save holiday');
  }
}

// Delete holiday
window.deleteHoliday = async function(id) {
  if (!confirm('Delete this holiday?')) return;
  
  try {
    await deleteDoc(doc(db, 'holidays', id));
    showToast('Holiday deleted');
    loadHolidays();
  } catch (error) {
    console.error('Error deleting holiday:', error);
    showToast('Failed to delete holiday');
  }
};

// Load classes
async function loadClasses() {
  const container = document.getElementById('classesList');
  const loading = document.getElementById('classesLoading');
  
  if (!container || !loading) return;
  
  loading.classList.remove('hidden');
  container.innerHTML = '';
  
  try {
    const classesSnap = await getDocs(collection(db, 'classes'));
    const classes = [];
    
    classesSnap.forEach(doc => {
      classes.push({ code: doc.id, ...doc.data() });
    });
    
    cachedClasses = classes;
    
    classes.sort((a, b) => a.name.localeCompare(b.name));
    
    if (classes.length === 0) {
      container.innerHTML = '<div style="color:var(--mut); text-align:center; padding:20px">No classes</div>';
    } else {
      classes.forEach(cls => {
        const item = document.createElement('div');
        item.className = 'class-item';
        item.innerHTML = `
          <div>
            <div style="font-weight:600">${escapeHtml(cls.name)}</div>
            <div style="font-size:13px; color:var(--mut)">Join code: <code style="background:var(--bg); padding:2px 6px; border-radius:4px">${escapeHtml(cls.code)}</code></div>
          </div>
          <button class="ib" onclick="window.deleteClass('${cls.code}')">Delete</button>
        `;
        container.appendChild(item);
      });
    }
    
  } catch (error) {
    console.error('Error loading classes:', error);
    showToast('Failed to load classes');
    container.innerHTML = `<div style="color:var(--leave); text-align:center; padding:20px">Error: ${error.message}</div>`;
  } finally {
    loading.classList.add('hidden');
  }
}

// Show add class modal
function showAddClassModal() {
  const modal = document.getElementById('classModal');
  const code = generateClassCode();
  document.getElementById('className').value = '';
  document.getElementById('classCode').value = code;
  modal.classList.remove('hidden');
}

// Generate class code
function generateClassCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// Save class
async function saveClass() {
  const name = document.getElementById('className').value.trim();
  const code = document.getElementById('classCode').value.trim().toUpperCase();
  
  if (!name || !code) {
    showToast('Name and code required');
    return;
  }
  
  if (code.length < 4 || code.length > 8) {
    showToast('Code must be 4-8 characters');
    return;
  }
  
  try {
    await setDoc(doc(db, 'classes', code), {
      name,
      createdAt: serverTimestamp()
    });
    
    document.getElementById('classModal').classList.add('hidden');
    showToast('Class created');
    loadClasses();
  } catch (error) {
    console.error('Error saving class:', error);
    showToast('Failed to save class');
  }
}

// Delete class
window.deleteClass = async function(code) {
  if (!confirm(`Delete class ${code}?\n\nUsers in this class will not be removed, but won't see class-specific holidays.`)) return;
  
  try {
    await deleteDoc(doc(db, 'classes', code));
    showToast('Class deleted');
    loadClasses();
  } catch (error) {
    console.error('Error deleting class:', error);
    showToast('Failed to delete class');
  }
};

// Helper: escape HTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Helper: format date
function formatDate(input) {
  if (!input) return '—';
  let date;
  if (typeof input === 'string') {
    date = new Date(input);
  } else if (input.toDate) {
    date = input.toDate();
  } else {
    date = input;
  }
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
