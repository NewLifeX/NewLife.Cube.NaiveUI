import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import DefaultLayout from '@/layouts/default.vue';
import cubeApi from '@/api';
import { buildLoginLocation, isAuthPath } from '@/utils/redirect';
import { t } from '@/utils/i18n';

/** 无需登录即可访问的页面 */
const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/activate', '/403'];

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/login/index.vue'),
    meta: { title: 'login.title' },
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/login/register.vue'),
    meta: { title: 'register.title' },
  },
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('@/views/login/forgot-password.vue'),
    meta: { title: 'forgot.resetTitle' },
  },
  {
    path: '/activate',
    name: 'Activate',
    component: () => import('@/views/activate/index.vue'),
    meta: { title: 'activate.title' },
  },
  {
    path: '/403',
    name: 'Forbidden',
    component: () => import('@/views/error/403.vue'),
    meta: { title: 'status.forbiddenTitle' },
  },
  {
    path: '/',
    component: DefaultLayout,
    redirect: '/home',
    children: [
      {
        path: 'home',
        name: 'Home',
        component: () => import('@/views/home/index.vue'),
        meta: { title: 'nav.home' },
      },
      {
        // Cube 菜单「首页」指向 Admin/Index，SPA 的工作台在 /home
        path: 'Admin/Index',
        redirect: '/home',
      },
      {
        // 聚合工作台账单的显式路由，不能被通用动态页当成单对象配置页
        path: 'Admin/Index/Dashboard',
        redirect: '/home',
      },
      {
        // 后端菜单沿用 MVC 专用页路径，映射到 SPA 的专用页实现（H-05 / H-06）
        path: 'Admin/File',
        redirect: '/admin/files',
      },
      {
        path: 'Admin/NotificationSend',
        redirect: '/admin/notify-send',
      },
      {
        path: 'Cube/Widget',
        redirect: '/admin/widgets',
      },
      {
        // SSO 未绑定回跳：后端会落到 MVC 登录地址，SPA 转到登录页并提示
        path: 'Admin/User/Login',
        redirect: (to) => ({ path: '/login', query: { ...to.query, ssoPending: '1' } }),
      },
      {
        path: 'Admin/User/Register',
        redirect: (to) => ({ path: '/register', query: { ...to.query } }),
      },
      {
        path: 'account/profile',
        name: 'Profile',
        component: () => import('@/views/account/profile.vue'),
        meta: { title: 'account.profileTitle' },
      },
      {
        path: 'account/security',
        name: 'Security',
        component: () => import('@/views/account/security.vue'),
        meta: { title: 'nav.security' },
      },
      {
        path: 'account/tenants',
        name: 'MyTenants',
        component: () => import('@/views/account/tenants.vue'),
        meta: { title: 'tenant.title' },
      },
      {
        path: 'notify',
        name: 'Notify',
        component: () => import('@/views/notify/index.vue'),
        meta: { title: 'notify.title' },
      },
      {
        path: 'admin/tenant-members',
        name: 'AdminTenantMembers',
        component: () => import('@/views/admin/TenantMembers.vue'),
        meta: { title: 'tenantMember.title' },
      },
      {
        // 与后端菜单地址对齐（Admin/TenantUser/Manage?tenantId=）：菜单点击直达成员管理（SPA-63r）
        path: 'Admin/TenantUser/Manage',
        name: 'AdminTenantUserManage',
        component: () => import('@/views/admin/TenantMembers.vue'),
        meta: { title: 'tenantMember.title' },
      },
      {
        path: 'admin/role-permission',
        name: 'AdminRolePermission',
        component: () => import('@/views/admin/RolePermission.vue'),
        meta: { title: 'admin.rolePermission' },
      },
      {
        path: 'admin/user-role',
        name: 'AdminUserRole',
        component: () => import('@/views/admin/UserRole.vue'),
        meta: { title: 'admin.userRole' },
      },
      {
        path: 'admin/settings',
        name: 'AdminSettings',
        component: () => import('@/views/admin/Settings.vue'),
        meta: { title: 'admin.settings' },
      },
      {
        path: 'admin/files',
        name: 'AdminFiles',
        component: () => import('@/views/admin/FileManager.vue'),
        meta: { title: 'admin.fileManager' },
      },
      {
        path: 'admin/special',
        name: 'AdminSpecial',
        component: () => import('@/views/admin/SpecialPage.vue'),
        meta: { title: 'admin.specialPages' },
      },
      {
        path: 'admin/db',
        name: 'AdminDb',
        component: () => import('@/views/admin/DbPage.vue'),
        meta: { title: 'admin.database' },
      },
      {
        path: 'admin/lov',
        name: 'AdminLov',
        component: () => import('@/views/admin/LovPage.vue'),
        meta: { title: 'admin.lov' },
      },
      {
        path: 'admin/widgets',
        name: 'AdminWidgets',
        component: () => import('@/views/admin/WidgetsPage.vue'),
        meta: { title: 'admin.widgets' },
      },
      {
        path: 'admin/notify-send',
        name: 'AdminNotifySend',
        component: () => import('@/views/admin/NotifySendPage.vue'),
        meta: { title: 'admin.notifySend' },
      },
      {
        // 模型：复用通用实体页，固定实体路径（H-06）
        path: 'admin/model',
        name: 'AdminModel',
        component: () => import('@/views/dynamic/DynamicPage.vue'),
        meta: { title: 'admin.model', entityType: '/Cube/ModelTable' },
      },
      {
        // 定时作业：复用通用实体页（H-06）
        path: 'admin/jobs',
        name: 'AdminJobs',
        component: () => import('@/views/dynamic/DynamicPage.vue'),
        meta: { title: 'admin.jobs', entityType: '/Cube/CronJob' },
      },
      {
        // 用户详情（系统管理员查看指定用户）：`/Detail?Id=` 与 `/Detail/:id` 两种深链都支持
        path: 'Admin/User/Detail',
        alias: ['/admin/user/detail'],
        name: 'AdminUserDetail',
        component: () => import('@/views/admin/UserDetail.vue'),
        meta: { title: 'userDetail.title' },
      },
      {
        path: 'Admin/User/Detail/:id',
        alias: ['/admin/user/detail/:id'],
        name: 'AdminUserDetailById',
        component: () => import('@/views/admin/UserDetail.vue'),
        meta: { title: 'userDetail.title' },
      },
      {
        // 编辑入口仍激活“资料详情”导航项；当前皮肤以只读详情承接，避免落到无 /meta 的降级页
        path: 'Admin/User/Edit',
        name: 'AdminUserEdit',
        component: () => import('@/views/admin/UserDetail.vue'),
        meta: { title: 'userDetail.title' },
      },
      {
        path: ':type+',
        name: 'DynamicPage',
        component: () => import('@/views/dynamic/DynamicPage.vue'),
        meta: { title: 'nav.dynamicPage' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/error/404.vue'),
    meta: { title: 'status.notFoundTitle' },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to) => {
  if (isAuthPath(to.path) || PUBLIC_PATHS.includes(to.path)) return true;
  if (!cubeApi.tokenManager.getToken()) return buildLoginLocation(to.fullPath);
  return true;
});

router.afterEach((to) => {
  const title = (to.meta.title as string) || '';
  document.title = title ? t('common.pageTitle', t(title)) : t('common.appShort');
});

export default router;
