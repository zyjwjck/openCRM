<script setup lang="ts">
/**
 * Users & Teams —— 旧版
 * `frontend/src/routes/(app)/users/+page.svelte` + `+page.server.js` 的 Vue 版。
 *
 * 旧版 `load()` 在服务端并行调用 `/users/` 与 `/teams/`，再把 active/inactive
 * profile 合并、推导团队归属；Vue 是纯 SPA，同样的端点、同样的整形逻辑改在
 * 客户端的 `loadData()` 中执行。
 *
 * 旧版 form action（`?/add_user`、`?/create_team`、`?/update_team`、
 * `?/delete_team`、`?/remove_user`、`?/activate_user`）改为直接调用同一批
 * Django 端点，payload 字段名与成功/失败文案逐字沿用。
 */
import { computed, onMounted, ref, watch } from 'vue';
import {
  Users,
  UsersRound,
  User as UserIcon,
  Shield,
  Edit,
  Plus,
  Trash2,
  AlertCircle,
  UserCheck,
  Pencil,
} from 'lucide-vue-next';
import { toast } from 'vue-sonner';
import {
  Button,
  Input,
  Label,
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Avatar,
  Table,
  Tabs,
  AlertDialog,
  Dialog,
  DialogParts,
} from '@/components/ui';
import EditableMultiSelect from '@/components/ui/editable-field/EditableMultiSelect.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import api, { normalizeError } from '@/api';
import { t, lang } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { formatDate, getInitials } from '@/lib/formatting';
import { createLoadTracker } from '@/lib/loading';
import { decodeJwtPayload } from '@/lib/jwt';
import { LS } from '@/lib/storage-keys';

/** Reactive translation helper: re-renders when the UI language changes. */
const tr = (key: string, params?: Record<string, string | number>) => t(key, params, lang.value);

interface UserRow {
  /** Django User id —— PATCH /user/{id}/ 、/user/{id}/status/ 、/user/{id}/password/ */
  id: string | number;
  /** Profile id —— 团队成员（assign_users）使用 */
  profileId: string;
  odId: string;
  name: string;
  email: string;
  username: string;
  role: string;
  teamIds: string[];
  teamNames: string[];
  joined: string;
  avatar: string;
  isSelf: boolean;
  isActive: boolean;
}

interface TeamRow {
  id: string;
  name: string;
  description?: string;
  users?: any[];
  userIds: string[];
  created_at?: string;
}

/**
 * 旧版 `apiRequest()` 的错误提取规则：
 * `errorData.errors || errorData.error || response.statusText`。
 * Vue 的 `api` 客户端用 axios，这里按同样的优先级还原文案。
 */
function extractApiError(err: unknown): string {
  const ax = err as { response?: { data?: Record<string, unknown>; statusText?: string } };
  const data = ax?.response?.data;
  if (data) {
    if (typeof data.errors === 'string') return data.errors;
    if (typeof data.error === 'string') return data.error;
  }
  return normalizeError(err);
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const loadTracker = createLoadTracker();
const isLoading = ref(true);
const pageError = ref('');
const rawUsers = ref<any[]>([]);
const rawTeams = ref<TeamRow[]>([]);
const isAdmin = ref(false);
const activeTab = ref('users');

/** 当前登录用户（JWT 优先，localStorage 兜底）—— 对应旧版 `locals.user`。 */
const loggedInUserId = ref('');
const loggedInEmail = ref('');

function readSessionUser() {
  const token = localStorage.getItem(LS.ACCESS_TOKEN);
  const payload = decodeJwtPayload(token);
  let id = payload?.user_id != null ? String(payload.user_id) : '';
  let email = payload?.user_email || '';
  if (!id || !email) {
    try {
      const stored = JSON.parse(localStorage.getItem(LS.USER) || 'null');
      if (stored) {
        if (!id && stored.id != null) id = String(stored.id);
        if (!email && stored.email) email = String(stored.email);
      }
    } catch {
      /* localStorage 里没有可用的用户信息 —— 交由后端判定权限 */
    }
  }
  loggedInUserId.value = id;
  loggedInEmail.value = email;
}

/** 旧版 `+page.server.js` load() 的数据整形，逐字照搬。 */
const users = computed<UserRow[]>(() =>
  (rawUsers.value || []).map((u: any) => ({
    id: u.user.id,
    profileId: u.profileId,
    odId: u.profile?.id || u.odId,
    name: u.user.name || u.user.email,
    email: u.user.email,
    username: u.username,
    role: u.role,
    teamIds: u.teamIds || [],
    teamNames: u.teamNames || [],
    joined: u.profile?.created_at
      ? typeof u.profile.created_at === 'string'
        ? u.profile.created_at.slice(0, 10)
        : new Date(u.profile.created_at).toISOString().slice(0, 10)
      : '',
    avatar: u.profile?.profile_photo || '',
    isSelf: String(loggedInUserId.value) === String(u.user.id),
    isActive: u.isActive,
  })),
);

const teams = computed<TeamRow[]>(() => rawTeams.value || []);

/** 团队分配下拉的可选项（仅活跃用户）。 */
const availableUsers = computed(() =>
  users.value
    .filter((u) => u.isActive)
    .map((u) => ({ id: u.odId, name: u.name, email: u.email })),
);

/** 用户编辑下拉的团队选项。 */
const teamOptions = computed(() => teams.value.map((tm) => ({ id: tm.id, name: tm.name })));

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------
const userDialogOpen = ref(false);
const editingUser = ref<UserRow | null>(null);

const teamDialogOpen = ref(false);
const editingTeam = ref<TeamRow | null>(null);
const isTeamLoading = ref(false);

// Add user form
const addUserEmail = ref('');
const addUserRole = ref('USER');

// Team form
const formName = ref('');
const formDescription = ref('');
const formUsers = ref<string[]>([]);

// User edit form
const formUsername = ref('');
const formEmail = ref('');
const formRole = ref('USER');
const formTeamIds = ref<string[]>([]);
const formIsActive = ref(true);
const formPassword = ref('');
const formConfirmPassword = ref('');
const passwordError = ref('');
const submitting = ref(false);

const isEditingTeam = computed(() => !!editingTeam.value?.id);
const teamTitleKey = computed(() => (isEditingTeam.value ? 'editTeam' : 'createTeamTitle'));
const teamDescriptionKey = computed(() =>
  isEditingTeam.value ? 'editTeamDescription' : 'createTeamDescription',
);
const teamSubmitKey = computed(() => (isEditingTeam.value ? 'saveChanges' : 'createTeamTitle'));

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------
async function loadData() {
  loadTracker.begin();
  try {
    const [usersData, teamsData] = await Promise.all([
      api.get('/users/'),
      // 旧版：teams 请求失败时降级为空列表，不影响用户列表
      api.get('/teams/').catch(() => ({ teams: [] })),
    ]);

    const activeUsers: any[] = usersData?.active_users?.active_users || [];
    const inactiveUsers: any[] = usersData?.inactive_users?.inactive_users || [];
    const teamsList: any[] = teamsData?.teams || [];

    // 当前用户的 profile —— 旧版用 user_details.id / user_details.email 匹配
    const currentUserProfile = activeUsers.find(
      (p: any) =>
        String(p.user_details?.id) === loggedInUserId.value ||
        p.user_details?.email === loggedInEmail.value,
    );
    const admin = currentUserProfile?.role === 'ADMIN' || currentUserProfile?.is_organization_admin;
    isAdmin.value = !!admin;

    if (!admin) {
      pageError.value = 'You do not have permission to access this page';
      isLoading.value = false;
      loadTracker.end(false);
      return;
    }

    const organizationId = localStorage.getItem(LS.ORG_ID) || '';

    const buildUser = (profile: any, isActive: boolean) => {
      const memberTeams = teamsList.filter((t: any) =>
        (t.users || []).some((u: any) => u.id === profile.id),
      );
      return {
        odId: profile.user_details?.id || profile.id,
        profileId: profile.id,
        organizationId,
        role: profile.role,
        username: profile.user_details?.username || '',
        user: {
          id: profile.user_details?.id || profile.id,
          email: profile.user_details?.email || 'N/A',
          name:
            profile.user_details?.username ||
            profile.user_details?.email?.split('@')[0] ||
            'N/A',
        },
        teamIds: memberTeams.map((t: any) => t.id),
        teamNames: memberTeams.map((t: any) => t.name),
        isActive,
        profile,
      };
    };

    rawUsers.value = [
      ...activeUsers.map((p: any) => buildUser(p, true)),
      ...inactiveUsers.map((p: any) => buildUser(p, false)),
    ];

    rawTeams.value = teamsList.map((team: any) => ({
      ...team,
      userIds: (team.users || []).map((u: any) => u.id),
    }));

    pageError.value = '';
    isLoading.value = false;
    loadTracker.end(true);
  } catch (err) {
    console.error('Error loading users:', err);
    pageError.value = extractApiError(err) || 'Failed to load users';
    isLoading.value = false;
    loadTracker.end(false);
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
function openCreateTeamDialog() {
  editingTeam.value = null;
  teamDialogOpen.value = true;
}

function openEditTeamDialog(team: TeamRow) {
  editingTeam.value = team;
  teamDialogOpen.value = true;
}

function openEditUser(user: UserRow) {
  editingUser.value = user;
  userDialogOpen.value = true;
}

/** 旧版 `?/add_user` action。 */
async function handleAddUser() {
  const email = addUserEmail.value.trim().toLowerCase();
  const role = addUserRole.value;

  if (!email || !role) {
    toast.error('Email and role are required');
    return;
  }

  try {
    await api.post('/users/', {
      email,
      role,
      phone: '', // Required by CreateProfileSerializer
    });
    await loadData();
  } catch (err) {
    const message = extractApiError(err);
    if (message.includes('already exists') || message.includes('already in organization')) {
      toast.error('User already in organization');
    } else if (message.includes('not found')) {
      toast.error('No user found with that email');
    } else {
      toast.error(message || 'Failed to add user');
    }
  }
}

/** 旧版 `?/create_team` / `?/update_team` action。 */
async function handleTeamSubmit(formData: {
  name: string;
  description: string;
  users: string[];
  teamId?: string;
}) {
  isTeamLoading.value = true;
  try {
    if (formData.teamId) {
      await api.put(`/teams/${formData.teamId}/`, {
        name: formData.name,
        description: formData.description,
        assign_users: formData.users,
      });
      toast.success(tr('teamUpdatedSuccessfully'));
    } else {
      await api.post('/teams/', {
        name: formData.name,
        description: formData.description,
        assign_users: true,
        users: formData.users,
      });
      toast.success(tr('teamCreatedSuccessfully'));
    }
    teamDialogOpen.value = false;
    editingTeam.value = null;
    await loadData();
  } catch (err) {
    const message = extractApiError(err);
    if (message.includes('already exists')) {
      toast.error('A team with this name already exists');
    } else {
      toast.error(message || (formData.teamId ? 'Failed to update team' : 'Failed to create team'));
    }
  } finally {
    isTeamLoading.value = false;
  }
}

/** 旧版 `?/delete_team` action。 */
async function handleTeamDelete(teamId: string) {
  try {
    await api.delete(`/teams/${teamId}/`);
    toast.success(tr('teamDeletedSuccessfully'));
    await loadData();
  } catch (err) {
    toast.error(extractApiError(err) || 'Failed to delete team');
  }
}

/** 旧版 `?/remove_user` action —— 停用用户。 */
async function handleRemoveUser(userId: string | number) {
  if (String(userId) === loggedInUserId.value) {
    toast.error('You cannot remove yourself');
    return;
  }
  try {
    await api.post(`/user/${userId}/status/`, { status: 'Inactive' });
    toast.success(tr('userDeactivated'));
    await loadData();
  } catch (err) {
    const message = extractApiError(err);
    if (message.includes('at least one admin')) {
      toast.error('Organization must have at least one admin');
    } else {
      toast.error(message || 'Failed to remove user');
    }
  }
}

/** 旧版 `?/activate_user` action —— 恢复用户。 */
async function handleActivateUser(userId: string | number) {
  try {
    await api.post(`/user/${userId}/status/`, { status: 'Active' });
    toast.success(tr('userActivated'));
    await loadData();
  } catch (err) {
    toast.error(extractApiError(err) || 'Failed to activate user');
  }
}

/** 旧版 `handleEditUser()` —— 用户信息 / 状态 / 密码 / 团队归属。 */
async function handleEditUser(data: {
  userId: string | number;
  profileId: string;
  username: string;
  email: string;
  role: string;
  teamIds: string[];
  isActive: boolean;
  password: string;
}) {
  try {
    // Update user info (PATCH /user/{id}/)
    await api.patch(`/user/${data.userId}/`, {
      username: data.username,
      email: data.email,
      role: data.role,
    });

    // Update active/inactive status (admin-only endpoint)
    if (data.isActive !== undefined && data.isActive !== editingUser.value?.isActive) {
      await api.post(`/user/${data.userId}/status/`, {
        status: data.isActive ? 'Active' : 'Inactive',
      });
    }

    // Admin-only password change (only when a new password was entered)
    if (isAdmin.value && data.password) {
      await api.post(`/user/${data.userId}/password/`, { password: data.password });
    }

    // Reconcile team membership using the profile id
    if (data.profileId) {
      const teamsData = await api.get('/teams/').catch(() => ({ teams: [] }));
      const allTeams: any[] = teamsData?.teams || [];
      for (const team of allTeams) {
        const memberIds = (team.users || []).map((u: any) => u.id);
        const isMember = memberIds.includes(data.profileId);
        const shouldBeMember = data.teamIds.includes(team.id);
        if (shouldBeMember && !isMember) {
          await api.put(`/teams/${team.id}/`, {
            name: team.name,
            description: team.description || '',
            assign_users: [...memberIds, data.profileId],
          });
        } else if (!shouldBeMember && isMember) {
          await api.put(`/teams/${team.id}/`, {
            name: team.name,
            description: team.description || '',
            assign_users: memberIds.filter((id: string) => id !== data.profileId),
          });
        }
      }
    }

    toast.success(tr('userUpdated'));
    await loadData();
  } catch (err) {
    toast.error(extractApiError(err) || tr('userUpdateFailed'));
  }
}

/** 团队表单提交（旧版 TeamFormDialog.handleSubmit）。 */
function submitTeamForm() {
  if (!formName.value.trim()) return;
  void handleTeamSubmit({
    name: formName.value.trim(),
    description: formDescription.value.trim(),
    users: formUsers.value,
    teamId: editingTeam.value?.id,
  });
}

/** 用户编辑表单提交（旧版 UserEditDialog.handleSubmit）。 */
async function submitUserForm() {
  if (submitting.value) return;
  if (isAdmin.value && formPassword.value) {
    if (formPassword.value !== formConfirmPassword.value) {
      passwordError.value = tr('passwordsDoNotMatch');
      return;
    }
    if (formPassword.value.length < 8) {
      passwordError.value = tr('passwordTooShort');
      return;
    }
  }
  passwordError.value = '';
  submitting.value = true;
  try {
    await handleEditUser({
      userId: editingUser.value?.id ?? '',
      profileId: editingUser.value?.profileId ?? '',
      username: formUsername.value,
      email: formEmail.value,
      role: formRole.value,
      teamIds: formTeamIds.value,
      isActive: formIsActive.value,
      password: formPassword.value,
    });
    userDialogOpen.value = false;
    editingUser.value = null;
  } finally {
    submitting.value = false;
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
watch(teamDialogOpen, (open) => {
  if (!open) editingTeam.value = null;
});
watch(userDialogOpen, (open) => {
  if (!open) editingUser.value = null;
});
watch([teamDialogOpen, editingTeam], ([open, team]) => {
  if (open) {
    formName.value = team?.name || '';
    formDescription.value = team?.description || '';
    formUsers.value = [...(team?.userIds || [])];
  }
});
watch([userDialogOpen, editingUser], ([open, user]) => {
  if (open && user) {
    formUsername.value = user.username || '';
    formEmail.value = user.email || '';
    formRole.value = user.role || 'USER';
    formTeamIds.value = [...(user.teamIds || [])];
    formIsActive.value = user.isActive !== false;
    formPassword.value = '';
    formConfirmPassword.value = '';
    passwordError.value = '';
  }
});

onMounted(() => {
  readSessionUser();
  void loadData();
});

// <svelte:head><title> equivalent, kept reactive to the UI language.
watch(
  () => tr('usersAndTeams'),
  (title) => setPageMeta(`${title} - openCRM`),
  { immediate: true },
);
</script>

<template>
  <PageHeader :title="tr('usersAndTeams')" :subtitle="tr('manageUsersAndTeamsInYourOrganization')" />

  <div class="flex-1 space-y-6 py-4 md:py-6">
    <!-- Error Message -->
    <Card
      v-if="pageError"
      class="border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20"
    >
      <CardContent class="flex items-center gap-3 p-4">
        <div
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800"
        >
          <AlertCircle class="h-4 w-4 text-red-600 dark:text-red-300" />
        </div>
        <p class="text-sm font-medium text-red-800 dark:text-red-200">
          {{ pageError }}
        </p>
      </CardContent>
    </Card>
    <div v-else class="mx-auto max-w-5xl">
      <Tabs part="root" v-model="activeTab" class="w-full">
        <Tabs part="list" class="mb-6 grid w-full grid-cols-2 lg:w-[400px]">
          <Tabs part="trigger" value="users" class="gap-2">
            <Users class="h-4 w-4" />
            {{ tr('users') }}
          </Tabs>
          <Tabs part="trigger" value="teams" class="gap-2">
            <UsersRound class="h-4 w-4" />
            {{ tr('teams') }}
          </Tabs>
        </Tabs>

        <!-- Users Tab -->
        <Tabs part="content" value="users" class="space-y-6">
          <!-- Add User Form -->
          <Card>
            <CardHeader class="pb-4">
              <div class="flex items-center gap-3">
                <div
                  class="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-success-light)] dark:bg-[var(--color-success-default)]/15"
                >
                  <Plus class="h-5 w-5 text-[var(--color-success-default)]" />
                </div>
                <div>
                  <CardTitle class="">{{ tr('addNewMember') }}</CardTitle>
                  <CardDescription class="">
                    {{ tr('inviteAUserToJoinYourOrganization') }}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <form
                method="POST"
                action="/users?/add_user"
                class="flex flex-col gap-4 sm:flex-row sm:items-end"
                @submit.prevent="handleAddUser"
              >
                <div class="flex-1">
                  <Label class="" for="add-user-email">{{ tr('emailAddress') }} *</Label>
                  <Input
                    id="add-user-email"
                    name="email"
                    type="email"
                    required
                    :placeholder="tr('userExampleCom')"
                    class="mt-1.5"
                    v-model="addUserEmail"
                  />
                </div>
                <div class="sm:w-40">
                  <Label class="" for="add-user-role">{{ tr('role') }}</Label>
                  <select
                    id="add-user-role"
                    name="role"
                    v-model="addUserRole"
                    class="border-input bg-background ring-offset-background focus-visible:ring-ring mt-1.5 flex h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                  >
                    <option value="USER">{{ tr('user') }}</option>
                    <option value="ADMIN">{{ tr('admin') }}</option>
                  </select>
                </div>
                <Button type="submit">
                  <Plus class="mr-2 h-4 w-4" />
                  {{ tr('addMember') }}
                </Button>
              </form>
            </CardContent>
          </Card>

          <!-- Users Table -->
          <Card>
            <CardHeader class="pb-4">
              <div class="flex items-center gap-3">
                <div
                  class="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15"
                >
                  <Users class="h-5 w-5 text-[var(--color-primary-default)]" />
                </div>
                <div>
                  <CardTitle class="">{{ tr('teamMembers') }}</CardTitle>
                  <CardDescription class="">
                    {{ tr('membersInYourOrganization', { count: users.length }) }}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div class="rounded-lg border">
                <Table v-if="!isLoading" part="root">
                  <Table part="header">
                    <Table part="row">
                      <Table part="head" class="w-[280px]">{{ tr('member') }}</Table>
                      <Table part="head">{{ tr('role') }}</Table>
                      <Table part="head">{{ tr('team') }}</Table>
                      <Table part="head">{{ tr('status') }}</Table>
                      <Table part="head">{{ tr('joined') }}</Table>
                      <Table part="head" class="w-[80px]">{{ tr('actions') }}</Table>
                    </Table>
                  </Table>
                  <Table part="body">
                    <Table v-for="user in users" :key="user.id" part="row">
                      <Table part="cell">
                        <div class="flex items-center gap-3">
                          <Avatar part="root" class="h-9 w-9">
                            <Avatar
                              v-if="user.avatar"
                              part="image"
                              class=""
                              :src="user.avatar"
                              :alt="user.name"
                            />
                            <Avatar part="fallback" class="bg-[var(--color-primary-default)] text-sm text-white">
                              {{ getInitials(user.name) }}
                            </Avatar>
                          </Avatar>
                          <div>
                            <div class="flex items-center gap-2">
                              <span class="text-foreground font-medium">{{ user.name }}</span>
                              <Badge v-if="user.isSelf" variant="secondary" class="text-xs">
                                {{ tr('you') }}
                              </Badge>
                            </div>
                            <span class="text-muted-foreground text-sm">{{ user.email }}</span>
                          </div>
                        </div>
                      </Table>
                      <Table part="cell">
                        <Badge
                          :variant="user.role === 'ADMIN' ? 'default' : 'secondary'"
                          class="cursor-default"
                        >
                          <Shield v-if="user.role === 'ADMIN'" class="mr-1 h-3 w-3" />
                          <UserIcon v-else class="mr-1 h-3 w-3" />
                          {{ user.role }}
                        </Badge>
                      </Table>
                      <Table part="cell">
                        <div class="flex flex-wrap gap-1">
                          <Badge
                            v-for="teamName in user.teamNames"
                            :key="teamName"
                            variant="outline"
                            class="text-xs"
                          >
                            {{ teamName }}
                          </Badge>
                          <span v-if="user.teamNames.length === 0" class="text-muted-foreground text-sm">-</span>
                        </div>
                      </Table>
                      <Table part="cell">
                        <Badge
                          :variant="user.isActive ? 'default' : 'outline'"
                          :class="user.isActive
                            ? 'bg-[var(--color-success-default)] text-white'
                            : 'text-muted-foreground'"
                        >
                          {{ user.isActive ? tr('active') : tr('inactive') }}
                        </Badge>
                      </Table>
                      <Table part="cell">
                        <span class="text-muted-foreground text-sm">{{ formatDate(user.joined) }}</span>
                      </Table>
                      <Table part="cell">
                        <div class="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            class="h-8 w-8"
                            :title="tr('editUser')"
                            @click="openEditUser(user)"
                          >
                            <Edit class="h-4 w-4" />
                          </Button>
                          <span v-if="user.isSelf" class="text-muted-foreground">-</span>
                          <Button
                            v-else-if="!user.isActive"
                            variant="ghost"
                            size="icon"
                            class="h-8 w-8 text-[var(--color-success-default)] hover:bg-[var(--color-success-light)]"
                            :title="tr('activateUser')"
                            @click="handleActivateUser(user.id)"
                          >
                            <UserCheck class="h-4 w-4" />
                          </Button>
                          <AlertDialog v-else part="root">
                            <AlertDialog
                              part="trigger"
                              class="text-destructive hover:bg-destructive/10 inline-flex h-8 w-8 items-center justify-center rounded-md"
                              :title="tr('deactivateUser')"
                            >
                              <Trash2 class="h-4 w-4" />
                            </AlertDialog>
                            <AlertDialog part="content">
                              <AlertDialog part="header">
                                <AlertDialog part="title">{{ tr('deactivateTeamMember') }}</AlertDialog>
                                <AlertDialog part="description">
                                  {{ tr('areYouSureYouWantToDeactivate', { name: user.name }) }}
                                </AlertDialog>
                              </AlertDialog>
                              <AlertDialog part="footer">
                                <AlertDialog part="cancel">{{ tr('cancel') }}</AlertDialog>
                                <Button variant="destructive" @click="handleRemoveUser(user.id)">
                                  {{ tr('deactivate') }}
                                </Button>
                              </AlertDialog>
                            </AlertDialog>
                          </AlertDialog>
                        </div>
                      </Table>
                    </Table>

                    <Table v-if="users.length === 0" part="row">
                      <Table part="cell" :colspan="6" class="py-8 text-center">
                        <Users class="text-muted-foreground/50 mx-auto h-8 w-8" />
                        <p class="text-muted-foreground mt-2 text-sm">{{ tr('noTeamMembersFound') }}</p>
                      </Table>
                    </Table>
                  </Table>
                </Table>
              </div>
            </CardContent>
          </Card>
        </Tabs>

        <!-- Teams Tab -->
        <Tabs part="content" value="teams" class="space-y-6">
          <!-- Header with Create Button -->
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-lg font-semibold">{{ tr('teams') }}</h2>
              <p class="text-muted-foreground text-sm">
                {{ tr('createTeamsToGroupUsersForAssignmentsAndAccessControl') }}
              </p>
            </div>
            <Button @click="openCreateTeamDialog">
              <Plus class="mr-2 h-4 w-4" />
              {{ tr('createTeam') }}
            </Button>
          </div>

          <!-- Teams Grid -->
          <div v-if="teams.length > 0" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card
              v-for="team in teams"
              :key="team.id"
              class="group transition-shadow hover:shadow-md"
            >
              <CardHeader class="pb-3">
                <div class="flex items-start justify-between">
                  <div class="flex items-center gap-3">
                    <div
                      class="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/30"
                    >
                      <Users class="h-5 w-5 text-purple-600 dark:text-purple-400" />
                    </div>
                    <div>
                      <CardTitle class="text-base">{{ team.name }}</CardTitle>
                      <p class="text-muted-foreground text-sm">
                        {{ (team.users || []).length }} member{{ (team.users || []).length !== 1 ? 's' : '' }}
                      </p>
                    </div>
                  </div>
                  <div class="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon"
                      class="h-8 w-8"
                      @click="openEditTeamDialog(team)"
                    >
                      <Pencil class="h-4 w-4" />
                    </Button>
                    <AlertDialog part="root">
                      <AlertDialog
                        part="trigger"
                        class="text-destructive hover:bg-destructive/10 inline-flex h-8 w-8 items-center justify-center rounded-md"
                      >
                        <Trash2 class="h-4 w-4" />
                      </AlertDialog>
                      <AlertDialog part="content">
                        <AlertDialog part="header">
                          <AlertDialog part="title">Delete Team</AlertDialog>
                          <AlertDialog part="description">
                            Are you sure you want to delete <strong>{{ team.name }}</strong>? This
                            will remove the team from all assigned records. This action cannot be
                            undone.
                          </AlertDialog>
                        </AlertDialog>
                        <AlertDialog part="footer">
                          <AlertDialog part="cancel">Cancel</AlertDialog>
                          <Button variant="destructive" @click="handleTeamDelete(team.id)">
                            Delete
                          </Button>
                        </AlertDialog>
                      </AlertDialog>
                    </AlertDialog>
                  </div>
                </div>
              </CardHeader>

              <CardContent v-if="team.description" class="pt-0 pb-3">
                <p class="text-muted-foreground line-clamp-2 text-sm">{{ team.description }}</p>
              </CardContent>

              <CardContent class="pt-0">
                <div class="flex items-center">
                  <div class="flex -space-x-2">
                    <Avatar
                      v-for="member in (team.users || []).slice(0, 4)"
                      :key="member.id"
                      part="root"
                      class="border-background h-8 w-8 border-2"
                    >
                      <Avatar
                        v-if="member.user_details?.profile_pic"
                        part="image"
                        class=""
                        :src="member.user_details.profile_pic"
                        :alt="member.user_details?.email?.split('@')[0] || 'User'"
                      />
                      <Avatar
                        part="fallback"
                        class="bg-gradient-to-br from-blue-500 to-purple-600 text-xs text-white"
                      >
                        {{ getInitials(member.user_details?.email?.split('@')[0] || 'User') }}
                      </Avatar>
                    </Avatar>
                    <div
                      v-if="(team.users || []).length > 4"
                      class="bg-muted text-muted-foreground border-background flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-medium"
                    >
                      +{{ (team.users || []).length - 4 }}
                    </div>
                  </div>
                  <span
                    v-if="(team.users || []).length === 0"
                    class="text-muted-foreground text-sm italic"
                  >
                    No members assigned
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
          <!-- Empty State -->
          <Card v-else class="py-12">
            <CardContent class="text-center">
              <div
                class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-primary-light)] dark:bg-[var(--color-primary-default)]/15"
              >
                <UsersRound class="h-8 w-8 text-[var(--color-primary-default)]" />
              </div>
              <h3 class="mb-2 text-lg font-semibold">{{ tr('noTeamsYet') }}</h3>
              <p class="text-muted-foreground mx-auto mb-6 max-w-sm text-sm">
                {{ tr('teamsHelpYouOrganizeUsersAndManageAccessToRecords') }}
              </p>
              <Button @click="openCreateTeamDialog">
                <Plus class="mr-2 h-4 w-4" />
                {{ tr('createYourFirstTeam') }}
              </Button>
            </CardContent>
          </Card>
        </Tabs>
      </Tabs>
    </div>
  </div>

  <!-- Team Form Dialog -->
  <Dialog part="root" v-model:open="teamDialogOpen">
    <DialogParts part="content" class="sm:max-w-[500px]">
      <DialogParts part="header" class="">
        <DialogParts part="title" class="">{{ tr(teamTitleKey) }}</DialogParts>
        <DialogParts part="description" class="">{{ tr(teamDescriptionKey) }}</DialogParts>
      </DialogParts>

      <form class="space-y-4" @submit.prevent="submitTeamForm">
        <div class="space-y-2">
          <Label class="" for="team-name">{{ tr('teamName') }} *</Label>
          <Input
            id="team-name"
            v-model="formName"
            :placeholder="tr('teamNamePlaceholder')"
            required
            :disabled="isTeamLoading"
          />
        </div>

        <div class="space-y-2">
          <Label class="" for="team-description">{{ tr('teamDescription') }}</Label>
          <textarea
            id="team-description"
            v-model="formDescription"
            :placeholder="tr('teamDescriptionPlaceholder')"
            rows="3"
            :disabled="isTeamLoading"
            class="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex min-h-[80px] w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          ></textarea>
        </div>

        <div class="space-y-2">
          <Label class="">{{ tr('assignMembers') }}</Label>
          <EditableMultiSelect
            :value="formUsers"
            :options="availableUsers"
            :placeholder="tr('selectTeamMembers')"
            :empty-text="tr('noMembersAssigned')"
            :disabled="isTeamLoading"
            :onchange="(value: string[]) => (formUsers = value)"
            class="rounded-md border p-1"
          />
          <p class="text-muted-foreground text-xs">
            {{ tr('teamMembersAccessHint') }}
          </p>
        </div>

        <DialogParts part="footer" class="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            :disabled="isTeamLoading"
            @click="teamDialogOpen = false"
          >
            {{ tr('cancel') }}
          </Button>
          <Button type="submit" :disabled="isTeamLoading || !formName.trim()">
            {{ isTeamLoading ? tr('saving') : tr(teamSubmitKey) }}
          </Button>
        </DialogParts>
      </form>
    </DialogParts>
  </Dialog>

  <!-- User Edit Dialog -->
  <Dialog part="root" v-model:open="userDialogOpen">
    <DialogParts part="content" class="sm:max-w-[800px]">
      <DialogParts part="header">
        <DialogParts part="title">{{ tr('editUser') }}</DialogParts>
        <DialogParts part="description">{{ tr('editUserDescription') }}</DialogParts>
      </DialogParts>

      <div class="grid grid-cols-2 gap-4 space-y-4">
        <div class="space-y-2">
          <Label for="edit-username">{{ tr('username') }}</Label>
          <Input id="edit-username" v-model="formUsername" :placeholder="tr('username')" />
        </div>

        <div class="space-y-2">
          <Label for="edit-email">{{ tr('email') }} *</Label>
          <Input id="edit-email" v-model="formEmail" type="email" required />
        </div>

        <div class="space-y-2">
          <Label for="edit-role">{{ tr('role') }}</Label>
          <select
            id="edit-role"
            v-model="formRole"
            class="border-input bg-background ring-offset-background focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <option value="USER">{{ tr('user') }}</option>
            <option value="ADMIN">{{ tr('admin') }}</option>
          </select>
        </div>

        <div class="space-y-2">
          <Label for="edit-status">{{ tr('status') }}</Label>
          <select
            id="edit-status"
            v-model="formIsActive"
            class="border-input bg-background ring-offset-background focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <option :value="true">{{ tr('active') }}</option>
            <option :value="false">{{ tr('inactive') }}</option>
          </select>
        </div>

        <div class="space-y-2">
          <Label>{{ tr('teams') }}</Label>
          <EditableMultiSelect
            :value="formTeamIds"
            :options="teamOptions"
            :placeholder="tr('selectTeams')"
            :empty-text="tr('noTeamsAssigned')"
            :onchange="(value: string[]) => (formTeamIds = value)"
            class="rounded-md border p-1"
          />
        </div>

        <div v-if="isAdmin" class="col-span-2 space-y-3 rounded-md border border-dashed p-3">
          <p class="text-sm font-medium">{{ tr('changePassword') }}</p>
          <p class="text-muted-foreground text-xs">{{ tr('leavePasswordBlank') }}</p>
          <div class="grid grid-cols-2 gap-4">
            <div class="space-y-2">
              <Label for="edit-password">{{ tr('newPassword') }}</Label>
              <Input
                id="edit-password"
                v-model="formPassword"
                type="password"
                autocomplete="new-password"
                :placeholder="tr('newPassword')"
              />
            </div>
            <div class="space-y-2">
              <Label for="edit-confirm-password">{{ tr('confirmPassword') }}</Label>
              <Input
                id="edit-confirm-password"
                v-model="formConfirmPassword"
                type="password"
                autocomplete="new-password"
                :placeholder="tr('confirmPassword')"
              />
            </div>
          </div>
          <p v-if="passwordError" class="text-destructive text-sm">{{ passwordError }}</p>
        </div>

        <DialogParts part="footer" class="col-span-2 gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            :disabled="submitting"
            @click="userDialogOpen = false"
          >
            {{ tr('cancel') }}
          </Button>
          <Button
            type="button"
            :disabled="submitting || !formEmail.trim()"
            @click="submitUserForm"
          >
            {{ submitting ? tr('saving') : tr('save') }}
          </Button>
        </DialogParts>
      </div>
    </DialogParts>
  </Dialog>
</template>
