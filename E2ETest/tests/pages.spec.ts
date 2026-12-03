import { expect, test } from '@playwright/test';
import { collectPageErrors } from './helpers';

/** 菜单中的全部实体列表页（目录节点、配置页与专用页由其他用例覆盖） */
const entityPages: { path: string; name: string }[] = [
  { path: '/Test/TestField', name: '字段类型测试' },
  { path: '/School/Class', name: '班级' },
  { path: '/School/Student', name: '学生' },
  { path: '/Admin/User', name: '用户' },
  { path: '/Admin/Department', name: '部门' },
  { path: '/Admin/Role', name: '角色' },
  { path: '/Admin/Menu', name: '菜单' },
  { path: '/Admin/Log', name: '审计日志' },
  { path: '/Admin/Parameter', name: '字典参数' },
  { path: '/Admin/AccessRule', name: '访问规则' },
  { path: '/Admin/MailConfig', name: '邮件配置' },
  { path: '/Admin/NotificationRecord', name: '通知记录' },
  { path: '/Admin/OAuthConfig', name: 'OAuth配置' },
  { path: '/Admin/OAuthLog', name: 'OAuth日志' },
  { path: '/Admin/SmsConfig', name: '短信配置' },
  { path: '/Admin/UserConnect', name: '用户连接' },
  { path: '/Admin/UserOnline', name: '用户在线' },
  { path: '/Admin/UserStat', name: '用户统计' },
  { path: '/Admin/UserToken', name: '用户令牌' },
  { path: '/Cube/Area', name: '地区' },
  { path: '/Cube/App', name: '应用系统' },
  { path: '/Cube/Attachment', name: '附件' },
  { path: '/Cube/CronJob', name: '定时作业' },
  { path: '/Cube/AppLog', name: '应用日志' },
  { path: '/Cube/PrincipalAgent', name: '委托代理' },
];

test.describe('全部实体列表页加载', () => {
  for (const item of entityPages) {
    test(`${item.name} ${item.path} 加载表格且无脚本错误`, async ({ page }) => {
      const errors = collectPageErrors(page);
      await page.goto(item.path);

      await expect(page.locator('.n-data-table').first()).toBeVisible();
      await expect(page.locator('.n-data-table-th').first()).toBeVisible();
      await expect(page.getByText('页面暂不支持')).toHaveCount(0);
      await expect(page.getByText('工作台加载失败')).toHaveCount(0);

      expect(errors, errors.join('\n')).toEqual([]);
    });
  }
});
