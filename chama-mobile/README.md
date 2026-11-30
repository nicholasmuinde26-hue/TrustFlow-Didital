# ChamaManager Mobile

Expo app for members, kept separate from the existing web frontend.

## Run on a phone

1. Install Node.js 20 or newer and Expo Go on an Android phone.
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to a reachable API URL. For a phone on the same Wi-Fi, use the computer's LAN IP; `localhost` points to the phone itself.
3. Run `npm install`, then `npx expo start` from this folder.
4. Scan the QR code in Expo Go.

The current shell includes OTP sign-in, a five-tab member layout, wallet and contribution summaries, and an M-Pesa flow for outstanding contribution obligations. Group chat, push notifications, and broader Chama screens still need backend integration.
