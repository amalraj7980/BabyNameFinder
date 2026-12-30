// App.js

import React from 'react';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {KeyboardProvider} from 'react-native-keyboard-controller';
import Toast from 'react-native-toast-message';
import Navigation from './src/routes/Navigation';
import AppFlashMessage from './src/components/AppFlashMessage';
import AppStatusBar from './src/components/AppStatusBar';
import {AppAlertProvider} from './src/components/AppAlert';

const App = () => {
  return (
    <GestureHandlerRootView style={{flex: 1}}>
      <SafeAreaProvider>
        {/* Provider only — KeyboardAvoiding is used on AI/Auth screens */}
        <KeyboardProvider preload={false}>
          <AppAlertProvider>
            <AppStatusBar />
            <Navigation />
            <Toast />
            <AppFlashMessage />
          </AppAlertProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

export default App;
