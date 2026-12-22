// Calendar module - basic skeleton for Stage 1
// Will be expanded in Stage 2

export function initCalendar() {
  console.log('Calendar initialized - Stage 1 skeleton');
  
  // Basic initialization
  const legend = document.getElementById('legend');
  const statuses = {
    school: { label: 'School', color: 'var(--school)' },
    leave: { label: 'Leave', color: 'var(--leave)' },
    holiday: { label: 'Holiday', color: 'var(--holiday)' },
    half: { label: 'Half day', color: 'var(--half)' },
    sick: { label: 'Sick leave', color: 'var(--sick)' },
    exam: { label: 'Exam day', color: 'var(--exam)' }
  };
  
  // Render legend
  legend.innerHTML = Object.entries(statuses)
    .map(([key, { label, color }]) => 
      `<span><i style="background:${color}"></i>${label}</span>`
    )
    .join('');
  
  // Placeholder stats
  document.getElementById('ringPct').textContent = '0%';
  document.getElementById('statsMsg').textContent = 'Calendar will be functional in Stage 2';
  document.getElementById('streak').textContent = 'Streak tracking coming in Stage 3';
}
