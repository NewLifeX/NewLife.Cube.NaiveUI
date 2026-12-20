import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PERSONAL_DATA_FILENAME,
  PERSONAL_DATA_URL,
  downloadPersonalData,
  parseContentDispositionFilename,
  readResponseHeader,
  resolveExportFilename,
  sanitizeDownloadFilename,
  type PersonalDataGet,
} from '@/views/account/profileExport.logic';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubBrowserDownload() {
  const anchor = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
  const appendChild = vi.fn();
  const createElement = vi.fn(() => anchor);
  const createObjectURL = vi.fn(() => 'blob:mock-download');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('document', { createElement, body: { appendChild } });
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  return { anchor, appendChild, createElement, createObjectURL, revokeObjectURL };
}

describe('个人数据导出文件名', () => {
  it('导出地址与默认文件名固定', () => {
    expect(PERSONAL_DATA_URL).toBe('/api/Admin/User/ExportData');
    expect(DEFAULT_PERSONAL_DATA_FILENAME).toBe('personal-data.json');
  });

  it('解析 Content-Disposition 的 filename* 与 filename', () => {
    expect(
      parseContentDispositionFilename(
        "attachment; filename*=UTF-8''%E5%BC%A0%E4%B8%89-personal-data-20261221.json",
      ),
    ).toBe('张三-personal-data-20261221.json');
    expect(parseContentDispositionFilename('attachment; filename="alice-personal-data-20261221.json"')).toBe(
      'alice-personal-data-20261221.json',
    );
    expect(parseContentDispositionFilename('attachment; filename=plain.json')).toBe('plain.json');
    expect(parseContentDispositionFilename('')).toBeNull();
    expect(parseContentDispositionFilename(undefined)).toBeNull();
  });

  it('响应头读取兼容 AxiosHeaders.get() 与普通对象，大小写不敏感', () => {
    expect(readResponseHeader({ 'Content-Disposition': 'attachment; filename="a.json"' }, 'content-disposition')).toBe(
      'attachment; filename="a.json"',
    );
    const headers = {
      get: (name: string) => (name.toLowerCase() === 'content-disposition' ? 'attachment; filename="b.json"' : undefined),
    };
    expect(readResponseHeader(headers, 'Content-Disposition')).toBe('attachment; filename="b.json"');
    expect(readResponseHeader(null, 'content-disposition')).toBeNull();
  });

  it('文件名只保留最后一段并去除控制字符，避免路径穿越', () => {
    expect(sanitizeDownloadFilename('../../evil.json')).toBe('evil.json');
    expect(sanitizeDownloadFilename('C:\\temp\\safe.json')).toBe('safe.json');
    expect(sanitizeDownloadFilename('bad\u0000name\n.json')).toBe('badname.json');
    expect(sanitizeDownloadFilename('..')).toBe(DEFAULT_PERSONAL_DATA_FILENAME);
    expect(sanitizeDownloadFilename('')).toBe(DEFAULT_PERSONAL_DATA_FILENAME);
  });

  it('从响应头解析最终文件名，缺失时回退默认值', () => {
    expect(resolveExportFilename({ 'content-disposition': 'attachment; filename="server-name.json"' })).toBe(
      'server-name.json',
    );
    expect(resolveExportFilename({ 'content-disposition': 'attachment; filename="../../evil.json"' })).toBe(
      'evil.json',
    );
    expect(resolveExportFilename({})).toBe(DEFAULT_PERSONAL_DATA_FILENAME);
    expect(resolveExportFilename(undefined, 'custom.json')).toBe('custom.json');
  });
});

describe('下载个人数据', () => {
  it('以 blob 请求导出接口，使用认证客户端并触发下载，最后释放对象 URL', async () => {
    const { anchor, appendChild, createObjectURL, revokeObjectURL } = stubBrowserDownload();
    const blob = new Blob(['{"id":1}'], { type: 'application/json' });
    const get = vi.fn<PersonalDataGet>(async () => ({
      data: blob,
      headers: { 'content-disposition': 'attachment; filename="alice-personal-data-20261221.json"' },
    }));

    const filename = await downloadPersonalData(get);

    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/api/Admin/User/ExportData', { responseType: 'blob' });
    expect(String(get.mock.calls[0][0])).not.toContain('token');
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(appendChild).toHaveBeenCalledWith(anchor);
    expect(anchor.href).toBe('blob:mock-download');
    expect(anchor.download).toBe('alice-personal-data-20261221.json');
    expect(filename).toBe('alice-personal-data-20261221.json');
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(anchor.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-download');
  });

  it('兼容直接返回 Blob，无响应头时使用默认文件名', async () => {
    const { anchor } = stubBrowserDownload();
    const blob = new Blob(['{"id":2}'], { type: 'application/json' });
    const get = vi.fn<PersonalDataGet>(async () => blob);

    const filename = await downloadPersonalData(get);

    expect(filename).toBe(DEFAULT_PERSONAL_DATA_FILENAME);
    expect(anchor.download).toBe(DEFAULT_PERSONAL_DATA_FILENAME);
    expect(anchor.click).toHaveBeenCalledTimes(1);
  });

  it('空文件或非 Blob 响应抛错且不触发下载', async () => {
    const { createObjectURL, createElement } = stubBrowserDownload();
    const empty = vi.fn<PersonalDataGet>(async () => ({ data: new Blob([]), headers: {} }));
    const envelope = vi.fn<PersonalDataGet>(async () => ({ data: { code: 500, message: 'failed' }, headers: {} }));

    await expect(downloadPersonalData(empty)).rejects.toThrow('empty export');
    await expect(downloadPersonalData(envelope)).rejects.toThrow('empty export');
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(createElement).not.toHaveBeenCalled();
  });

  it('请求失败时向上抛出错误，不创建下载链接', async () => {
    const { createObjectURL, createElement } = stubBrowserDownload();
    const get = vi.fn<PersonalDataGet>(async () => {
      throw new Error('network down');
    });

    await expect(downloadPersonalData(get)).rejects.toThrow('network down');
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(createElement).not.toHaveBeenCalled();
  });

  it('识别 blob 中的 JSON 错误信封并提示后端消息，不下载错误文件', async () => {
    const { createObjectURL, createElement } = stubBrowserDownload();
    const errorBlob = new Blob(['{"code":500,"message":"export denied"}'], { type: 'application/json' });
    const get = vi.fn<PersonalDataGet>(async () => ({
      data: errorBlob,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    }));

    await expect(downloadPersonalData(get)).rejects.toThrow('export denied');
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(createElement).not.toHaveBeenCalled();
  });

  it('成功导出的个人数据 JSON 即使含 code 字段也不是错误信封', async () => {
    const { anchor } = stubBrowserDownload();
    const payload = new Blob(['{"个人资料":{"code":"A001","name":"me"}}'], { type: 'application/json' });
    const get = vi.fn<PersonalDataGet>(async () => ({
      data: payload,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': 'attachment; filename="me-personal-data-20261221.json"',
      },
    }));

    const filename = await downloadPersonalData(get);

    expect(filename).toBe('me-personal-data-20261221.json');
    expect(anchor.download).toBe('me-personal-data-20261221.json');
    expect(anchor.click).toHaveBeenCalledTimes(1);
  });
});
