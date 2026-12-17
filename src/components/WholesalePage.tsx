import { type FC } from 'react';
import { ParticularsPage } from './ParticularsPage';

interface WholesalePageProps {
  initialCustomerName?: string;
  editBillData?: any | null;
  onEditSuccess?: () => void;
}

export const WholesalePage: FC<WholesalePageProps> = ({
  initialCustomerName,
  editBillData,
  onEditSuccess,
}) => {
  return (
    <ParticularsPage
      mode="WHOLESALE"
      initialCustomerName={initialCustomerName}
      editBillData={editBillData}
      onEditSuccess={onEditSuccess}
    />
  );
};

export default WholesalePage;
