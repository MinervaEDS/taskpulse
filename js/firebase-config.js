/* ------------------------------------------------------------------
   Minerva Pipeline: site settings. Edit this file before you publish.
   ------------------------------------------------------------------
   1. firebase: paste the config object from Firebase console →
      Project settings → General → Your apps → Web app → "SDK setup and configuration".
      (These values are not secrets; access is enforced by firestore.rules.)
   2. adminEmails: the people who get the admin view (everyone's boards,
      approvals, link requests). Use lowercase. Put the SAME list in
      firestore.rules → adminEmails().
   3. enableGoogle: true shows a "Continue with Google" button. Turn the
      Google provider on in Firebase → Authentication → Sign-in method first.
------------------------------------------------------------------- */
window.MINERVA_CONFIG = {
  firebase: {
    apiKey: "AIzaSyAlpukM7ZQO7M5j5XTJnmVpK3BNkU23esQ",
    authDomain: "taskpulse-9fe1c.firebaseapp.com",
    projectId: "taskpulse-9fe1c",
    storageBucket: "taskpulse-9fe1c.firebasestorage.app",
    messagingSenderId: "562288594788",
    appId: "1:562288594788:web:b91b1094d7c8a15ff03471"
  },
  adminEmails: [
    "admin@minervaeds.com", "madhu@minervaeds.com"
  ],
  enableGoogle: true,
  siteName: "TaskPulse"
};
