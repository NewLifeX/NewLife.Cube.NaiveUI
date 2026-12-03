<template>
  <div class="error-page">
    <n-result status="404" title="页面不存在" description="访问的页面不存在或已被移除">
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
