<script setup lang="ts">
/**
 * 用户详情（管理员查看指定用户）。
 *
 * 入口：/Admin/User/Detail?Id={id}、/Admin/User/Detail/{id}、/Admin/User/Edit?Id={id}；
 * 顶部 UserNav 负责在资料详情、关联账号、令牌、OAuth 日志、操作日志与通知记录之间切换。
 * 字段名与提示一律取 `/Admin/User/meta` 的 detail 定义，不在前端手写字段词表。
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NCard, NResult, NSpace, NSpin, NTag } from 'naive-ui';
import type { DataField } from '@newlifex/cube';
import cubeApi from '@/api';
import UserNav from '@/components/UserNav.vue';
import { formatFieldValue, rawFieldValue } from '@/utils/format';
import { t } from '@/utils/i18n';
import { resolveTargetUserId } from '@/utils/userNav';

const route = useRoute();
const router = useRouter();

const targetId = computed(() =>
  resolveTargetUserId({
    path: route.path,
    query: route.query as Record<string, unknown>,
    params: route.params as Record<string, unknown>,
  }),
);

const loading = ref(false);
const errorText = ref('');
const detail = ref<Record<string, unknown> | null>(null);
const fields = ref<DataField[]>([]);
let loadSeq = 0;

/** 读取详情响应中的字段（后端返回 camelCase，字段元数据是 PascalCase）。 */
function readValue(name: string): unknown {
  const source = detail.value;
  if (!source) return undefined;
  const key = Object.keys(source).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? source[key] : undefined;
}

const title = computed(() => {
  const name = String(readValue('displayName') || readValue('name') || '').trim();
  return name || t('userNav.userFallback', targetId.value || '');
});

const subtitle = computed(() => {
  const account = String(readValue('name') || '').trim();
  const role = String(readValue('roleNames') || readValue('roleName') || '').trim();
  const department = String(readValue('departmentName') || '').trim();
  return [account ? `@${account}` : '', role, department].filter(Boolean).join(' · ');
});

const enabled = computed(() => readValue('enable') === true);
const online = computed(() => readValue('online') === true);

/** 头像地址不作为普通文本铺在字段表里；其余字段按 /meta 顺序展示。 */
const visibleFields = computed(() => fields.value.filter((field) => (field.name ?? '').toLowerCase() !== 'avatar'));

function valueText(field: DataField): string {
  return formatFieldValue(field, rawFieldValue(detail.value, field)) || '-';
}

const stats = computed(() => {
  const names = ['Logins', 'LastLogin', 'LastLoginIP', 'RegisterTime'];
  return names.map((name) => {
    const field = fields.value.find((item) => (item.name ?? '').toLowerCase() === name.toLowerCase());
    const value = field ? formatFieldValue(field, rawFieldValue(detail.value, field)) : '';
    return { key: name, label: field?.displayName || name, value: value || '-' };
  });
});

async function load() {
  const id = targetId.value;
  const seq = ++loadSeq;
  errorText.value = '';
  if (!id) {
    detail.value = null;
    fields.value = [];
    errorText.value = t('userDetail.invalid');
    return;
  }

  loading.value = true;
  try {
    const [metaRes, detailRes] = await Promise.all([
      cubeApi.page.getPage('/Admin/User'),
      cubeApi.page.getDetail<Record<string, unknown>>('/Admin/User', id),
    ]);
    if (seq !== loadSeq) return;
    const meta = metaRes?.data;
    fields.value = (meta?.detail ?? meta?.fields?.form?.detail ?? []) as DataField[];
    detail.value = (detailRes?.data as Record<string, unknown> | undefined) ?? null;
    if (!detail.value) errorText.value = t('userDetail.notFound');
  } catch {
    if (seq !== loadSeq) return;
    detail.value = null;
    errorText.value = t('userDetail.notFound');
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

function goList() {
  void router.push('/Admin/User');
}

watch(targetId, () => void load());
onMounted(() => void load());
</script>

<template>
  <div class="user-detail-page" data-testid="user-detail-page">
    <UserNav />

    <div class="page-head">
      <div>
        <div class="page-kicker">{{ t('userDetail.title') }}</div>
        <h1 class="page-title">{{ title }}</h1>
        <p v-if="subtitle" class="page-subtitle">{{ subtitle }}</p>
      </div>
      <div class="page-actions">
        <n-button data-testid="user-detail-back" @click="goList">{{ t('userDetail.back') }}</n-button>
      </div>
    </div>

    <n-spin :show="loading">
      <n-card v-if="errorText" class="detail-card" data-testid="user-detail-error">
        <n-result status="warning" :title="errorText" :description="t('userDetail.errorHint')">
          <template #footer>
            <n-space justify="center">
              <n-button v-if="targetId" type="primary" :loading="loading" @click="load">{{ t('common.retry') }}</n-button>
              <n-button @click="goList">{{ t('userDetail.back') }}</n-button>
            </n-space>
          </template>
        </n-result>
      </n-card>

      <template v-else-if="detail">
        <n-card class="detail-card detail-hero" data-testid="user-detail-hero">
          <div class="hero-identity">
            <span class="hero-avatar" aria-hidden="true">{{ Array.from(title)[0]?.toUpperCase() || '#' }}</span>
            <div class="hero-copy">
              <div class="hero-name-row">
                <h2 class="hero-name">{{ title }}</h2>
                <n-tag size="small" :type="enabled ? 'success' : 'default'" :bordered="false">
                  {{ enabled ? t('common.enable') : t('common.disable') }}
                </n-tag>
                <n-tag size="small" :type="online ? 'success' : 'default'" :bordered="false">
                  {{ online ? t('nav.online') : t('nav.offline') }}
                </n-tag>
              </div>
              <p v-if="subtitle" class="hero-subtitle">{{ subtitle }}</p>
            </div>
          </div>
          <dl class="hero-stats">
            <div v-for="item in stats" :key="item.key" class="hero-stat">
              <dt>{{ item.label }}</dt>
              <dd :title="item.value">{{ item.value }}</dd>
            </div>
          </dl>
        </n-card>

        <n-card :title="t('userDetail.basic')" class="detail-card" data-testid="user-detail-basic">
          <dl class="detail-grid">
            <div v-for="field in visibleFields" :key="field.name" class="detail-field">
              <dt>{{ field.displayName || field.name }}</dt>
              <dd :title="valueText(field)">{{ valueText(field) }}</dd>
            </div>
          </dl>
        </n-card>
      </template>
    </n-spin>
  </div>
</template>

<style scoped>
.user-detail-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.page-kicker {
  margin-bottom: 4px;
  color: var(--brand);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.08em;
}

.page-title {
  margin: 0;
  font-size: var(--fs-page-title);
  font-weight: 600;
  line-height: 1.3;
  color: var(--text-1);
}

.page-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-3);
}

.page-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.detail-card {
  margin-bottom: 12px;
}

.hero-identity {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.hero-avatar {
  display: inline-grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: none;
  border-radius: var(--radius-lg);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 20px;
  font-weight: 650;
}

.hero-copy {
  min-width: 0;
}

.hero-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.hero-name {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--text-1);
}

.hero-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-3);
  word-break: break-word;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 16px 0 0;
}

.hero-stat {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-fill);
}

.hero-stat dt {
  font-size: 11px;
  color: var(--text-3);
}

.hero-stat dd {
  margin: 3px 0 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px 16px;
  margin: 0;
}

.detail-field {
  min-width: 0;
}

.detail-field dt {
  font-size: 11px;
  color: var(--text-3);
}

.detail-field dd {
  margin: 3px 0 0;
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--text-1);
}

@media (max-width: 900px) {
  .hero-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .detail-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
