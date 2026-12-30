import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { generateAi } from './geminiProxy';
export { verifyPurchase, playBillingNotifications } from './verifyPurchase';
