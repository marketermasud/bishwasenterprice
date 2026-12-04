// ============================================================
//  Firebase কনফিগারেশন — README.md-এর "ধাপ ২" অনুযায়ী এখানে
//  আপনার নিজের Firebase প্রজেক্টের মান বসান।
//  (এগুলো গোপন চাবি নয়; ওয়েব অ্যাপে এগুলো থাকা স্বাভাবিক।
//   নিরাপত্তা আসে firestore.rules থেকে।)
// ============================================================
export const firebaseConfig = {
  apiKey: "AIzaSyBvtxDoiVMbrTiAl4GyO2Vrs-eYCbAL_Ao",
  authDomain: "bishwashenterprice.firebaseapp.com",
  databaseURL: "https://bishwashenterprice-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "bishwashenterprice",
  storageBucket: "bishwashenterprice.firebasestorage.app",
  messagingSenderId: "657676070919",
  appId: "1:657676070919:web:060d521575b0e74c8bbaa2"
};

// লোকাল টেস্টের জন্য Firebase Emulator ব্যবহার করতে true করুন
export const USE_EMULATOR = false;
