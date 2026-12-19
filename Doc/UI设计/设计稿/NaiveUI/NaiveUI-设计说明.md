# NaiveUI 皮肤设计说明

> 版本：v2.0 | 日期：2026-12-20
> 设计稿：[NaiveUI-设计稿.html](NaiveUI-设计稿.html)
> 依据：[设计稿基线](../../../../../NewLife.Cube/Doc/UI设计/设计稿/README.md)、[皮肤功能清单](../../../../../NewLife.Cube/Doc/UI设计/皮肤功能清单.md)、本仓库 [功能清单](../../../功能清单.md) 与 [架构设计](../../../架构设计.md)


> **版本更新（2026-12-04）**：仓库已升级 naive-ui **2.45.3**、vue **3.5.47**、vue-router **5.6.1**、pinia **4.1.0**、vite **8.4.1**、@vitejs/plugin-vue **6.1.1**、vue-tsc **3.3.14**、TypeScript **5.9.3**、echarts **6.1.0**、vitest **5.1.2**。设计稿为手写 naive 视觉层（无组件 CSS CDN）。业务源码零改动，pnpm build 与 110 个单测通过。
>
> **版本更新（2026-12-20）**：v2.0 设计稿优化。新增第十屏“用户导航（UserNav）”：本人账户（资料 / 账号安全 / 我的租户）与系统管理员查看用户（资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录）两类上下文、手机 390px 横向滚动渐隐，以及加载、目标不存在、无权限、无目标、长用户名、键盘焦点六个状态；账户屏顶部加入真实位置的 UserNav，并移除页头重复的“安全设置”按钮；全站交互补 `:focus-visible` 主色描边。仍为单文件离线稿（无外部脚本、无 CDN、无网络请求），已在 Chromium 1440 / 390 宽度检查核心画面（控制台 0 错误、无页面级横向溢出）。

## 1. 概述与定位

本设计稿是 NewLife 魔方第三代 SPA 皮肤 NaiveUI 的十屏静态规格。目标不是"再画一套后台"，而是把《皮肤功能清单》中**当前实现缺失或不足的部分先定成可评审的界面**，再按屏落地。

**现有缺口优先**（依据《皮肤完成度对比报告》§6.5 与本仓库功能清单）：

| 缺口 | 现状 | 本设计稿的处理 |
| --- | --- | --- |
| F 通知域 | 未实现（0） | 新增铃铛、消息中心、消息详情、通知偏好、SSE 状态与设备注册完整屏 |
| H-02 角色权限树 | 缺失，仅角色表单权限串 | 菜单 × 6 权限位矩阵、半选、权限串预览、保存 |
| H-03 用户角色分配 | 缺失 | 主角色单选 + 角色组多选 + 数据范围 + 批量保存 |
| H-04 设置中心 | 仅通用 Config 页 | 5 个单对象配置 + 4 个列表型配置聚合导航 |
| H-05 文件管理 | 缺失 | 浏览、上传、下载、压缩/解压、复制/移动/删除与剪贴板 |
| H-06 特殊页 | 缺失 | 数据库/模型/值集/定时作业/工作台部件/通知发送入口 |
| C-02 搜索 | 缺多选、LOV、地区、折叠 | 四列查询栅格 + 更多条件折叠区，全部控件可见 |
| C-03 表格 | 缺行底色、彩色文字、虚拟列 | 主表同时演示三类能力，并保留横向滚动与固定操作列 |
| C-08 删除全部 | 无 | 带查询条件摘要、行数、输入确认与后端拒绝说明 |
| J-01 多语言 | 词表静态、`zhCN` 固定、无 RTL | 主题/语言即时切换、词表示例、`html lang/dir` 与 RTL 注释 |

**定位**

- **设计稿即规格**：每屏的结构、字段、状态与 HTML 注释可直接映射到 `web/src` 的真实文件；实现与设计稿冲突时先改设计稿。
- **覆盖范围**：功能清单 §3 的 A～J 共 60 条，重点补齐 F、H 与 C/J 的缺口。
- **不覆盖**：MVC/Razor 视图、服务端权限与数据逻辑、具体业务实体表结构。
- **视觉方向**：naive-ui 设计语言——极简、细边框、浅色侧栏、绿色主色 `#18a058`、控件高 34px、正文 14px、圆角 3px。暗色由 `NConfigProvider + darkTheme` 驱动。
- **默认形态**：浅色；工具条可切换深色，并按 1440 / 2560 / 390 三种宽度检查。

## 2. 技术栈与版本

| 项 | 设计稿采用 | 仓库现状 | 结论 |
| --- | --- | --- | --- |
| Vue | 3.5 | `^3.5.33` | 一致 |
| naive-ui | 2.41 视觉基线 | `^2.41.0`（安装版本 2.41.x） | 一致；设计稿不依赖 2.45 新组件 |
| 最新 naive-ui | 2.45 | — | 升级前回归主题变量、日期/表格、暗色与 SSR；属同大版本，API 兼容 |
| Pinia | 3.x | `^3.0.0` | 一致 |
| Vue Router | 4.5 | `^4.5.0` | 一致 |
| ECharts | 5.6 | `^5.6.0` | 一致；图表视图沿用现有实例管理 |
| `@newlifex/cube` | 0.2.0 | `0.2.0`（精确版本） | 一致；接口与词表以共享包为准 |
| 图标 | `@vicons/ionicons5` | `^0.12.0` | 一致 |
| 构建 | Vite 6 + vue-tsc | `^6.4.3` | 一致 |

> **CSS-in-JS 说明**：naive-ui 没有组件 CSS 文件，也没有可用的组件样式 CDN。设计稿中的 `n-*` 外观是手写的等价视觉层，注释标注对应组件；落地必须使用 `NLayout/NLayoutSider/NMenu/NDataTable/NForm/NModal/NDrawer/NCard/NResult` 等真实组件，通过 `themeOverrides` 与 CSS 变量控制外观，不要复制设计稿的 DOM 结构。

## 3. 设计令牌表

设计稿 `:root` 与本节一一对应。实现时分为两类：naive 主题令牌走 `ConfigProvider themeOverrides`，布局与少量中性色走全局 CSS 变量。

| 类别 | 令牌 | 浅色值 | 暗色值 | 用途 |
| --- | --- | --- | --- | --- |
| 字体 | `--font-sans` | `-apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui` | 同左 | 全站正文 |
| 字体 | `--font-mono` | `ui-monospace, Consolas, …` | 同左 | IP、Json、traceId、权限串 |
| 字号 | `--fs-page-title` | 20px | 同左 | 页面标题 |
| 字号 | `--fs-card-title` | 16px | 同左 | 卡片标题 |
| 字号 | `--fs-body` | 14px | 同左 | 正文（naive `fontSize`） |
| 字号 | `--fs-caption` | 12px | 同左 | 辅助说明、错误 |
| 间距 | `--sp-1` ~ `--sp-7` | 4 / 8 / 12 / 16 / 20 / 24 / 32 | 同左 | 统一节奏 |
| 圆角 | `--radius-sm` / `--radius` / `--radius-lg` | 2 / 3 / 6px | 同左 | 标签 / 控件与卡片 / 弹层 |
| 控件高 | `--control-h` / `sm` / `lg` | 34 / 28 / 40px | 同左 | naive `heightMedium/Small/Large` |
| 主色 | `--brand` | `#18a058` | `#63e2b7` | 主操作、选中、链接 |
| 主色 hover | `--brand-hover` | `#36ad6a` | `#7decc8` | 悬停 |
| 主色 pressed | `--brand-pressed` | `#0c7a43` | `#4fc79f` | 按下 |
| 主色浅底 | `--brand-soft` | `rgba(24,160,88,.10)` | `rgba(99,226,183,.14)` | 菜单选中（naive `itemColorActive` 10% 主色） |
| 主色文字 | `--on-brand` | `#ffffff` | `#101014` | 主色填充上的文字 |
| 语义 | `--success` | `#18a058` | `#63e2b7` | 成功 |
| 语义 | `--warning` | `#f0a020` | `#f2c97d` | 警告 |
| 语义 | `--danger` | `#d03050` | `#e88080` | 危险 |
| 语义 | `--info` | `#2080f0` | `#70c0e8` | 信息 |
| 背景 | `--bg-page` | `#f5f7f9` | `#101014` | 页面背景 |
| 背景 | `--bg-body` / `--bg-card` | `#ffffff` | `#101014` / `#18181c` | 正文 / 卡片 |
| 背景 | `--bg-sider` | `#ffffff` | `#18181c` | 浅色侧栏（naive `siderColor`） |
| 背景 | `--bg-fill` / `--bg-hover` | `#fafafc` / `#f3f3f5` | `#1f1f23` / `rgba(255,255,255,.09)` | 表头 / hover |
| 边框 | `--border` | `#efeff5` | `rgba(255,255,255,.09)` | 分割线与卡片（naive `dividerColor`） |
| 边框 | `--border-strong` | `#e0e0e6` | `rgba(255,255,255,.16)` | 输入/按钮边框 |
| 文字 | `--text-1` ~ `--text-4` | `#1f2225` / `#333639` / `#767c82` / `#a0a5ab` | 白 92% / 82% / 52% / 38% | 主 / 正文 / 次 / 输入提示 |
| 阴影 | `--shadow-pop` | 0 3px 6px -4px + 0 6px 16px + 0 9px 28px | 加深 | 弹层、抽屉、对话框 |
| 布局 | `--sider-w` / `collapsed` | 228 / 64px | 同左 | `layouts/default.vue` 现网值 |
| 布局 | `--header-h` / `--tabs-h` | 48 / 40px | 同左 | 顶栏 / 多标签 |
| 演示 | `--demo-*` | 中性深色 | 不参与 | **仅设计稿工具条** |

**颜色红线**：品牌十六进制只出现在 `:root` 与暗色覆盖块；其余组件一律引用令牌。设计稿中的颜色字段值（`#18a058`、`#2080f0` 等）是业务数据，不是设计令牌。

## 4. 十屏说明

### 4.1 登录与账号（`#screen-login`，A-01～A-08、J-01）

- 品牌区 + 登录卡；密码 / 短信 / 邮箱三个页签按 `LoginConfig.login.*` 渲染；图形验证码、租户编码、记住登录、第三方入口、SSO。
- 分支卡覆盖注册、找回两步、激活重发、MFA 六位码、OAuth 回跳预填、SSO 绑定/解绑、退出确认、语言与 RTL。
- 状态：密码错误 `-3`、限流 `429`、待激活、MFA `-7` 均就地提示，不跳空白页。
- 接口：`/Auth/LoginConfig`、`/Auth/Challenge`、`/Auth/Captcha`、`/Auth/Login`、`/Auth/Register`、`/Auth/SendCode`、`/Auth/ResetPassword`、`/Auth/Activate`。

### 4.2 壳层与导航（`#screen-shell`，B-01～B-09、J-02）

- 228px 浅色侧栏 + 48px 顶栏 + 40px 多标签 + 内容区；侧栏三态（展开 / 折叠 64 / 窄屏抽屉 240）在同一屏演示。
- 菜单搜索支持名称、拼音全拼、首字母，命中的分组自动展开；面包屑由菜单链路生成。
- 顶栏：刷新、铃铛未读、语言、明暗、用户菜单；用户菜单内含租户切换（`POST /Auth/SwitchTenant`）。
- 多标签：首页固定不可关，右键刷新/关闭/关闭其它/关闭全部/固定；`localStorage` 恢复。

### 4.3 列表页（`#screen-list`，C-01～C-13、J-02、J-04）

- 查询区四列栅格：关键字、布尔、枚举单选、枚举多选、数据源单选/多选、日期区间、数值区间、地区三级级联、LOV、备注；“更多条件”可折叠。
- 工具栏按权限位显隐：新增、批量删除、删除全部、刷新、表格/图表、列设置、高级（开发模式）、导入、导出、自定义工具栏。
- 表格覆盖全部 ItemType，并显式演示行底色（VIP/风险/停用）、彩色文字（在线/锁定）、虚拟列（会员等级）、横向滚动与固定操作列。
- 列设置抽屉、导出五种格式、导入 Zip 结果、图表视图、加载/空/错误三态、删除全部与 LOV 弹窗。
- 删除全部展示查询条件摘要、预计行数、输入“删除全部”确认；无查询条件时按钮禁用且后端拒绝。

### 4.4 表单与详情（`#screen-form`，D-01～D-06、J-02、J-04）

- 三组卡片：基本信息、业务属性、安全与权限；右栏为控件覆盖、校验状态与未保存确认。
- 控件覆盖文本、密码、大文本、布尔、整数、金额、百分比、日期/时间、枚举、多选、数据源、树选择、LOV、地区、时长、图片、文件、富文本、Markdown、Json、颜色、图标。
- `fieldErrors` 就地红字、必填星号、字段说明、密码强度、未保存离开确认、保存成功反馈。
- 详情只读态与单对象配置页（`PUT apiPrefix`）复用同一套字段描述。

### 4.5 工作台（`#screen-workbench`，E-01、E-02、E-03、I-01、J-02）

- 欢迎横幅 + 4 张 KPI + 12 栅格卡片：监控曲线、系统信息、个人信息、快捷入口、最近登录/在线、订单趋势、待办、AI 诊断、最近变更。
- 卡片拖动排序、隐藏/恢复、保存/重置布局（`SaveWidgetLayout` / `ResetWidgetLayout`）；监控卡每 5 秒追加点。
- AI 诊断仅管理员可见，SSE 流式输出报告；AI 助手悬浮窗按 `features.ai.enabled` 显示，支持页面上下文、表单桥接、Markdown/Mermaid 与工具卡片。
- 接口：`/api/Admin/Index/Dashboard`、`MonitorData`、`GetWidgetLayout`、`SaveWidgetLayout`、`ResetWidgetLayout`、`AiDiagnose`；`/Ai/AiChat`、`/Ai/OperationResult`。

### 4.6 通知（`#screen-notify`，F-01～F-04、J-02）

- 铃铛下拉：未读数、最近未读、全部已读、查看全部。
- 消息中心：分类页签、已读/时间/关键字筛选、未读圆点、标记已读、处理、删除、分页；右栏为消息详情与处理结果。
- SSE：一次性 ticket、`Last-Event-ID`、`event: notification` / `count` / `ping`、断线重连与 `Incremental` 轮询兜底；令牌不进 URL。
- 通知偏好按分类 × 渠道（站内/邮件/短信/推送）保存；移动端设备注册/注销。

### 4.7 个人中心与安全（`#screen-account`，G-01～G-03、J-01）

- 资料卡：头像、显示名、角色、在线、登录次数、上次登录/IP、注册时间；登录日志表。
- 编辑资料、修改密码、邮箱/手机验证换绑、第三方绑定/解绑、MFA 启用/禁用、关闭账号。
- 外观与语言：明暗/跟随系统、语言词表示例、`html lang/dir` 与 RTL 预览；界面文案走词表，实体字段由后端按 `Accept-Language` 下发。

### 4.8 系统管理（`#screen-admin`，H-01～H-07、J-02）

- 角色权限树：菜单 × 详情/新增/修改/删除/审批/导出六个权限位，父级半选，权限串预览 `资源Id#权限位`。
- 用户角色分配：主角色单选 + 角色组多选 + 数据范围 + 保存（`PUT /api/Admin/User`）。
- 设置中心：5 个单对象配置（Core/Cube/Star/Sys/XCode）+ 4 个列表型配置（邮件/短信/OAuth/参数）。
- 文件管理：路径、上传、下载、压缩/解压、复制/移动/删除、剪贴板；`CubeSetting.EnableFileManager` 控制入口。
- 特殊页入口与 H-07 降级说明页：无 `/meta` 时显示原因与返回路径，不白屏。

### 4.9 状态页（`#screen-status`，B-08、B-09、J-02、J-03）

- 403 无权限、404 未找到、401 登录失效、500 服务异常、429 限流、离线、SSE 正常、加载骨架、空态与内联无权限。
- 401 跳登录并保留 redirect；403 不清会话；429 按 `Retry-After` 倒计时；5xx 保留筛选并给 traceId。
- 所有错误页提供重试/返回/复制 traceId；令牌只走 `Authorization`，SSE 用一次性 ticket。

### 4.10 用户导航（UserNav，v2.0 新增，屏 10）

**两类上下文，共用一个组件。** 入口位置固定：多标签栏下方、页头与主内容上方，作为页面内容的第一块（与多标签栏 12px，与页头 12px）；顶栏用户下拉仍是全局入口。普通列表、工作台等无关页面不显示。

| 上下文 | 何时出现 | 导航项（本皮肤实际路径） | 目标编号 |
| --- | --- | --- | --- |
| 本人账户 `account` | 路由为 `/account/profile`、`/account/security`、`/account/tenants` | 资料 `/account/profile`；账号安全 `/account/security`；我的租户 `/account/tenants`（仅 `enableTenant === true`；已在租户页时保持可见，避免开关短暂为 false 时导航项消失） | 不需要编号；不发目标摘要请求 |
| 管理员查看用户 `user` | `isSystemAdmin === true` 且路径为 `/Admin/User/Detail`（兼容 `/Detail/:id`）、`/Admin/User/Edit`、`/Admin/UserConnect`、`/Admin/UserToken`、`/Admin/OAuthLog`、`/Admin/Log`、`/Admin/NotificationRecord`，并能解析出正整数目标 | 资料详情、关联账号、令牌、OAuth 日志、操作日志、通知记录 | 路由参数 `id` → `userId` → `Id` / `id`（仅 Detail / Edit）；关联列表上普通记录的 id 不当作目标 |

**链接与激活**（保持本皮肤 vue-router 的既有路径格式，全部用 `RouterLink` 站内跳转，不整页刷新）：

- 资料详情：`/Admin/User/Detail?Id={id}`（如将来已有 `/Detail/:id` 用户详情页，保留该地址兼容）；`/Admin/User/Edit` 也激活“资料详情”。
- 关联账号：`/Admin/UserConnect?userId={id}`；令牌：`/Admin/UserToken?userId={id}`；OAuth 日志：`/Admin/OAuthLog?userId={id}`；操作日志：`/Admin/Log?userId={id}`；通知记录：`/Admin/NotificationRecord?userId={id}&channel=InApp`。
- 激活项按路径判定；**Edit 激活资料**；仅带与目标相关的查询参数（`userId` / `Id` / 固定的 `channel=InApp`），不照搬当前页面的筛选与分页。

**权限边界**：

- 仅 `isSystemAdmin === true` 才展示他人用户上下文；缺该字段按无权限。非系统管理员即使在 URL 里手工加 `?userId=`，也不显示导航、不解析他人目标、不发目标摘要请求、不生成指向他人的链接。
- 只有能解析出正整数目标时才显示管理员上下文；0、负数、小数、十六进制、带其他字符、数组中的非首项都不算。无目标（例如 `/Admin/UserConnect` 直接打开）不显示。
- 为显示目标姓名而发起的摘要请求是可选增强：失败或无权时回退“用户 #id”，不阻塞导航、不显示邮箱等敏感字段、不写 localStorage。

**尺寸与布局**：本人账户条高 44px（`--brand-soft` 图标 32×32）；管理员条高 50px（返回 32×32 + 头像 36×36 + 编号胶囊 22px）；导航项最小高 40px（满足触控）、桌面单行，`gap: 2px`、水平内边距 11px；上下文右侧 12px + 1px `--border` 分隔线，条内 gap 10px。≤760px 时管理员上下文独占第一行、导航项换第二行并横向滚动；本人账户隐藏“账号中心”标签只留三项。RTL 使用逻辑方向。

**状态**：加载时先显示“用户 #id”，条高固定 50px，摘要返回只替换文字；目标不存在 / 摘要无权读取都回退“用户 #id”（可带“资料不可用”），不显示敏感字段；非管理员或无目标时**整条不渲染**；长用户名单行省略（姓名 max-width 220px，窄屏受 flex 约束），`title` 保留全文，编号和激活项不被挤掉。

**横向溢出**：导航项 `flex: none` + `white-space: nowrap`，滚动容器 `overflow-x: auto`、隐藏滚动条、`scroll-snap-type: x proximity`；右侧 28px 由透明到 `--bg-card` 的渐隐提示，滚到尽头消失；页面本身不产生横向滚动。

**可访问性与主题令牌**：`nav aria-label`、列表 `role="list"` / 项 `role="listitem"`、当前项 `aria-current="page"`、图标 `aria-hidden`、返回按钮独立 `aria-label`；Tab 顺序与视觉一致、Enter 打开、`:focus-visible` 2px 主色描边（offset 1px）；触控目标 ≥40px。颜色只用 `--text-1/2/3`、`--bg-card`、`--bg-hover`、`--border`、`--brand`、`--brand-soft`、`--radius`、`--radius-pill`，暗色由 `[data-theme=dark]` 自动覆盖，不写死颜色。

**保留 / 改进 / 新增（v2.0）**

| 类别 | 内容 |
| --- | --- |
| 保留 | 原九屏的身份卡、资料表单、登录日志、安全卡（改密 / 联系方式 / MFA / 注销）、令牌表与 `--brand #18a058` 的 Naive 视觉语言；所有原有功能编号 |
| 改进 | 账户页头去掉重复的“安全设置”按钮，主路径统一到 UserNav；全站交互补 `:focus-visible` 主色描边（原依赖浏览器默认）；账户入口从分散按钮收敛为 44px 单行条，明确当前项与 40px 触控高度；导航条只用令牌，暗色自动跟随 |
| 新增 | 屏 10（两类上下文 + 手机溢出 + 6 个状态）；账户屏顶部真实位置的 UserNav；目标编号解析与权限边界规格、摘要失败回落、长文本省略、渐隐滚动提示、`aria-current` / `role` 约定 |

**验收点（G-04 / H-08）**

- [ ] 本人从资料切到账号安全、再切到我的租户，激活态正确且页面可用；`enableTenant=false` 时租户项隐藏，租户页本身仍保留该项。
- [ ] 系统管理员从用户详情进入上下文，资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录六项可依次切换，目标 id 全程保持（`userId` / `Id` 与 `channel=InApp` 正确），刷新后仍可用，Edit 激活资料。
- [ ] 非管理员（或缺少 `isSystemAdmin`）手工带 `?userId=` 不显示 UserNav、不请求他人摘要；无目标 / 非用户路径不显示。
- [ ] 手机宽度（390）导航项可横向滚动且页面级无横向溢出；右侧渐隐提示存在；Tab 可聚焦，`:focus-visible` 可见，Enter 可跳转。
- [ ] 加载、目标不存在、无权限、长用户名四态符合上文；不出现敏感字段或 localStorage 残留。
- [ ] 回归：普通无关页面（列表 / 工作台 / 通知等）不显示 UserNav；暗色主题下颜色全部来自令牌。

## 5. 落地映射（`web/src` 真实文件）

| 设计稿区域 | 现有文件 | 处理方式 |
| --- | --- | --- |
| 应用壳、侧栏、菜单、标签、租户、语言、主题 | `layouts/default.vue` | 复用 228/64/240 三态与现有 `LanguageSwitch`、标签状态；补通知铃铛与租户切换浮层样式 |
| 全局主题、locale | `App.vue`、`main.ts`、`stores/app.ts`、`utils/theme.ts` | 增加 `themeOverrides`；locale 改词表驱动；保留 `darkTheme` 切换 |
| API 实例与请求头 | `api/index.ts`、`utils/language.ts`、`utils/tenant.ts` | 复用 `Accept-Language` 与 `X-Tenant`；新增 Notify/Admin 请求封装 |
| 列表页框架、搜索、表格 | `views/dynamic/DynamicPage.vue` | 搜索改四列栅格与折叠；补多选/LOV/地区；表格补行底色/彩色文字/虚拟列/删除全部 |
| 搜索控件 | `components/SearchBar.vue`、`utils/search.ts`、`components/LovSelect.vue` | 补 `multiple`、`lovCode`、`area1~4`、折叠状态；优先 `dataSource`/`lovCode` |
| 列设置 | `components/ColumnSetting.vue`、`utils/prefs.ts` | 已实现显隐/顺序/持久化；补固定列与“恢复默认”视觉 |
| 表单与字段 | `components/FieldInput.vue`、`UploadField.vue`、`RichTextField.vue`、`JsonField.vue`、`IconSelect.vue`、`utils/form.ts` | 按设计稿补分组、全宽、错误摘要、未保存确认；控件仍走 `resolveControl` |
| 工作台 | `views/home/index.vue` | 复用 `createWorkbenchLoader`/`buildWorkbenchView`/`moveWidget`；补 12 栅格视觉与 AI 卡 |
| 登录/注册/找回/激活 | `views/login/index.vue`、`register.vue`、`forgot-password.vue`、`views/activate/index.vue` | 按设计稿补分支卡与错误态；密码继续走 Challenge |
| 个人中心与安全 | `views/account/profile.vue`、`security.vue`、`tenants.vue` | 复用现有改密/联系方式/MFA/注销；补语言与 RTL 面板；页头插入 UserNav（v2.0） |
| 用户导航（v2.0） | 新增 `components/UserNav.vue`、`utils/userNav.ts`；接入 `views/account/*` 与 `views/dynamic/DynamicPage.vue` | 本人账户 + 系统管理员查看用户两类上下文，路径级激活与权限边界见 §4.10；目标摘要失败回落“用户 #id” |
| 错误页 | `views/error/403.vue`、`404.vue` | 扩展为 401/429/500/离线/加载统一状态组件 |
| 通知域 | **待新增** `views/notify/index.vue`、`components/NotificationBell.vue`、`utils/notify.ts` | 按 `/Notify/*` 实现铃铛、列表、详情、偏好、SSE 与设备注册 |
| 系统管理特殊页 | **待新增** `views/admin/RolePermission.vue`、`UserRole.vue`、`Settings.vue`、`FileManager.vue`、`SpecialPage.vue` | 按 `/api/Admin/*` 实现；H-07 复用 `NResult` 说明页 |
| AI 助手 | `components/AiAssistant.vue`、`utils/aiChat.ts`、`aiFormBridge.ts`、`aiMarkdown.ts`、`mermaidRenderer.ts` | 视觉与交互已具备；按设计稿补悬浮球位置与工具卡片样式 |
| 路由 | `router/index.ts` | 新增 `/notify`、`/admin/role-permission`、`/admin/user-role`、`/admin/settings`、`/admin/files`；菜单路径保持后端下发 |

## 6. 迁移与风险

1. **主题覆盖**：`themeOverrides` 才是 naive 的正式入口。把 `common.primaryColor=#18a058`、`borderRadius=3px`、`fontSize=14`、`fontFamily` 与各组件颜色写入 `themeOverrides`；设计稿的 CSS 变量只用于壳层布局与自定义区块，避免两套令牌漂移。
2. **CSS-in-JS 优先级**：naive 生成的样式带哈希类名，直接写 `.n-button` 全局覆盖易失效或误伤；优先 `themeOverrides`，其次 `:deep()` + 语义类名，禁止 `!important` 堆叠。
3. **版本升级 2.41 → 2.45**：同大版本但需回归 `NDataTable` 列宽/固定列、`NDatePicker` 面板、`NConfigProvider` 暗色与 `NDialog/NDrawer` 动画；升级前锁定 lockfile，升级后跑单测与 E2E。
4. **J-01 词表**：当前 `App.vue` 固定 `zhCN/dateZhCN`，界面静态文案多为中文硬编码。落地时将界面文案迁到 `@newlifex/cube/i18n`，按语言设置 `NConfigProvider locale`；菜单、实体名、字段名、列头、枚举必须由后端按 `Accept-Language` 返回，前端不复制字段词表。
5. **RTL**：naive-ui 没有 `direction=rtl`，需要 `html[dir=rtl]` + CSS 逻辑属性（`inset-inline-*`、`margin-inline-*`）与逐组件审计；表格固定列、下拉定位、抽屉方向、分页箭头、图表坐标轴都要回归。SSE/Json/代码块保持 LTR。
6. **通知 SSE**：`EventSource` 不能带 `Authorization`，必须使用 `/Notify/StreamTicket` 一次性 ticket；ticket 绑定用户与 IP、60 秒过期；断线 3s 重连并配合 `Incremental` 轮询；不要把令牌拼进 URL。
7. **安全**：HTML/Markdown/Mermaid 渲染前清理（J-04）；上传限制类型与大小；导出/导入失败要可定位；权限按钮无权限时不渲染。
8. **性能**：主表 20+ 列，落地时优先 `NDataTable` 的 `virtual-scroll` 或服务端分页；切换图表时 `dispose`；监控卡点数上限 60。
9. **接口边界**：设计稿只使用现有端点（`/Auth/*`、`/Cube/*`、`/Notify/*`、`/api/Admin/*`、`/Ai/*`）；骨架表 `GET /api/Admin/User/charts` 为现有 `/charts`，不是 `/chart`。

## 7. 验收清单

### 7.1 设计稿自检

- [x] `<section class="screen">` 与 `</section>` 各 10 个；10 个 `id="screen-*"`；`.spec-bar` 10 个（v2.0 新增 `screen-usernav`）。
- [x] 无重复 `id`；无空壳内容与未完成标记；所有 `#screen-*` 相对链接可解析。
- [x] 工具条 10 屏切换、`location.hash` 同步、刷新恢复、Alt+1…9 / 0（第 10 屏）/ Alt+←→。
- [x] v2.0 用户导航屏在 Chromium 1440 / 390 宽度离线（file://）检查：控制台 0 错误、无页面级横向溢出、关键画面截图人工核验。
- [x] 明暗切换写入 `html[data-theme]`；宽度 1440 / 2560 / 390。
- [x] 无头浏览器 1440 与 390 抽检 10 屏：无页面级横向溢出，控制台 0 错误；页面无任何外部链接 / 脚本 / 样式依赖。
- [x] 头像与图标全部内联 SVG，不依赖 CDN。

### 7.2 实现验收（按功能编号）

- [ ] A-01～A-08：登录/注册/找回/激活/MFA/OAuth/SSO/退出 全路径可走；错误与限流有提示。
- [ ] B-01～B-09：三态侧栏、菜单搜索（拼音/首字母）、面包屑、多标签、主题/语言/租户切换、403/404。
- [ ] C-01～C-13：查询全部控件、表格全部 ItemType、行底色/彩色文字/虚拟列、列设置、导入导出、删除选中/全部、统计行、图表。
- [ ] D-01～D-06：全部控件、分组、必填/fieldErrors、上传预览、详情只读、单对象配置。
- [ ] E-01～E-03：KPI、监控、布局拖动/隐藏/保存/重置、AI 诊断 SSE。
- [ ] F-01～F-04：铃铛、消息中心、已读/处理/删除、偏好、SSE 重连、设备注册。
- [ ] G-01～G-03：资料、改密、联系方式、第三方绑定、MFA、关闭账号。
- [ ] G-04 / H-08（v2.0）：UserNav 两类上下文、六类管理员项、权限边界、手机横滚与六种状态按 §4.10 验收。
- [ ] H-01～H-07：通用实体页、角色权限树、用户角色、设置中心、文件管理、特殊页入口、无 meta 降级。
- [ ] I-01：AI 助手入口受 `features.ai.enabled` 控制，Markdown/Mermaid/表单桥接可用。
- [ ] J-01～J-05：词表即时切换、`html lang/dir`、加载/空/错误/重试、危险确认、XSS 清理、视觉令牌一致。

### 7.3 质量门禁

- [ ] `pnpm build` 通过；`pnpm test:unit` 通过；E2E 至少覆盖登录、列表、表单、通知、系统管理各 1 条。
- [ ] 1440 / 2560 / 390 三档宽度无布局破损；≤992 侧栏为抽屉，表格可横滚。
- [ ] 键盘可达：Tab 焦点可见；图标按钮有 `aria-label`；错误不只靠颜色传达。
- [ ] 暗色对比度检查：主色 `#63e2b7`、文本 92%/82%/52%、边框 9% 白。
- [ ] 发版前按《功能清单》逐项更新实现/测试/注释三维状态。
