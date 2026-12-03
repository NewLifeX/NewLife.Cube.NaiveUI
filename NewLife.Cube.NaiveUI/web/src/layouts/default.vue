<template>
  <n-layout has-sider class="layout">
    <n-layout-sider
      v-if="!isNarrow"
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
        <span v-else class="logo-text">{{ appStore.collapsed ? '魔' : siteName }}</span>
      </div>
      <div v-if="menuSearchEnabled && !appStore.collapsed" class="menu-search">
        <n-input
          ref="menuSearchRef"
          v-model:value="menuKeyword"
          size="small"
          placeholder="搜索菜单"
          title="菜单搜索（Ctrl+K）"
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
    </n-layout-sider>

    <!-- 窄屏抽屉菜单 -->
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
            placeholder="搜索菜单"
            title="菜单搜索（Ctrl+K）"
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
      </n-drawer-content>
    </n-drawer>

    <n-layout>
      <n-layout-header bordered class="layout-header">
        <div class="header-left">
          <n-button quaternary @click="isNarrow ? (mobileMenu = true) : appStore.toggleCollapsed()">
            <template #icon>
              <n-icon>
                <MenuOutline v-if="isNarrow || appStore.collapsed" />
                <ChevronBackOutline v-else />
              </n-icon>
            </template>
          </n-button>
          <n-breadcrumb>
            <n-breadcrumb-item>
              <router-link to="/home">首页</router-link>
            </n-breadcrumb-item>
            <n-breadcrumb-item v-for="item in breadcrumb" :key="item">{{ item }}</n-breadcrumb-item>
          </n-breadcrumb>
        </div>

        <div class="header-right">
          <n-tooltip>
            <template #trigger>
              <n-button quaternary title="刷新当前页" aria-label="刷新当前页" @click="refreshPage">
                <template #icon>
                  <n-icon><RefreshOutline /></n-icon>
                </template>
              </n-button>
            </template>
            刷新当前页
          </n-tooltip>
          <LanguageSwitch />
          <n-tooltip>
            <template #trigger>
              <n-button quaternary :title="appStore.darkMode ? '浅色主题' : '深色主题'" :aria-label="appStore.darkMode ? '浅色主题' : '深色主题'" @click="appStore.toggleDarkMode()">
                <template #icon>
                  <n-icon>
                    <MoonOutline v-if="appStore.darkMode" />
                    <SunnyOutline v-else />
                  </n-icon>
                </template>
              </n-button>
            </template>
            {{ appStore.darkMode ? '浅色主题' : '深色主题' }}
          </n-tooltip>
          <n-dropdown trigger="click" :options="userMenuOptions" @select="onUserMenuSelect">
            <n-button quaternary>
              <n-avatar round :size="26" :src="userStore.avatar || undefined">
                {{ (userStore.displayName || 'U').charAt(0) }}
              </n-avatar>
              <span class="header-user">{{ userStore.displayName }}</span>
            </n-button>
          </n-dropdown>
        </div>
      </n-layout-header>

      <n-layout-content class="layout-content">
        <div v-if="tabs.length > 1" class="tab-strip">
          <n-tabs
            type="card"
            size="small"
            :value="activeTabId"
            @update:value="activateTabById"
            @close="closeTabAndNavigate"
          >
            <n-tab v-for="t in tabs" :key="t.id" :name="t.id" :tab="t.title" :closable="t.closable" />
          </n-tabs>
          <n-dropdown trigger="click" :options="tabMenuOptions" @select="onTabMenuSelect">
            <n-button quaternary size="small" title="更多" aria-label="更多">
              <template #icon>
                <n-icon><EllipsisHorizontalOutline /></n-icon>
              </template>
            </n-button>
          </n-dropdown>
        </div>
        <router-view />
      </n-layout-content>
    </n-layout>

    <!-- AI 助手：登录后所有布局页面显示，AISwitch 由组件读取站点配置控制 -->
    <AiAssistant />
  </n-layout>
</template>

<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NIcon, useMessage, type DropdownOption, type MenuOption } from 'naive-ui';
import {
  ChevronBackOutline,
  EllipsisHorizontalOutline,
  MenuOutline,
  MoonOutline,
  RefreshOutline,
  SearchOutline,
  SunnyOutline,
} from '@vicons/ionicons5';
import {
  closeAllTabs,
  closeOtherTabs,
  closeTab,
  createTab,
  openTab,
  shouldAutoCollapseSidebar,
  type MenuItem,
  type TabItem,
} from '@newlifex/cube';
import LanguageSwitch from '@/components/LanguageSwitch.vue';
import AiAssistant from '@/components/AiAssistant.vue';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import cubeApi from '@/api';
import { filterMenus, findMenuChain } from '@/utils/menu';
import { resolveIconComponent } from '@/utils/icons';
import { saveTenant } from '@/utils/tenant';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const appStore = useAppStore();
const userStore = useUserStore();

const siteName = computed(() => appStore.siteConfig?.name || '魔方管理平台');
const siteLogo = computed(() => appStore.siteConfig?.logo || '');
const menuSearchEnabled = computed(() => appStore.siteConfig?.features?.menuSearch !== false);
const menuKeyword = ref('');
const menuSearchRef = ref<{ focus: () => void } | null>(null);
const mobileSearchRef = ref<{ focus: () => void } | null>(null);
const filteredMenus = computed(() => filterMenus(userStore.menus, menuKeyword.value));

/** Ctrl/Cmd + K 聚焦菜单搜索；窄屏先展开抽屉 */
function onGlobalKeydown(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
  event.preventDefault();
  if (isNarrow.value) mobileMenu.value = true;
  void nextTick(() => (isNarrow.value ? mobileSearchRef.value : menuSearchRef.value)?.focus());
}

/** 后端菜单 → Naive 菜单选项（保留图标与分组） */
function toMenuOptions(items: MenuItem[]): MenuOption[] {
  return items
    .filter((item) => item.visible !== false)
    .map((item) => {
      const icon = resolveIconComponent(item.icon);
      const option: MenuOption = {
        key: item.url || `menu-${item.id}`,
        label: item.displayName || item.name,
        icon: icon ? () => h(NIcon, { component: icon }) : undefined,
      };
      if (item.children?.length) option.children = toMenuOptions(item.children);
      return option;
    });
}

const menuOptions = computed(() => toMenuOptions(filteredMenus.value));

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
const TABS_KEY = 'cube.naive.tabs';

function loadTabs() {
  try {
    const raw = localStorage.getItem(TABS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as TabItem[];
    if (Array.isArray(parsed)) tabs.value = parsed.filter((item) => item?.id && item?.fullPath);
  } catch {
    /* ignore */
  }
}

function saveTabs() {
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify(tabs.value));
  } catch {
    /* ignore */
  }
}

function ensureHomeTab() {
  if (tabs.value.length) return;
  tabs.value = [createTab('/home', '/home', '首页')];
  activeTabId.value = tabs.value[0].id;
}

function syncTab() {
  const chain = findMenuChain(userStore.menus, route.path);
  const title = chain.length ? chain[chain.length - 1].displayName || chain[chain.length - 1].name : (route.meta.title as string) || route.path;
  const tab = createTab(route.path, route.fullPath, title);
  tabs.value = openTab(tabs.value, tab);
  activeTabId.value = tab.id;
  saveTabs();
}

function activateTabById(id: string) {
  const tab = tabs.value.find((item) => item.id === id);
  if (!tab || tab.id === activeTabId.value) return;
  void router.push(tab.fullPath);
}

function closeTabAndNavigate(id: string) {
  const result = closeTab(tabs.value, id, activeTabId.value);
  tabs.value = result.tabs;
  saveTabs();
  if (result.nextActiveId) {
    activeTabId.value = result.nextActiveId;
    const next = tabs.value.find((t) => t.id === result.nextActiveId);
    if (next) void router.push(next.fullPath);
  }
}

const tabMenuOptions: DropdownOption[] = [
  { label: '关闭其它', key: 'others' },
  { label: '关闭全部', key: 'all' },
];

function onTabMenuSelect(key: string) {
  if (key === 'others') {
    tabs.value = closeOtherTabs(tabs.value, activeTabId.value);
    saveTabs();
    return;
  }
  tabs.value = closeAllTabs(tabs.value);
  const home = tabs.value[0];
  if (home) {
    activeTabId.value = home.id;
    void router.push(home.fullPath);
  }
  saveTabs();
}

// ── 菜单与面包屑 ──
const selectedKey = computed(() => route.path);
const openKeys = ref<string[]>([]);

const breadcrumb = computed(() => {
  const special: Record<string, string> = {
    '/home': '首页',
    '/account/profile': '个人资料',
    '/account/security': '安全设置',
  };
  if (special[route.path]) return [];
  const chain = findMenuChain(userStore.menus, route.path);
  const names = chain.slice(1).map((item) => item.displayName || item.name);
  if (names.length) return names;
  return (route.meta.title as string) && route.path !== '/home' ? [route.meta.title as string] : [];
});

function syncOpenKeys() {
  const chain = findMenuChain(userStore.menus, route.path);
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
  if (key && !key.startsWith('menu-')) void router.push(key);
}

// ── 用户菜单 / 租户 ──
const tenantOptions = computed(() => {
  const info = userStore.userInfo;
  if (!info?.enableTenant) return [];
  const list = [...(info.tenants ?? [])];
  if (info.isSystemAdmin) list.unshift({ id: 0, name: '管理后台' });
  return list;
});

const userMenuOptions = computed<DropdownOption[]>(() => {
  const options: DropdownOption[] = [
    { label: '个人资料', key: 'profile' },
    { label: '安全设置', key: 'security' },
  ];
  if (tenantOptions.value.length) {
    options.push({
      type: 'group',
      label: '切换租户',
      key: 'tenant-group',
      children: tenantOptions.value.map((tenant) => ({
        label: `${tenant.name || tenant.code}（${tenant.id === 0 ? '管理后台' : '租户'}）`,
        key: `tenant:${tenant.id}`,
      })),
    });
  }
  options.push({ type: 'divider', key: 'divider' }, { label: '退出登录', key: 'logout' });
  return options;
});

async function onUserMenuSelect(key: string) {
  if (key === 'profile') void router.push('/account/profile');
  else if (key === 'security') void router.push('/account/security');
  else if (key === 'logout') await handleLogout();
  else if (key.startsWith('tenant:')) {
    const tenantId = Number(key.slice('tenant:'.length));
    try {
      const res = await cubeApi.user.switchTenant(tenantId);
      if (res.code !== 0) {
        message.error(res.message || '切换租户失败');
        return;
      }
      const tenant = tenantOptions.value.find((item) => item.id === tenantId);
      saveTenant(tenant?.code ?? '');
      message.success('租户已切换');
      window.location.reload();
    } catch (ex) {
      message.error(ex instanceof Error ? ex.message : '切换租户失败');
    }
  }
}

async function handleLogout() {
  await userStore.logout();
  try {
    localStorage.removeItem(TABS_KEY);
  } catch {
    /* ignore */
  }
  await router.push('/login');
}

function refreshPage() {
  window.location.reload();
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
    await userStore.fetchUserInfo();
    await userStore.fetchMenus();
    syncOpenKeys();
  } catch {
    await router.push('/login');
  }
  syncTab();
}

onMounted(() => {
  void init();
  window.addEventListener('resize', syncResponsive);
  window.addEventListener('keydown', onGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncResponsive);
  window.removeEventListener('keydown', onGlobalKeydown);
});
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

.menu-search {
  padding: 4px 12px 8px;
}

.layout-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 0 16px;
}

.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-user {
  margin-left: 6px;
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

  .header-user {
    display: none;
  }

  .layout-header {
    padding: 0 8px;
  }
}
</style>
