import { getAuth } from 'firebase/auth';
import { firebaseApp } from './firebase';

export const getFirebaseAuth = () => getAuth(firebaseApp);
