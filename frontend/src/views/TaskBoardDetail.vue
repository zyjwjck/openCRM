<script setup lang="ts">
/**
 * TaskBoardDetail —— Vue port of
 * `frontend/src/routes/(app)/tasks/board/[boardId]/+page.svelte` + `+page.server.js`.
 *
 * 旧版的 `load()` 在服务端执行：
 *   GET /boards/{id}/           -> 看板本身
 *   GET /boards/{id}/columns/   -> 列（含任务）
 * 表单动作：
 *   ?/createColumn -> POST   /boards/{id}/columns/            { name, color }
 *   ?/createTask   -> POST   /boards/columns/{columnId}/tasks/{ title, description, priority, column }
 *   ?/moveTask     -> PATCH  /boards/tasks/{taskId}/          { column, order }
 *
 * Vue 是纯 SPA：`load()` 翻成组件内的 `loadData()`，form action 翻成直接调用 api ——
 * 请求路径、方法、payload 字段名保持逐字一致。
 *
 * 该页面旧版完全没有 i18n（文案是硬编码英文），这里保持不变。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, RouterLink } from 'vue-router';
import { toast } from 'vue-sonner';
import api, { normalizeError } from '@/api';
import { createLoadTracker } from '@/lib/loading';
import { setPageMeta } from '@/lib/utils';
import Card from '@/components/ui/card/Card.vue';
import CardContent from '@/components/ui/card/CardContent.vue';
import { AlertCircle } from 'lucide-vue-next';

const route = useRoute();

const boardId = computed(() => String(route.params.boardId ?? ''));

const board = ref<any>(null);
const columns = ref<any[]>([]);

/** 加载失败时的应用内错误信息（旧版直接吐 SvelteKit 裸错误页，见 known-fixes #19）。 */
const loadError = ref('');

/** 首屏加载标记：数据到达前为 true。 */
const isLoading = ref(true);
const loadTracker = createLoadTracker();

const showAddColumn = ref(false);
const newColumnName = ref('');
const newColumnColor = ref('#6B7280');

// Track which column is showing the add task form
const addingTaskToColumn = ref<string | null>(null);
const newTaskTitle = ref('');
const newTaskDescription = ref('');
const newTaskPriority = ref('medium');

// Drag and drop state
const draggedTask = ref<any>(null);
const dragOverColumn = ref<string | null>(null);

const priorityColors: Record<string, string> = {
  low: '#10B981',
  medium: '#F59E0B',
  high: '#EF4444',
  urgent: '#7C3AED'
};

function handleDragStart(event: DragEvent, task: any, columnId: string) {
  draggedTask.value = { ...task, sourceColumnId: columnId };
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', task.id);
  }
}

function handleDragOver(event: DragEvent, columnId: string) {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  dragOverColumn.value = columnId;
}

function handleDragLeave() {
  dragOverColumn.value = null;
}

async function handleDrop(event: DragEvent, targetColumnId: string) {
  event.preventDefault();
  dragOverColumn.value = null;

  if (!draggedTask.value) return;

  // Don't do anything if dropped in same column
  if (draggedTask.value.sourceColumnId === targetColumnId) {
    draggedTask.value = null;
    return;
  }

  const taskId = draggedTask.value.id;
  draggedTask.value = null;

  try {
    // Legacy `?/moveTask`: PATCH /boards/tasks/{taskId}/ with { column, order }
    await api.patch(`/boards/tasks/${taskId}/`, { column: targetColumnId, order: 0 });
    await loadData();
  } catch (err) {
    console.error('Failed to move task:', err);
    toast.error(normalizeError(err));
  }
}

function handleDragEnd() {
  draggedTask.value = null;
  dragOverColumn.value = null;
}

function startAddingTask(columnId: string) {
  addingTaskToColumn.value = columnId;
  newTaskTitle.value = '';
  newTaskDescription.value = '';
  newTaskPriority.value = 'medium';
}

function cancelAddingTask() {
  addingTaskToColumn.value = null;
}

function formatDate(date: string | Date | null): string {
  if (!date) return '';
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });
}

// ---------------------------------------------------------------------------
// Legacy server load(), reproduced client-side
// ---------------------------------------------------------------------------

async function loadData() {
  loadTracker.begin();
  try {
    const [boardResponse, columnsResponse] = await Promise.all([
      api.get(`/boards/${boardId.value}/`),
      api.get(`/boards/${boardId.value}/columns/`)
    ]);

    const rawBoard: any = boardResponse;
    const rawColumns: any[] = Array.isArray(columnsResponse)
      ? columnsResponse
      : (columnsResponse?.results || []);

    board.value = {
      id: rawBoard.id,
      name: rawBoard.name,
      description: rawBoard.description,
      isArchived: rawBoard.is_archived,
      owner: rawBoard.owner,
      createdAt: new Date(rawBoard.created_at),
      updatedAt: new Date(rawBoard.updated_at)
    };

    columns.value = rawColumns.map((col: any) => ({
      id: col.id,
      name: col.name,
      order: col.order,
      color: col.color,
      limit: col.limit,
      taskCount: col.task_count,
      tasks: (col.tasks || []).map((task: any) => ({
        id: task.id,
        title: task.title,
        description: task.description,
        order: task.order,
        priority: task.priority,
        dueDate: task.due_date ? new Date(task.due_date) : null,
        completedAt: task.completed_at ? new Date(task.completed_at) : null,
        isCompleted: task.is_completed,
        isOverdue: task.is_overdue,
        assignedTo: task.assigned_to || [],
        accountId: task.account,
        contactId: task.contact,
        opportunityId: task.opportunity
      }))
    }));

    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading board:', err);
    loadError.value = normalizeError(err) || 'Failed to load board';
    isLoading.value = false;
    loadTracker.end(false);
  }
}

onMounted(() => {
  void loadData();
});

// ---------------------------------------------------------------------------
// Legacy form actions
// ---------------------------------------------------------------------------

/** `?/createTask` */
async function handleCreateTask(columnId: string) {
  try {
    await api.post(`/boards/columns/${columnId}/tasks/`, {
      title: newTaskTitle.value,
      description: newTaskDescription.value || '',
      priority: newTaskPriority.value || 'medium',
      column: columnId
    });
    cancelAddingTask();
    await loadData();
  } catch (err) {
    console.error('Error creating task:', err);
    toast.error(normalizeError(err));
  }
}

/** `?/createColumn` */
async function handleCreateColumn() {
  try {
    await api.post(`/boards/${boardId.value}/columns/`, {
      name: newColumnName.value,
      color: newColumnColor.value || '#6B7280'
    });
    showAddColumn.value = false;
    newColumnName.value = '';
    await loadData();
  } catch (err) {
    console.error('Error creating column:', err);
    toast.error(normalizeError(err));
  }
}

// <svelte:head><title> equivalent — the legacy board page had no title of its own.
watch(
  () => board.value?.name,
  (name) => {
    if (name) setPageMeta(`${name} - openCRM`);
  },
  { immediate: true }
);
</script>

<template>
  <!-- 加载失败（看板不存在 / 后端报错）：旧版直接抛 SvelteKit 裸错误页，
       Vue 端在应用外壳内渲染同样的错误信息（known-fixes #19）。 -->
  <div v-if="loadError" class="board-container">
    <header class="board-header">
      <RouterLink to="/tasks" class="back-link">Back to Boards</RouterLink>
    </header>
    <Card class="border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20">
      <CardContent class="flex items-center gap-3 p-4">
        <div
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800"
        >
          <AlertCircle class="h-4 w-4 text-red-600 dark:text-red-300" />
        </div>
        <p class="text-sm font-medium text-red-800 dark:text-red-200">
          {{ loadError }}
        </p>
      </CardContent>
    </Card>
  </div>

  <div v-else-if="!isLoading" class="board-container">
    <header class="board-header">
      <RouterLink to="/tasks" class="back-link">Back to Boards</RouterLink>
      <h1>{{ board?.name }}</h1>
      <p v-if="board?.description" class="board-description">{{ board.description }}</p>
    </header>

    <div class="kanban-board">
      <div
        v-for="column in columns"
        :key="column.id"
        class="kanban-column"
        :class="{ 'drag-over': dragOverColumn === column.id }"
        role="region"
        :aria-label="`${column.name} column`"
        @dragover="handleDragOver($event, column.id)"
        @dragleave="handleDragLeave"
        @drop="handleDrop($event, column.id)"
      >
        <div class="column-header" :style="{ borderTopColor: column.color }">
          <h3>{{ column.name }}</h3>
          <span class="task-count">{{ column.tasks.length }}</span>
        </div>

        <div class="column-tasks">
          <div
            v-for="task in column.tasks"
            :key="task.id"
            class="task-card"
            :class="{ completed: task.isCompleted, overdue: task.isOverdue }"
            role="listitem"
            :aria-label="`Task: ${task.title}`"
            draggable="true"
            @dragstart="handleDragStart($event, task, column.id)"
            @dragend="handleDragEnd"
          >
            <div class="task-title">{{ task.title }}</div>
            <div v-if="task.description" class="task-description">{{ task.description }}</div>
            <div class="task-meta">
              <span
                class="priority-badge"
                :style="{ backgroundColor: priorityColors[task.priority] }"
              >
                {{ task.priority }}
              </span>
              <span v-if="task.dueDate" class="due-date" :class="{ overdue: task.isOverdue }">
                {{ formatDate(task.dueDate) }}
              </span>
            </div>
            <div v-if="task.assignedTo && task.assignedTo.length > 0" class="task-assignees">
              <span
                v-for="assignee in task.assignedTo.slice(0, 3)"
                :key="assignee.user?.email"
                class="assignee-avatar"
                :title="assignee.user?.email"
              >
                {{ assignee.user?.email?.charAt(0).toUpperCase() || '?' }}
              </span>
              <span v-if="task.assignedTo.length > 3" class="assignee-more">
                +{{ task.assignedTo.length - 3 }}
              </span>
            </div>
          </div>

          <form
            v-if="addingTaskToColumn === column.id"
            class="add-task-form"
            @submit.prevent="handleCreateTask(column.id)"
          >
            <input type="hidden" name="columnId" :value="column.id" />
            <input
              type="text"
              name="title"
              :value="newTaskTitle"
              @input="(event: Event) => (newTaskTitle = (event.target as HTMLInputElement).value)"
              placeholder="Task title"
              required
            />
            <textarea
              name="description"
              :value="newTaskDescription"
              @input="(event: Event) => (newTaskDescription = (event.target as HTMLTextAreaElement).value)"
              placeholder="Description (optional)"
              rows="2"
            ></textarea>
            <select
              name="priority"
              :value="newTaskPriority"
              @change="(event: Event) => (newTaskPriority = (event.target as HTMLSelectElement).value)"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
            <div class="form-actions">
              <button type="submit" class="btn-primary">Add Task</button>
              <button type="button" class="btn-secondary" @click="cancelAddingTask">Cancel</button>
            </div>
          </form>
          <button v-else class="add-task-btn" @click="startAddingTask(column.id)">
            + Add Task
          </button>
        </div>
      </div>

      <!-- Add Column -->
      <div class="kanban-column add-column-wrapper">
        <form v-if="showAddColumn" class="add-column-form" @submit.prevent="handleCreateColumn">
          <input
            type="text"
            name="name"
            :value="newColumnName"
            @input="(event: Event) => (newColumnName = (event.target as HTMLInputElement).value)"
            placeholder="Column name"
            required
          />
          <input
            type="color"
            name="color"
            :value="newColumnColor"
            @input="(event: Event) => (newColumnColor = (event.target as HTMLInputElement).value)"
          />
          <div class="form-actions">
            <button type="submit" class="btn-primary">Add</button>
            <button type="button" class="btn-secondary" @click="showAddColumn = false">Cancel</button>
          </div>
        </form>
        <button v-else class="add-column-btn" @click="showAddColumn = true">
          + Add Column
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .board-container {
    padding: 1.5rem;
    height: 100vh;
    display: flex;
    flex-direction: column;
    background: #f4f5f7;
  }

  .board-header {
    margin-bottom: 1.5rem;
  }

  .back-link {
    color: #5e6c84;
    text-decoration: none;
    font-size: 0.9rem;
    display: inline-block;
    margin-bottom: 0.5rem;
  }

  .back-link:hover {
    color: #0079bf;
  }

  .board-header h1 {
    font-size: 1.8rem;
    font-weight: 700;
    color: #172b4d;
    margin: 0;
  }

  .board-description {
    color: #5e6c84;
    margin-top: 0.5rem;
    font-size: 0.95rem;
  }

  .kanban-board {
    display: flex;
    gap: 1rem;
    flex: 1;
    overflow-x: auto;
    padding-bottom: 1rem;
  }

  .kanban-column {
    flex: 0 0 300px;
    background: #ebecf0;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    max-height: calc(100vh - 180px);
  }

  .kanban-column.drag-over {
    background: #deebff;
  }

  .column-header {
    padding: 0.75rem 1rem;
    border-top: 3px solid #6b7280;
    border-radius: 8px 8px 0 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .column-header h3 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: #172b4d;
  }

  .task-count {
    background: #dfe1e6;
    color: #5e6c84;
    padding: 0.15rem 0.5rem;
    border-radius: 10px;
    font-size: 0.8rem;
    font-weight: 600;
  }

  .column-tasks {
    padding: 0.5rem;
    overflow-y: auto;
    flex: 1;
  }

  .task-card {
    background: #fff;
    border-radius: 6px;
    padding: 0.75rem;
    margin-bottom: 0.5rem;
    box-shadow: 0 1px 3px rgba(9, 30, 66, 0.13);
    cursor: grab;
    transition:
      box-shadow 0.15s,
      transform 0.1s;
  }

  .task-card:hover {
    box-shadow: 0 4px 8px rgba(9, 30, 66, 0.2);
  }

  .task-card:active {
    cursor: grabbing;
    transform: rotate(2deg);
  }

  .task-card.completed {
    opacity: 0.7;
  }

  .task-card.overdue {
    border-left: 3px solid #ef4444;
  }

  .task-title {
    font-size: 0.95rem;
    font-weight: 500;
    color: #172b4d;
    margin-bottom: 0.5rem;
  }

  .task-description {
    font-size: 0.85rem;
    color: #5e6c84;
    margin-bottom: 0.5rem;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .task-meta {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }

  .priority-badge {
    font-size: 0.7rem;
    padding: 0.15rem 0.4rem;
    border-radius: 3px;
    color: #fff;
    font-weight: 600;
    text-transform: uppercase;
  }

  .due-date {
    font-size: 0.8rem;
    color: #5e6c84;
  }

  .due-date.overdue {
    color: #ef4444;
    font-weight: 600;
  }

  .task-assignees {
    display: flex;
    gap: 0.25rem;
  }

  .assignee-avatar {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: #0079bf;
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.7rem;
    font-weight: 600;
  }

  .assignee-more {
    font-size: 0.75rem;
    color: #5e6c84;
    display: flex;
    align-items: center;
  }

  .add-task-btn,
  .add-column-btn {
    width: 100%;
    padding: 0.75rem;
    background: transparent;
    border: none;
    color: #5e6c84;
    font-size: 0.9rem;
    cursor: pointer;
    text-align: left;
    border-radius: 4px;
    transition:
      background 0.15s,
      color 0.15s;
  }

  .add-task-btn:hover,
  .add-column-btn:hover {
    background: #dfe1e6;
    color: #172b4d;
  }

  .add-task-form,
  .add-column-form {
    background: #fff;
    border-radius: 6px;
    padding: 0.75rem;
    box-shadow: 0 1px 3px rgba(9, 30, 66, 0.13);
  }

  .add-task-form input[type='text'],
  .add-task-form textarea,
  .add-task-form select,
  .add-column-form input[type='text'] {
    width: 100%;
    padding: 0.5rem;
    border: 2px solid #dfe1e6;
    border-radius: 4px;
    font-size: 0.9rem;
    margin-bottom: 0.5rem;
    box-sizing: border-box;
  }

  .add-task-form input:focus,
  .add-task-form textarea:focus,
  .add-task-form select:focus,
  .add-column-form input:focus {
    outline: none;
    border-color: #0079bf;
  }

  .add-column-form input[type='color'] {
    width: 40px;
    height: 32px;
    border: none;
    cursor: pointer;
    margin-bottom: 0.5rem;
  }

  .form-actions {
    display: flex;
    gap: 0.5rem;
  }

  .btn-primary {
    background: #0079bf;
    color: #fff;
    border: none;
    padding: 0.5rem 1rem;
    border-radius: 4px;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.15s;
  }

  .btn-primary:hover {
    background: #026aa7;
  }

  .btn-secondary {
    background: transparent;
    color: #5e6c84;
    border: none;
    padding: 0.5rem 1rem;
    font-size: 0.85rem;
    cursor: pointer;
    transition: background 0.15s;
  }

  .btn-secondary:hover {
    background: #dfe1e6;
  }

  .add-column-wrapper {
    background: transparent;
    flex: 0 0 280px;
  }
</style>
