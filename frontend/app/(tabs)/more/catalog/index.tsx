import { zodResolver } from '@hookform/resolvers/zod';
import React, { useCallback, useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { FlatList, Text, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Chip,
  Dialog,
  FAB,
  HelperText,
  IconButton,
  Portal,
  Searchbar,
  SegmentedButtons,
  Switch,
  TextInput,
} from 'react-native-paper';

import { ContenedorPagina } from '@/componentes/diseno/ContenedorPagina';
import { EncabezadoPagina } from '@/componentes/diseno/EncabezadoPagina';
import { EstadoVacio } from '@/componentes/diseno/EstadoVacio';
import { InsigniaEstado } from '@/componentes/diseno/InsigniaEstado';
import { usarDisenoResponsivo } from '@/componentes/diseno/usarDisenoResponsivo';
import { FormModal } from '@/components/ui/FormModal';
import {
  deleteCategoryOffline,
  deleteProductOffline,
  listCategories,
  listProducts,
  saveCategoryOffline,
  saveProductOffline,
  type CategoryRow,
  type ProductRow,
} from '@/database/repositories/catalogRepository';
import { getBusinessProfile } from '@/database/repositories/settingsRepository';
import { formatMinorToInput, formatMoneyMinor, parseMajorToMinor } from '@/domain/currency';
import {
  categorySchema,
  productSchema,
  TAX_AFFECTATIONS,
  type CategoryFormValues,
  type ProductFormValues,
  type TaxAffectation,
} from '@/domain/schemas/masters';
import { canEditCatalog, useAuthStore } from '@/store/useAuthStore';
import { useSyncStore } from '@/store/useSyncStore';
import { PALETA } from '@/tema/paleta';

export default function CatalogScreen() {
  const { esEscritorio } = usarDisenoResponsivo();
  const user = useAuthStore((s) => s.user);
  const canEdit = canEditCatalog(user);
  const dataRevision = useSyncStore((s) => s.dataRevision);
  const isOnline = useSyncStore((s) => s.isOnline);
  const refreshCounts = useSyncStore((s) => s.refreshCounts);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [tab, setTab] = useState<'products' | 'categories'>('products');
  const [search, setSearch] = useState('');
  const [currencyIso, setCurrencyIso] = useState('PEN');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [prodModalVisible, setProdModalVisible] = useState(false);
  const [editingProd, setEditingProd] = useState<ProductRow | undefined>(undefined);
  const [purchaseInput, setPurchaseInput] = useState('0.00');
  const [saleInput, setSaleInput] = useState('0.00');
  const [wasteInput, setWasteInput] = useState('0');
  const [deleteProdTarget, setDeleteProdTarget] = useState<ProductRow | null>(null);

  const [catModalVisible, setCatModalVisible] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryRow | undefined>(undefined);
  const [deleteCatTarget, setDeleteCatTarget] = useState<CategoryRow | null>(null);

  const [saving, setSaving] = useState(false);

  const prodForm = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      categoryId: null,
      code: '',
      name: '',
      description: '',
      unit: 'und',
      purchasePriceMinor: 0,
      salePriceMinor: 0,
      taxAffectation: 'GRAVADO',
      defaultWasteBps: 0,
      commercialYield: null,
      commercialStep: null,
      isActive: true,
    },
  });

  const catForm = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', description: '', isActive: true },
  });

  const loadData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [prods, cats, profile] = await Promise.all([
        listProducts(user.companyId, tab === 'products' ? search : undefined),
        listCategories(user.companyId, tab === 'categories' ? search : undefined),
        getBusinessProfile(user.companyId),
      ]);
      setProducts(prods);
      setCategories(cats);
      if (profile?.currencyIso) setCurrencyIso(profile.currencyIso);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el catálogo.');
    } finally {
      setLoading(false);
    }
  }, [user, tab, search]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const openCreateProduct = () => {
    setEditingProd(undefined);
    setPurchaseInput('0.00');
    setSaleInput('0.00');
    setWasteInput('0');
    prodForm.reset({
      categoryId: categories[0]?.id ?? null,
      code: '',
      name: '',
      description: '',
      unit: 'und',
      purchasePriceMinor: 0,
      salePriceMinor: 0,
      taxAffectation: 'GRAVADO',
      defaultWasteBps: 0,
      commercialYield: null,
      commercialStep: null,
      isActive: true,
    });
    setProdModalVisible(true);
  };

  const openEditProduct = (item: ProductRow) => {
    setEditingProd(item);
    setPurchaseInput(formatMinorToInput(item.purchasePriceMinor, currencyIso));
    setSaleInput(formatMinorToInput(item.salePriceMinor, currencyIso));
    setWasteInput(String(item.defaultWasteBps / 100));
    prodForm.reset({
      categoryId: item.categoryId,
      code: item.code ?? '',
      name: item.name,
      description: item.description ?? '',
      unit: item.unit,
      purchasePriceMinor: item.purchasePriceMinor,
      salePriceMinor: item.salePriceMinor,
      taxAffectation: item.taxAffectation as TaxAffectation,
      defaultWasteBps: item.defaultWasteBps,
      commercialYield: item.commercialYield,
      commercialStep: item.commercialStep,
      isActive: item.isActive,
    });
    setProdModalVisible(true);
  };

  const onSaveProduct = async (values: ProductFormValues) => {
    if (!user) return;
    const purchaseMinor = parseMajorToMinor(purchaseInput, currencyIso) ?? 0;
    const saleMinor = parseMajorToMinor(saleInput, currencyIso) ?? 0;
    const wastePercent = Number.parseFloat(wasteInput.replace(',', '.'));
    const wasteBps = Number.isFinite(wastePercent) ? Math.round(Math.max(0, Math.min(100, wastePercent)) * 100) : 0;

    setSaving(true);
    try {
      await saveProductOffline(
        user.companyId,
        {
          ...values,
          purchasePriceMinor: purchaseMinor,
          salePriceMinor: saleMinor,
          defaultWasteBps: wasteBps,
        },
        editingProd
      );
      await refreshCounts();
      setProdModalVisible(false);
      await loadData();
      if (isOnline) void syncNow();
    } finally {
      setSaving(false);
    }
  };

  const openCreateCategory = () => {
    setEditingCat(undefined);
    catForm.reset({ name: '', description: '', isActive: true });
    setCatModalVisible(true);
  };

  const openEditCategory = (cat: CategoryRow) => {
    setEditingCat(cat);
    catForm.reset({ name: cat.name, description: cat.description ?? '', isActive: cat.isActive });
    setCatModalVisible(true);
  };

  const onSaveCategory = async (values: CategoryFormValues) => {
    if (!user) return;
    setSaving(true);
    try {
      await saveCategoryOffline(user.companyId, values, editingCat);
      await refreshCounts();
      setCatModalVisible(false);
      await loadData();
      if (isOnline) void syncNow();
    } finally {
      setSaving(false);
    }
  };

  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <View className="flex-1 bg-slate-100">
      <ContenedorPagina desplazable={false} sinPaddingInferior>
        <EncabezadoPagina
          etiqueta="Maestros"
          titulo="Catálogo de productos y categorías"
          subtitulo="Precios de compra y venta, unidades comerciales, afectación tributaria y merma"
          acciones={
            canEdit ? (
              <Button
                mode="contained"
                icon="plus"
                onPress={tab === 'products' ? openCreateProduct : openCreateCategory}
                style={{ borderRadius: 10 }}>
                {tab === 'products' ? 'Nuevo producto' : 'Nueva categoría'}
              </Button>
            ) : undefined
          }
        />

        <View className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm gap-3 mb-4">
          <SegmentedButtons
            value={tab}
            onValueChange={(v) => setTab(v as 'products' | 'categories')}
            buttons={[
              { value: 'products', label: `Productos (${products.length})` },
              { value: 'categories', label: `Categorías (${categories.length})` },
            ]}
          />
          <Searchbar
            placeholder={tab === 'products' ? 'Buscar producto o código' : 'Buscar categoría'}
            value={search}
            onChangeText={setSearch}
            style={{ backgroundColor: PALETA.superficieSuave, borderRadius: 12, elevation: 0 }}
          />
        </View>

        {loading ? (
          <View className="flex-1 items-center justify-center gap-3 py-12">
            <ActivityIndicator size="large" color={PALETA.primario} />
            <Text className="text-sm text-slate-500">Cargando catálogo...</Text>
          </View>
        ) : error ? (
          <View className="flex-1 items-center justify-center gap-3 p-6">
            <Text className="text-sm font-semibold text-red-700">{error}</Text>
            <Button mode="outlined" onPress={() => void loadData()}>
              Reintentar
            </Button>
          </View>
        ) : tab === 'products' ? (
          <FlatList
            data={products}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: esEscritorio ? 32 : 96, gap: 10 }}
            ListEmptyComponent={
              <EstadoVacio
                icono="package-variant"
                titulo="No hay productos en el catálogo"
                descripcion="Registra materiales, mano de obra o servicios para usarlos en presupuestos y boletas."
                textoAccion={canEdit ? 'Nuevo producto' : undefined}
                alPresionarAccion={canEdit ? openCreateProduct : undefined}
              />
            }
            renderItem={({ item }) => (
              <View className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 shadow-sm flex-row items-center justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-base font-bold text-slate-900">
                    {item.code ? `[${item.code}] ` : ''}
                    {item.name}
                  </Text>
                  <Text className="text-xs text-slate-600">
                    Venta: {formatMoneyMinor(item.salePriceMinor, currencyIso)} / {item.unit} · Compra:{' '}
                    {formatMoneyMinor(item.purchasePriceMinor, currencyIso)}
                  </Text>
                  <Text className="text-xs text-slate-500">
                    {item.categoryId ? `${categoryNameById.get(item.categoryId) ?? 'Categoría'} · ` : ''}
                    {item.taxAffectation} · Merma {(item.defaultWasteBps / 100).toFixed(1)} %
                  </Text>
                  <View className="mt-1">
                    <InsigniaEstado
                      texto={item.syncStatus === 'synced' ? 'Sincronizado' : 'Pendiente sync'}
                      variante={item.syncStatus === 'synced' ? 'exito' : 'alerta'}
                    />
                  </View>
                </View>
                {canEdit ? (
                  <View className="flex-row items-center">
                    <IconButton
                      icon="pencil"
                      size={20}
                      accessibilityLabel={`Editar producto ${item.name}`}
                      onPress={() => openEditProduct(item)}
                    />
                    <IconButton
                      icon="delete"
                      size={20}
                      iconColor="#B91C1C"
                      accessibilityLabel={`Eliminar producto ${item.name}`}
                      onPress={() => setDeleteProdTarget(item)}
                    />
                  </View>
                ) : null}
              </View>
            )}
          />
        ) : (
          <FlatList
            data={categories}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: esEscritorio ? 32 : 96, gap: 10 }}
            ListEmptyComponent={
              <EstadoVacio
                icono="layers"
                titulo="No hay categorías creadas"
                descripcion="Organiza tu catálogo creando categorías para materiales, acabados o servicios."
                textoAccion={canEdit ? 'Nueva categoría' : undefined}
                alPresionarAccion={canEdit ? openCreateCategory : undefined}
              />
            }
            renderItem={({ item }) => (
              <View className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 shadow-sm flex-row items-center justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-base font-bold text-slate-900">{item.name}</Text>
                  {item.description ? <Text className="text-xs text-slate-500">{item.description}</Text> : null}
                  <View className="mt-1">
                    <InsigniaEstado
                      texto={item.syncStatus === 'synced' ? 'Sincronizado' : 'Pendiente sync'}
                      variante={item.syncStatus === 'synced' ? 'exito' : 'alerta'}
                    />
                  </View>
                </View>
                {canEdit ? (
                  <View className="flex-row items-center">
                    <IconButton
                      icon="pencil"
                      size={20}
                      accessibilityLabel={`Editar categoría ${item.name}`}
                      onPress={() => openEditCategory(item)}
                    />
                    <IconButton
                      icon="delete"
                      size={20}
                      iconColor="#B91C1C"
                      accessibilityLabel={`Eliminar categoría ${item.name}`}
                      onPress={() => setDeleteCatTarget(item)}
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
          onPress={tab === 'products' ? openCreateProduct : openCreateCategory}
          label={tab === 'products' ? 'Nuevo producto' : 'Nueva categoría'}
          accessibilityLabel={tab === 'products' ? 'Nuevo producto' : 'Nueva categoría'}
        />
      ) : null}

      <FormModal
        visible={prodModalVisible}
        title={editingProd ? 'Editar producto' : 'Nuevo producto'}
        onDismiss={() => setProdModalVisible(false)}
        footer={
          <>
            <Button onPress={() => setProdModalVisible(false)}>Cancelar</Button>
            <Button
              mode="contained"
              onPress={() => void prodForm.handleSubmit(onSaveProduct)()}
              loading={saving}
              disabled={saving}>
              Guardar
            </Button>
          </>
        }>
        <Controller
          control={prodForm.control}
          name="code"
          render={({ field: { value, onChange, onBlur } }) => (
            <TextInput
              label="Código (opcional)"
              mode="outlined"
              autoCapitalize="characters"
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
            />
          )}
        />
        <Controller
          control={prodForm.control}
          name="name"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Nombre del producto o servicio"
                mode="outlined"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(prodForm.formState.errors.name)}
              />
              {prodForm.formState.errors.name ? (
                <HelperText type="error">{prodForm.formState.errors.name.message}</HelperText>
              ) : null}
            </View>
          )}
        />
        <Controller
          control={prodForm.control}
          name="unit"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Unidad de medida (ej. und, m2, bls)"
                mode="outlined"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(prodForm.formState.errors.unit)}
              />
              {prodForm.formState.errors.unit ? (
                <HelperText type="error">{prodForm.formState.errors.unit.message}</HelperText>
              ) : null}
            </View>
          )}
        />
        <TextInput
          label={`Precio compra (${currencyIso})`}
          mode="outlined"
          keyboardType="decimal-pad"
          value={purchaseInput}
          onChangeText={setPurchaseInput}
        />
        <TextInput
          label={`Precio venta (${currencyIso})`}
          mode="outlined"
          keyboardType="decimal-pad"
          value={saleInput}
          onChangeText={setSaleInput}
        />
        <TextInput
          label="Merma por defecto (%)"
          mode="outlined"
          keyboardType="decimal-pad"
          value={wasteInput}
          onChangeText={setWasteInput}
        />
        <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500 mt-1">
          Afectación tributaria
        </Text>
        <Controller
          control={prodForm.control}
          name="taxAffectation"
          render={({ field: { value, onChange } }) => (
            <SegmentedButtons
              value={value}
              onValueChange={onChange}
              buttons={TAX_AFFECTATIONS.map((t) => ({ value: t, label: t }))}
            />
          )}
        />
        {categories.length > 0 ? (
          <>
            <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500 mt-1">Categoría</Text>
            <Controller
              control={prodForm.control}
              name="categoryId"
              render={({ field: { value, onChange } }) => (
                <View className="flex-row flex-wrap gap-2">
                  <Chip selected={!value} onPress={() => onChange(null)}>
                    Sin categoría
                  </Chip>
                  {categories.map((cat) => (
                    <Chip key={cat.id} selected={value === cat.id} onPress={() => onChange(cat.id)}>
                      {cat.name}
                    </Chip>
                  ))}
                </View>
              )}
            />
          </>
        ) : null}
        <Controller
          control={prodForm.control}
          name="isActive"
          render={({ field: { value, onChange } }) => (
            <View className="flex-row items-center justify-between py-1">
              <Text className="text-sm text-slate-700">Producto activo</Text>
              <Switch value={value} onValueChange={onChange} />
            </View>
          )}
        />
      </FormModal>

      <FormModal
        visible={catModalVisible}
        title={editingCat ? 'Editar categoría' : 'Nueva categoría'}
        onDismiss={() => setCatModalVisible(false)}
        footer={
          <>
            <Button onPress={() => setCatModalVisible(false)}>Cancelar</Button>
            <Button
              mode="contained"
              onPress={() => void catForm.handleSubmit(onSaveCategory)()}
              loading={saving}
              disabled={saving}>
              Guardar
            </Button>
          </>
        }>
        <Controller
          control={catForm.control}
          name="name"
          render={({ field: { value, onChange, onBlur } }) => (
            <View>
              <TextInput
                label="Nombre de la categoría"
                mode="outlined"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={Boolean(catForm.formState.errors.name)}
              />
              {catForm.formState.errors.name ? (
                <HelperText type="error">{catForm.formState.errors.name.message}</HelperText>
              ) : null}
            </View>
          )}
        />
        <Controller
          control={catForm.control}
          name="description"
          render={({ field: { value, onChange, onBlur } }) => (
            <TextInput
              label="Descripción (opcional)"
              mode="outlined"
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
            />
          )}
        />
      </FormModal>

      <Portal>
        <Dialog visible={Boolean(deleteProdTarget)} onDismiss={() => setDeleteProdTarget(null)}>
          <Dialog.Title>Eliminar producto</Dialog.Title>
          <Dialog.Content>
            <Text className="text-sm text-slate-600">
              ¿Deseas eliminar "{deleteProdTarget?.name}" del catálogo?
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleteProdTarget(null)}>Cancelar</Button>
            <Button
              textColor="#B91C1C"
              onPress={async () => {
                if (!deleteProdTarget) return;
                await deleteProductOffline(deleteProdTarget);
                await refreshCounts();
                setDeleteProdTarget(null);
                await loadData();
                if (isOnline) void syncNow();
              }}>
              Eliminar
            </Button>
          </Dialog.Actions>
        </Dialog>

        <Dialog visible={Boolean(deleteCatTarget)} onDismiss={() => setDeleteCatTarget(null)}>
          <Dialog.Title>Eliminar categoría</Dialog.Title>
          <Dialog.Content>
            <Text className="text-sm text-slate-600">
              ¿Deseas eliminar la categoría "{deleteCatTarget?.name}"?
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleteCatTarget(null)}>Cancelar</Button>
            <Button
              textColor="#B91C1C"
              onPress={async () => {
                if (!deleteCatTarget) return;
                await deleteCategoryOffline(deleteCatTarget);
                await refreshCounts();
                setDeleteCatTarget(null);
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
