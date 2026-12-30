export type ProductSubPage =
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
    label: 'product-wholesale',
    shortName: 'Wholesale',
    description: 'Wholesale product pricing, Godown Case qty, and rates',
    color: '#EA580C',
    badgeBg: '#FFEDD5',
    badgeText: '#C2410C',
  },
];
