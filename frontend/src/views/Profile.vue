<script setup lang="ts">
/**
 * Profile —— 旧版 `frontend/src/routes/(app)/profile/+page.svelte` +
 * `+page.server.js` 的 Vue 版。
 *
 * 旧版 load()/updateProfile action 在服务端调用 Django API；Vue 是纯 SPA，
 * 改为在客户端调用同一端点，并逐字复刻数据整形与表单校验逻辑。
 * 页面标记、class 字符串与条件渲染与旧版一一对应。
 */
import { onMounted, ref } from 'vue';
import { Check, Edit, Mail, Phone, Building2, Calendar, Save, X } from 'lucide-vue-next';
import {
  Button,
  Input,
  Label,
  Badge,
  Separator,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Avatar,
} from '@/components/ui';
import PageHeader from '@/components/layout/PageHeader.vue';
import api from '@/api';
import { t } from '@/lib/i18n';
import { setPageMeta } from '@/lib/utils';
import { formatDate, getInitials } from '@/lib/formatting';
import { validatePhoneNumber, formatPhoneNumber, formatPhoneForStorage } from '@/lib/phone';

interface UserOrg {
  organization?: { name?: string } | null;
  joinedAt?: string | null;
  role?: string | null;
}

interface UserProfile {
  id?: string | number | null;
  user_id?: string | number | null;
  email?: string | null;
  name?: string | null;
  profilePhoto?: string | null;
  phone?: string | null;
  isActive?: boolean;
  lastLogin?: string | null;
  createdAt?: string | null;
  organizations?: UserOrg[];
}

/** Port of the legacy +page.server.js load() data transform, exactly. */
function transform(raw: Record<string, any>): UserProfile {
  // Django profile response structure may vary
  const profileData = raw.user_obj || raw;

  // Get user details
  const userDetails = profileData.user_details || profileData.user || {};

  // Fallbacks mirror legacy `locals.user` (logged-in user from localStorage).
  const loggedInUser = JSON.parse(localStorage.getItem('user') || '{}');

  // Transform to Prisma structure
  return {
    id: profileData.id || loggedInUser.id,
    user_id: profileData.user_id || userDetails.id,
    email: userDetails.email || profileData.email || loggedInUser.email,
    name: userDetails.name || profileData.name || userDetails.email,
    profilePhoto:
      profileData.profile_photo || userDetails.profile_photo || userDetails.profile_pic || null,
    phone: profileData.phone || userDetails.phone || null,
    isActive: profileData.is_active !== undefined ? profileData.is_active : true,
    lastLogin: userDetails.last_login || null,
    createdAt:
      profileData.created_at || profileData.created_on || userDetails.date_joined || null,
    organizations: [], // Django might not return this in profile endpoint
  };
}

const user = ref<UserProfile>({ organizations: [] });

const isEditing = ref(false);
const isSubmitting = ref(false);
const phoneError = ref('');

// Mirror the legacy form action states/messages exactly.
const error = ref('');
const errors = ref<Record<string, string>>({});
const success = ref(false);
const successMessage = ref('');

// Form data state - initialized once the profile has loaded.
const formData = ref({ name: '', phone: '' });

function resetFormData() {
  formData.value = {
    name: user.value.name || '',
    phone: user.value.phone || '',
  };
  phoneError.value = '';
}

// Validate phone number on input (mirrors legacy validatePhone()).
function validatePhone(value: string) {
  if (!value.trim()) {
    phoneError.value = '';
    return;
  }

  const validation = validatePhoneNumber(value);
  if (!validation.isValid) {
    phoneError.value = validation.error || 'Invalid phone number';
  } else {
    phoneError.value = '';
  }
}

function onPhoneInput(event: Event) {
  validatePhone((event.target as HTMLInputElement).value);
}

function toggleEdit() {
  isEditing.value = !isEditing.value;
  if (!isEditing.value) {
    // Reset form data when canceling edit
    resetFormData();
  }
}

/** Port of the legacy updateProfile action's validation + submit, client-side. */
async function handleSubmit() {
  isSubmitting.value = true;
  error.value = '';
  errors.value = {};
  success.value = false;

  const name = formData.value.name;
  const phone = formData.value.phone;

  // Validation (verbatim from +page.server.js action)
  const validationErrors: Record<string, string> = {};

  if (!name || name.trim().length === 0) {
    validationErrors.name = 'Name is required';
  } else if (name.trim().length < 2) {
    validationErrors.name = 'Name must be at least 2 characters long';
  }

  // Validate phone if provided
  let formattedPhone: string | null = null;
  if (phone && phone.trim().length > 0) {
    const phoneValidation = validatePhoneNumber(phone.trim());
    if (!phoneValidation.isValid) {
      validationErrors.phone = phoneValidation.error || 'Please enter a valid phone number';
    } else {
      formattedPhone = formatPhoneForStorage(phone.trim());
    }
  }

  if (Object.keys(validationErrors).length > 0) {
    errors.value = validationErrors;
    isSubmitting.value = false;
    return;
  }

  try {
    // Transform to Django field names and update profile via API
    await api.patch('/profile/', {
      name: name.trim(),
      phone: formattedPhone,
    });

    // Legacy enhance result handler: success -> leave edit mode, refresh data.
    success.value = true;
    successMessage.value = 'Profile updated successfully';
    isEditing.value = false;
    user.value = {
      ...user.value,
      name: name.trim(),
      phone: formattedPhone ?? null,
    };
    resetFormData();
  } catch (err) {
    error.value =
      'Failed to update profile: ' + (err instanceof Error ? err.message : 'Unknown error');
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(async () => {
  setPageMeta(`${t('profile')} - openCRM`);
  try {
    const raw = (await api.get('/profile/')) as Record<string, any>;
    user.value = transform(raw);
    resetFormData();
  } catch (err) {
    console.error('Error loading profile:', err);
  }
});
</script>

<template>
  <PageHeader :title="t('profile')" :subtitle="t('manageYourPersonalInformation')">
    <template #actions>
      <Button
        :variant="isEditing ? 'outline' : 'default'"
        @click="toggleEdit"
        :disabled="isSubmitting"
      >
        <template v-if="isEditing">
          <X class="mr-2 h-4 w-4" />
          {{ t('cancel') }}
        </template>
        <template v-else>
          <Edit class="mr-2 h-4 w-4" />
          {{ t('editProfile') }}
        </template>
      </Button>
    </template>
  </PageHeader>

  <div class="flex-1 space-y-6 py-4 md:py-6">
    <!-- Success/Error Messages -->
    <Card
      v-if="success"
      class="border-[var(--color-success-default)]/20 bg-[var(--color-success-light)]"
    >
      <CardContent class="flex items-center gap-3 p-4">
        <div
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-success-light)] dark:bg-[var(--color-success-default)]/20"
        >
          <Check class="h-4 w-4 text-[var(--color-success-default)]" />
        </div>
        <p class="text-sm font-medium text-[var(--color-success-default)]">
          {{ successMessage }}
        </p>
      </CardContent>
    </Card>

    <Card
      v-if="error"
      class="border-[var(--color-negative-default)]/20 bg-[var(--color-negative-light)]"
    >
      <CardContent class="flex items-center gap-3 p-4">
        <div
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-negative-light)] dark:bg-[var(--color-negative-default)]/20"
        >
          <X class="h-4 w-4 text-[var(--color-negative-default)]" />
        </div>
        <p class="text-sm font-medium text-[var(--color-negative-default)]">
          {{ error }}
        </p>
      </CardContent>
    </Card>

    <div class="mx-auto max-w-3xl space-y-6">
      <!-- Profile Header Card -->
      <Card>
        <CardContent class="p-6">
          <div class="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <!-- Avatar -->
            <Avatar part="root" class="h-20 w-20 text-xl">
              <Avatar
                v-if="user.profilePhoto"
                part="image"
                :src="user.profilePhoto"
                :alt="t('profile')"
                class=""
              />
              <Avatar part="fallback" class="bg-[var(--color-primary-default)] text-white">
                {{ getInitials(user.name) }}
              </Avatar>
            </Avatar>

            <!-- User Info -->
            <div class="flex-1 text-center sm:text-left">
              <h2 class="text-foreground text-xl font-semibold">
                {{ user.name || t('unnamedUser') }}
              </h2>
              <p class="text-muted-foreground">{{ user.email }}</p>
              <div class="mt-3">
                <Badge :variant="user.isActive ? 'default' : 'destructive'">
                  {{ t(user.isActive ? 'active' : 'inactive') }}
                </Badge>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- Profile Information Card -->
      <Card>
        <CardHeader class="">
          <CardTitle class="">{{ t('profileInformation') }}</CardTitle>
          <CardDescription class="">
            {{ isEditing ? t('updatePersonalDetails') : t('yourProfileDetails') }}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            v-if="isEditing"
            method="POST"
            action="?/updateProfile"
            @submit.prevent="handleSubmit"
            class="space-y-6"
          >
            <div class="grid gap-6 sm:grid-cols-2">
              <!-- Name -->
              <div class="sm:col-span-2">
                <Label for="name" class="">{{ t('fullName') }} *</Label>
                <Input
                  type="text"
                  id="name"
                  name="name"
                  v-model="formData.name"
                  required
                  :placeholder="t('profilePlaceholder')"
                  class="mt-1.5"
                />
              </div>

              <!-- Email (read-only) -->
              <div>
                <Label for="email" class="">{{ t('emailAddress') }}</Label>
                <Input
                  type="email"
                  id="email"
                  :value="user.email"
                  disabled
                  class="bg-muted mt-1.5"
                />
                <p class="text-muted-foreground mt-1 text-xs">{{ t('emailCannotChange') }}</p>
              </div>

              <!-- Phone -->
              <div>
                <Label for="phone" class="">{{ t('phoneNumber') }}</Label>
                <Input
                  type="tel"
                  id="phone"
                  name="phone"
                  v-model="formData.phone"
                  @input="onPhoneInput"
                  :placeholder="t('enterPhonePlaceholder')"
                  class="mt-1.5"
                />
                <p v-if="phoneError" class="text-destructive mt-1 text-sm">{{ phoneError }}</p>
              </div>
            </div>

            <Separator />

            <div class="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                @click="toggleEdit"
                :disabled="isSubmitting"
              >
                Cancel
              </Button>
              <Button type="submit" :disabled="isSubmitting || !!phoneError">
                <template v-if="isSubmitting">
                  <svg class="mr-2 h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle
                      class="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      stroke-width="4"
                    ></circle>
                    <path
                      class="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                  {{ t('saving') }}
                </template>
                <template v-else>
                  <Save class="mr-2 h-4 w-4" />
                  {{ t('saveChanges') }}
                </template>
              </Button>
            </div>
          </form>
          <!-- View Mode -->
          <div v-else class="grid gap-6 sm:grid-cols-2">
            <!-- Email -->
            <div class="space-y-1">
              <div class="text-muted-foreground flex items-center gap-2 text-sm font-medium">
                <Mail class="h-4 w-4" />
                {{ t('emailAddress') }}
              </div>
              <p class="text-foreground">{{ user.email }}</p>
            </div>

            <!-- Phone -->
            <div class="space-y-1">
              <div class="text-muted-foreground flex items-center gap-2 text-sm font-medium">
                <Phone class="h-4 w-4" />
                {{ t('phoneNumber') }}
              </div>
              <p class="text-foreground">
                {{ user.phone ? formatPhoneNumber(user.phone) : 'Not provided' }}
              </p>
            </div>

            <!-- Last Login -->
            <div class="space-y-1">
              <div class="text-muted-foreground flex items-center gap-2 text-sm font-medium">
                <Calendar class="h-4 w-4" />
                {{ t('lastLogin') }}
              </div>
              <p class="text-foreground">{{ formatDate(user.lastLogin) }}</p>
            </div>

            <!-- Member Since -->
            <div class="space-y-1">
              <div class="text-muted-foreground flex items-center gap-2 text-sm font-medium">
                <Calendar class="h-4 w-4" />
                {{ t('memberSince') }}
              </div>
              <p class="text-foreground">{{ formatDate(user.createdAt) }}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- Organizations Card -->
      <Card v-if="user.organizations && user.organizations.length > 0">
        <CardHeader class="">
          <CardTitle class="">{{ t('organizationsLabel') }}</CardTitle>
          <CardDescription class="">{{ t('organizationsMemberOf') }}</CardDescription>
        </CardHeader>
        <CardContent class="space-y-4">
          <div
            v-for="(userOrg, index) in user.organizations"
            :key="userOrg.organization?.name || userOrg.joinedAt || index"
            class="bg-muted/30 flex items-center justify-between rounded-lg border p-4"
          >
            <div class="flex items-center gap-3">
              <div
                class="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-primary-default)]"
              >
                <Building2 class="h-5 w-5 text-white" />
              </div>
              <div>
                <h4 class="text-foreground font-medium">
                  {{ userOrg.organization?.name }}
                </h4>
                <p class="text-muted-foreground text-sm">
                  Joined {{ formatDate(userOrg.joinedAt) }}
                </p>
              </div>
            </div>
            <Badge :variant="userOrg.role === 'ADMIN' ? 'default' : 'secondary'">
              {{ userOrg.role }}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
