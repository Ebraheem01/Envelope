# Envelope Budget

A mobile budgeting app built with React Native and Expo. Manage your finances using the envelope budgeting method.

## Features

- Cross-platform support (iOS, Android, Web)
- Persistent local storage for your budget data
- Lightweight and fast performance
- Modern UI with light theme support

## Tech Stack

- **Framework**: React Native with Expo
- **Language**: TypeScript
- **State Management**: React Native built-in state
- **Storage**: AsyncStorage for local persistence
- **Build System**: Expo EAS Build

## Prerequisites

- **Node.js** (v18 or higher)
- **npm** or **yarn** package manager
- **Expo CLI** (optional, but recommended)
- **Android Studio** (for Android development)
- **Xcode** (for iOS development on macOS)

## Installation

1. Clone the repository:

```bash
git clone <repository-url>
cd budget-app
```

2. Install dependencies:

```bash
npm install
```

3. Verify the TypeScript configuration:

```bash
npm run typecheck
```

## Development

### Start the development server

```bash
npm start
# or
npm run dev
```

This will start the Expo development server. Scan the QR code with the Expo app (available on iOS and Android) to preview the app.

### Run on Android

```bash
npm run android
```

Requires Android Studio and the Android SDK to be installed and configured.

### Run on iOS

```bash
npm run ios
```

Requires Xcode to be installed (macOS only).

### Run on Web

```bash
npm run web
```

Starts a web version of the app for browser testing.

## Building for Production

### Build Android APK/AAB

Preview build:

```bash
npm run build:android:preview
```

Production build:

```bash
npm run build:android:production
```

### Build Configuration

The app uses EAS Build for cloud-based production builds. Configuration is defined in `eas.json`. The app package is `com.ppprint.envelopebudget`.

## Project Structure

```
budget-app/
├── App.tsx              # Main app component
├── index.ts             # App entry point
├── app.json             # Expo configuration
├── eas.json             # EAS Build configuration
├── package.json         # Dependencies and scripts
├── tsconfig.json        # TypeScript configuration
├── assets/              # App icons and splash screens
├── android/             # Android-specific configuration and build files
└── ios/                 # iOS-specific configuration (generated)
```

## Scripts

- `npm start` / `npm run dev` - Start development server
- `npm run android` - Build and run on Android emulator/device
- `npm run ios` - Build and run on iOS simulator/device
- `npm run web` - Run web version
- `npm run typecheck` - Check TypeScript types without emitting
- `npm run build:check` - Verify Expo configuration
- `npm run build:android:preview` - Build preview Android version
- `npm run build:android:production` - Build production Android version

## Dependencies

### Core

- **react** (v19.1.0) - React library
- **react-native** (v0.81.5) - React Native framework
- **expo** (v54.0.33) - Expo platform

### Runtime

- **@react-native-async-storage/async-storage** (v2.2.0) - Local data persistence
- **expo-status-bar** (v3.0.9) - Status bar customization
- **expo-system-ui** (v6.0.9) - System UI integration

### Development

- **typescript** (v5.9.2) - TypeScript support
- **@types/react** (v19.1.0) - React type definitions

## Getting Help

For issues or questions about this project, please check the Expo documentation: https://docs.expo.dev

## License

MIT
