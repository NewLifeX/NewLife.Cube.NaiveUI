<template>
  <div class="profile-page">
    <n-spin :show="loading">
      <n-card title="个人资料" class="profile-card">
        <template #header-extra>
          <n-space>
            <n-button @click="router.push('/home')">返回首页</n-button>
            <n-button type="primary" :loading="saving" @click="save">保存</n-button>
          </n-space>
        </template>

        <n-alert v-if="error" type="error" class="profile-alert" :bordered="false">{{ error }}</n-alert>

        <div class="avatar-block">
          <n-avatar round :size="72" :src="form.avatar || undefined">
            {{ (form.displayName || form.name || 'U').charAt(0) }}
          </n-avatar>
          <div class="avatar-actions">
            <n-input v-model:value="form.avatar" placeholder="头像地址" clearable style="width: 320px; max-width: 100%" />
            <n-button :loading="uploading" @click="chooseAvatar">上传头像</n-button>
            <input ref="avatarInput" type="file" accept="image/*" class="hidden-input" @change="onAvatarFile" />
          </div>
        </div>

        <n-form :model="form" label-placement="top">
          <n-grid :cols="'1 s:2'" :x-gap="16" responsive="screen">
            <n-gi>
              <n-form-item label="用户名">
                <n-input :value="form.name" disabled />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="角色">
                <n-input :value="form.roleName || '-'" disabled />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="昵称">
                <n-input v-model:value="form.displayName" clearable />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="性别">
                <n-select v-model:value="form.sex" :options="sexOptions" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="邮箱">
                <n-input v-model:value="form.mail" placeholder="请输入邮箱" clearable />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="手机">
                <n-input v-model:value="form.mobile" placeholder="请输入手机号" clearable />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="生日">
                <n-date-picker v-model:value="birthdayTimestamp" type="date" clearable style="width: 100%" />
              </n-form-item>
            </n-gi>
            <n-gi>
              <n-form-item label="注册时间">
                <n-input :value="form.registerTime || '-'" disabled />
              </n-form-item>
            </n-gi>
            <n-gi :span="2">
              <n-form-item label="备注">
                <n-input v-model:value="form.remark" type="textarea" :autosize="{ minRows: 2 }" clearable />
              </n-form-item>
            </n-gi>
          </n-grid>
        </n-form>
      </n-card>
    </n-spin>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import type { UserInfo } from '@newlifex/cube';
import cubeApi from '@/api';
import { useUserStore } from '@/stores/user';

const router = useRouter();
const message = useMessage();
const userStore = useUserStore();
const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
const error = ref('');
const avatarInput = ref<HTMLInputElement | null>(null);

const sexOptions = [
  { label: '未知', value: 0 },
  { label: '男', value: 1 },
  { label: '女', value: 2 },
];

const form = reactive({
  name: '',
  displayName: '',
  roleName: '',
  sex: 0,
  mail: '',
  mobile: '',
  birthday: '',
  avatar: '',
  remark: '',
  registerTime: '',
});

/** 生日字符串 ↔ 日期控件时间戳 */
const birthdayTimestamp = computed({
  get: () => {
    if (!form.birthday) return null;
    const time = new Date(`${form.birthday}T00:00:00`).getTime();
    return Number.isNaN(time) ? null : time;
  },
  set: (value: number | null) => {
    if (value === null) {
      form.birthday = '';
      return;
    }
    const date = new Date(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    form.birthday = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  },
});

function applyUser(info: UserInfo | null | undefined) {
  if (!info) return;
  form.name = info.name ?? '';
  form.displayName = info.displayName ?? '';
  form.roleName = info.roleName ?? '';
  form.sex = Number(info.sex ?? 0) || 0;
  form.mail = info.mail ?? '';
  form.mobile = info.mobile ?? '';
  form.birthday = info.birthday && !info.birthday.startsWith('0001') ? String(info.birthday).slice(0, 10) : '';
  form.avatar = info.avatar ?? '';
  form.remark = info.remark ?? '';
  form.registerTime = info.registerTime && !info.registerTime.startsWith('0001') ? String(info.registerTime) : '';
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const res = await cubeApi.user.profile();
    applyUser(res.data);
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '资料加载失败';
  } finally {
    loading.value = false;
  }
}

function chooseAvatar() {
  avatarInput.value?.click();
}

async function onAvatarFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  uploading.value = true;
  try {
    const res = await cubeApi.page.uploadFile('/Admin/User', file, {
      id: Number(userStore.userInfo?.id ?? 0),
      title: '头像',
    });
    const path = res.data?.filePath;
    if (path) {
      form.avatar = String(path);
      message.success('头像已上传，保存后生效');
    } else {
      message.error(res.message || '上传失败');
    }
  } catch (ex) {
    message.error(ex instanceof Error ? ex.message : '上传失败');
  } finally {
    uploading.value = false;
  }
}

async function save() {
  saving.value = true;
  error.value = '';
  try {
    const res = await cubeApi.user.updateProfile({
      id: Number(userStore.userInfo?.id ?? 0),
      displayName: form.displayName,
      sex: form.sex,
      mail: form.mail || null,
      mobile: form.mobile || null,
      birthday: form.birthday || null,
      avatar: form.avatar || null,
      remark: form.remark || null,
    });
    if (res.code !== 0) {
      error.value = res.message || '保存失败';
      return;
    }
    message.success('资料已保存');
    await userStore.fetchUserInfo();
    applyUser(res.data);
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.profile-page {
  padding: 0 16px 16px;
}
.profile-card {
  max-width: 960px;
  margin: 0 auto;
}
.profile-alert {
  margin-bottom: 12px;
}
.avatar-block {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
.avatar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.hidden-input {
  display: none;
}
</style>
