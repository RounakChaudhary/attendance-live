// Settings module - import/export, delete account, user config
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, writeBatch } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { deleteUser, reauthenticateWithPopup, GoogleAuthProvider } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js';
import { db, auth, formatDateKey } from './db.js';
import { currentUser, showToast } from './auth.js';

export async function loadUserConfig() {
  if (!currentUser) return { target: 75, sat: 'second' };
  
  try {
    const userRef = doc(db, 'users', currentUser.uid);
    const userSnap = await getDoc(userRef);
    
    if (userSnap.exists() && userSnap.data().cfg) {
      return userSnap.data().cfg;
    }
    return { target: 75, sat: 'second' };
  } catch (error) {
    console.error('Error loading config:', error);
    return { target: 75, sat: 'second' };
  }
}

export async function saveUserConfig(config) {
  if (!currentUser) return;
  
  try {
    const userRef = doc(db, 'users', currentUser.uid);
    await updateDoc(userRef, { cfg: config });
  } catch (error) {
    console.error('Error saving config:', error);
    throw error;
  }
}

// Import data from local app backup
export async function importBackup(backupText, overwrite = false) {
  if (!currentUser) throw new Error('Not signed in');
  
  try {
    const backup = JSON.parse(backupText);
    
    if (!backup.data || typeof backup.data !== 'object') {
      throw new Error('Invalid backup format: missing or invalid data field');
    }
    
    // Validate and normalize config
    let cfg = { target: 75, sat: 'second' };
    if (backup.cfg) {
      if (typeof backup.cfg.target === 'number' && backup.cfg.target >= 1 && backup.cfg.target <= 100) {
        cfg.target = Math.round(backup.cfg.target);
      }
      
      // Map legacy boolean sat to string
      if (backup.cfg.sat === true) {
        cfg.sat = 'second';
      } else if (backup.cfg.sat === false) {
        cfg.sat = 'none';
      } else if (['second', 'all', 'none'].includes(backup.cfg.sat)) {
        cfg.sat = backup.cfg.sat;
      }
    }
    
    // Validate date keys and data
    const entries = Object.entries(backup.data);
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const validStatuses = ['school', 'leave', 'holiday', 'half', 'sick', 'exam'];
    
    for (const [key, value] of entries) {
      if (!dateRegex.test(key)) {
        throw new Error(`Invalid date key: ${key}`);
      }
      if (!value.s && !value.n) {
        throw new Error(`Entry ${key} has no status or note`);
      }
      if (value.s && !validStatuses.includes(value.s)) {
        throw new Error(`Invalid status '${value.s}' for ${key}`);
      }
      if (value.n && typeof value.n !== 'string') {
        throw new Error(`Invalid note type for ${key}`);
      }
    }
    
    // Check for conflicts if not overwriting
    if (!overwrite) {
      const existingKeys = new Set();
      const daysRef = collection(db, 'users', currentUser.uid, 'days');
      const snapshot = await getDocs(daysRef);
      snapshot.forEach(doc => existingKeys.add(doc.id));
      
      const conflicts = entries.filter(([key]) => existingKeys.has(key));
      if (conflicts.length > 0) {
        throw new Error(`${conflicts.length} dates already exist. Enable overwrite to replace them.`);
      }
    }
    
    // Import in batches (max 500 writes per batch)
    const batchSize = 500;
    let imported = 0;
    
    for (let i = 0; i < entries.length; i += batchSize) {
      const batch = writeBatch(db);
      const batchEntries = entries.slice(i, i + batchSize);
      
      for (const [key, value] of batchEntries) {
        const dayRef = doc(db, 'users', currentUser.uid, 'days', key);
        const data = {
          uid: currentUser.uid,
          date: key,
          updatedAt: new Date()
        };
        
        if (value.s) data.s = value.s;
        if (value.n) data.n = value.n.substring(0, 300);
        
        batch.set(dayRef, data);
      }
      
      await batch.commit();
      imported += batchEntries.length;
    }
    
    // Save config
    await saveUserConfig(cfg);
    
    return {
      imported,
      total: entries.length,
      config: cfg
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('Invalid JSON format');
    }
    throw error;
  }
}

// Export data to JSON (local app format)
export async function exportToJSON() {
  if (!currentUser) throw new Error('Not signed in');
  
  try {
    const daysRef = collection(db, 'users', currentUser.uid, 'days');
    const snapshot = await getDocs(daysRef);
    
    const data = {};
    snapshot.forEach(doc => {
      const d = doc.data();
      const entry = {};
      if (d.s) entry.s = d.s;
      if (d.n) entry.n = d.n;
      data[doc.id] = entry;
    });
    
    const cfg = await loadUserConfig();
    
    return JSON.stringify({ data, cfg }, null, 2);
  } catch (error) {
    console.error('Export error:', error);
    throw error;
  }
}

// Export data to CSV
export async function exportToCSV() {
  if (!currentUser) throw new Error('Not signed in');
  
  try {
    const daysRef = collection(db, 'users', currentUser.uid, 'days');
    const snapshot = await getDocs(daysRef);
    
    const rows = [['Date', 'Status', 'Note']];
    
    const entries = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      entries.push({
        date: doc.id,
        status: d.s || '',
        note: d.n || ''
      });
    });
    
    // Sort by date
    entries.sort((a, b) => a.date.localeCompare(b.date));
    
    for (const entry of entries) {
      rows.push([
        entry.date,
        entry.status,
        (entry.note || '').replace(/"/g, '""') // Escape quotes
      ]);
    }
    
    return rows.map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
  } catch (error) {
    console.error('CSV export error:', error);
    throw error;
  }
}

// Delete account and all data
export async function deleteAccount() {
  if (!currentUser) throw new Error('Not signed in');
  
  try {
    const uid = currentUser.uid;
    
    // Delete all days (in batches)
    const daysRef = collection(db, 'users', uid, 'days');
    let snapshot = await getDocs(daysRef);
    
    while (snapshot.size > 0) {
      const batch = writeBatch(db);
      snapshot.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
      snapshot = await getDocs(daysRef);
    }
    
    // Delete user document
    const userRef = doc(db, 'users', uid);
    await deleteDoc(userRef);
    
    // Delete auth user
    try {
      await deleteUser(auth.currentUser);
    } catch (error) {
      if (error.code === 'auth/requires-recent-login') {
        // Need to reauthenticate
        const provider = new GoogleAuthProvider();
        await reauthenticateWithPopup(auth.currentUser, provider);
        await deleteUser(auth.currentUser);
      } else {
        throw error;
      }
    }
    
    return true;
  } catch (error) {
    console.error('Delete account error:', error);
    throw error;
  }
}
