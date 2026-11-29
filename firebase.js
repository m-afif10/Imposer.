
import {
    initializeApp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
    getAuth,
    signInAnonymously
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    getDatabase,
    ref,
    set,
    get,
    update,
    remove,
    onValue,
    onDisconnect,
    runTransaction
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const firebaseConfig = {
    apiKey: "AIzaSyB6ROTCboOZxDBz7ayis-YMUYl-2ActXL4",
    authDomain: "imposer-de284.firebaseapp.com",
    databaseURL: "https://imposer-de284-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "imposer-de284",
    storageBucket: "imposer-de284.firebasestorage.app",
    messagingSenderId: "717370462029",
    appId: "1:717370462029:web:265c01334ec8f796cdb104",
    measurementId: "G-LBNDRBV99L"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const database = getDatabase(app);

async function connect() {
    if (auth.authStateReady) {
        await auth.authStateReady();
    }

    if (!auth.currentUser) {
        await signInAnonymously(auth);
    }

    return auth.currentUser.uid;
}

export {
    database,
    connect,
    ref,
    set,
    get,
    update,
    remove,
    onValue,
    onDisconnect,
    runTransaction
};
