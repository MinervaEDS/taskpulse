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
    apiKey: "PASTE_API_KEY",
    authDomain: "your-project.firebaseapp.com",
    projectId: "your-project",
    storageBucket: "your-project.appspot.com",
    messagingSenderId: "000000000000",
    appId: "1:000000000000:web:0000000000000000"
  },
  adminEmails: [
    "admin@example.com"
  ],
  enableGoogle: true,
  siteName: "Minerva Pipeline"
};
