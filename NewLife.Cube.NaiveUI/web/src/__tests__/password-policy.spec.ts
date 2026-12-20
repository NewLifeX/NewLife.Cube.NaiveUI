import { describe, expect, it } from 'vitest';
import { t } from '@/utils/i18n';
import { validateChangePasswordForm } from '@/utils/password';

const security = { passwordComplexity: true, passwordStrength: '^.{8,}$' };

describe('改密策略表单校验', () => {
  it('普通登录必须填写原密码', () => {
    const error = validateChangePasswordForm(
      { oldPassword: '', newPassword: '12345678', newPassword2: '12345678' },
      security,
      true,
    );
    expect(error).toBe(t('form.required', t('security.oldPassword')));
    expect(error).toContain('原密码');
  });

  it('SSO 登录免原密码，空旧密码不拦截', () => {
    expect(
      validateChangePasswordForm(
        { oldPassword: '', newPassword: '12345678', newPassword2: '12345678' },
        security,
        false,
      ),
    ).toBeNull();
  });

  it('SSO 登录仍校验新密码规则与两次一致性', () => {
    expect(
      validateChangePasswordForm(
        { oldPassword: '', newPassword: '1234567', newPassword2: '1234567' },
        security,
        false,
      ),
    ).toContain('不符合要求');
    expect(
      validateChangePasswordForm(
        { oldPassword: '', newPassword: '12345678', newPassword2: '12345679' },
        security,
        false,
      ),
    ).toBe(t('password.mismatch'));
  });

  it('普通登录填写原密码且新密码合法时通过', () => {
    expect(
      validateChangePasswordForm(
        { oldPassword: 'old-pass', newPassword: '12345678', newPassword2: '12345678' },
        security,
        true,
      ),
    ).toBeNull();
  });

  it('新密码为空时保留原有密码必填提示', () => {
    expect(
      validateChangePasswordForm(
        { oldPassword: 'old-pass', newPassword: '', newPassword2: '' },
        security,
        true,
      ),
    ).toBe(t('password.required'));
  });
});
