/**
 * 用户认证 Store — 基于 @newlifex/cube/pinia 统一适配器
 *
 * 菜单、权限与用户信息的状态机统一由共享包维护，各皮肤只注入 API 实例。
 */
import { createPiniaAuthStore } from '@newlifex/cube/pinia';
import cubeApi from '@/api';

export const useUserStore = createPiniaAuthStore(cubeApi, 'user');
