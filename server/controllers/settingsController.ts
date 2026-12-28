import type { Request, Response, NextFunction } from 'express';
import { Settings } from '../models/Settings';
import { getFinancialYear } from '../utils/yearUtils';

/**
 * Get system date and annual financial-year billing information derived from authoritative server date.
 * Financial year runs from 1st April (01.04.YYYY) to 31st March of next year (31.03.YYYY+1).
 */
export const getBillingPeriodInfo = (customDate?: Date) => {
  const now = customDate || new Date();
  const currentYear = now.getFullYear();
  const financialYear = getFinancialYear(now);
  const systemYear = currentYear.toString();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const systemDateStr = `${day}-${month}-${systemYear}`;

  return {
    systemDate: systemDateStr,
    systemYear: currentYear,
    financialYear,
    billingYear: currentYear,
    billingStartDate: `01.04.${financialYear}`,
    billingEndDate: `31.03.${financialYear + 1}`,
    billingStatus: 'Active',
  };
};

export const getSystemBillingInfo = getBillingPeriodInfo;

/**
 * Get the current company settings from MongoDB database.
 */
export const getSettings = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const billingInfo = getBillingPeriodInfo();
    let settings = await Settings.findOne();

    if (!settings) {
      settings = await Settings.create({
        companyName: 'Thulasi Crackers',
        tagline: 'Standard Fire Works & Fancy Crackers',
        billingYear: billingInfo.billingYear,
        billingStartDate: billingInfo.billingStartDate,
        billingEndDate: billingInfo.billingEndDate,
        billingStatus: billingInfo.billingStatus,
      });
    } else {
      let needsSave = false;
      if (!settings.companyName || typeof settings.companyName !== 'string' || settings.companyName === 'false' || settings.companyName === 'true' || settings.companyName.toLowerCase().includes('varun') || settings.companyName.toLowerCase().includes('dheeksha') || settings.companyName.toLowerCase().includes('apsara') || settings.companyName.toLowerCase().includes('manjula') || settings.companyName.toLowerCase().includes('s.v.m') || settings.companyName.toLowerCase() === 'svm crackers') {
        settings.companyName = 'Thulasi Crackers';
        needsSave = true;
      }
      if (settings.address && typeof settings.address === 'string' && (settings.address === 'false' || settings.address === 'true' || settings.address.toLowerCase().includes('tirupur') || settings.address.toLowerCase().includes('varun') || settings.address.toLowerCase().includes('rajivgandhi') || settings.address.toLowerCase().includes('67 - h/e'))) {
        settings.address = '';
        needsSave = true;
      }

      // Auto-sync billing fields if year rolled over or fields missing / outdated format
      if (
        String(settings.billingYear) !== String(billingInfo.billingYear) ||
        settings.billingStartDate !== billingInfo.billingStartDate ||
        settings.billingEndDate !== billingInfo.billingEndDate
      ) {
        settings.billingYear = billingInfo.billingYear;
        settings.billingStartDate = billingInfo.billingStartDate;
        settings.billingEndDate = billingInfo.billingEndDate;
        settings.billingStatus = billingInfo.billingStatus;
        needsSave = true;
      }

      if (needsSave) {
        await settings.save();
      }
    }

    const responseData = {
      ...(settings ? (settings.toObject ? settings.toObject() : settings) : {}),
      ...billingInfo,
    };

    res.status(200).json({ success: true, data: responseData });
  } catch (error) {
    next(error);
  }
};

/**
 * Update company settings in MongoDB database.
 */
export const updateSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const billingInfo = getBillingPeriodInfo();
    const { _id, id, createdAt, updatedAt, __v, ...cleanedData } = req.body;

    // Backend Validation: Compare requested billingYear against authoritative server system year
    if (cleanedData.billingYear && Number(cleanedData.billingYear) !== billingInfo.systemYear) {
      res.status(400).json({
        success: false,
        error: 'Billing year cannot be changed manually. The billing year must remain synchronized with the current system date.',
        message: 'Invalid Billing Year. The selected billing year does not match the current system year. Billing dates are automatically synchronized with the system date.',
      });
      return;
    }

    // Always enforce server system billing period fields
    cleanedData.billingYear = billingInfo.billingYear;
    cleanedData.billingStartDate = billingInfo.billingStartDate;
    cleanedData.billingEndDate = billingInfo.billingEndDate;
    cleanedData.billingStatus = billingInfo.billingStatus;

    if (!cleanedData.companyName || typeof cleanedData.companyName !== 'string' || cleanedData.companyName === 'false' || cleanedData.companyName.toLowerCase().includes('varun') || cleanedData.companyName.toLowerCase().includes('dheeksha') || cleanedData.companyName.toLowerCase().includes('apsara') || cleanedData.companyName.toLowerCase().includes('manjula') || cleanedData.companyName.toLowerCase().includes('s.v.m') || cleanedData.companyName.toLowerCase() === 'svm crackers') {
      cleanedData.companyName = 'Thulasi Crackers';
    }
    if (!cleanedData.address || typeof cleanedData.address !== 'string' || cleanedData.address === 'false' || !cleanedData.address.trim() || cleanedData.address.toLowerCase().includes('tirupur') || cleanedData.address.toLowerCase().includes('varun') || cleanedData.address.toLowerCase().includes('rajivgandhi') || cleanedData.address.toLowerCase().includes('67 - h/e')) {
      cleanedData.address = 'No. 2/A13 & 2/A14, Sivakasi - Virudhunagar Road, Keela Thiruthangal - 626 130. Tamil Nadu';
    }

    const settings = await Settings.findOneAndUpdate(
      {},
      { $set: cleanedData },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    const responseData = {
      ...(settings ? (settings.toObject ? settings.toObject() : settings) : {}),
      ...billingInfo,
    };

    res.status(200).json({
      success: true,
      message: 'Company settings updated successfully in database',
      data: responseData,
    });
  } catch (error) {
    next(error);
  }
};
