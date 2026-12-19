/**
 * README 界面截图采集脚本（NaiveUI）
 *
 * 用法：
 *   1. 构建前端（web → ../wwwroot）并 dotnet build 解决方案
 *   2. 启动 UserCenter 示例站：Bin/UserCenter/UserCenter.exe --urls http://localhost:7121
 *   3. cd E2ETest && pnpm install && pnpm exec playwright install chromium
 *   4. node screenshots/capture.mjs
 *
 * 产物：Doc/screenshots/{zh-CN,en-US}/*.png（桌面 1728×900，移动端 390×844；登录页按卡片裁剪）
 * 演示数据通过 /api/Admin/User 写入（用户名 demo_ 前缀，截图后按返回主键清理）。
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:7121';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const OUT_ROOT = path.join(REPO_ROOT, 'Doc', 'screenshots');
const LANGS = (process.env.SHOT_LANGS || 'zh-CN,en-US').split(',').map((s) => s.trim()).filter(Boolean);
const LANG_KEY = 'cube.naive.lang';
const THEME_KEY = 'cube.naive.theme';
const DESKTOP = { width: 1728, height: 900 };
const MOBILE = { width: 390, height: 844 };

const SEED_USERS = [
  { Name: 'demo_zhangming', DisplayName: '张明', Sex: 1, Age: 28, Mobile: '13800000001', Enable: true },
  { Name: 'demo_lijing', DisplayName: '李静', Sex: 2, Age: 32, Mobile: '13800000002', Enable: true },
  { Name: 'demo_wanghao', DisplayName: '王浩', Sex: 1, Age: 35, Mobile: '13800000003', Enable: true },
  { Name: 'demo_zhaoxue', DisplayName: '赵雪', Sex: 2, Age: 26, Mobile: '13800000004', Enable: true },
  { Name: 'demo_chenchen', DisplayName: '陈晨', Sex: 1, Age: 30, Mobile: '13800000005', Enable: true },
  { Name: 'demo_zhouyue', DisplayName: '周悦', Sex: 2, Age: 24, Mobile: '13800000006', Enable: true },
];

/** 列表列偏好（服务端 Page-columns 配置），只保留核心列 */
const PAGE_CONFIG = {
  hidden: ['Id', 'AvatarImage', 'Mail', 'AreaName', 'RoleNames', 'DepartmentName', 'Logins', 'LastLogin', 'OnlineTime'],
  order: ['Name', 'DisplayName', 'Sex', 'Mobile', 'RoleName', 'Enable'],
  fixed: [],
};

const AI_ANSWER = {
  'zh-CN': [
    '## 用户数据概览',
    '',
    '当前列表共 **6** 名用户，平均年龄 29.2 岁，全部处于启用状态。',
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    '| 用户总数 | 6 |',
    '| 平均年龄 | 29.2 |',
    '| 启用比例 | 100% |',
    '',
    '> 建议按角色与部门维度继续下钻，定位长期未登录账号。',
  ].join('\n'),
  'en-US': [
    '## User overview',
    '',
    'The list has **6** users, all enabled, average age 29.2.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    '| Users | 6 |',
    '| Average age | 29.2 |',
    '| Enabled | 100% |',
    '',
    '> Drill down by role and department next.',
  ].join('\n'),
};

const log = (...args) => console.log('[shots]', ...args);

async function settle(page, ms = 600) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, dir, name, clip) {
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled', ...(clip ? { clip } : {}) });
  const size = fs.statSync(file).size;
  log(`${path.basename(path.dirname(file))}/${name}.png ${(size / 1024).toFixed(0)} KB`);
  return { name, file, size };
}

/** 登录页只保留卡片与少量留白，避免大片纯色背景占满图 */
async function shotLogin(page, dir) {
  const box = await page.locator('.login-card').boundingBox();
  if (!box) return shot(page, dir, 'login');
  const pad = 48;
  const viewport = page.viewportSize();
  const clip = {
    x: Math.max(0, Math.round(box.x - pad)),
    y: Math.max(0, Math.round(box.y - pad)),
    width: Math.round(box.width + pad * 2),
    height: Math.round(box.height + pad * 2),
  };
  if (viewport) {
    clip.width = Math.min(clip.width, viewport.width - clip.x);
    clip.height = Math.min(clip.height, viewport.height - clip.y);
  }
  return shot(page, dir, 'login', clip);
}

async function login(page, lang = 'zh-CN') {
  const isZh = lang !== 'en-US';
  const username = page.getByPlaceholder(isZh ? '请输入用户名' : 'Enter Username');
  const password = page.getByPlaceholder(isZh ? '请输入密码' : 'Enter Password');
  await page.goto('/login');
  await username.waitFor({ timeout: 30000 });
  await settle(page, 800);
  await username.fill('admin');
  await password.fill('admin');
  await page.locator('.login-card').getByRole('button', { name: isZh ? '登录' : 'Sign in', exact: true }).click();
  await page.waitForURL('**/home', { timeout: 30000 });
  // 等“登录成功”提示消失，避免遮挡顶部区域
  await page.locator('.n-message').first().waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {});
  await settle(page, 1500);
}

/** 等监控曲线至少两个点，避免截图里曲线空白 */
async function waitMonitor(page) {
  await page
    .waitForFunction(
      () => ((document.querySelector('.line-cpu')?.getAttribute('points') || '').trim().split(/\s+/).length >= 2),
      null,
      { timeout: 30000 },
    )
    .catch(() => {});
}

/** 通过接口准备一份干净的演示数据，返回新建行主键 */
async function seed(page) {
  const list = await page.request.get('/api/Admin/User?pageIndex=0&pageSize=100');
  if (list.ok()) {
    const json = await list.json();
    const rows = Array.isArray(json?.data) ? json.data : (json?.data?.rows ?? []);
    for (const row of rows) {
      const name = row?.name ?? row?.Name;
      // 清理历史截图遗留（shot_/demo_ 前缀），避免示例库旧数据进入截图
      if (row?.id != null && (/^(shot|demo)_/.test(name) || SEED_USERS.some((x) => x.Name === name))) {
        await page.request.delete(`/api/Admin/User/${row.id}`);
      }
    }
  }

  const ids = [];
  for (const row of SEED_USERS) {
    const res = await page.request.post('/api/Admin/User', { data: row });
    const json = await res.json().catch(() => null);
    const id = json?.data?.id ?? json?.data?.Id;
    if (id != null) ids.push(id);
  }
  log(`演示数据已写入：${ids.length} 名用户`);
  return ids;
}

/** 截图后按主键清理演示用户 */
async function cleanup(page, ids) {
  for (const id of ids) await page.request.delete(`/api/Admin/User/${id}`).catch(() => {});
  if (ids.length) log(`演示数据已清理：${ids.length} 名用户`);
}

/** 读取服务端列配置（kind=columns），用于截图后还原 */
async function readPageConfig(page) {
  const res = await page.request.get('/Cube/GetPageConfig?kind=columns&page=/Admin/User');
  if (!res.ok()) return null;
  const json = await res.json().catch(() => null);
  return json?.data ?? null;
}

/** 覆盖服务端列配置 */
async function writePageConfig(page, config) {
  const res = await page.request.post('/Cube/SetPageConfig?kind=columns&page=/Admin/User', { data: config });
  return res.ok();
}

/** 打开站点开关：AI 助手（截图后还原） */
async function enableAi(page) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return null;
  const json = await res.json().catch(() => null);
  const model = json?.data?.data ?? json?.data;
  if (!model || typeof model !== 'object') return null;
  const original = model.aiSwitch === true;
  if (!original) {
    model.aiSwitch = true;
    await page.request.put('/api/Admin/Cube', { data: model });
  }
  return { model, original };
}

async function restoreAi(page, state) {
  if (!state || state.original) return;
  await page.request.put('/api/Admin/Cube', { data: { ...state.model, aiSwitch: false } }).catch(() => {});
}

/** 关键字过滤演示用户 */
async function searchDemo(page, lang) {
  // 新版后端元数据已移除 Q/keyword 搜索字段；刚写入的 demo_ 用户按编号倒序位于第一页顶部，
  // 这里只等表格行就绪，不再输入已被移除的关键字。
  void lang;
  await page
    .waitForFunction(() => document.querySelectorAll('.n-data-table-tbody .n-data-table-tr').length >= 6, null, { timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(800);
}

/** 新增弹窗填入演示值（占位符随界面语言变化，中英文都尝试） */
async function fillDemoForm(page, lang) {
  const values = [
    [['Name', '名称'], '陈小雨'],
    [['Password', '密码'], 'e2e12345'],
    [['Nickname', '昵称'], '陈小雨'],
    [['Mail', '邮件'], 'e2e@example.com'],
    [['Mobile', '手机'], '13800138000'],
    [['Age', '年龄'], '18'],
  ];
  const modal = page.locator('.n-modal').last();
  const prefix = lang === 'en-US' ? 'Enter ' : '请输入';
  for (const [labels, value] of values) {
    for (const label of labels) {
      const input = modal.locator(`input[placeholder="${prefix}${label}"]`).first();
      if (await input.isVisible().catch(() => false)) {
        await input.fill(value);
        break;
      }
    }
  }
}

async function mockAi(page, lang) {
  const answer = AI_ANSWER[lang] ?? AI_ANSWER['zh-CN'];
  await page.route('**/Ai/AiChat', async (route) => {
    const events = [
      { type: 'tool_call_start', toolCallId: 't1', name: 'query_data' },
      { type: 'tool_call_done', toolCallId: 't1', name: 'query_data', result: '{"count":6}' },
      { type: 'content_delta', content: answer },
      { type: 'message_done' },
    ];
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
    });
  });
}

async function captureLanguage(browser, lang) {
  const dir = path.join(OUT_ROOT, lang);
  fs.mkdirSync(dir, { recursive: true });
  const isZh = lang !== 'en-US';
  const shots = [];

  const context = await browser.newContext({ baseURL: BASE, viewport: DESKTOP, locale: lang, deviceScaleFactor: 1 });
  await context.addInitScript(([langKey, themeKey, language]) => {
    try {
      localStorage.setItem(langKey, language);
      if (!localStorage.getItem(themeKey)) localStorage.setItem(themeKey, 'light');
    } catch {
      /* 隐私模式忽略 */
    }
  }, [LANG_KEY, THEME_KEY, lang]);
  const page = await context.newPage();

  await page.goto('/login');
  await page.locator('.login-card').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: isZh ? '登录' : 'Sign in', exact: true }).first().waitFor({ timeout: 30000 }).catch(() => {});
  await settle(page, 900);
  shots.push(await shotLogin(page, dir));

  await login(page, lang);
  await waitMonitor(page);
  await settle(page, 600);
  shots.push(await shot(page, dir, 'workbench'));

  await page.goto('/Admin/User');
  await page.locator('.n-data-table').waitFor({ timeout: 30000 });
  await settle(page, 700);
  await searchDemo(page, lang);
  shots.push(await shot(page, dir, 'list'));

  await page.getByRole('button', { name: isZh ? '新增' : 'Add', exact: true }).first().click();
  await page.locator('.n-modal').last().waitFor({ timeout: 15000 });
  await settle(page, 500);
  await fillDemoForm(page, lang);
  // 表单较长，缩放到 80% 让完整表单与底部按钮同屏
  await page.evaluate(() => {
    document.body.style.zoom = '0.8';
  });
  await page.mouse.move(0, 0);
  await settle(page, 600);
  shots.push(await shot(page, dir, 'form'));
  await page.evaluate(() => {
    document.body.style.zoom = '';
  });
  await page.getByRole('button', { name: isZh ? '取消' : 'Cancel', exact: true }).last().click();
  await page.waitForTimeout(500);
  const leave = page.getByRole('button', { name: isZh ? '离开' : 'Leave', exact: true });
  if (await leave.first().isVisible().catch(() => false)) await leave.first().click();
  await page.waitForTimeout(400);

  await page.goto('/account/profile');
  await page.locator('.profile-card').waitFor({ timeout: 30000 });
  await settle(page, 900);
  shots.push(await shot(page, dir, 'user-center'));

  // 管理员用户上下文：用户详情页顶部的 UserNav（资料详情 / 关联账号 / 令牌 / OAuth / 日志 / 通知）
  const meRes = await page.request.get('/Auth/Info');
  const me = (await meRes.json().catch(() => null))?.data ?? {};
  await page.goto(`/Admin/User/Detail?Id=${Number(me.id) || 1}`);
  await page.locator('[data-testid="user-nav"]').waitFor({ timeout: 30000 });
  await settle(page, 900);
  shots.push(await shot(page, dir, 'user-nav'));

  await mockAi(page, lang);
  await page.goto('/Admin/User');
  await page.locator('.n-data-table').waitFor({ timeout: 30000 });
  await settle(page, 700);
  await searchDemo(page, lang);
  await page.locator('.ai-fab').click();
  await page.locator('.ai-panel').waitFor({ timeout: 15000 });
  await page.locator('.ai-panel-footer textarea').fill(isZh ? '分析当前用户数据' : 'Analyze the current user list');
  await page.locator('.ai-panel-footer .n-button--primary-type').click();
  await page
    .locator('.ai-panel .ai-msg .ai-bubble')
    .last()
    .getByText(isZh ? '用户数据概览' : 'User overview')
    .waitFor({ timeout: 15000 });
  await settle(page, 800);
  shots.push(await shot(page, dir, 'ai-assistant'));
  await page.locator('.ai-panel-header button').last().click();
  await page.waitForTimeout(300);

  // 深色主题：写入本地偏好后重载（运行时切换在无头浏览器下偶发不重绘）
  await page.evaluate((key) => localStorage.setItem(key, 'dark'), THEME_KEY);
  await page.goto('/Admin/User');
  await page.locator('.n-data-table').waitFor({ timeout: 30000 });
  await settle(page, 700);
  await searchDemo(page, lang);
  await page.mouse.move(0, 0);
  shots.push(await shot(page, dir, 'dark'));
  await page.evaluate((key) => localStorage.setItem(key, 'light'), THEME_KEY);

  await context.close();

  const mobileContext = await browser.newContext({
    baseURL: BASE,
    viewport: MOBILE,
    locale: lang,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  await mobileContext.addInitScript(([langKey, themeKey, language]) => {
    try {
      localStorage.setItem(langKey, language);
      localStorage.setItem(themeKey, 'light');
    } catch {
      /* 隐私模式忽略 */
    }
  }, [LANG_KEY, THEME_KEY, lang]);
  const mobilePage = await mobileContext.newPage();
  await login(mobilePage, lang);
  await mobilePage.goto('/home');
  await settle(mobilePage, 900);
  shots.push(await shot(mobilePage, dir, 'mobile'));
  await mobileContext.close();

  return shots;
}

(async () => {
  const browser = await chromium.launch();
  const all = [];
  let setupContext = null;
  let setupPage = null;
  let seededIds = [];
  let originalPageConfig = null;
  let aiState = null;
  try {
    setupContext = await browser.newContext({ baseURL: BASE });
    setupPage = await setupContext.newPage();
    await login(setupPage);
    aiState = await enableAi(setupPage);
    seededIds = await seed(setupPage);
    originalPageConfig = await readPageConfig(setupPage);
    await writePageConfig(setupPage, PAGE_CONFIG);

    for (const lang of LANGS) {
      log(`语言：${lang}`);
      all.push(...(await captureLanguage(browser, lang)));
    }
  } finally {
    if (setupPage) {
      // 没有历史配置时写回空偏好，避免把截图用的列设置留在示例库
      await writePageConfig(setupPage, originalPageConfig ?? { order: [], hidden: [], fixed: [] });
      if (seededIds.length) await cleanup(setupPage, seededIds);
      await restoreAi(setupPage, aiState);
    }
    if (setupContext) await setupContext.close();
    await browser.close();
  }
  const total = all.reduce((sum, s) => sum + s.size, 0);
  log(`完成：${all.length} 张，合计 ${(total / 1024 / 1024).toFixed(2)} MB`);
})().catch((err) => {
  console.error('[shots] 失败：', err);
  process.exit(1);
});
