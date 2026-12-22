# Security Testing Checklist

This checklist must be completed with **two different Google accounts** before proceeding to Stage 5. Test in this order to verify security rules are working correctly.

## Setup

1. ✅ Firebase project created
2. ✅ Google sign-in enabled
3. ✅ Firestore database created
4. ⬜ **Rules published**: Copy `firestore.rules` content and paste into Firebase Console → Firestore → Rules → Publish

---

## Test Accounts

- **User A**: Your primary Google account (will become admin later)
- **User B**: A second Google account (stays as regular user)

---

## Part 1: Basic User Isolation (User A and User B)

### 1.1 User A: First Sign-in
- ⬜ Sign in with User A
- ⬜ Accept privacy consent
- ⬜ App loads successfully
- ⬜ User A's name and photo appear in header
- ⬜ Check Firebase Console → Firestore → `users/{uid}` document exists
- ⬜ Document has: name, email, photoURL, createdAt, lastActive, consentAt, cfg, classId
- ⬜ **Copy User A's UID** from Authentication → Users (you'll need this later)

### 1.2 User A: Mark some attendance
- ⬜ Click on 3-4 different dates
- ⬜ Set different statuses (school, leave, half)
- ⬜ Add notes to 2 dates
- ⬜ Check Firebase Console → `users/{userA-uid}/days/{date}` documents exist
- ⬜ Each day doc has: uid, date, s, n (if note), updatedAt
- ⬜ Stats update correctly (ring chart, percentage, cards)
- ⬜ Sign out

### 1.3 User B: First Sign-in
- ⬜ Sign in with User B in same browser (or incognito/different browser)
- ⬜ Accept privacy consent
- ⬜ App loads successfully
- ⬜ User B's name and photo appear (not User A's!)
- ⬜ Calendar is **empty** (User A's days are NOT visible) ✅ **CRITICAL**
- ⬜ Check Firebase Console → new `users/{userB-uid}` document exists

### 1.4 User B: Mark different attendance
- ⬜ Click on 3-4 different dates (can overlap with User A's dates)
- ⬜ Set statuses
- ⬜ Add notes
- ⬜ User B's days appear in User B's calendar
- ⬜ User A's days are still NOT visible ✅ **CRITICAL**
- ⬜ Check Firebase Console → `users/{userB-uid}/days/` has User B's days only

### 1.5 Cross-User Isolation Test
- ⬜ User B cannot see User A's attendance ✅
- ⬜ User B cannot modify User A's attendance ✅
- ⬜ Sign out User B
- ⬜ Sign in as User A again
- ⬜ User A sees only their own days (User B's days NOT visible) ✅ **CRITICAL**

---

## Part 2: Settings & Data Portability (User A)

### 2.1 Settings Changes
- ⬜ Change target percentage (e.g., 80%)
- ⬜ Change Saturday rule (try "All" or "None")
- ⬜ Sign out and sign in again
- ⬜ Settings are preserved ✅

### 2.2 Export
- ⬜ Click Settings button (⚙️)
- ⬜ Click "Export JSON"
- ⬜ File downloads with correct date in filename
- ⬜ Open JSON: has `{"data":{...},"cfg":{...}}` structure
- ⬜ All marked days present in data
- ⬜ Click "Export CSV"
- ⬜ File downloads, open in Excel/Google Sheets
- ⬜ All days visible with Date, Status, Note columns

### 2.3 Import
- ⬜ Create a small test backup JSON:
```json
{
  "data": {
    "2024-12-01": {"s": "school", "n": "Test import"},
    "2024-12-02": {"s": "exam"}
  },
  "cfg": {"target": 85, "sat": "all"}
}
```
- ⬜ Paste into Import textarea
- ⬜ Click Import (without overwrite checked)
- ⬜ Confirm dialog appears
- ⬜ Import succeeds
- ⬜ Check calendar: Dec 1 and Dec 2, 2024 have the imported data
- ⬜ Settings updated to target=85, sat="all"
- ⬜ Check Firebase Console: new days created

### 2.4 Import with Overwrite
- ⬜ Import the same JSON again (without overwrite)
- ⬜ Should fail with "dates already exist" message ✅
- ⬜ Check "Overwrite existing days if conflicts"
- ⬜ Import again
- ⬜ Should succeed ✅

---

## Part 3: Data Validation (Test Rules)

### 3.1 Invalid Day Document (Browser DevTools)
Open Browser DevTools → Console and try to create invalid data:

```javascript
// Try to create day with invalid status
const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js');
const { db } = await import('./js/db.js');
const { auth } = await import('./js/auth.js');

try {
  const dayRef = doc(db, 'users', auth.currentUser.uid, 'days', '2024-12-25');
  await setDoc(dayRef, {
    uid: auth.currentUser.uid,
    date: '2024-12-25',
    s: 'invalid_status',  // Invalid!
    updatedAt: new Date()
  });
  console.error('❌ SECURITY FAIL: Invalid status was accepted');
} catch (error) {
  console.log('✅ SECURITY OK: Invalid status rejected:', error.code);
}
```

- ⬜ Should fail with permission denied ✅

### 3.2 Note Length Validation
```javascript
try {
  const dayRef = doc(db, 'users', auth.currentUser.uid, 'days', '2024-12-26');
  await setDoc(dayRef, {
    uid: auth.currentUser.uid,
    date: '2024-12-26',
    s: 'school',
    n: 'x'.repeat(301),  // Over 300 chars!
    updatedAt: new Date()
  });
  console.error('❌ SECURITY FAIL: Long note was accepted');
} catch (error) {
  console.log('✅ SECURITY OK: Long note rejected:', error.code);
}
```

- ⬜ Should fail with permission denied ✅

### 3.3 Invalid Date Format
```javascript
try {
  const dayRef = doc(db, 'users', auth.currentUser.uid, 'days', 'invalid-date');
  await setDoc(dayRef, {
    uid: auth.currentUser.uid,
    date: 'invalid-date',
    s: 'school',
    updatedAt: new Date()
  });
  console.error('❌ SECURITY FAIL: Invalid date format was accepted');
} catch (error) {
  console.log('✅ SECURITY OK: Invalid date format rejected:', error.code);
}
```

- ⬜ Should fail with permission denied ✅

### 3.4 Target Out of Range
```javascript
try {
  const { updateDoc } = await import('https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js');
  const userRef = doc(db, 'users', auth.currentUser.uid);
  await updateDoc(userRef, {
    cfg: { target: 101, sat: 'second' }  // Over 100!
  });
  console.error('❌ SECURITY FAIL: Invalid target accepted');
} catch (error) {
  console.log('✅ SECURITY OK: Invalid target rejected:', error.code);
}
```

- ⬜ Should fail with permission denied ✅

---

## Part 4: Admin Setup & Testing

### 4.1 Create Admin
- ⬜ Firebase Console → Firestore
- ⬜ Click "Start collection"
- ⬜ Collection ID: `admins`
- ⬜ Document ID: **paste User A's UID** (from step 1.1)
- ⬜ Add field: `role` (string) = `"admin"`
- ⬜ Save

### 4.2 Admin Dashboard Access (User A)
- ⬜ User A: Refresh the page or sign out/in
- ⬜ Admin features should appear (we'll test these fully in Stage 5)
- ⬜ Sign out

### 4.3 Non-Admin Cannot Access (User B)
- ⬜ Sign in as User B
- ⬜ User B should NOT see admin features ✅
- ⬜ Sign out

### 4.4 Admin Document Security (Browser Console - User B)
Sign in as User B, then in console:

```javascript
const { doc, getDoc } = await import('https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js');
const { db, auth } = await import('./js/db.js');

// Try to read someone else's admin document
try {
  const adminRef = doc(db, 'admins', 'USER_A_UID_HERE');  // Replace with User A's UID
  const snap = await getDoc(adminRef);
  console.error('❌ SECURITY FAIL: User B read User A admin doc');
} catch (error) {
  console.log('✅ SECURITY OK: User B cannot read other admin docs:', error.code);
}

// Try to list all admins
try {
  const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js');
  const adminsRef = collection(db, 'admins');
  const snap = await getDocs(adminsRef);
  console.error('❌ SECURITY FAIL: User B listed all admins');
} catch (error) {
  console.log('✅ SECURITY OK: User B cannot list admins:', error.code);
}
```

- ⬜ Both should fail with permission denied ✅

---

## Part 5: Classes & Holidays (Basic)

### 5.1 Classes (as User B - non-admin)
In Browser Console:

```javascript
const { collection, getDocs } = await import('https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js');
const { db } = await import('./js/db.js');

// Try to list classes (should fail)
try {
  const classesRef = collection(db, 'classes');
  const snap = await getDocs(classesRef);
  console.error('❌ SECURITY FAIL: User B listed classes');
} catch (error) {
  console.log('✅ SECURITY OK: User B cannot list classes:', error.code);
}
```

- ⬜ Should fail with permission denied ✅

### 5.2 Holidays (as User B)
```javascript
// Try to read holidays (should succeed)
try {
  const holidaysRef = collection(db, 'holidays');
  const snap = await getDocs(holidaysRef);
  console.log('✅ User can read holidays (even if empty)');
} catch (error) {
  console.error('❌ FAIL: User cannot read holidays:', error.code);
}

// Try to write holiday (should fail)
try {
  const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js');
  const holidayRef = doc(db, 'holidays', 'test-holiday');
  await setDoc(holidayRef, {
    date: '2024-12-25',
    name: 'Christmas',
    classId: null
  });
  console.error('❌ SECURITY FAIL: Non-admin wrote holiday');
} catch (error) {
  console.log('✅ SECURITY OK: Non-admin cannot write holidays:', error.code);
}
```

- ⬜ Read succeeds, write fails ✅

---

## Part 6: Delete Account (User B)

### 6.1 Delete Account Flow
- ⬜ User B: Click Settings → "Delete My Account and All Data"
- ⬜ Confirm in first dialog
- ⬜ Confirm in second dialog
- ⬜ Type "OK" in prompt
- ⬜ Account deletion starts
- ⬜ If "requires-recent-login" error: Google sign-in popup appears automatically
- ⬜ Sign in again in popup
- ⬜ Deletion completes
- ⬜ User is signed out
- ⬜ Check Firebase Console:
  - ⬜ `users/{userB-uid}` document is deleted
  - ⬜ `users/{userB-uid}/days/` subcollection is deleted
  - ⬜ User B removed from Authentication → Users
- ⬜ User A's data is unaffected ✅

---

## Summary Checklist

Before proceeding to Stage 5, confirm:

- ⬜ Users can only see their own attendance data
- ⬜ Users cannot access other users' data
- ⬜ Invalid data (status, date, note length, target) is rejected by rules
- ⬜ User A is configured as admin
- ⬜ Non-admin (User B) cannot access admin features
- ⬜ Admin documents cannot be listed or written
- ⬜ Users can read holidays but not write
- ⬜ Users cannot list classes
- ⬜ Import/export works correctly
- ⬜ Delete account removes all user data
- ⬜ All ✅ **CRITICAL** tests passed

---

## If Any Tests Fail

**STOP. DO NOT PROCEED TO STAGE 5.**

1. Document which test failed
2. Check Firebase Console → Firestore → Rules for syntax errors
3. Review the rules file for the specific permission
4. Re-publish rules after fixing
5. Re-run failed tests

---

## Notes

- Rules use `request.auth.uid` to enforce user isolation
- `isAdmin()` helper checks for `admins/{uid}` document existence
- Collection-group query on `days` is admin-only (for dashboard)
- All user data writes validate field types and constraints
- Default deny-all at the end catches anything not explicitly allowed

---

## Next Steps After Testing

Once all tests pass:

1. Keep User A signed in as admin
2. Delete User B from Authentication (if not already deleted by account deletion)
3. Report "All tests passed" to proceed to Stage 5 (Admin Dashboard)

**Stage 5 will require the admin account (User A) to be properly configured.**
