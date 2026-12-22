// Authentication module
import { signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js';
import { doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js';
import { auth, db } from './db.js';
import { showConsent, hasConsent } from './consent.js';

const signInScreen = document.getElementById('signInScreen');
const app = document.getElementById('app');
const loading = document.getElementById('loading');
const signInBtn = document.getElementById('signInBtn');
const signOutBtn = document.getElementById('signOutBtn');
const userName = document.getElementById('userName');
const userPhoto = document.getElementById('userPhoto');
const adminBadge = document.getElementById('adminBadge');

export let currentUser = null;
export let isAdmin = false;

// Show toast notification
export function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('on');
  setTimeout(() => toast.classList.remove('on'), 2000);
}

// Sign in with Google
async function signIn() {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    if (error.code === 'auth/popup-blocked' || error.code === 'auth/cancelled-popup-request') {
      console.log('Popup blocked, trying redirect...');
      try {
        await signInWithRedirect(auth, provider);
      } catch (redirectError) {
        console.error('Redirect sign-in failed:', redirectError);
        showToast('Sign-in failed. Please allow popups or try again.');
      }
    } else {
      console.error('Sign-in error:', error);
      showToast('Sign-in failed. Please try again.');
    }
  }
}

// Sign out
async function handleSignOut() {
  try {
    await signOut(auth);
    showToast('Signed out');
  } catch (error) {
    console.error('Sign-out error:', error);
    showToast('Sign-out failed');
  }
}

// Create or update user document
async function ensureUserDoc(user) {
  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);
  
  const userData = {
    name: user.displayName || 'User',
    email: user.email,
    photoURL: user.photoURL || '',
    lastActive: serverTimestamp()
  };

  if (!userSnap.exists()) {
    // New user
    userData.createdAt = serverTimestamp();
    userData.classId = null;
    userData.cfg = {
      target: 75,
      sat: 'second'
    };
    await setDoc(userRef, userData);
    return { isNew: true, data: userData };
  } else {
    // Existing user - update lastActive
    await setDoc(userRef, userData, { merge: true });
    return { isNew: false, data: { ...userSnap.data(), ...userData } };
  }
}

// Update UI with user info
function updateUserUI(user) {
  userName.textContent = user.displayName || user.email;
  userPhoto.src = user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName || user.email)}&background=7c5cff&color=fff`;
  userPhoto.alt = user.displayName || 'User';
}

// Initialize app after auth
async function initializeApp(user) {
  try {
    currentUser = user;
    updateUserUI(user);
    
    const { isNew, data } = await ensureUserDoc(user);
    
    // Check if user is admin
    console.log('Checking admin status for UID:', user.uid);
    const adminRef = doc(db, 'admins', user.uid);
    const adminSnap = await getDoc(adminRef);
    isAdmin = adminSnap.exists();
    
    console.log('Admin document exists:', isAdmin);
    if (adminSnap.exists()) {
      console.log('Admin document data:', adminSnap.data());
    }
    
    // Show admin badge if admin
    if (isAdmin) {
      adminBadge.classList.remove('hidden');
      console.log('✅ Admin access detected - badge shown');
    } else {
      console.log('❌ Not an admin - no badge');
    }
    
    // Check consent
    if (isNew || !data.consentAt) {
      showConsent(user);
    } else {
      // Show main app
      signInScreen.classList.add('hidden');
      app.classList.remove('hidden');
      loading.classList.add('hidden');
      
      // Import and initialize calendar after app is shown
      import('./calendar.js').then(module => {
        module.initCalendar();
      });
    }
  } catch (error) {
    console.error('App initialization error:', error);
    showToast('Failed to load app. Please refresh.');
    loading.classList.add('hidden');
  }
}

// Auth state observer
onAuthStateChanged(auth, async (user) => {
  if (user) {
    // Check for redirect result first
    try {
      const result = await getRedirectResult(auth);
      if (result) {
        console.log('Redirect sign-in successful');
      }
    } catch (error) {
      console.error('Redirect result error:', error);
    }
    
    await initializeApp(user);
  } else {
    // Not signed in
    currentUser = null;
    signInScreen.classList.remove('hidden');
    app.classList.add('hidden');
    loading.classList.add('hidden');
  }
});

// Event listeners
signInBtn.addEventListener('click', signIn);
signOutBtn.addEventListener('click', handleSignOut);

// Export for other modules
export { auth, isAdmin };
