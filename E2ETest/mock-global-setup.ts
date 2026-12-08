import type { FullConfig } from '@playwright/test';
import { probeMockOrigin, validateMockBaseUrl } from './mock-config-guard.ts';

/** 用例开始前探测 mock 前端服务就绪：redirect:'manual'，3xx 视为失败，仅限回环 origin */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const origin = validateMockBaseUrl(config.projects[0]?.use.baseURL);
  await probeMockOrigin(origin);
}
