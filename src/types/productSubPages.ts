export type ProductSubPage =
  | 'pricemap master'
  | 'product-Retail sales'
  | 'product-price map'
  | 'product-whole sales'
  | 'purchase entry'
  | 'stock transfer';

export interface ProductSubPageConfig {
  id: ProductSubPage;
  label: string;
  shortName: string;
  description: string;
  color: string;
  badgeBg: string;
  badgeText: string;
}

export const PRODUCT_SUB_PAGES: ProductSubPageConfig[] = [
  {
    id: 'pricemap master',
    label: 'pricemap master',
    shortName: 'Price Map',
    description: 'Price Map list master (SVM, MSK, Manjula, Gift, MPS)',
    color: '#3F8851',
    badgeBg: '#E3F0DF',
    badgeText: '#1F4E29',
  },
  {
    id: 'product-Retail sales',
    label: 'product-Retail sales',
    shortName: 'Retail Sales',
    description: 'Retail product catalog, MRP, sales rate & inventory',
    color: '#2F6B3B',
    badgeBg: '#EBF4E7',
    badgeText: '#1F4E29',
  },
  {
    id: 'product-price map',
    label: 'product-price map',
    shortName: 'Product Price Map',
    description: 'Product price mapping for retail products (Code, Quantity, Rate)',
    color: '#D97706',
    badgeBg: '#FEF3C7',
    badgeText: '#92400E',
  },
  {
    id: 'product-whole sales',
    label: 'product-whole sales',
    shortName: 'Wholesale Sales',
    description: 'Wholesale bulk catalog, dealer slab rates & wholesale inventory',
    color: '#2F6B3B',
    badgeBg: '#D8ECD2',
    badgeText: '#1B4324',
  },
  {
    id: 'purchase entry',
    label: 'purchase entry',
    shortName: 'Purchase Entry',
    description: 'Supplier inward purchase entries & Godown/Shop stock additions',
    color: '#2F6B3B',
    badgeBg: '#E3F0DF',
    badgeText: '#1F4E29',
  },
  {
    id: 'stock transfer',
    label: 'stock transfer',
    shortName: 'Stock Transfer',
    description: 'Transfer stock between Godown to Shop and Shop to Godown',
    color: '#B45309',
    badgeBg: '#FEF3C7',
    badgeText: '#92400E',
  },
];
