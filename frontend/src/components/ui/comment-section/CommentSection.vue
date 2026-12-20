<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue';
import { toast } from 'vue-sonner';
import { MessageSquare, Send, Trash2, Loader2, ChevronDown, ChevronUp } from 'lucide-vue-next';
import Button from '@/components/ui/button/Button.vue';
import Textarea from '@/components/ui/textarea/Textarea.vue';
import AlertDialog from '@/components/ui/alert-dialog/AlertDialog.vue';
import { formatRelativeDate, getInitials } from '@/lib/formatting';
import { t, getCurrentLanguage } from '@/lib/i18n';
import api from '@/api';

type EntityType = 'leads' | 'accounts' | 'contacts' | 'opportunity' | 'cases' | 'tasks';

interface CommentUser {
  id: string;
  user_details?: { email?: string };
}
interface CommentItem {
  id: string;
  comment: string;
  commented_on: string;
  commented_by?: CommentUser;
}

const props = withDefaults(defineProps<{
  entityId: string;
  entityType: EntityType;
  initialComments?: CommentItem[];
  currentUserEmail?: string;
  isAdmin?: boolean;
  initialDisplayCount?: number;
  showAddComment?: boolean;
}>(), {
  initialComments: () => [],
  currentUserEmail: '',
  isAdmin: false,
  initialDisplayCount: 5,
  showAddComment: true,
});

// Reactive language tracking
const currentLang = ref(getCurrentLanguage());
function handleLanguageStorage(e: StorageEvent) {
  if (e.key === 'language') currentLang.value = e.newValue || 'en';
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleLanguageStorage);
  onUnmounted(() => window.removeEventListener('storage', handleLanguageStorage));
}

// State
const comments = ref<CommentItem[]>([]);
const showAllComments = ref(false);
const newComment = ref('');
const isSubmitting = ref(false);
const deletingCommentId = ref<string | null>(null);
const deleteDialogOpen = ref(false);
const commentToDelete = ref<CommentItem | null>(null);

// Sync with initialComments prop changes.
// The server list is the source of truth, but a comment that was just posted
// optimistically is not in it yet — that one has to survive the re-sync,
// otherwise it would blink out of the drawer.
watch(
  () => props.initialComments,
  (next) => {
    const incoming = next ?? [];
    const incomingIds = new Set(incoming.map((c) => c.id));
    const pending = comments.value.filter((c) => !incomingIds.has(c.id));
    comments.value = [...pending, ...incoming];
  },
  { immediate: true, deep: true }
);

// Derived
const displayedComments = computed(() =>
  showAllComments.value ? comments.value : comments.value.slice(0, props.initialDisplayCount)
);
const hasMoreComments = computed(() => comments.value.length > props.initialDisplayCount);
const hiddenCount = computed(() => comments.value.length - props.initialDisplayCount);

// The Vue api default export is a bare axios client (no per-entity modules), so
// map the legacy `api.leads.addComment(...)` style calls to their REST endpoints.
// The opportunity prefix is plural on the backend (`/api/opportunities/`),
// even though the legacy entity type is called "opportunity".
const entityPaths: Record<EntityType, string> = {
  leads: 'leads',
  accounts: 'accounts',
  contacts: 'contacts',
  opportunity: 'opportunities',
  cases: 'cases',
  tasks: 'tasks',
};
function getApiPath() {
  return entityPaths[props.entityType];
}

// Check if user can delete a comment (by email match)
function canDeleteComment(comment: CommentItem) {
  if (props.isAdmin) return true;
  const commentEmail = comment.commented_by?.user_details?.email;
  return Boolean(commentEmail && props.currentUserEmail && commentEmail === props.currentUserEmail);
}

// Get commenter display name from email
function getCommenterName(comment: CommentItem) {
  const email = comment.commented_by?.user_details?.email;
  if (!email) return 'Unknown';
  // Extract name from email (before @)
  return email.split('@')[0].replace(/[._]/g, ' ');
}

// Get commenter initials
function getCommenterInitials(comment: CommentItem) {
  const name = getCommenterName(comment);
  return getInitials(name);
}

// Get avatar background color based on user id
function getAvatarColor(comment: CommentItem) {
  const colors = [
    'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
    'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
    'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
    'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300',
    'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
    'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300'
  ];
  const id = comment.commented_by?.id || '';
  const hash = id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return colors[hash % colors.length];
}

// Add comment handler
async function handleAddComment() {
  if (!newComment.value.trim() || isSubmitting.value) return;

  const commentText = newComment.value.trim();
  isSubmitting.value = true;

  // Create optimistic comment
  const tempId = `temp-${Date.now()}`;
  const optimisticComment: CommentItem = {
    id: tempId,
    comment: commentText,
    commented_on: new Date().toISOString(),
    commented_by: {
      id: tempId,
      user_details: { email: props.currentUserEmail || 'You' }
    }
  };

  // Optimistic update - prepend new comment
  comments.value = [optimisticComment, ...comments.value];
  newComment.value = '';

  try {
    const result = await api.post<{ comment?: CommentItem }>(
      `/${getApiPath()}/comment/${props.entityId}/`,
      { comment: commentText }
    );

    // Replace temp comment with real one if response contains it
    if (result?.comment?.id) {
      comments.value = comments.value.map((c) => (c.id === tempId ? result.comment! : c));
    }

    toast.success(t('commentAdded'));
  } catch (err) {
    // Revert on error
    comments.value = comments.value.filter((c) => c.id !== tempId);
    newComment.value = commentText; // Restore the text
    console.error('Failed to add comment:', err);
    toast.error(err instanceof Error ? err.message : t('failedToAddComment'));
  } finally {
    isSubmitting.value = false;
  }
}

// Delete confirmation
function confirmDelete(comment: CommentItem) {
  commentToDelete.value = comment;
  deleteDialogOpen.value = true;
}

// Delete comment handler
async function handleDeleteComment() {
  if (!commentToDelete.value || deletingCommentId.value) return;

  const commentId = commentToDelete.value.id;
  deletingCommentId.value = commentId;
  deleteDialogOpen.value = false;

  // Store for rollback
  const originalComments = [...comments.value];

  // Optimistic remove
  comments.value = comments.value.filter((c) => c.id !== commentId);

  try {
    await api.delete(`/${getApiPath()}/comment/${commentId}/`);
    toast.success(t('commentDeleted'));
  } catch (err) {
    // Revert on error
    comments.value = originalComments;
    console.error('Failed to delete comment:', err);
    toast.error(err instanceof Error ? err.message : t('failedToDeleteComment'));
  } finally {
    deletingCommentId.value = null;
    commentToDelete.value = null;
  }
}

// Handle keyboard submit
function handleKeyDown(event: KeyboardEvent) {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    handleAddComment();
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Header -->
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-400">
        <MessageSquare class="h-4 w-4" />
        <span>{{ t('comments', undefined, currentLang) }}</span>
        <span v-if="comments.length > 0" class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-400">
          {{ comments.length }}
        </span>
      </div>
    </div>

    <!-- Add Comment Form -->
    <div v-if="showAddComment" class="space-y-3">
      <div class="relative">
        <Textarea
          v-model="newComment"
          :placeholder="t('write_a_comment', undefined, currentLang)"
          @keydown="handleKeyDown"
          class="min-h-[80px] resize-none pr-4 pb-8"
          :disabled="isSubmitting"
        />
        <div class="absolute bottom-2 left-3 right-3 flex items-center justify-between">
          <span class="text-[10px] text-gray-400 dark:text-gray-500">
            <template v-if="newComment.trim()">
              Press <kbd class="rounded border border-gray-200 bg-gray-50 px-1 py-0.5 text-[10px] font-medium dark:border-gray-700 dark:bg-gray-800">Ctrl</kbd>+<kbd class="rounded border border-gray-200 bg-gray-50 px-1 py-0.5 text-[10px] font-medium dark:border-gray-700 dark:bg-gray-800">Enter</kbd> to send
            </template>
          </span>
          <Button
            size="sm"
            @click="handleAddComment"
            :disabled="!newComment.trim() || isSubmitting"
            class="h-7 gap-1.5 px-3 text-xs"
          >
            <Loader2 v-if="isSubmitting" class="h-3 w-3 animate-spin" />
            <Send v-else class="h-3 w-3" />
            {{ t('send', undefined, currentLang) }}
          </Button>
        </div>
      </div>
    </div>

    <!-- Comments List -->
    <div v-if="comments.length === 0" class="flex flex-col items-center justify-center rounded-lg border border-dashed border-gray-200 py-8 dark:border-gray-800">
      <div class="flex h-12 w-12 items-center justify-center rounded-full bg-gray-50 dark:bg-gray-900">
        <MessageSquare class="h-5 w-5 text-gray-400 dark:text-gray-600" />
      </div>
      <p class="mt-3 text-sm font-medium text-gray-500 dark:text-gray-400">{{ t('no_comments_yet', undefined, currentLang) }}</p>
      <p class="mt-1 text-xs text-gray-400 dark:text-gray-500">{{ t('be_the_first_to_comment', undefined, currentLang) }}</p>
    </div>
    <div v-else class="space-y-1">
      <div
        v-for="comment in displayedComments"
        :key="comment.id"
        class="group relative rounded-lg border border-transparent px-3 py-3 transition-colors hover:border-gray-100 hover:bg-gray-50/50 dark:hover:border-gray-800 dark:hover:bg-gray-900/30"
      >
        <div class="flex gap-3">
          <!-- Avatar -->
          <div
            :class="`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold uppercase ${getAvatarColor(comment)}`"
          >
            {{ getCommenterInitials(comment) }}
          </div>

          <!-- Content -->
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium text-gray-900 dark:text-gray-100">
                {{ getCommenterName(comment) }}
              </span>
              <span class="text-xs text-gray-400 dark:text-gray-500">
                {{ formatRelativeDate(comment.commented_on) }}
              </span>
            </div>

            <p class="mt-1 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-400">
              {{ comment.comment }}
            </p>
          </div>

          <!-- Delete button -->
          <button
            v-if="canDeleteComment(comment)"
            type="button"
            @click="confirmDelete(comment)"
            class="absolute right-2 top-2 rounded-md p-1.5 text-gray-400 opacity-0 transition-all hover:bg-red-50 hover:text-red-500 group-hover:opacity-100 dark:hover:bg-red-950/50 dark:hover:text-red-400"
            :disabled="deletingCommentId === comment.id"
            title="Delete comment"
          >
            <Loader2 v-if="deletingCommentId === comment.id" class="h-4 w-4 animate-spin" />
            <Trash2 v-else class="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>

    <!-- Show More/Less Toggle -->
    <button
      v-if="hasMoreComments"
      type="button"
      @click="showAllComments = !showAllComments"
      class="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 py-2 text-sm font-medium text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900 dark:border-gray-800 dark:text-gray-400 dark:hover:border-gray-700 dark:hover:bg-gray-900 dark:hover:text-gray-200"
    >
      <template v-if="showAllComments">
        <ChevronUp class="h-4 w-4" />
        {{ t('show_less', undefined, currentLang) }}
      </template>
      <template v-else>
        <ChevronDown class="h-4 w-4" />
        {{ t('view_all', undefined, currentLang) }} {{ comments.length }} {{ t('comments', undefined, currentLang) }}
      </template>
    </button>
  </div>

  <!-- Delete confirmation dialog -->
  <AlertDialog part="root" v-model:open="deleteDialogOpen">
    <AlertDialog part="content">
      <AlertDialog part="header">
        <AlertDialog part="title">Delete comment</AlertDialog>
        <AlertDialog part="description">Are you sure you want to delete this comment? This action cannot be undone.</AlertDialog>
      </AlertDialog>
      <AlertDialog part="footer">
        <AlertDialog part="cancel">Cancel</AlertDialog>
        <AlertDialog part="action" @click="handleDeleteComment">Delete</AlertDialog>
      </AlertDialog>
    </AlertDialog>
  </AlertDialog>
</template>
