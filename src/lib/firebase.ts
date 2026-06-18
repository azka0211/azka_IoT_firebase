import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyAZ9ufpNW4szA2md5m4HHVkxTTpyEULJTo",
  authDomain: "iot-azka-smarthome.firebaseapp.com",
  databaseURL: "https://iot-azka-smarthome-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "iot-azka-smarthome",
  storageBucket: "iot-azka-smarthome.firebasestorage.app",
  messagingSenderId: "952015441367",
  appId: "1:952015441367:web:cb21bc7a0d580adf524f92",
  measurementId: "G-51M92296PE"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getDatabase(app);
