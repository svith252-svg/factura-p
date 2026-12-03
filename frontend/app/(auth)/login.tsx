import { zodResolver } from '@hookform/resolvers/zod';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, HelperText, TextInput } from 'react-native-paper';

import { AppIcon } from '@/components/ui/AppIcon';
import { loginSchema, type LoginFormValues } from '@/domain/schemas/masters';
import { ApiError } from '@/services/api/apiClient';
import { useAuthStore } from '@/store/useAuthStore';

export default function LoginScreen() {
  const login = useAuthStore((s) => s.login);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mostrarClave, setMostrarClave] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    setSubmitting(true);
    try {
      await login(values.email, values.password);
    } catch (error) {
      if (error instanceof ApiError) {
        setServerError(error.message);
      } else {
        setServerError('No se pudo conectar con el servidor. Verifica tu red y la dirección de la API.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pilares = [
    {
      icono: 'file-document',
      titulo: 'Presupuestos técnicos precisos',
      detalle: 'Plantillas con fórmulas paramétricas y exportación PDF A4 lista para el cliente.',
    },
    {
      icono: 'wallet',
      titulo: 'Tesorería y flujo de caja real',
      detalle: 'Control por cuenta, arqueo de turnos, cobranzas por cuotas y extornos auditables.',
    },
    {
      icono: 'shield-check',
      titulo: 'Operación Offline-First segura',
      detalle: 'Trabaja en obra sin internet con reconciliación automática de correlativos.',
    },
  ];

  return (
    <KeyboardAvoidingView className="flex-1 bg-slate-100" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1" contentContainerClassName="flex-grow lg:flex-row">
        <View className="bg-[#0B1F3A] px-6 py-8 lg:w-5/12 lg:px-12 lg:py-12 justify-between">
          <View className="gap-8">
            <View className="flex-row items-center gap-3">
              <View className="w-11 h-11 rounded-2xl bg-blue-600 items-center justify-center">
                <AppIcon name="building" size={22} color="#FFFFFF" />
              </View>
              <View>
                <Text className="text-lg font-bold text-white tracking-tight">Facturalo Obras</Text>
                <Text className="text-xs text-slate-300">Suite de gestión para construcción</Text>
              </View>
            </View>

            <View className="gap-3">
              <Text className="text-2xl lg:text-4xl font-bold text-white leading-tight">
                Control total de obras, caja y facturación en un solo lugar.
              </Text>
              <Text className="text-sm lg:text-base text-slate-300 leading-6">
                Centraliza presupuestos comerciales, tesorería por cuenta y emisión de comprobantes sin depender de
                conexión permanente.
              </Text>
            </View>

            <View className="hidden lg:flex gap-4 mt-2">
              {pilares.map((pilar) => (
                <View
                  key={pilar.titulo}
                  className="flex-row items-start gap-3.5 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <View className="w-9 h-9 rounded-xl bg-blue-500/20 items-center justify-center mt-0.5">
                    <AppIcon name={pilar.icono} size={18} color="#93C5FD" />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text className="text-sm font-semibold text-white">{pilar.titulo}</Text>
                    <Text className="text-xs text-slate-300 leading-5">{pilar.detalle}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          <Text className="hidden lg:flex text-xs text-slate-400 mt-8">
            Plataforma corporativa · Moneda PEN / USD · Sincronización respaldada
          </Text>
        </View>

        <View className="flex-1 items-center justify-center px-4 py-8 lg:px-12 bg-slate-100">
          <View className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-sm">
            <View className="mb-6 gap-1">
              <Text className="text-2xl font-bold text-slate-900">Iniciar sesión</Text>
              <Text className="text-sm text-slate-500">
                Ingresa con tus credenciales corporativas para continuar.
              </Text>
            </View>

            <View className="gap-4">
              <Controller
                control={control}
                name="email"
                render={({ field: { onChange, onBlur, value } }) => (
                  <View>
                    <TextInput
                      label="Correo electrónico"
                      mode="outlined"
                      autoCapitalize="none"
                      keyboardType="email-address"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                      error={Boolean(errors.email)}
                      outlineStyle={{ borderRadius: 12 }}
                    />
                    {errors.email ? <HelperText type="error">{errors.email.message}</HelperText> : null}
                  </View>
                )}
              />

              <Controller
                control={control}
                name="password"
                render={({ field: { onChange, onBlur, value } }) => (
                  <View>
                    <TextInput
                      label="Contraseña"
                      mode="outlined"
                      secureTextEntry={!mostrarClave}
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                      error={Boolean(errors.password)}
                      outlineStyle={{ borderRadius: 12 }}
                      right={
                        <TextInput.Icon
                          icon={mostrarClave ? 'eye-off' : 'eye'}
                          onPress={() => setMostrarClave((prev) => !prev)}
                        />
                      }
                    />
                    {errors.password ? <HelperText type="error">{errors.password.message}</HelperText> : null}
                  </View>
                )}
              />

              {serverError ? (
                <View className="flex-row items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-3.5 py-3">
                  <AppIcon name="alert-circle" size={18} color="#DC2626" />
                  <Text className="text-xs font-medium text-red-800 flex-1 leading-5">{serverError}</Text>
                </View>
              ) : null}

              <Button
                mode="contained"
                onPress={() => void handleSubmit(onSubmit)()}
                loading={submitting}
                disabled={submitting}
                contentStyle={{ paddingVertical: 6 }}
                style={{ borderRadius: 12, marginTop: 4 }}>
                Ingresar al sistema
              </Button>
            </View>

            <View className="mt-6 pt-5 border-t border-slate-100 flex-row items-center justify-between">
              <Text className="text-xs text-slate-400">Acceso seguro por empresa</Text>
              <Pressable onPress={() => setServerError(null)}>
                <Text className="text-xs font-medium text-blue-700">Facturalo Obras</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
