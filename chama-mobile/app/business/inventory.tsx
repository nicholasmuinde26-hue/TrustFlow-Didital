import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useBusinessInventory, useCreateInventoryItem, useRestockItem, useBusinessExtrasActions } from '../../src/features/business/hooks';
import { BusinessItem } from '../../src/features/business/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

export default function BusinessInventoryScreen() {
  const { t } = useI18n();
  const query = useBusinessInventory();
  const createItem = useCreateInventoryItem();
  const restock = useRestockItem();
  const extras = useBusinessExtrasActions();
  const [addOpen, setAddOpen] = useState(false);
  const [restockItem, setRestockItem] = useState<BusinessItem | null>(null);
  const [search, setSearch] = useState('');

  const items = useMemo(() => query.data || [], [query.data]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) =>
      [i.name, i.sku, i.category].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    );
  }, [items, search]);

  const lowStock = items.filter((i) => i.track_stock !== false && Number(i.quantity || 0) <= Number(i.reorder_level ?? 5)).length;

  return (
    <Screen>
      <ScreenHeader
        title={t('bizInventory')}
        subtitle={lowStock > 0 ? t('bizLowStock', { count: lowStock }) : `${items.length}`}
        rightAction={{ icon: 'add', onPress: () => setAddOpen(true) }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} tintColor={colors.green} />}
      >
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={t('searchPlaceholder')}
            placeholderTextColor={colors.muted}
          />
        </View>

        {query.isLoading ? (
          <LoadingSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState icon="cube-outline" title={t('bizNoInventory')} description={t('bizNoInventoryDesc')} />
        ) : (
          <Card style={styles.list}>
            {filtered.map((item, i) => {
              const qty = Number(item.quantity || 0);
              const low = item.track_stock !== false && qty <= Number(item.reorder_level ?? 5);
              return (
                <View key={item._id}>
                  {i > 0 && <View style={styles.divider} />}
                  <View style={styles.row}>
                    <View style={styles.itemIcon}>
                      <Text style={styles.itemIconText}>{item.icon || '📦'}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.rowMeta}>
                        {[item.sku, item.category, formatKes(item.price)].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <View style={styles.qtyWrap}>
                      <Pressable
                        onPress={() => {
                          const listed = Boolean((item as any).marketplace_listed);
                          const mutation = listed ? extras.unpublishItem : extras.publishItem;
                          mutation.mutate(String(item._id), {
                            onSuccess: () =>
                              toastApi.success(listed ? t('bizUnpublished') : t('bizPublished')),
                            onError: (e: any) =>
                              appAlert(t('bizPublishFailed'), e?.response?.data?.message || e?.message || t('tryAgain')),
                          });
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={t('bizMarketplace')}
                      >
                        <Ionicons
                          name={(item as any).marketplace_listed ? 'globe' : 'globe-outline'}
                          size={18}
                          color={(item as any).marketplace_listed ? colors.green : colors.muted}
                        />
                      </Pressable>
                      <Text style={[styles.qty, low && styles.qtyLow]}>
                        {item.track_stock === false ? '∞' : qty}
                      </Text>
                      <Pressable
                        style={styles.restockBtn}
                        onPress={() => setRestockItem(item)}
                        hitSlop={8}
                      >
                        <Ionicons name="add-circle-outline" size={20} color={colors.green} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </Card>
        )}
      </ScrollView>

      <AddItemModal
        visible={addOpen}
        saving={createItem.isPending}
        onClose={() => setAddOpen(false)}
        onSubmit={(payload) =>
          createItem.mutate(payload, {
            onSuccess: (created: any) => {
              setAddOpen(false);
              if (created?.publish_error?.message) {
                appAlert(t('bizItemSaved'), created.publish_error.message);
              }
            },
            onError: (e: any) => appAlert(t('errSave'), e?.response?.data?.message || e?.message || t('tryAgain')),
          })
        }
      />

      <RestockModal
        key={restockItem?._id ?? 'closed'}
        item={restockItem}
        saving={restock.isPending}
        onClose={() => setRestockItem(null)}
        onSubmit={(qty) => {
          if (!restockItem) return;
          restock.mutate(
            { itemId: restockItem._id, addQuantity: qty },
            {
              onSuccess: () => setRestockItem(null),
              onError: (e: any) => appAlert(t('errSave'), e?.response?.data?.message || e?.message || t('tryAgain')),
            }
          );
        }}
      />
    </Screen>
  );
}

function AddItemModal({
  visible,
  saving,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: { name: string; category?: string; price: number; quantity?: number; publish_to_marketplace?: boolean }) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [publish, setPublish] = useState(false);

  const close = () => {
    setName(''); setCategory(''); setPrice(''); setQuantity(''); setPublish(false);
    onClose();
  };

  const submit = () => {
    const priceNum = Number(price);
    if (!name.trim()) {
      appAlert(t('errRequired'), t('bizItemNameRequired'));
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      appAlert(t('errAmount'), t('bizPriceRequired'));
      return;
    }
    onSubmit({
      name: name.trim(),
      category: category.trim() || undefined,
      price: priceNum,
      quantity: quantity ? Number(quantity) : 0,
      publish_to_marketplace: publish || undefined,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={close} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('bizAddItem')}</Text>
            <Pressable onPress={close} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizItemName')}</Text>
              <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t('bizItemNamePh')} placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizCategory')}</Text>
              <TextInput style={styles.input} value={category} onChangeText={setCategory} placeholder={t('bizCategoryPh')} placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.fieldRow}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>{t('bizPrice')}</Text>
                <TextInput style={styles.input} value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="0" placeholderTextColor={colors.muted} />
              </View>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>{t('bizQuantity')}</Text>
                <TextInput style={styles.input} value={quantity} onChangeText={setQuantity} keyboardType="numeric" placeholder="0" placeholderTextColor={colors.muted} />
              </View>
            </View>
            <Pressable style={styles.stkToggle} onPress={() => setPublish((v) => !v)}>
              <Ionicons name={publish ? 'checkbox' : 'square-outline'} size={22} color={publish ? colors.green : colors.muted} />
              <Text style={styles.stkText}>{t('bizPublishMarketplace')}</Text>
            </Pressable>
          </ScrollView>
          <View style={styles.sheetFooter}>
            <PrimaryButton title={t('bizSaveItem')} onPress={submit} loading={saving} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function RestockModal({
  item,
  saving,
  onClose,
  onSubmit,
}: {
  item: BusinessItem | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (qty: number) => void;
}) {
  const { t } = useI18n();
  const [qty, setQty] = useState('');

  const submit = () => {
    const value = Number(qty);
    if (!Number.isFinite(value) || value <= 0) {
      appAlert(t('errAmount'), t('bizRestockPositive'));
      return;
    }
    onSubmit(value);
  };

  return (
    <Modal visible={Boolean(item)} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View>
              <Text style={styles.sheetTitle}>{t('bizRestock')}</Text>
              <Text style={styles.sheetSub}>{item?.name} · {t('bizCurrentStock', { count: Number(item?.quantity || 0) })}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <View style={styles.sheetBody}>
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizAddQuantity')}</Text>
              <TextInput style={styles.input} value={qty} onChangeText={setQty} keyboardType="numeric" placeholder="0" placeholderTextColor={colors.muted} autoFocus />
            </View>
          </View>
          <View style={styles.sheetFooter}>
            <PrimaryButton title={t('bizRestock')} onPress={submit} loading={saving} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 16, paddingBottom: 36 },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.white, borderRadius: 16, borderWidth: 1, borderColor: c.line,
    paddingHorizontal: 14, minHeight: 46,
  },
  searchInput: { flex: 1, color: c.ink, fontSize: 15, paddingVertical: 10 },
  list: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: 16 },
  itemIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center' },
  itemIconText: { fontSize: 20 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.ink },
  rowMeta: { fontSize: 12, color: c.muted, marginTop: 2 },
  qtyWrap: { alignItems: 'center', gap: 2 },
  qty: { fontSize: 15, fontWeight: '800', color: c.ink, minWidth: 24, textAlign: 'center' },
  qtyLow: { color: '#dc2626' },
  restockBtn: { padding: 2 },
  modalWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '88%', paddingBottom: Platform.OS === 'ios' ? 24 : 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: c.ink },
  sheetSub: { fontSize: 12, color: c.muted, marginTop: 2 },
  sheetBody: { padding: 16, gap: 14 },
  field: { gap: 6 },
  fieldRow: { flexDirection: 'row', gap: 12 },
  label: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: c.paper, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.ink, borderWidth: 1, borderColor: c.line },
  stkToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  stkText: { fontSize: 14, fontWeight: '600', color: c.ink, flex: 1 },
  sheetFooter: { paddingHorizontal: 16, paddingTop: 8 },
}));
