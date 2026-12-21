<template>
  <n-layout has-sider class="layout" :class="{ 'layout--top': isTop }">
    <n-layout-sider
      v-if="!isTop && !isNarrow"
      bordered
      collapse-mode="width"
      :collapsed="appStore.collapsed"
      :collapsed-width="64"
      :width="228"
      show-trigger
      @collapse="appStore.collapsed = true"
      @expand="appStore.collapsed = false"
    >
      <div class="logo" @click="router.push('/home')">
        <img v-if="siteLogo" :src="siteLogo" class="logo-image" alt="" />
        <span v-else class="logo-text">{{ appStore.collapsed ? siteMark : siteName }}</span>
      </div>
      <div v-if="menuSearchEnabled && !appStore.collapsed" class="menu-search">
        <n-input
          ref="menuSearchRef"
          v-model:value="menuKeyword"
          size="small"
          :placeholder="t('nav.menuSearch')"
          :title="`${t('nav.menuSearch')} (Ctrl+K)`"
          clearable
        >
          <template #prefix>
            <n-icon><SearchOutline /></n-icon>
          </template>
        </n-input>
      </div>
      <n-menu
        :value="selectedKey"
        :options="menuOptions"
        :expanded-keys="openKeys"
        :collapsed="appStore.collapsed"
        :collapsed-width="64"
        :collapsed-icon-size="20"
        :indent="18"
        @update:value="onMenuSelect"
        @update:expanded-keys="(keys: string[]) => (openKeys = keys)"
      />
      <n-empty v-if="showMenuEmpty" :description="t('nav.searchEmpty')" size="small" class="menu-empty" />
      <div class="sider-foot">v{{ version }}</div>
    </n-layout-sider>

    <!-- 窄屏抽屉菜单（B-10） -->
    <n-drawer v-model:show="mobileMenu" placement="left" :width="240">
      <n-drawer-content :native-scrollbar="false" closable body-content-style="padding: 0">
        <div class="logo">
          <img v-if="siteLogo" :src="siteLogo" class="logo-image" alt="" />
          <span v-else class="logo-text">{{ siteName }}</span>
        </div>
        <div v-if="menuSearchEnabled" class="menu-search">
          <n-input
            ref="mobileSearchRef"
            v-model:value="menuKeyword"
            size="small"
            :placeholder="t('nav.menuSearch')"
            :title="`${t('nav.menuSearch')} (Ctrl+K)`"
            clearable
          >
            <template #prefix>
              <n-icon><SearchOutline /></n-icon>
            </template>
          </n-input>
        </div>
        <n-menu
          :value="selectedKey"
          :options="menuOptions"
          :expanded-keys="openKeys"
          :indent="18"
          @update:value="onMenuSelect"
          @update:expanded-keys="(keys: string[]) => (openKeys = keys)"
        />
        <n-empty v-if="showMenuEmpty" :description="t('nav.searchEmpty')" size="small" class="menu-empty" />
      </n-drawer-content>
    </n-drawer>

    <n-layout>
      <n-layout-header bordered class="layout-header" :class="{ 'layout-header--top': isTop }">
        <div class="header-left">
          <template v-if="isTop">
            <div class="brand" @click="router.push('/home')">
              <img v-if="siteLogo" :src="siteLogo" class="logo-image" alt="" />
              <span v-else class="logo-text">{{ siteName }}</span>
            </div>
            <n-menu
              v-if="!isNarrow"
              mode="horizontal"
              :value="selectedKey"
              :options="menuOptions"
              class="top-menu"
              @update:value="onMenuSelect"
            />
            <n-button v-else quaternary :aria-label="t('nav.collapse')" @click="mobileMenu = true">
              <template #icon>
                <n-icon><MenuOutline /></n-icon>
              </template>
            </n-button>
          </template>
          <template v-else>
            <n-button quaternary :aria-label="t('nav.collapse')" @click="isNarrow ? (mobileMenu = true) : appStore.toggleCollapsed()">
              <template #icon>
                <n-icon>
                  <MenuOutline v-if="isNarrow || appStore.collapsed" />
                  <ChevronBackOutline v-else />
                </n-icon>
              </template>
            </n-button>
            <n-breadcrumb v-if="!isNarrow">
              <n-breadcrumb-item>
                <router-link to="/home">{{ t('nav.home') }}</router-link>
              </n-breadcrumb-item>
              <n-breadcrumb-item v-for="item in breadcrumb" :key="item">{{ item }}</n-breadcrumb-item>
            </n-breadcrumb>
          </template>
        </div>

        <div class="header-right">
          <n-tooltip v-if="!isTop">
            <template #trigger>
              <n-button quaternary :title="t('nav.refreshPage')" :aria-label="t('nav.refreshPage')" @click="refreshPage">
                <template #icon>
                  <n-icon><RefreshOutline /></n-icon>
                </template>
              </n-button>
            </template>
            {{ t('nav.refreshPage') }}
          </n-tooltip>
          <NotificationBell />
          <LanguageSwitch />
          <n-tooltip>
            <template #trigger>
              <n-button
                quaternary
                :title="appStore.darkMode ? t('nav.light') : t('nav.dark')"
                :aria-label="appStore.darkMode ? t('nav.light') : t('nav.dark')"
                @click="appStore.toggleDarkMode()"
              >
                <template #icon>
                  <n-icon>
                    <MoonOutline v-if="appStore.darkMode" />
                    <SunnyOutline v-else />
                  </n-icon>
                </template>
              </n-button>
            </template>
            {{ appStore.darkMode ? t('nav.light') : t('nav.dark') }}
          </n-tooltip>
          <n-tooltip>
            <template #trigger>
              <n-button quaternary :title="t('nav.appearance')" :aria-label="t('nav.appearance')" @click="settingsVisible = true">
                <template #icon>
                  <n-icon><SettingsOutline /></n-icon>
                </template>
              </n-button>
            </template>
            {{ t('nav.appearance') }}
          </n-tooltip>

          <n-dropdown v-if="tenantSwitcherVisible" trigger="click" :options="tenantMenuOptions" @select="onTenantSelect">
            <n-button quaternary size="small" class="tenant-chip" :aria-label="t('nav.tenants')">
              <n-icon><BusinessOutline /></n-icon>
              <span class="tenant-label">{{ tenantLabel }}</span>
            </n-button>
          </n-dropdown>

          <n-dropdown trigger="click" :options="userMenuOptions" @select="onUserMenuSelect">
            <n-button quaternary class="user-trigger">
              <n-avatar round :size="26" :src="userStore.avatar || undefined">
                {{ (userStore.displayName || 'U').charAt(0) }}
              </n-avatar>
              <span class="user-meta">
                <span class="header-user">{{ userStore.displayName }}</span>
                <span v-if="roleName" class="header-role">{{ roleName }}</span>
              </span>
            </n-button>
          </n-dropdown>
        </div>
      </n-layout-header>

      <n-layout-content class="layout-content">
        <div v-if="tabs.length > 0" class="tab-strip">
          <n-tabs
            type="card"
            size="small"
            :value="activeTabId"
            @update:value="activateTabById"
            @close="closeTabAndNavigate"
          >
            <n-tab
              v-for="tab in tabs"
              :key="tab.id"
              :name="tab.id"
              :tab="tab.title"
              :closable="tab.closable"
              tabindex="0"
              aria-haspopup="menu"
              @contextmenu="openTabContextMenu($event, tab)"
              @keydown="onTabKeydown($event, tab)"
            />
          </n-tabs>
          <n-dropdown trigger="click" :options="tabMenuOptions" @select="onTabMenuSelect">
            <n-button quaternary size="small" :title="t('common.more')" :aria-label="t('common.more')">
              <template #icon>
                <n-icon><EllipsisHorizontalOutline /></n-icon>
              </template>
            </n-button>
          </n-dropdown>
        </div>
        <TabContextMenu ref="tabContextMenu" :tabs="tabs" @select="onTabContextAction" />
        <router-view :key="refreshVersion" />
      </n-layout-content>
    </n-layout>

    <AiAssistant />
    <AppSettings v-model:show="settingsVisible" />
  </n-layout>
</template>

<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NIcon, useMessage, type DropdownOption, type MenuOption } from 'naive-ui';
import {
  BusinessOutline,
  ChevronBackOutline,
  CloseCircle,
  CloseCircleOutline,
  EllipsisHorizontalOutline,
  MenuOutline,
  MoonOutline,
  RefreshOutline,
  SearchOutline,
  SettingsOutline,
  SunnyOutline,
} from '@vicons/ionicons5';
import { createTab, openTab, shouldAutoCollapseSidebar, type MenuItem, type TabItem } from '@newlifex/cube';
import LanguageSwitch from '@/components/LanguageSwitch.vue';
import NotificationBell from '@/components/NotificationBell.vue';
import AppSettings from '@/components/AppSettings.vue';
import AiAssistant from '@/components/AiAssistant.vue';
import TabContextMenu from '@/components/TabContextMenu.vue';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { useNotifyStore } from '@/stores/notify';
import { switchTenant, switchingTenantId, TenantSwitchBusyError } from '@/api/tenants';
import { filterMenus, findMenuByPath, findMenuChain, flattenMenus } from '@/utils/menu';
import { resolveMenuTarget } from '@/utils/menuTarget';
import { resolveIconComponent, resolveMenuIcon } from '@/utils/icons';
import { buildHeaderTenantOptions, describeTenantFailure } from '@/utils/myTenants';
import { t } from '@/utils/i18n';
import { planTabAction, type TabActionPlan, type TabMenuAction } from '@/utils/tabMenu';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const appStore = useAppStore();
const userStore = useUserStore();
const notifyStore = useNotifyStore();

const siteName = computed(() => appStore.siteConfig?.name || t('common.appName'));
const siteMark = computed(() => (siteName.value || t('common.appInitial')).charAt(0));
const siteLogo = computed(() => appStore.siteConfig?.logo || '');
const version = computed(() => appStore.siteConfig?.version || '6.17');
const menuSearchEnabled = computed(() => appStore.siteConfig?.features?.menuSearch !== false);
const isTop = computed(() => appStore.layoutMode === 'top');
const roleName = computed(() => {
  const role = userStore.userInfo?.roleName || '';
  return role === userStore.displayName ? '' : role;
});
const menuKeyword = ref('');
const menuSearchRef = ref<{ focus: () => void } | null>(null);
const mobileSearchRef = ref<{ focus: () => void } | null>(null);
const settingsVisible = ref(false);

/** 皮肤扩展入口：后端菜单没有的 SPA 专属页面（H-02 ~ H-06 / F-02） */
const localMenus = computed<MenuItem[]>(() => [
  {
    id: -1000,
    name: 'NaiveUIExtensions',
    displayName: t('nav.extensions'),
    parentId: 0,
    url: '',
    icon: 'icon-apps',
    visible: true,
    children: [
      { id: -1001, name: 'NotifyCenter', displayName: t('notify.title'), parentId: -1000, url: '/notify', icon: 'icon-notification', visible: true, children: [], pinYin: 'xiaoxizhongxin', initials: 'xxzx' },
      { id: -1002, name: 'RolePermission', displayName: t('admin.rolePermission'), parentId: -1000, url: '/admin/role-permission', icon: 'icon-shield', visible: true, children: [], pinYin: 'juesequanxianshu', initials: 'jsqxs' },
      { id: -1003, name: 'UserRole', displayName: t('admin.userRole'), parentId: -1000, url: '/admin/user-role', icon: 'icon-user-group', visible: true, children: [], pinYin: 'yonghujuesefenpei', initials: 'yhjsfp' },
      { id: -1004, name: 'SettingsCenter', displayName: t('admin.settings'), parentId: -1000, url: '/admin/settings', icon: 'icon-settings', visible: true, children: [], pinYin: 'shezhizhongxin', initials: 'szzx' },
      { id: -1005, name: 'FileManager', displayName: t('admin.fileManager'), parentId: -1000, url: '/admin/files', icon: 'icon-folder', visible: true, children: [], pinYin: 'wenjianguanli', initials: 'wjgl' },
      { id: -1006, name: 'SpecialPages', displayName: t('admin.specialPages'), parentId: -1000, url: '/admin/special', icon: 'icon-storage', visible: true, children: [], pinYin: 'yunweiteshuye', initials: 'ywtsy' },
    ],
  },
]);

const allMenus = computed<MenuItem[]>(() =>
  userStore.userInfo?.isSystemAdmin ? [...(userStore.menus ?? []), ...localMenus.value] : (userStore.menus ?? []),
);
const filteredMenus = computed(() => filterMenus(allMenus.value, menuKeyword.value));

/** Ctrl/Cmd + K 聚焦菜单搜索；窄屏先展开抽屉 */
function onGlobalKeydown(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
  event.preventDefault();
  if (isNarrow.value) mobileMenu.value = true;
  else if (appStore.collapsed) appStore.collapsed = false;
  void nextTick(() => (isNarrow.value ? mobileSearchRef.value : menuSearchRef.value)?.focus());
}

/** 后端菜单 → Naive 菜单选项（保留图标、分组与 visible） */
function toMenuOptions(items: MenuItem[]): MenuOption[] {
  return items
    .filter((item) => item.visible !== false)
    .map((item) => {
      const icon = resolveMenuIcon(item.url, item.icon);
      const option: MenuOption = {
        key: item.url || `menu-${item.id}`,
        label: item.newWindow ? `${item.displayName || item.name} ↗` : item.displayName || item.name,
        icon: icon ? () => h(NIcon, { component: icon }) : undefined,
      };
      if (item.children?.length) option.children = toMenuOptions(item.children);
      return option;
    });
}

const menuOptions = computed(() => toMenuOptions(filteredMenus.value));
const showMenuEmpty = computed(() => !!menuKeyword.value.trim() && menuOptions.value.length === 0);

/** 搜索命中的分组节点，用于搜索时自动展开，避免结果被折叠隐藏 */
const keywordGroups = computed(() => {
  const keys: string[] = [];
  const walk = (items: MenuItem[]) => {
    for (const item of items) {
      if (item.children?.length) {
        keys.push(item.url || `menu-${item.id}`);
        walk(item.children);
      }
    }
  };
  walk(filteredMenus.value);
  return keys;
});

// ── 多标签页 ──
const tabs = ref<TabItem[]>([]);
const activeTabId = ref('');
const refreshVersion = ref(0);
const tabContextMenu = ref<InstanceType<typeof TabContextMenu> | null>(null);
const TABS_KEY = 'cube.naive.tabs';

function loadTabs() {
  try {
    const raw = sessionStorage.getItem(TABS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as TabItem[];
    if (Array.isArray(parsed))
      tabs.value = parsed.filter(
        (item) =>
          item?.id &&
          item?.fullPath &&
          !['/login', '/register', '/forgot-password', '/activate'].some((path) => item.fullPath.startsWith(path)),
      );
  } catch {
    /* ignore */
  }
}

function saveTabs() {
  try {
    sessionStorage.setItem(TABS_KEY, JSON.stringify(tabs.value));
  } catch {
    /* ignore */
  }
}

function ensureHomeTab() {
  if (tabs.value.length) return;
  tabs.value = [createTab('/home', '/home', t('nav.home'))];
  activeTabId.value = tabs.value[0].id;
}

/** 语言切换后按新语言刷新已打开页签标题 */
function relocalizeTabs() {
  tabs.value = tabs.value.map((tab) => {
    const chain = findMenuChain(allMenus.value, tab.path);
    if (chain.length) return { ...tab, title: chain[chain.length - 1].displayName || chain[chain.length - 1].name };
    const key = router.resolve(tab.fullPath).meta.title as string | undefined;
    return key ? { ...tab, title: t(key) } : tab;
  });
  saveTabs();
}

function syncTab() {
  const chain = findMenuChain(allMenus.value, route.path);
  const title = chain.length
    ? chain[chain.length - 1].displayName || chain[chain.length - 1].name
    : t((route.meta.title as string) || route.path);
  const tab = createTab(route.path, route.fullPath, title);
  tabs.value = openTab(tabs.value, tab);
  activeTabId.value = tab.id;
  saveTabs();
  if (title && title !== t('nav.dynamicPage')) document.title = t('common.pageTitle', title);
}

function activateTabById(id: string) {
  const tab = tabs.value.find((item) => item.id === id);
  if (!tab || tab.id === activeTabId.value) return;
  void router.push(tab.fullPath);
}

async function applyTabPlan(plan: TabActionPlan) {
  tabs.value = plan.tabs;
  activeTabId.value = plan.activeTabId;
  saveTabs();
  if (plan.navigateTo && plan.navigateTo !== route.fullPath) {
    try {
      await router.push(plan.navigateTo);
    } catch {
      // 导航被取消时保留菜单动作已产生的标签状态
    }
  }
  if (plan.refresh) refreshVersion.value += 1;
}

async function runTabAction(action: TabMenuAction, targetId: string) {
  const plan = planTabAction(tabs.value, activeTabId.value, targetId, action);
  if (plan) await applyTabPlan(plan);
}

async function closeTabAndNavigate(id: string) {
  await runTabAction('close', id);
}

function openTabContextMenu(event: MouseEvent | KeyboardEvent, tab: TabItem) {
  tabContextMenu.value?.open(event, tab);
}

function onTabKeydown(event: KeyboardEvent, tab: TabItem) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault();
    tabContextMenu.value?.open(event, tab);
    return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    activateTabById(tab.id);
  }
}

async function onTabContextAction(action: TabMenuAction, targetId: string) {
  await runTabAction(action, targetId);
}

const tabMenuOptions = computed<DropdownOption[]>(() => [
  {
    label: t('tabs.refreshCurrent'),
    key: 'refresh',
    icon: () => h(NIcon, { 'aria-hidden': 'true' }, () => h(RefreshOutline)),
  },
  {
    label: t('tabs.closeOthers'),
    key: 'closeOthers',
    icon: () => h(NIcon, { 'aria-hidden': 'true' }, () => h(CloseCircleOutline)),
  },
  {
    label: t('tabs.closeAll'),
    key: 'closeAll',
    icon: () => h(NIcon, { 'aria-hidden': 'true' }, () => h(CloseCircle)),
  },
]);

function onTabMenuSelect(key: string) {
  if (key === 'refresh' || key === 'closeOthers' || key === 'closeAll') {
    void runTabAction(key, activeTabId.value);
  }
}

// ── 菜单与面包屑 ──
const selectedKey = computed(() => route.path);
const openKeys = ref<string[]>([]);

const SPECIAL_TITLES: Record<string, string> = {
  '/home': 'nav.home',
  '/account/profile': 'nav.profile',
  '/account/security': 'nav.security',
  '/account/tenants': 'nav.myTenants',
  '/notify': 'nav.notify',
};

const breadcrumb = computed(() => {
  if (SPECIAL_TITLES[route.path]) return [t(SPECIAL_TITLES[route.path])];
  const chain = findMenuChain(allMenus.value, route.path);
  const names = chain.slice(1).map((item) => item.displayName || item.name);
  if (names.length) return names;
  return (route.meta.title as string) && route.path !== '/home' ? [t(route.meta.title as string)] : [];
});

function syncOpenKeys() {
  const chain = findMenuChain(allMenus.value, route.path);
  for (const item of chain) {
    if (item.children?.length) {
      const key = item.url || `menu-${item.id}`;
      if (!openKeys.value.includes(key)) openKeys.value = [...openKeys.value, key];
    }
  }
}

// 搜索时展开命中的分组，清空后回到当前路由所在链路
watch(menuKeyword, (value) => {
  if (!value.trim()) {
    syncOpenKeys();
    return;
  }
  const next = new Set([...openKeys.value, ...keywordGroups.value]);
  openKeys.value = Array.from(next);
});

watch(
  () => route.fullPath,
  () => {
    syncTab();
    syncOpenKeys();
    mobileMenu.value = false;
  },
);

function onMenuSelect(key: string) {
  if (!key || key.startsWith('menu-')) return;
  const item = findMenuByPath(allMenus.value, key);
  const target = resolveMenuTarget(key, item?.newWindow);
  if (target.kind === 'newWindow') {
    window.open(target.url, '_blank', 'noopener,noreferrer');
    return;
  }
  if (target.kind === 'external') {
    window.location.href = target.url;
    return;
  }
  if (target.kind === 'route') void router.push(target.url);
}

// ── 用户菜单 / 租户 ──
const headerTenants = computed(() => buildHeaderTenantOptions(userStore.userInfo, t('nav.systemAdmin')));
const tenantOptions = computed(() => headerTenants.value.options);
// 多租户开启就显示当前租户；所有已登录用户都可返回管理后台（0）
const tenantSwitcherVisible = computed(() => headerTenants.value.visible);

const currentTenantId = computed(() => Number(userStore.userInfo?.tenantId ?? 0) || 0);
const tenantLabel = computed(() => {
  const info = userStore.userInfo;
  if (!info?.enableTenant) return '';
  if (!info.tenantId) return t('nav.systemAdmin');
  return info.tenantName || info.tenantCode || String(info.tenantId);
});

const tenantMenuOptions = computed<DropdownOption[]>(() => [
  ...tenantOptions.value.map((tenant) => ({
    label: `${tenant.label}${tenant.id === currentTenantId.value ? ' ✓' : ''}`,
    key: `tenant:${tenant.id}`,
    // 与「我的租户」页共用切换锁：进行中禁用所有切换入口
    disabled: switchingTenantId.value !== null,
  })),
  { type: 'divider', key: 'tenant-divider' },
  { label: t('nav.myTenants'), key: 'my-tenants' },
]);

const userMenuOptions = computed<DropdownOption[]>(() => {
  const info = userStore.userInfo;
  const header = info
    ? [
        {
          label: `${info.displayName || info.name}${info.roleName && info.roleName !== info.displayName ? ` · ${info.roleName}` : ''}`,
          key: 'user-info',
          disabled: true,
        },
        { label: info.online ? t('nav.online') : t('nav.offline'), key: 'user-online', disabled: true },
        { type: 'divider', key: 'user-divider' },
      ]
    : [];
  const options: DropdownOption[] = [
    ...(header as DropdownOption[]),
    { label: t('nav.workbench'), key: 'home' },
    { label: t('nav.notify'), key: 'notify' },
    { label: t('nav.profile'), key: 'profile' },
    ...(info?.enableTenant ? [{ label: t('nav.myTenants'), key: 'tenants' }] : []),
    { label: t('nav.security'), key: 'security' },
    { label: t('nav.appearance'), key: 'appearance' },
  ];
  options.push({ type: 'divider', key: 'divider' }, { label: t('nav.logout'), key: 'logout' });
  return options;
});

async function onUserMenuSelect(key: string) {
  if (key === 'home') void router.push('/home');
  else if (key === 'notify') void router.push('/notify');
  else if (key === 'profile') void router.push('/account/profile');
  else if (key === 'tenants') void router.push('/account/tenants');
  else if (key === 'security') void router.push('/account/security');
  else if (key === 'appearance') settingsVisible.value = true;
  else if (key === 'logout') await handleLogout();
}

async function onTenantSelect(key: string) {
  if (key === 'my-tenants') {
    void router.push('/account/tenants');
    return;
  }
  if (!key.startsWith('tenant:')) return;
  const tenantId = Number(key.slice('tenant:'.length));
  if (tenantId === currentTenantId.value || switchingTenantId.value !== null) return;
  try {
    await switchTenant(tenantId);
    message.success(t('tenant.switchSuccess'));
    window.location.href = '/';
  } catch (ex) {
    if (ex instanceof TenantSwitchBusyError) return;
    // 租户请求走专用静默客户端，这里是唯一的错误提示；401 交给全局登录跳转
    const failure = describeTenantFailure(ex, t('tenant.switchFailed'), t('status.network'));
    if (!failure.unauthorized) message.error(failure.message);
  }
}

async function handleLogout() {
  await userStore.logout();
  notifyStore.reset();
  try {
    sessionStorage.removeItem(TABS_KEY);
  } catch {
    /* ignore */
  }
  await router.push('/login');
}

function refreshPage() {
  refreshVersion.value += 1;
}

// ── 响应式 ──
const isNarrow = ref(false);
const mobileMenu = ref(false);
let autoCollapsed = false;

function syncResponsive() {
  const narrow = shouldAutoCollapseSidebar(window.innerWidth);
  isNarrow.value = narrow;
  if (narrow) {
    if (!appStore.collapsed) {
      appStore.collapsed = true;
      autoCollapsed = true;
    }
  } else {
    mobileMenu.value = false;
    if (autoCollapsed) {
      appStore.collapsed = false;
      autoCollapsed = false;
    }
  }
}

// ── 语言切换：菜单与站点品牌由后端按 Accept-Language 下发，切换后重新拉取 ──
async function onLanguageChanged() {
  try {
    await appStore.fetchSiteConfig();
  } catch {
    /* 忽略 */
  }
  try {
    await userStore.fetchMenus();
    syncOpenKeys();
    relocalizeTabs();
    syncTab();
  } catch {
    /* 忽略 */
  }
}

// ── 初始化 ──
async function init() {
  loadTabs();
  ensureHomeTab();
  syncResponsive();
  try {
    await appStore.fetchSiteConfig();
  } catch {
    /* 站点配置失败不阻塞 */
  }
  try {
    await appStore.fetchSkinSetting();
  } catch {
    /* 皮肤设置失败不阻塞 */
  }
  try {
    await userStore.fetchUserInfo();
    await userStore.fetchMenus();
    syncOpenKeys();
    relocalizeTabs();
    void notifyStore.init();
  } catch {
    await router.push('/login');
  }
  syncTab();
}

onMounted(() => {
  void init();
  window.addEventListener('resize', syncResponsive);
  window.addEventListener('keydown', onGlobalKeydown);
  window.addEventListener('cube:language-changed', onLanguageChanged);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncResponsive);
  window.removeEventListener('keydown', onGlobalKeydown);
  window.removeEventListener('cube:language-changed', onLanguageChanged);
});

// 暴露给模板的辅助（顶层已使用）
void flattenMenus;
</script>

<style scoped>
.layout {
  min-height: 100vh;
}

.logo {
  height: 48px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: pointer;
  overflow: hidden;
  white-space: nowrap;
  font-weight: 600;
  font-size: 16px;
}

.logo-image {
  max-height: 32px;
  max-width: 180px;
}

.logo-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px 0 4px;
  cursor: pointer;
  font-weight: 600;
  white-space: nowrap;
  max-width: 220px;
  overflow: hidden;
}

.menu-search {
  padding: 4px 12px 8px;
}

.menu-empty {
  padding: 16px 0;
}

.sider-foot {
  padding: 12px;
  color: var(--text-4);
  font-size: 11px;
  text-align: center;
}

.layout-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 0 16px;
  gap: 12px;
}

.layout-header--top {
  gap: 8px;
}

.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.header-left {
  flex: 1;
}

.top-menu {
  flex: 1;
  min-width: 0;
  overflow: hidden;
}

.top-menu :deep(.n-menu-item-content) {
  padding-left: 10px;
  padding-right: 10px;
}

.header-user {
  margin-left: 6px;
  font-size: 13px;
}

.user-trigger {
  height: 40px;
}

.user-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.15;
  margin-inline-start: 6px;
}

.header-role {
  font-size: 11px;
  color: var(--text-4);
}

.tenant-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.tenant-label {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
}

.layout-content {
  padding: 16px;
}

.tab-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  overflow: hidden;
}

.tab-strip :deep(.n-tabs) {
  flex: 1;
  min-width: 0;
}

@media (max-width: 767px) {
  .layout-content {
    padding: 8px;
  }

  .user-meta,
  .tenant-label {
    display: none;
  }

  .layout-header {
    padding: 0 8px;
  }

  .header-right {
    gap: 4px;
  }
}
</style>



