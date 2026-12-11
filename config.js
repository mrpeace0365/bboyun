/* =====================================================================
   OYUN SALONU — ORTAK AYARLAR
   Tüm oyunlar bu dosyayı kullanır. Firebase bilgileri ve yönetici
   e-postası sadece burada değiştirilir.
   ===================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyC9AAo8DrUpwO_TRozFSTFGl34KvPrSFOQ",
  authDomain: "bbpisti-a6d12.firebaseapp.com",
  databaseURL: "https://bbpisti-a6d12-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "bbpisti-a6d12",
  storageBucket: "bbpisti-a6d12.firebasestorage.app",
  messagingSenderId: "245280278960",
  appId: "1:245280278960:web:0fa7e27f3cbe1c347e2e75",
  measurementId: "G-P8YHVME558"
};
/* Yönetici paneline giriş yapabilecek hesap (database.rules.json içindeki ile aynı olmalı) */
const ADMIN_EMAIL = "mrpeace0365@gmail.com";
