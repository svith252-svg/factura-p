import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Dialog,
  FAB,
  HelperText,
  IconButton,
  Portal,
  Searchbar,
  Switch,
  TextInput,
} from 'react-native-paper';
import { uuidv7 } from 'uuidv7';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { usarDisenoResponsivo } from '@/componentes/diseno/usarDisenoResponsivo';
import { FormModal } from '@/components/ui/FormModal';
import {
  deleteTemplateOffline,
  getFullTemplate,
  listTemplates,
  saveTemplateOffline,
  type SaveTemplateInput,
  type ServiceTemplateRow,
} from '@/database/repositories/templatesRepository';
import { formatMoneyMinor, parseMajorToMinor } from '@/domain/currency';
import { validateFormulaSyntax } from '@/services/calculator/ast/evaluator';
import { sortTopologically } from '@/services/calculator/dag';
import { canEditCatalog, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

export default function TemplatesScreen() {
  const { esEscritorio } = usarDisenoResponsivo();
  const user = useAuthStore((s) => s.user);
  const canEdit = canEditCatalog(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ServiceTemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingTarget, setDeletingTarget] = useState<ServiceTemplateRow | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingRow, setEditingRow] = useState<ServiceTemplateRow | undefined>(undefined);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('');
  const [tplDescription, setTplDescription] = useState('');
  const [variables, setVariables] = useState<SaveTemplateInput['variables']>([]);
  const [tplItems, setTplItems] = useState<SaveTemplateInput['items']>([]);
  const [dependencies, setDependencies] = useState<SaveTemplateInput['dependencies']>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [varKey, setVarKey] = useState('');
  const [varLabel, setVarLabel] = useState('');
  const [varDefault, setVarDefault] = useState('1');
  const [varFormula, setVarFormula] = useState('');
  const [varDerived, setVarDerived] = useState(false);

  const [itemName, setItemName] = useState('');
  const [itemUnit, setItemUnit] = useState('und');
  const [itemFormula, setItemFormula] = useState('');
  const [itemPrice, setItemPrice] = useState('0.00');

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      setItems(await listTemplates(user.companyId, search));
    } finally {
      setLoading(false);
    }
  }, [user, search]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const openCreate = () => {
    setEditingRow(undefined);
    setTplName('');
    setTplCategory('');
    setTplDescription('');
    setVariables([
      {
        id: uuidv7(),
        key: 'ancho',
        label: 'Ancho',
        unit: 'm',
        isDerived: false,
        formula: null,
        defaultValue: 5,
        minValue: 0.1,
        maxValue: null,
        displayOrder: 1,
      },
      {
        id: uuidv7(),
        key: 'largo',
        label: 'Largo',
        unit: 'm',
        isDerived: false,
        formula: null,
        defaultValue: 4,
        minValue: 0.1,
        maxValue: null,
        displayOrder: 2,
      },
      {
        id: uuidv7(),
        key: 'area',
        label: 'Área',
        unit: 'm2',
        isDerived: true,
        formula: 'ancho * largo',
        defaultValue: 20,
        minValue: null,
        maxValue: null,
        displayOrder: 3,
      },
    ]);
    setTplItems([]);
    setDependencies([]);
    setValidationError(null);
    setModalVisible(true);
  };

  const openEdit = async (row: ServiceTemplateRow) => {
    const full = await getFullTemplate(row.id);
    if (!full) return;
    setEditingRow(row);
    setTplName(full.template.name);
    setTplCategory(full.template.categoryName ?? '');
    setTplDescription(full.template.description ?? '');
    setVariables(full.variables);
    setTplItems(
      full.items.map((i) => ({
        ...i,
        roundingMode: i.roundingMode as SaveTemplateInput['items'][number]['roundingMode'],
        taxAffectation: i.taxAffectation as SaveTemplateInput['items'][number]['taxAffectation'],
      }))
    );
    setDependencies(full.dependencies);
    setValidationError(null);
    setModalVisible(true);
  };

  const handleAddVariable = () => {
    const cleanKey = varKey.trim();
    if (!cleanKey || !varLabel.trim()) return;
    setVariables((prev) => [
      ...prev,
      {
        id: uuidv7(),
        key: cleanKey,
        label: varLabel.trim(),
        unit: 'm',
        isDerived: varDerived,
        formula: varDerived ? varFormula.trim() : null,
        defaultValue: Number.parseFloat(varDefault) || 0,
        minValue: 0,
        maxValue: null,
        displayOrder: prev.length + 1,
      },
    ]);
    setVarKey('');
    setVarLabel('');
    setVarFormula('');
    setVarDerived(false);
  };

  const handleAddItem = () => {
    if (!itemName.trim()) return;
    const priceMinor = parseMajorToMinor(itemPrice, 'PEN') ?? 0;
    setTplItems((prev) => [
      ...prev,
      {
        id: uuidv7(),
        productId: null,
        name: itemName.trim(),
        conceptType: 'MATERIAL',
        inclusionRule: 'OBLIGATORIO',
        unit: itemUnit.trim() || 'und',
        quantityFormula: itemFormula.trim() || null,
        defaultQuantity: 1,
        applyWaste: false,
        wasteBps: 0,
        roundingMode: 'NONE',
        commercialStep: null,
        roundingDecimals: null,
        defaultUnitPriceMinor: priceMinor,
        taxAffectation: 'GRAVADO',
        isEligibleForGlobalDiscount: true,
        displayOrder: prev.length + 1,
      },
    ]);
    setItemName('');
    setItemFormula('');
    setItemPrice('0.00');
  };

  const handleSave = async () => {
    if (!user) return;
    setValidationError(null);
    if (!tplName.trim()) {
      setValidationError('El nombre de la plantilla es obligatorio.');
      return;
    }

    try {
      const varKeys = new Set(variables.map((v) => v.key.trim()));
      for (const v of variables) {
        if (v.isDerived) {
          if (!v.formula?.trim()) throw new Error(`La variable '${v.key}' requiere fórmula.`);
          validateFormulaSyntax(v.formula, varKeys);
        }
      }
      for (const item of tplItems) {
        if (item.quantityFormula?.trim()) {
          validateFormulaSyntax(item.quantityFormula, varKeys);
        }
      }
      sortTopologically(
        tplItems.map((i, idx) => ({ id: i.id ?? String(idx), name: i.name, displayOrder: i.displayOrder })),
        dependencies.map((d) => ({
          sourceItemId: d.sourceItemId,
          dependentItemId: d.dependentItemId,
          relationType: d.relationType as 'OBLIGATORIA' | 'OPCIONAL' | 'INDEPENDIENTE',
          factorOrFormula: d.factorOrFormula,
        }))
      );
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Error de validación en fórmulas o dependencias.');
      return;
    }

    setSaving(true);
    try {
      await saveTemplateOffline(
        user.companyId,
        {
          name: tplName.trim(),
          categoryName: tplCategory.trim() || null,
          description: tplDescription.trim() || null,
          isActive: true,
          variables,
          items: tplItems,
          dependencies,
          conditions: [],
        },
        editingRow
      );
      await refreshCounts();
      setModalVisible(false);
      await loadData();
      if (isOnline) void syncNow();
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="flex-1 bg-slate-100">
      <ContenedorPagina desplazable={false} sinPaddingInferior>
        <EncabezadoPagina
          etiqueta="Ingeniería de Costos"
          titulo="Plantillas de obra"
          subtitulo="Variables paramétricas, fórmulas AST verificadas y cálculo automático de partidas"
          acciones={
            canEdit ? (
              <Button mode="contained" icon="plus" onPress={openCreate} style={{ borderRadius: 10 }}>
                Nueva plantilla
              </Button>
            ) : undefined
          }
        />

        <View className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm mb-4">
          <Searchbar
            placeholder="Buscar plantilla de obra"
            value={search}
            onChangeText={setSearch}
            style={{ backgroundColor: PALETA.superficieSuave, borderRadius: 12, elevation: 0 }}
          />
        </View>

        {loading ? (
          <View className="flex-1 items-center justify-center gap-3 py-12">
            <ActivityIndicator size="large" color={PALETA.primario} />
            <Text className="text-sm text-slate-500">Cargando plantillas...</Text>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: esEscritorio ? 32 : 96, gap: 10 }}
            ListEmptyComponent={
              <EstadoVacio
                icono="layers"
                titulo="No hay plantillas registradas"
                descripcion="Crea una plantilla paramétrica con variables y fórmulas para cotizar en segundos."
                textoAccion={canEdit ? 'Nueva plantilla' : undefined}
                alPresionarAccion={canEdit ? openCreate : undefined}
              />
            }
            renderItem={({ item }) => (
              <View className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 shadow-sm flex-row items-center justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-base font-bold text-slate-900">{item.name}</Text>
                  {item.categoryName ? (
                    <Text className="text-xs text-slate-500">Categoría: {item.categoryName}</Text>
                  ) : null}
                  <View className="flex-row flex-wrap gap-1.5 mt-1">
                    <InsigniaEstado
                      texto={item.syncStatus === 'synced' ? 'Sincronizado' : 'Pendiente sync'}
                      variante={item.syncStatus === 'synced' ? 'exito' : 'alerta'}
                    />
                    {item.isDemo ? <InsigniaEstado texto="Demo" variante="info" /> : null}
                  </View>
                </View>
                {canEdit ? (
                  <View className="flex-row items-center">
                    <IconButton
                      icon="pencil"
                      accessibilityLabel={`Editar ${item.name}`}
                      onPress={() => void openEdit(item)}
                    />
                    <IconButton
                      icon="delete"
                      iconColor="#B91C1C"
                      accessibilityLabel={`Eliminar ${item.name}`}
                      onPress={() => setDeletingTarget(item)}
                    />
                  </View>
                ) : null}
              </View>
            )}
          />
        )}
      </ContenedorPagina>

      {canEdit && !esEscritorio ? (
        <FAB
          icon="plus"
          style={{ position: 'absolute', right: 16, bottom: 16, backgroundColor: PALETA.primario }}
          color="#FFFFFF"
          label="Nueva plantilla"
          accessibilityLabel="Nueva plantilla"
          onPress={openCreate}
        />
      ) : null}

      <FormModal
        visible={modalVisible}
        title={editingRow ? 'Editar plantilla' : 'Nueva plantilla'}
        onDismiss={() => setModalVisible(false)}
        footer={
          <>
            <Button onPress={() => setModalVisible(false)}>Cancelar</Button>
            <Button mode="contained" onPress={() => void handleSave()} loading={saving} disabled={saving}>
              Guardar
            </Button>
          </>
        }>
        <TextInput label="Nombre de la plantilla" mode="outlined" value={tplName} onChangeText={setTplName} />
        <TextInput
          label="Categoría (ej. Techos / Drywall)"
          mode="outlined"
          value={tplCategory}
          onChangeText={setTplCategory}
        />
        <TextInput label="Descripción" mode="outlined" value={tplDescription} onChangeText={setTplDescription} />

        <Text className="text-xs font-bold uppercase tracking-wider text-blue-800 mt-2">
          Variables ({variables.length})
        </Text>
        {variables.map((v) => (
          <View
            key={v.id ?? v.key}
            className="flex-row items-center rounded-xl bg-slate-100 border border-slate-200 pl-3">
            <Text className="text-xs text-slate-800 flex-1">
              {v.key} ({v.label}) = {v.isDerived ? v.formula : v.defaultValue} [{v.unit}]
            </Text>
            <IconButton
              icon="close"
              size={16}
              accessibilityLabel={`Quitar variable ${v.key}`}
              onPress={() => setVariables((prev) => prev.filter((x) => x.key !== v.key))}
            />
          </View>
        ))}

        <View className="gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50">
          <TextInput
            label="Clave variable (ej. alto)"
            mode="outlined"
            dense
            value={varKey}
            onChangeText={setVarKey}
            autoCapitalize="none"
          />
          <TextInput label="Etiqueta visible" mode="outlined" dense value={varLabel} onChangeText={setVarLabel} />
          <View className="flex-row items-center justify-between py-1">
            <Text className="text-xs text-slate-700">Calculada por fórmula</Text>
            <Switch value={varDerived} onValueChange={setVarDerived} />
          </View>
          {varDerived ? (
            <TextInput
              label="Fórmula AST (ej. ancho * largo)"
              mode="outlined"
              dense
              value={varFormula}
              onChangeText={setVarFormula}
              autoCapitalize="none"
            />
          ) : (
            <TextInput
              label="Valor por defecto"
              mode="outlined"
              dense
              keyboardType="decimal-pad"
              value={varDefault}
              onChangeText={setVarDefault}
            />
          )}
          <Button mode="outlined" compact onPress={handleAddVariable}>
            Agregar variable
          </Button>
        </View>

        <Text className="text-xs font-bold uppercase tracking-wider text-blue-800 mt-2">
          Conceptos ({tplItems.length})
        </Text>
        {tplItems.map((it) => (
          <View
            key={it.id ?? it.name}
            className="flex-row items-center rounded-xl bg-slate-100 border border-slate-200 pl-3">
            <Text className="text-xs text-slate-800 flex-1">
              {it.name} · {it.quantityFormula || it.defaultQuantity} {it.unit} ·{' '}
              {formatMoneyMinor(it.defaultUnitPriceMinor, 'PEN')}
            </Text>
            <IconButton
              icon="close"
              size={16}
              accessibilityLabel={`Quitar concepto ${it.name}`}
              onPress={() => setTplItems((prev) => prev.filter((x) => x.id !== it.id))}
            />
          </View>
        ))}

        <View className="gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50">
          <TextInput label="Nombre del concepto" mode="outlined" dense value={itemName} onChangeText={setItemName} />
          <TextInput label="Unidad (und, m2, pza)" mode="outlined" dense value={itemUnit} onChangeText={setItemUnit} />
          <TextInput
            label="Fórmula cantidad (ej. CEIL_STEP(area * 1.1, 6))"
            mode="outlined"
            dense
            value={itemFormula}
            onChangeText={setItemFormula}
            autoCapitalize="none"
          />
          <TextInput
            label="Precio unitario referencial (S/)"
            mode="outlined"
            dense
            keyboardType="decimal-pad"
            value={itemPrice}
            onChangeText={setItemPrice}
          />
          <Button mode="outlined" compact onPress={handleAddItem}>
            Agregar concepto
          </Button>
        </View>

        {validationError ? <HelperText type="error">{validationError}</HelperText> : null}
      </FormModal>

      <Portal>
        <Dialog visible={Boolean(deletingTarget)} onDismiss={() => setDeletingTarget(null)}>
          <Dialog.Title>Eliminar plantilla</Dialog.Title>
          <Dialog.Content>
            <Text className="text-sm text-slate-600">
              ¿Deseas eliminar la plantilla "{deletingTarget?.name}"?
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeletingTarget(null)}>Cancelar</Button>
            <Button
              textColor="#B91C1C"
              onPress={async () => {
                if (!deletingTarget) return;
                await deleteTemplateOffline(deletingTarget);
                await refreshCounts();
                setDeletingTarget(null);
                await loadData();
                if (isOnline) void syncNow();
              }}>
              Eliminar
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}
