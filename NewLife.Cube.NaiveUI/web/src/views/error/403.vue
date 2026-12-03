<template>
  <div class="error-page">
    <n-result status="403" title="没有访问权限" description="当前账号无权访问该页面，请联系管理员分配权限">
      <template #footer>
        <n-space justify="center">
          <n-button type="primary" @click="router.push('/home')">返回首页</n-button>
          <n-button @click="router.back()">返回上一页</n-button>
        </n-space>
      </template>
    </n-result>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
</script>

<style scoped>
.error-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  padding: 24px;
}
</style>
