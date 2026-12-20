import { tv } from 'tailwind-variants';

/**
 * progressVariants copied verbatim from legacy
 * `frontend/src/lib/components/ui/progress/progress.svelte`.
 */
export const progressVariants = tv({
  slots: {
    root: 'bg-primary/20 relative h-2 w-full overflow-hidden rounded-full',
    indicator: 'bg-primary h-full w-full flex-1 transition-all',
  },
});
