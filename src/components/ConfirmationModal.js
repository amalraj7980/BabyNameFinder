import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Pressable,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {Fonts} from '../styles';
import {DesignTokens as T} from '../theme/designTokens';

const C = T.colors;

const TYPE_META = {
  exit: {
    icon: 'log-out-outline',
    iconBg: C.primaryFill,
    iconColor: C.primary,
  },
  logout: {
    icon: 'log-out-outline',
    iconBg: C.primaryFill,
    iconColor: C.primary,
  },
  success: {
    icon: 'checkmark-circle-outline',
    iconBg: C.successSoft,
    iconColor: C.success,
  },
  error: {
    icon: 'alert-circle-outline',
    iconBg: 'rgba(255, 59, 48, 0.1)',
    iconColor: C.error,
  },
  confirm: {
    icon: 'help-circle-outline',
    iconBg: C.primaryFill,
    iconColor: C.primary,
  },
  default: {
    icon: 'information-circle-outline',
    iconBg: C.primaryFill,
    iconColor: C.primary,
  },
};

/**
 * App confirmation / alert modal. Used for exit, logout, and in-app messages.
 */
const ConfirmationModal = ({
  visible,
  title,
  description,
  primaryText = 'Confirm',
  secondaryText = 'Cancel',
  onPrimary,
  onSecondary,
  onClose,
  type = 'default',
}) => {
  const meta = TYPE_META[type] || TYPE_META.default;
  const isExit = type === 'exit';

  return (
    <Modal
      visible={!!visible}
      transparent
      animationType="fade"
      onRequestClose={onClose || onSecondary}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose || onSecondary} />
        <View style={styles.card}>
          <View style={[styles.iconWrap, {backgroundColor: meta.iconBg}]}>
            <Ionicons name={meta.icon} size={28} color={meta.iconColor} />
          </View>

          {title ? <Text style={styles.title}>{title}</Text> : null}
          {description ? (
            <Text style={styles.description}>{description}</Text>
          ) : null}

          {isExit ? (
            <View style={styles.infoBanner}>
              <Ionicons
                name="shield-checkmark-outline"
                size={18}
                color="#3E8F62"
              />
              <Text style={styles.infoText}>
                Your likes and account stay saved on this device.
              </Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={onPrimary}
            activeOpacity={0.85}>
            <Text style={styles.primaryText}>{primaryText}</Text>
          </TouchableOpacity>

          {secondaryText ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={onSecondary || onClose}
              activeOpacity={0.85}>
              <Text style={styles.secondaryText}>{secondaryText}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(58, 46, 42, 0.45)',
  },
  card: {
    width: '88%',
    maxWidth: 380,
    backgroundColor: C.surface,
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 20,
    zIndex: 2,
    borderWidth: 1,
    borderColor: C.border,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: C.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  description: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: C.textMuted,
    textAlign: 'center',
    marginBottom: 14,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(152, 216, 170, 0.18)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  infoText: {
    flex: 1,
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: C.text,
  },
  primaryBtn: {
    backgroundColor: C.primary,
    borderRadius: 14,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  primaryText: {
    fontFamily: Fonts.semibold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  secondaryBtn: {
    borderRadius: 14,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surfacePeach,
  },
  secondaryText: {
    fontFamily: Fonts.medium,
    fontSize: 15,
    color: C.text,
  },
});

export default ConfirmationModal;
