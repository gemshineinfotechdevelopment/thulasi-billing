export type ProductSubPage =
  | 'pricemap master'
  | 'product-Retail sales'
  | 'product-price map';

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
    description: 'Price Map list master (Thulasi, MSK, Manjula, Gift, MPS)',
    color: '#0284C7',
    badgeBg: '#E0F2FE',
    badgeText: '#0369A1',
  },
  {
    id: 'product-Retail sales',
    label: 'product-Retail sales',
    shortName: 'Retail Sales',
    description: 'Retail product catalog, MRP, sales rate & inventory',
    color: '#16A34A',
    badgeBg: '#DCFCE7',
    badgeText: '#15803D',
  },
  {
    id: 'product-price map',
    label: 'product-price map',
    shortName: 'Product Price Map',
    description: 'Product price mapping for retail products (Code, Quantity, Rate)',
    color: '#EA580C',
    badgeBg: '#FFEDD5',
    badgeText: '#C2410C',
  },
];
