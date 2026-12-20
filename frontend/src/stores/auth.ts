import { defineStore } from 'pinia';
import api, { clearAuthData } from '@/api';
import { clearOptionCache } from '@/api/request-lifecycle';
import { LS } from '@/lib/storage-keys';
import { setSessionCookies, clearSessionCookies } from '@/lib/session';

interface User {
  id?: string;
  email?: string;
  [k: string]: unknown;
}
interface Org {
  id: string;
  name?: string;
}

function readUser(): User | null {
  try {
    const raw = localStorage.getItem(LS.USER);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: readUser() as User | null,
    accessToken: localStorage.getItem(LS.ACCESS_TOKEN) as string | null,
    refreshToken: localStorage.getItem(LS.REFRESH_TOKEN) as string | null,
    orgId: localStorage.getItem(LS.ORG_ID) as string | null,
    org: null as Org | null,
  }),

  getters: {
    isAuthenticated: (s) => Boolean(s.accessToken),
  },

  actions: {
    /** Login: obtain tokens then mirror them into the session cookies. */
    async login(email: string, password: string, orgId?: string) {
      const data = await api.post('/auth/login/', {
        email,
        password,
        ...(orgId && { org_id: orgId }),
      });
      this.applySession(data);
      return data;
    },

    applySession(data: Record<string, unknown>) {
      const access = data.access_token ?? data.access;
      const refresh = data.refresh_token ?? data.refresh;
      if (typeof access === 'string') {
        this.accessToken = access;
        localStorage.setItem(LS.ACCESS_TOKEN, access);
      }
      if (typeof refresh === 'string') {
        this.refreshToken = refresh;
        localStorage.setItem(LS.REFRESH_TOKEN, refresh);
      }
      // Mirror the session into cookies using the legacy names/attributes.
      if (typeof access === 'string' && typeof refresh === 'string') {
        setSessionCookies(access, refresh, (data.current_org as Org | undefined)?.id ?? this.orgId);
      }
      if (data.user) {
        this.user = data.user as User;
        localStorage.setItem(LS.USER, JSON.stringify(data.user));
      }
      clearOptionCache();
      const currentOrg = data.current_org as Org | undefined;
      if (currentOrg?.id) this.setOrg(currentOrg);
    },

    setOrg(org: Org) {
      if (this.orgId !== org.id) clearOptionCache();
      this.org = org;
      this.orgId = org.id;
      localStorage.setItem(LS.ORG_ID, org.id);
    },

    async switchOrg(orgId: string) {
      const data = await api.post('/auth/switch-org/', { org_id: orgId });
      this.applySession(data);
      return data;
    },

    async me() {
      const data = await api.get('/auth/me/');
      clearOptionCache();
      this.user = data as User;
      localStorage.setItem(LS.USER, JSON.stringify(data));
      return data;
    },

    logout() {
      clearOptionCache();
      this.$reset();
      clearAuthData();
      clearSessionCookies();
      if (typeof window !== 'undefined') window.location.href = '/login';
    },
  },
});

export default useAuthStore;
