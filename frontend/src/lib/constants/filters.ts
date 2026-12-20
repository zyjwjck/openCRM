/**
 * Filter option constants for list pages
 * @module lib/constants/filters
 */

import { t } from '@/lib/i18n';

export const LEAD_STATUSES: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'IN_PROCESS', label: 'In Process' },
  { value: 'CONVERTED', label: 'Converted' },
  { value: 'RECYCLED', label: 'Recycled' },
  { value: 'CLOSED', label: 'Closed' }
];

export const LEAD_SOURCES: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All Sources' },
  { value: 'call', label: 'Call' },
  { value: 'email', label: 'Email' },
  { value: 'existing customer', label: 'Existing Customer' },
  { value: 'partner', label: 'Partner' },
  { value: 'public relations', label: 'Public Relations' },
  { value: 'compaign', label: 'Campaign' },
  { value: 'website form', label: 'Website Form' },
  { value: 'other', label: 'Other' }
];

export const LEAD_RATINGS: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All Ratings' },
  { value: 'A', label: 'A - High Value' },
  { value: 'B', label: 'B - Potential' },
  { value: 'C', label: 'C - Watching' },
  { value: 'D', label: 'D - Low Value' }
];

export const CASE_STATUSES: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'New', label: 'New' },
  { value: 'Assigned', label: 'Assigned' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Closed', label: 'Closed' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Duplicate', label: 'Duplicate' }
];

export const CASE_TYPES: { value: string; label: string }[] = [
  { value: '', label: t('selectType') },
  { value: 'Question', label: 'Question' },
  { value: 'Incident', label: 'Incident' },
  { value: 'Problem', label: 'Problem' }
];

export const PRIORITIES: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All Priorities' },
  { value: 'High', label: 'High' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Low', label: 'Low' }
];

export const OPPORTUNITY_STAGES: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All Stages' },
  { value: 'PROSPECTING', label: 'Prospecting' },
  { value: 'QUALIFICATION', label: 'Qualification' },
  { value: 'PROPOSAL', label: 'Proposal' },
  { value: 'NEGOTIATION', label: 'Negotiation' },
  { value: 'CLOSED_WON', label: 'Closed Won' },
  { value: 'CLOSED_LOST', label: 'Closed Lost' }
];

export const TASK_STATUSES: { value: string; label: string }[] = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'New', label: 'New' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Completed', label: 'Completed' }
];

export const OPPORTUNITY_TYPES: { value: string; label: string }[] = [
  { value: '', label: t('selectType') },
  { value: 'NEW_BUSINESS', label: 'New Business' },
  { value: 'EXISTING_BUSINESS', label: 'Existing Business' },
  { value: 'RENEWAL', label: 'Renewal' },
  { value: 'UPSELL', label: 'Upsell' },
  { value: 'CROSS_SELL', label: 'Cross-sell' }
];

export const OPPORTUNITY_SOURCES: { value: string; label: string }[] = [
  { value: '', label: t('selectSource') },
  { value: 'NONE', label: 'None' },
  { value: 'CALL', label: 'Call' },
  { value: 'EMAIL', label: 'Email' },
  { value: 'EXISTING CUSTOMER', label: 'Existing Customer' },
  { value: 'PARTNER', label: 'Partner' },
  { value: 'PUBLIC RELATIONS', label: 'Public Relations' },
  { value: 'CAMPAIGN', label: 'Campaign' },
  { value: 'WEBSITE', label: 'Website' },
  { value: 'OTHER', label: 'Other' }
];

export const CURRENCY_CODES: { value: string; label: string }[] = [
  { value: '', label: t('selectCurrency') },
  { value: 'USD', label: 'USD - Dollar' },
  { value: 'EUR', label: 'EUR - Euro' },
  { value: 'GBP', label: 'GBP - Pound' },
  { value: 'INR', label: 'INR - Rupee' },
  { value: 'CAD', label: 'CAD - Dollar' },
  { value: 'AUD', label: 'AUD - Dollar' },
  { value: 'JPY', label: 'JPY - Yen' },
  { value: 'CNY', label: 'CNY - Yuan' },
  { value: 'CHF', label: 'CHF - Franc' },
  { value: 'SGD', label: 'SGD - Dollar' },
  { value: 'AED', label: 'AED - Dirham' },
  { value: 'BRL', label: 'BRL - Real' },
  { value: 'MXN', label: 'MXN - Peso' }
];

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  CAD: 'CA$',
  AUD: 'A$',
  JPY: '¥',
  CNY: '¥',
  CHF: 'CHF',
  SGD: 'S$',
  AED: 'د.إ',
  BRL: 'R$',
  MXN: 'MX$'
};
