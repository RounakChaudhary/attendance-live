// Consent gate module
import { doc, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { db } from './db.js';
import { showToast } from './auth.js';

const consentGate = document.getElementById('consentGate');
const consentCheckbox = document.getElementById('consentCheckbox');
const consentAcceptBtn = document.getElementById('consentAcceptBtn');
const signInScreen = document.getElementById('signInScreen');
const app = document.getElementById('app');

let currentUserId = null;

// Show consent gate
export function showConsent(user) {
  currentUserId = user.uid;
  consentGate.classList.add('on');
  signInScreen.classList.add('hidden');
}

// Check if user has consented
export function hasConsent(userData) {
  return !!userData.consentAt;
}

// Handle consent checkbox
consentCheckbox.addEventListener('change', (e) => {
  consentAcceptBtn.disabled = !e.target.checked;
});

// Accept consent
consentAcceptBtn.addEventListener('click', async () => {
  if (!consentCheckbox.checked || !currentUserId) return;
  
  try {
    consentAcceptBtn.disabled = true;
    consentAcceptBtn.textContent = 'Saving...';
    
    // Update user doc with consent timestamp
    const userRef = doc(db, 'users', currentUserId);
    await updateDoc(userRef, {
      consentAt: serverTimestamp()
    });
    
    // Hide consent gate and show app
    consentGate.classList.remove('on');
    app.classList.remove('hidden');
    
    showToast('Welcome! 🎉');
    
    // Initialize calendar
    import('./calendar.js').then(module => {
      module.initCalendar();
    });
  } catch (error) {
    console.error('Consent save error:', error);
    showToast('Failed to save consent. Please try again.');
    consentAcceptBtn.disabled = false;
    consentAcceptBtn.textContent = 'Continue';
  }
});
