// Attendance calculation module (pure logic, no DOM/Firebase dependencies)

// Calculate if a date is an off day
export function isOffDay(date, satRule = 'second') {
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

// Calculate attendance stats for a date range
export function calculateStats(daysData, startDate, endDate, satRule = 'second') {
  const counts = {
    school: 0,
    leave: 0,
    holiday: 0,
    half: 0,
    sick: 0,
    exam: 0
  };
  
  let unmarkedWorkingDays = 0;
  
  // Iterate through date range
  const current = new Date(startDate);
  const end = new Date(endDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  while (current <= end) {
    const dateKey = formatDateKey(current);
    const dayData = daysData[dateKey];
    const status = dayData?.s;
    
    if (status && counts.hasOwnProperty(status)) {
      counts[status]++;
    } else if (!status && !isOffDay(current, satRule) && current < today) {
      // Past working day with no entry
      unmarkedWorkingDays++;
    }
    
    current.setDate(current.getDate() + 1);
  }
  
  // Calculate attendance metrics
  const attended = counts.school + counts.exam + 0.5 * counts.half;
  const absent = counts.leave + counts.sick + 0.5 * counts.half;
  const held = attended + absent; // Working days (marked)
  const percentage = held > 0 ? (attended / held) * 100 : 0;
  
  return {
    counts,
    attended,
    absent,
    held,
    percentage,
    unmarkedWorkingDays
  };
}

// Calculate what happens if you meet/miss target
export function calculateTarget(attended, held, target) {
  const t = target / 100;
  const pct = held > 0 ? (attended / held) * 100 : 0;
  
  if (pct >= target) {
    // Can miss X more days
    const canMiss = Math.max(0, Math.floor(attended / t - held + 1e-9));
    return { canMiss, needInARow: null };
  } else {
    // Need X days in a row
    const needInARow = Math.ceil((t * held - attended) / (1 - t) - 1e-9);
    return { canMiss: null, needInARow };
  }
}

// Calculate current streak
export function calculateStreak(daysData, today = new Date()) {
  let streak = 0;
  const current = new Date(today);
  current.setHours(0, 0, 0, 0);
  
  // Go backwards from today
  for (let i = 0; i < 3650; i++) { // Max 10 years
    const dateKey = formatDateKey(current);
    const dayData = daysData[dateKey];
    const status = dayData?.s;
    
    if (status === 'school' || status === 'exam' || status === 'half') {
      streak++;
    } else if (isOffDay(current) || status === 'holiday') {
      // Off days and holidays don't break streak
    } else if (i === 0 && !status) {
      // Today is unmarked, doesn't break streak
    } else {
      // Streak broken
      break;
    }
    
    current.setDate(current.getDate() - 1);
  }
  
  return streak;
}

// What-if calculator
export function calculateWhatIf(attended, held, skipDays, attendDays) {
  const newHeld = held + skipDays + attendDays;
  const newAttended = attended + attendDays;
  const newPercentage = newHeld > 0 ? (newAttended / newHeld) * 100 : 0;
  
  return {
    held: newHeld,
    attended: newAttended,
    percentage: newPercentage
  };
}

// Helper: format date to YYYY-MM-DD
function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
