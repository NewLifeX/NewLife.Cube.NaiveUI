/**
 * 密码规则校验：读取站点安全策略下发的正则，避免前端硬编码强度要求。
 */
import { t } from '@/utils/i18n';

/** 安全策略的可用子集（共享包未导出 SecurityConfig，按结构声明） */
interface PasswordSecurity {
  /** 是否启用密码复杂度校验 */
  passwordComplexity?: boolean;
  /** 密码强度正则（* 表示无限制） */
  passwordStrength?: string;
}

/** 默认最小长度 */
export const DEFAULT_PASSWORD_MIN_LENGTH = 6;

/**
 * 校验密码强度。
 *
 * @param password 密码
 * @param security 站点安全策略（可为空）
 * @returns 错误信息；通过返回 null
 */
export function validatePassword(password: string, security?: PasswordSecurity | null): string | null {
  const text = password ?? '';
  if (!text) return t('password.required');

  const pattern = security?.passwordStrength;
  if (security?.passwordComplexity && pattern && pattern !== '*') {
    try {
      const regex = new RegExp(pattern);
      if (!regex.test(text)) return t('password.pattern', pattern);
    } catch {
      /* 非法正则时退化为最小长度校验 */
    }
  }

  if (text.length < DEFAULT_PASSWORD_MIN_LENGTH) return t('password.minLength', DEFAULT_PASSWORD_MIN_LENGTH);
  return null;
}

/**
 * 校验两次密码一致。
 *
 * @param password 密码
 * @param confirm 确认密码
 * @returns 错误信息；通过返回 null
 */
export function validatePasswordConfirm(password: string, confirm: string): string | null {
  if (!confirm) return t('password.confirmRequired');
  if (password !== confirm) return t('password.mismatch');
  return null;
}

/** 修改密码表单字段（与账号安全页模型同名） */
export interface ChangePasswordFormValues {
  /** 原密码；SSO 登录可免 */
  oldPassword?: string;
  /** 新密码 */
  newPassword?: string;
  /** 确认新密码 */
  newPassword2?: string;
}

/**
 * 按改密策略校验表单。
 *
 * requireOldPass=true（普通登录）时原密码必填；false（SSO 登录）时忽略原密码，
 * 不因旧密码为空而拦截。新密码规则与两次一致性沿用现有校验。
 *
 * @param form 改密表单
 * @param security 站点安全策略
 * @param requireOldPass 是否需要原密码
 * @returns 错误信息；通过返回 null
 */
export function validateChangePasswordForm(
  form: ChangePasswordFormValues,
  security?: PasswordSecurity | null,
  requireOldPass = true,
): string | null {
  if (requireOldPass && !form.oldPassword) {
    return t('form.required', t('security.oldPassword'));
  }
  const passwordError = validatePassword(form.newPassword ?? '', security);
  if (passwordError) return passwordError;
  return validatePasswordConfirm(form.newPassword ?? '', form.newPassword2 ?? '');
}
