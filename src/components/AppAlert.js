import React, {useCallback, useEffect, useRef, useState} from 'react';

import ConfirmationModal from './ConfirmationModal';

let presentAlert = null;
const pendingAlerts = [];

const inferType = (title = '', buttons = []) => {
  const text = String(title).toLowerCase();
  if (text.includes('log out') || text.includes('logout')) {
    return 'logout';
  }
  if (
    text.includes('fail') ||
    text.includes('error') ||
    text.includes('could not') ||
    text.includes('cancelled')
  ) {
    return 'error';
  }
  if (
    text.includes('unlock') ||
    text.includes('restored') ||
    text.includes('success')
  ) {
    return 'success';
  }
  if (buttons.length > 1) {
    return 'confirm';
  }
  return 'default';
};

const normalizeButtons = buttons => {
  if (!Array.isArray(buttons) || buttons.length === 0) {
    return {
      primaryText: 'OK',
      secondaryText: null,
      onPrimary: undefined,
      onSecondary: undefined,
    };
  }

  if (buttons.length === 1) {
    return {
      primaryText: buttons[0]?.text || 'OK',
      secondaryText: null,
      onPrimary: buttons[0]?.onPress,
      onSecondary: undefined,
    };
  }

  const cancelBtn =
    buttons.find(btn => btn?.style === 'cancel') || buttons[0];
  const primaryBtn =
    [...buttons].reverse().find(btn => btn !== cancelBtn) || buttons[1];

  return {
    primaryText: primaryBtn?.text || 'OK',
    secondaryText: cancelBtn?.text || 'Cancel',
    onPrimary: primaryBtn?.onPress,
    onSecondary: cancelBtn?.onPress,
  };
};

/**
 * Drop-in replacement for Alert.alert that shows the app confirmation modal.
 */
export function showAppAlert(title, message, buttons, options = {}) {
  const payload = {
    title: title || '',
    description: message || '',
    type: options.type || inferType(title, buttons),
    cancelable: options.cancelable !== false,
    ...normalizeButtons(buttons),
  };

  if (typeof presentAlert === 'function') {
    presentAlert(payload);
    return;
  }
  pendingAlerts.push(payload);
}

export const AppAlertProvider = ({children}) => {
  const queueRef = useRef([]);
  const [alertState, setAlertState] = useState(null);

  const showNext = useCallback(payload => {
    setAlertState(current => {
      if (current) {
        queueRef.current.push(payload);
        return current;
      }
      return payload;
    });
  }, []);

  useEffect(() => {
    presentAlert = showNext;
    if (pendingAlerts.length) {
      pendingAlerts.splice(0).forEach(showNext);
    }
    return () => {
      if (presentAlert === showNext) {
        presentAlert = null;
      }
    };
  }, [showNext]);

  const closeAlert = useCallback(() => {
    setAlertState(null);
    const next = queueRef.current.shift();
    if (next) {
      setTimeout(() => setAlertState(next), 0);
    }
  }, []);

  const handlePrimary = useCallback(() => {
    const action = alertState?.onPrimary;
    closeAlert();
    action?.();
  }, [alertState, closeAlert]);

  const handleSecondary = useCallback(() => {
    const action = alertState?.onSecondary;
    closeAlert();
    action?.();
  }, [alertState, closeAlert]);

  const handleClose = useCallback(() => {
    if (alertState?.cancelable === false) {
      return;
    }
    handleSecondary();
  }, [alertState, handleSecondary]);

  return (
    <>
      {children}
      <ConfirmationModal
        visible={!!alertState}
        type={alertState?.type || 'default'}
        title={alertState?.title}
        description={alertState?.description}
        primaryText={alertState?.primaryText || 'OK'}
        secondaryText={alertState?.secondaryText}
        onPrimary={handlePrimary}
        onSecondary={handleSecondary}
        onClose={handleClose}
      />
    </>
  );
};

export default showAppAlert;
