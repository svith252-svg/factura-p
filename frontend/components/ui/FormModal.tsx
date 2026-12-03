import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Modal, Portal } from 'react-native-paper';

import { AppIcon } from '@/components/ui/AppIcon';

interface FormModalProps {
  visible: boolean;
  title: string;
  onDismiss: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Modal responsive con cabecera y pie fijos, scroll solo en el cuerpo y cierre al tocar fuera.
 */
export function FormModal({ visible, title, onDismiss, children, footer }: FormModalProps) {
  return (
    <Portal>
      <Modal
        visible={visible}
        onDismiss={onDismiss}
        dismissable
        contentContainerStyle={styles.contenedorModal}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-lg">
            <View className="flex-row items-center justify-between px-5 py-4 border-b border-slate-100 bg-white">
              <Text className="text-base font-bold text-slate-900 flex-1 pr-3" numberOfLines={2}>
                {title}
              </Text>
              <Pressable
                onPress={onDismiss}
                accessibilityRole="button"
                accessibilityLabel="Cerrar ventana"
                className="w-8 h-8 rounded-lg bg-slate-100 items-center justify-center active:bg-slate-200">
                <AppIcon name="close" size={18} color="#475569" />
              </Pressable>
            </View>

            <ScrollView className="max-h-[440px]" keyboardShouldPersistTaps="handled">
              <View className="p-5 gap-3">{children}</View>
            </ScrollView>

            {footer ? (
              <View className="flex-row items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-100 bg-slate-50">
                {footer}
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Portal>
  );
}

const styles = StyleSheet.create({
  contenedorModal: {
    marginHorizontal: 16,
    marginVertical: 24,
    maxHeight: '88%',
    alignSelf: 'center',
    width: '92%',
    maxWidth: 580,
  },
});
