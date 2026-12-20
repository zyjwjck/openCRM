/**
 * Table helper utilities for CRM-style inline editing tables
 * @module lib/utils/table-helpers
 */

/** Select option with an optional i18n key used to localize the label. */
interface LabeledOption {
  value: string;
  label?: string;
  labelKey?: string;
  color?: string;
}

/** Column configuration persisted to localStorage. */
interface ColumnConfig {
  key: string;
  label: string;
  visible: boolean;
  canHide: boolean;
}

/**
 * Get style classes for a select option
 * @param value - Current value
 * @param options - Available options
 * @returns Tailwind CSS classes
 */
export function getOptionStyle(
  value: string | null | undefined,
  options: LabeledOption[]
): string {
  const option = options.find((o) => o.value === value);
  return option?.color ?? 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]';
}

/**
 * Get display label for a select option
 * @param value - Current value
 * @param options - Available options
 * @param translate - i18n function for labelKey
 * @returns Display label
 */
export function getOptionLabel(
  value: string | null | undefined,
  options: LabeledOption[],
  translate?: (key: string) => string
): string {
  const option = options.find((o) => o.value === value);
  if (!option) return value ?? '';
  if (option.labelKey && translate) return translate(option.labelKey);
  return option.label ?? value ?? '';
}

/**
 * Get the background color class (first part of color string)
 * @param value - Current value
 * @param options - Available options
 * @returns Background color class
 */
export function getOptionBgColor(
  value: string | null | undefined,
  options: LabeledOption[]
): string {
  const style = getOptionStyle(value, options);
  return style.split(' ')[0] ?? 'bg-gray-100';
}

/**
 * Create a column config for localStorage persistence
 * @param key - Column key
 * @param label - Column label
 * @param visible - Whether column is visible
 * @param canHide - Whether column can be hidden
 */
export function createColumnConfig(
  key: string,
  label: string,
  visible = true,
  canHide = true
): ColumnConfig {
  return { key, label, visible, canHide };
}

/**
 * Load column config from localStorage
 * @param storageKey - localStorage key
 * @param defaultColumns - Default columns
 */
export function loadColumnConfig(
  storageKey: string,
  defaultColumns: ColumnConfig[]
): ColumnConfig[] {
  if (typeof window === 'undefined') return defaultColumns;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved) as { key: string; visible: boolean }[];
      return defaultColumns.map((def) => {
        const savedCol = parsed.find((p) => p.key === def.key);
        return savedCol ? { ...def, visible: savedCol.visible } : def;
      });
    }
  } catch (e) {
    console.error('Failed to load column config:', e);
  }
  return defaultColumns;
}

/**
 * Save column config to localStorage
 * @param storageKey - localStorage key
 * @param columns - Column config
 */
export function saveColumnConfig(
  storageKey: string,
  columns: { key: string; visible: boolean }[]
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(columns));
  } catch (e) {
    console.error('Failed to save column config:', e);
  }
}

/**
 * Toggle column visibility
 * @param columns - Current columns
 * @param key - Column key to toggle
 */
export function toggleColumnVisibility(
  columns: { key: string; visible: boolean; canHide: boolean }[],
  key: string
): { key: string; visible: boolean; canHide: boolean }[] {
  return columns.map((col) => {
    if (col.key === key && col.canHide) {
      return { ...col, visible: !col.visible };
    }
    return col;
  });
}

/**
 * Get visible column count
 * @param columns - Columns
 */
export function getVisibleColumnCount(columns: { visible: boolean }[]): {
  visible: number;
  total: number;
} {
  return {
    visible: columns.filter((c) => c.visible).length,
    total: columns.length
  };
}

// Common status options for CRM entities - Using design system tokens
// Must match Django LEAD_STATUS: assigned, in process, converted, recycled, closed
export const leadStatusOptions = [
  {
    value: 'ASSIGNED',
    label: 'Assigned',
    labelKey: 'statusAssigned',
    color: 'bg-[var(--stage-new-bg)] text-[var(--stage-new)] dark:bg-[var(--stage-new)]/15'
  },
  {
    value: 'IN_PROCESS',
    label: 'In Process',
    labelKey: 'statusInProcess',
    color: 'bg-[var(--stage-contacted-bg)] text-[var(--stage-contacted)] dark:bg-[var(--stage-contacted)]/15'
  },
  {
    value: 'CONVERTED',
    label: 'Converted',
    labelKey: 'statusConverted',
    color: 'bg-[var(--stage-won-bg)] text-[var(--stage-won)] dark:bg-[var(--stage-won)]/15'
  },
  {
    value: 'RECYCLED',
    label: 'Recycled',
    labelKey: 'statusRecycled',
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15'
  },
  {
    value: 'CLOSED',
    label: 'Closed',
    labelKey: 'statusClosed',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  }
];

// Lead temperature ratings - using design system tokens
export const leadRatingOptions = [
  {
    value: 'A',
    label: 'A - High Value',
    labelKey: 'ratingA',
    color: 'bg-[var(--lead-hot-bg)] text-[var(--lead-hot)] dark:bg-[var(--lead-hot)]/15'
  },
  {
    value: 'B',
    label: 'B - Potential',
    labelKey: 'ratingB',
    color: 'bg-[var(--lead-warm-bg)] text-[var(--lead-warm)] dark:bg-[var(--lead-warm)]/15'
  },
  {
    value: 'C',
    label: 'C - Watching',
    labelKey: 'ratingC',
    color: 'bg-[var(--lead-cold-bg)] text-[var(--lead-cold)] dark:bg-[var(--lead-cold)]/15'
  },
  {
    value: 'D',
    label: 'D - Low Value',
    labelKey: 'ratingD',
    color: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
  }
];

// Priority options - `labelKey` lets tables/filters render the current language,
// `label` remains the language-neutral English fallback.
export const priorityOptions = [
  {
    value: 'URGENT',
    label: 'Urgent',
    labelKey: 'priorityUrgent',
    color: 'bg-[var(--priority-urgent-bg)] text-[var(--priority-urgent)] dark:bg-[var(--priority-urgent)]/15'
  },
  {
    value: 'HIGH',
    label: 'High',
    labelKey: 'priorityHigh',
    color: 'bg-[var(--priority-high-bg)] text-[var(--priority-high)] dark:bg-[var(--priority-high)]/15'
  },
  {
    value: 'NORMAL',
    label: 'Normal',
    labelKey: 'priorityNormal',
    color: 'bg-[var(--priority-medium-bg)] text-[var(--priority-medium)] dark:bg-[var(--priority-medium)]/15'
  },
  {
    value: 'MEDIUM',
    label: 'Medium',
    labelKey: 'priorityMedium',
    color: 'bg-[var(--priority-medium-bg)] text-[var(--priority-medium)] dark:bg-[var(--priority-medium)]/15'
  },
  {
    value: 'LOW',
    label: 'Low',
    labelKey: 'priorityLow',
    color: 'bg-[var(--priority-low-bg)] text-[var(--priority-low)] dark:bg-[var(--priority-low)]/15'
  }
];

// Task status options - using design system tokens
export const taskStatusOptions = [
  {
    value: 'NOT STARTED',
    label: 'Not Started',
    labelKey: 'statusNotStarted',
    color: 'bg-[var(--task-upcoming-bg)] text-[var(--task-upcoming)] dark:bg-[var(--task-upcoming)]/15'
  },
  {
    value: 'IN PROGRESS',
    label: 'In Progress',
    labelKey: 'statusInProgress',
    color: 'bg-[var(--task-due-today-bg)] text-[var(--task-due-today)] dark:bg-[var(--task-due-today)]/15'
  },
  {
    value: 'PENDING',
    label: 'Pending',
    labelKey: 'statusPending',
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15'
  },
  {
    value: 'COMPLETED',
    label: 'Completed',
    labelKey: 'statusCompleted',
    color: 'bg-[var(--task-completed-bg)] text-[var(--task-completed)] dark:bg-[var(--task-completed)]/15'
  },
  {
    value: 'DEFERRED',
    label: 'Deferred',
    labelKey: 'statusDeferred',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  }
];

// Case status options - using design system tokens
export const caseStatusOptions = [
  {
    value: 'New',
    label: 'New',
    labelKey: 'statusNew',
    color: 'bg-[var(--stage-new-bg)] text-[var(--stage-new)] dark:bg-[var(--stage-new)]/15'
  },
  {
    value: 'Assigned',
    label: 'Assigned',
    labelKey: 'statusAssigned',
    color: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15'
  },
  {
    value: 'Pending',
    label: 'Pending',
    labelKey: 'statusPending',
    color: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)] dark:bg-[var(--stage-negotiation)]/15'
  },
  {
    value: 'Closed',
    label: 'Closed',
    labelKey: 'statusClosed',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  },
  {
    value: 'Rejected',
    label: 'Rejected',
    labelKey: 'statusRejected',
    color: 'bg-[var(--stage-lost-bg)] text-[var(--stage-lost)] dark:bg-[var(--stage-lost)]/15'
  },
  {
    value: 'Duplicate',
    label: 'Duplicate',
    labelKey: 'statusDuplicate',
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15'
  }
];

// Case type options - using design system tokens
export const caseTypeOptions = [
  {
    value: 'Question',
    label: 'Question',
    labelKey: 'caseTypeQuestion',
    color: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15'
  },
  {
    value: 'Incident',
    label: 'Incident',
    labelKey: 'caseTypeIncident',
    color: 'bg-[var(--color-primary-light)] text-[var(--color-primary-default)] dark:bg-[var(--color-primary-default)]/15'
  },
  {
    value: 'Problem',
    label: 'Problem',
    labelKey: 'caseTypeProblem',
    color: 'bg-[var(--stage-lost-bg)] text-[var(--stage-lost)] dark:bg-[var(--stage-lost)]/15'
  }
];

// Case priority options - using design system tokens
export const casePriorityOptions = [
  {
    value: 'Low',
    label: 'Low',
    labelKey: 'priorityLow',
    color: 'bg-[var(--priority-low-bg)] text-[var(--priority-low)] dark:bg-[var(--priority-low)]/15'
  },
  {
    value: 'Normal',
    label: 'Normal',
    labelKey: 'priorityNormal',
    color: 'bg-[var(--priority-medium-bg)] text-[var(--priority-medium)] dark:bg-[var(--priority-medium)]/15'
  },
  {
    value: 'High',
    label: 'High',
    labelKey: 'priorityHigh',
    color: 'bg-[var(--priority-high-bg)] text-[var(--priority-high)] dark:bg-[var(--priority-high)]/15'
  },
  {
    value: 'Urgent',
    label: 'Urgent',
    labelKey: 'priorityUrgent',
    color: 'bg-[var(--priority-urgent-bg)] text-[var(--priority-urgent)] dark:bg-[var(--priority-urgent)]/15'
  }
];

// Account status options - using design system tokens
export const accountStatusOptions = [
  {
    value: 'ACTIVE',
    label: 'Active',
    labelKey: 'statusActive',
    color: 'bg-[var(--color-success-light)] text-[var(--color-success-default)] dark:bg-[var(--color-success-default)]/15'
  },
  {
    value: 'INACTIVE',
    label: 'Inactive',
    labelKey: 'statusInactive',
    color: 'bg-[var(--surface-sunken)] text-[var(--text-secondary)]'
  },
  {
    value: 'PENDING',
    label: 'Pending',
    labelKey: 'statusPending',
    color: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)] dark:bg-[var(--stage-negotiation)]/15'
  }
];

// Opportunity stage options - using design system tokens
export const opportunityStageOptions = [
  {
    value: 'PROSPECTING',
    label: 'Prospecting',
    color: 'bg-[var(--stage-new-bg)] text-[var(--stage-new)] dark:bg-[var(--stage-new)]/15'
  },
  {
    value: 'QUALIFICATION',
    label: 'Qualification',
    color: 'bg-[var(--stage-qualified-bg)] text-[var(--stage-qualified)] dark:bg-[var(--stage-qualified)]/15'
  },
  {
    value: 'PROPOSAL',
    label: 'Proposal',
    color: 'bg-[var(--stage-proposal-bg)] text-[var(--stage-proposal)] dark:bg-[var(--stage-proposal)]/15'
  },
  {
    value: 'NEGOTIATION',
    label: 'Negotiation',
    color: 'bg-[var(--stage-negotiation-bg)] text-[var(--stage-negotiation)] dark:bg-[var(--stage-negotiation)]/15'
  },
  {
    value: 'CLOSED_WON',
    label: 'Closed Won',
    color: 'bg-[var(--stage-won-bg)] text-[var(--stage-won)] dark:bg-[var(--stage-won)]/15'
  },
  {
    value: 'CLOSED_LOST',
    label: 'Closed Lost',
    color: 'bg-[var(--stage-lost-bg)] text-[var(--stage-lost)] dark:bg-[var(--stage-lost)]/15'
  }
];
