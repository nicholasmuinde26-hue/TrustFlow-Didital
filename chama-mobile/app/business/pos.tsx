import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { LoadingSkeleton } from '../../src/components/LoadingSkeleton';
import EmptyState from '../../src/components/EmptyState';
import { Card, colors, formatKes, PrimaryButton, Screen, themedSheet } from '../../src/components/ui';
import { useBusinessInventory, usePosSale } from '../../src/features/business/hooks';
import { BusinessItem } from '../../src/features/business/api';
import { useI18n } from '../../src/i18n/LanguageContext';
import { ThemeTokens } from '../../src/theme/tokens';

const CHANNELS = ['cash', 'mpesa', 'bank', 'till', 'paybill'] as const;

type CartLine = { item: BusinessItem; qty: number };

export default function PosScreen() {
  const { t } = useI18n();
  const inventoryQuery = useBusinessInventory();
  const posSale = usePosSale();

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [receipt, setReceipt] = useState<any>(null);

  const items = useMemo(() => inventoryQuery.data || [], [inventoryQuery.data]);
  const cartQty = useMemo(() => new Map(cart.map((l) => [l.item._id, l.qty])), [cart]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) =>
      [i.name, i.sku, i.category].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    );
  }, [items, search]);

  const cartCount = cart.reduce((s, l) => s + l.qty, 0);
  const cartTotal = cart.reduce((s, l) => s + Number(l.item.price || 0) * l.qty, 0);

  const addToCart = (item: BusinessItem) => {
    if (item.track_stock !== false && Number(item.quantity || 0) <= 0) return;
    setCart((prev) => {
      const existing = prev.find((l) => l.item._id === item._id);
      if (existing) {
        const inCart = existing.qty;
        const available = item.track_stock === false ? Infinity : Number(item.quantity || 0);
        if (inCart + 1 > available) return prev;
        return prev.map((l) => (l.item._id === item._id ? { ...l, qty: l.qty + 1 } : l));
      }
      return [...prev, { item, qty: 1 }];
    });
  };

  const setQty = (itemId: string, qty: number) => {
    setCart((prev) =>
      qty <= 0
        ? prev.filter((l) => l.item._id !== itemId)
        : prev.map((l) => (l.item._id === itemId ? { ...l, qty } : l))
    );
  };

  const clearCart = () => setCart([]);

  return (
    <Screen>
      <ScreenHeader title={t('bizPos')} subtitle={t('bizPosSub')} />
      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={18} color={colors.muted} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder={t('searchPlaceholder')}
          placeholderTextColor={colors.muted}
        />
        {cartCount > 0 && (
          <Pressable style={styles.cartBadge} onPress={() => setCartOpen(true)}>
            <Ionicons name="cart" size={16} color="#fff" />
            <Text style={styles.cartBadgeText}>{cartCount}</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.grid}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={inventoryQuery.isRefetching} onRefresh={() => { void inventoryQuery.refetch(); }} tintColor={colors.green} />}
      >
        {inventoryQuery.isLoading ? (
          <LoadingSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState icon="cube-outline" title={t('bizNoInventory')} description={t('bizNoInventoryDesc')} />
        ) : (
          filtered.map((item) => {
            const inCart = cartQty.get(item._id) || 0;
            const out = item.track_stock !== false && Number(item.quantity || 0) <= 0;
            return (
              <Pressable
                key={item._id}
                style={[styles.tile, inCart > 0 && styles.tileActive, out && styles.tileDisabled]}
                onPress={() => addToCart(item)}
                disabled={out}
                accessibilityRole="button"
              >
                <Text style={styles.tileIcon}>{item.icon || '📦'}</Text>
                <Text style={styles.tileName} numberOfLines={2}>{item.name}</Text>
                <Text style={styles.tilePrice}>{formatKes(item.price)}</Text>
                <Text style={[styles.tileStock, out && styles.tileStockOut]}>
                  {out ? t('bizOutOfStock') : item.track_stock === false ? '∞' : `×${item.quantity}`}
                </Text>
                {inCart > 0 && <View style={styles.tileCount}><Text style={styles.tileCountText}>{inCart}</Text></View>}
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {cartCount > 0 && (
        <View style={styles.cartBar}>
          <Pressable style={styles.cartBarBtn} onPress={() => setCartOpen(true)}>
            <View>
              <Text style={styles.cartBarCount}>{cartCount} {t('bizItems')}</Text>
              <Text style={styles.cartBarTotal}>{formatKes(cartTotal)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Pressable>
        </View>
      )}

      <CartModal
        key={cartOpen ? 'open' : 'closed'}
        visible={cartOpen}
        cart={cart}
        saving={posSale.isPending}
        onClose={() => setCartOpen(false)}
        onQty={setQty}
        onClear={clearCart}
        onCheckout={(payload) => {
          posSale.mutate(payload, {
            onSuccess: (result: any) => {
              setCartOpen(false);
              clearCart();
              setReceipt(result);
            },
            onError: (e: any) =>
              appAlert(t('errSave'), e?.response?.data?.message || e?.message || t('tryAgain')),
          });
        }}
      />

      <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </Screen>
  );
}

function CartModal({
  visible,
  cart,
  saving,
  onClose,
  onQty,
  onClear,
  onCheckout,
}: {
  visible: boolean;
  cart: CartLine[];
  saving: boolean;
  onClose: () => void;
  onQty: (itemId: string, qty: number) => void;
  onClear: () => void;
  onCheckout: (payload: {
    items: { item_id: string; qty: number }[];
    discount?: number;
    payment_channel?: string;
    customer_name?: string;
    customer_phone?: string;
  }) => void;
}) {
  const { t } = useI18n();
  const [discount, setDiscount] = useState('');
  const [channel, setChannel] = useState<string>('cash');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  const subtotal = cart.reduce((s, l) => s + Number(l.item.price || 0) * l.qty, 0);
  const discountNum = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, subtotal - discountNum);

  const checkout = () => {
    if (total <= 0) {
      appAlert(t('errAmount'), t('bizAmountRequired'));
      return;
    }
    onCheckout({
      items: cart.map((l) => ({ item_id: l.item._id, qty: l.qty })),
      discount: discountNum || undefined,
      payment_channel: channel,
      customer_name: customerName.trim() || undefined,
      customer_phone: customerPhone.trim() || undefined,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('bizCart')}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            {cart.map((l) => (
              <View key={l.item._id} style={styles.cartRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cartName} numberOfLines={1}>{l.item.name}</Text>
                  <Text style={styles.cartPrice}>{formatKes(Number(l.item.price || 0))} × {l.qty}</Text>
                </View>
                <View style={styles.qtyCtl}>
                  <Pressable style={styles.qtyBtn} onPress={() => onQty(l.item._id, l.qty - 1)}>
                    <Ionicons name="remove" size={16} color={colors.ink} />
                  </Pressable>
                  <Text style={styles.qtyNum}>{l.qty}</Text>
                  <Pressable
                    style={styles.qtyBtn}
                    onPress={() => {
                      const max = l.item.track_stock === false ? l.qty + 1 : Number(l.item.quantity || 0);
                      if (l.qty < max) onQty(l.item._id, l.qty + 1);
                    }}
                  >
                    <Ionicons name="add" size={16} color={colors.ink} />
                  </Pressable>
                </View>
                <Text style={styles.cartLineTotal}>{formatKes(Number(l.item.price || 0) * l.qty)}</Text>
              </View>
            ))}

            <View style={styles.totals}>
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>{t('bizSubtotal')}</Text>
                <Text style={styles.totalValue}>{formatKes(subtotal)}</Text>
              </View>
              <View style={styles.discountRow}>
                <Text style={styles.totalLabel}>{t('bizDiscount')}</Text>
                <TextInput
                  style={styles.discountInput}
                  value={discount}
                  onChangeText={setDiscount}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                />
              </View>
              <View style={[styles.totalRow, styles.grandRow]}>
                <Text style={styles.grandLabel}>{t('bizTotal')}</Text>
                <Text style={styles.grandValue}>{formatKes(total)}</Text>
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('bizPaymentChannel')}</Text>
              <View style={styles.chips}>
                {CHANNELS.map((ch) => (
                  <Pressable key={ch} style={[styles.chip, channel === ch && styles.chipActive]} onPress={() => setChannel(ch)}>
                    <Text style={[styles.chipText, channel === ch && styles.chipTextActive]}>{ch}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('bizCustomerName')}</Text>
              <TextInput style={styles.input} value={customerName} onChangeText={setCustomerName} placeholder={t('bizCustomerNamePh')} placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t('bizCustomerPhone')}</Text>
              <TextInput style={styles.input} value={customerPhone} onChangeText={setCustomerPhone} keyboardType="phone-pad" placeholder="07XX XXX XXX" placeholderTextColor={colors.muted} />
            </View>
          </ScrollView>

          <View style={styles.sheetFooter}>
            <Pressable onPress={onClear} style={styles.clearBtn}>
              <Text style={styles.clearText}>{t('bizClearCart')}</Text>
            </Pressable>
            <View style={{ flex: 1 }}>
              <PrimaryButton title={saving ? '…' : t('bizCheckout')} onPress={checkout} loading={saving} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ReceiptModal({ receipt, onClose }: { receipt: any; onClose: () => void }) {
  const { t } = useI18n();
  if (!receipt) return null;
  const lines: { name: string; qty: number; price: number; total: number }[] =
    receipt.items || receipt.receipt?.items || [];
  const total = receipt.total ?? receipt.transaction?.amount;
  const receiptNo = receipt.receipt_number || receipt.transaction?.external_reference;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.receiptWrap}>
        <Card style={styles.receiptCard}>
          <View style={styles.receiptHead}>
            <Ionicons name="checkmark-circle" size={44} color={colors.green} />
            <Text style={styles.receiptTitle}>{t('bizSaleComplete')}</Text>
            {receiptNo ? <Text style={styles.receiptNo}>{receiptNo}</Text> : null}
          </View>
          {lines.map((l, i) => (
            <View key={i} style={styles.receiptLine}>
              <Text style={styles.receiptLineName} numberOfLines={1}>{l.qty}× {l.name}</Text>
              <Text style={styles.receiptLineTotal}>{formatKes(l.total)}</Text>
            </View>
          ))}
          <View style={styles.receiptDivider} />
          <View style={styles.receiptLine}>
            <Text style={styles.receiptTotalLabel}>{t('bizTotal')}</Text>
            <Text style={styles.receiptTotalValue}>{formatKes(total)}</Text>
          </View>
          {receipt.stk ? (
            <Text style={styles.receiptStk}>{t('bizStkSent')}</Text>
          ) : null}
          <PrimaryButton title={t('done')} onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 12,
    backgroundColor: c.white, borderRadius: 16, borderWidth: 1, borderColor: c.line,
    paddingHorizontal: 14, minHeight: 46,
  },
  searchInput: { flex: 1, color: c.ink, fontSize: 15, paddingVertical: 10 },
  cartBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: c.green, borderRadius: 100, paddingHorizontal: 10, paddingVertical: 5,
  },
  cartBadgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16, paddingBottom: 110 },
  tile: {
    width: '31.5%', flexGrow: 1, backgroundColor: c.white, borderRadius: 16,
    borderWidth: 1, borderColor: c.line, padding: 12, gap: 4, position: 'relative',
  },
  tileActive: { borderColor: c.green, borderWidth: 2 },
  tileDisabled: { opacity: 0.45 },
  tileIcon: { fontSize: 26 },
  tileName: { fontSize: 12, fontWeight: '700', color: c.ink, minHeight: 30 },
  tilePrice: { fontSize: 12, fontWeight: '800', color: c.green },
  tileStock: { fontSize: 11, color: c.muted, fontWeight: '600' },
  tileStockOut: { color: c.red },
  tileCount: {
    position: 'absolute', top: 8, right: 8, backgroundColor: c.green,
    borderRadius: 100, minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6,
  },
  tileCountText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  cartBar: {
    position: 'absolute', left: 16, right: 16, bottom: 24,
    backgroundColor: c.ink, borderRadius: 18, overflow: 'hidden',
  },
  cartBarBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  cartBarCount: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' },
  cartBarTotal: { color: '#fff', fontSize: 18, fontWeight: '900' },
  modalWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%', paddingBottom: Platform.OS === 'ios' ? 24 : 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: c.ink },
  sheetBody: { padding: 16, gap: 12 },
  cartRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  cartName: { fontSize: 14, fontWeight: '700', color: c.ink },
  cartPrice: { fontSize: 12, color: c.muted, marginTop: 2 },
  qtyCtl: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.paper, borderRadius: 100, paddingHorizontal: 4, paddingVertical: 2 },
  qtyBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.line },
  qtyNum: { fontSize: 14, fontWeight: '800', color: c.ink, minWidth: 18, textAlign: 'center' },
  cartLineTotal: { fontSize: 14, fontWeight: '800', color: c.ink, minWidth: 70, textAlign: 'right' },
  totals: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingTop: 12, gap: 8 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontSize: 13, color: c.muted, fontWeight: '600' },
  totalValue: { fontSize: 14, fontWeight: '700', color: c.ink },
  discountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  discountInput: {
    width: 110, backgroundColor: c.paper, borderRadius: 10, borderWidth: 1, borderColor: c.line,
    paddingHorizontal: 10, paddingVertical: 6, fontSize: 14, color: c.ink, textAlign: 'right',
  },
  grandRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingTop: 8, marginTop: 4 },
  grandLabel: { fontSize: 16, fontWeight: '900', color: c.ink },
  grandValue: { fontSize: 18, fontWeight: '900', color: c.green },
  field: { gap: 6, marginTop: 4 },
  label: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: c.paper, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.ink, borderWidth: 1, borderColor: c.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 100, backgroundColor: c.paper, borderWidth: 1, borderColor: c.line },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { fontSize: 13, fontWeight: '700', color: c.ink, textTransform: 'capitalize' },
  chipTextActive: { color: '#fff' },
  sheetFooter: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12 },
  clearBtn: { paddingVertical: 12, paddingHorizontal: 8 },
  clearText: { color: c.red, fontSize: 14, fontWeight: '700' },
  receiptWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  receiptCard: { width: '100%', maxWidth: 380, padding: 20, gap: 10 },
  receiptHead: { alignItems: 'center', gap: 4, marginBottom: 6 },
  receiptTitle: { fontSize: 18, fontWeight: '900', color: c.ink },
  receiptNo: { fontSize: 12, color: c.muted, fontWeight: '600' },
  receiptLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  receiptLineName: { flex: 1, fontSize: 13, color: c.ink, fontWeight: '600' },
  receiptLineTotal: { fontSize: 13, fontWeight: '700', color: c.ink },
  receiptDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginVertical: 4 },
  receiptTotalLabel: { fontSize: 15, fontWeight: '900', color: c.ink },
  receiptTotalValue: { fontSize: 16, fontWeight: '900', color: c.green },
  receiptStk: { fontSize: 12, color: '#d97706', fontWeight: '700', textAlign: 'center' },
}));
