// ============================================================
//  Firebase কনফিগারেশন — README.md-এর "ধাপ ২" অনুযায়ী এখানে
//  আপনার নিজের Firebase প্রজেক্টের মান বসান।
//  (এগুলো গোপন চাবি নয়; ওয়েব অ্যাপে এগুলো থাকা স্বাভাবিক।
//   নিরাপত্তা আসে firestore.rules থেকে।)
// ============================================================
export const firebaseConfig = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "your-project-id.firebaseapp.com",
  projectId: "your-project-id",
  storageBucket: "your-project-id.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000"
};

// লোকাল টেস্টের জন্য Firebase Emulator ব্যবহার করতে true করুন
export const USE_EMULATOR = false;
