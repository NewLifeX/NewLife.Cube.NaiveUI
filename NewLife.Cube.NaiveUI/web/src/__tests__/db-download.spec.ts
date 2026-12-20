// 数据库下载：文件名、Blob 提取、JSON/HTML 错误正文与异常原因读取
import { describe, expect, it } from 'vitest';
import {
  dbBackupFileName,
  dbSchemaFileName,
  getDownloadErrorMessage,
  resolveDownloadBlob,
} from '@/utils/dbDownload';

describe('数据库下载文件名', () => {
  it('备份返回 zip，表结构返回同名 xml', () => {
    expect(dbBackupFileName('Main', new Date('2026-12-20T23:30:00Z'))).toBe('Main_20261220.zip');
    expect(dbBackupFileName('Sqlite', new Date('2026-01-02T00:00:00Z'))).toBe('Sqlite_20260102.zip');
    expect(dbSchemaFileName('Main')).toBe('Main.xml');
  });
});

describe('下载响应 Blob 识别', () => {
  it('兼容直接返回 Blob 与 AxiosResponse.data 两种形态', async () => {
    const zip = new Blob(['PK\u0003\u0004zip-body'], { type: 'application/zip' });
    await expect(resolveDownloadBlob(zip, '操作失败')).resolves.toBe(zip);
    await expect(resolveDownloadBlob({ data: zip, status: 200 }, '操作失败')).resolves.toBe(zip);
  });

  it('正常 XML 正文不会被误判为错误', async () => {
    const xml = new Blob(['<?xml version="1.0"?><Model><Table Name="User" /></Model>'], { type: 'application/xml' });
    await expect(resolveDownloadBlob({ data: xml }, '下载失败')).resolves.toBe(xml);
  });

  it('空 Blob、缺失 Blob 或普通错误对象都抛出可读错误', async () => {
    await expect(resolveDownloadBlob({ data: new Blob([]) }, '响应无效')).rejects.toThrow('响应无效');
    await expect(resolveDownloadBlob({ data: null }, '响应无效')).rejects.toThrow('响应无效');
    await expect(resolveDownloadBlob({ data: { code: 400, message: '参数无效' } }, '响应无效')).rejects.toThrow('参数无效');
  });
});

describe('Blob 中的服务端错误', () => {
  it('JSON 错误正文即使标成 Blob 也会读取服务端 message，而不是保存为 zip/xml', async () => {
    const error = new Blob([JSON.stringify({ code: 500, message: '数据库连接失败' })], { type: 'application/json' });
    await expect(resolveDownloadBlob({ data: error }, '操作失败')).rejects.toThrow('数据库连接失败');
    await expect(resolveDownloadBlob(new Blob([JSON.stringify({ code: 400, Message: '参数无效' })]) , '操作失败')).rejects.toThrow('参数无效');
  });

  it('HTML 错误页只使用本地化兜底，不把整页 HTML 当提示', async () => {
    const html = new Blob(['<!DOCTYPE html><html><body>500 error</body></html>'], { type: 'text/html' });
    await expect(resolveDownloadBlob({ data: html }, '操作失败')).rejects.toThrow('操作失败');
  });
});

describe('下载异常原因', () => {
  it('HTTP 错误优先读取 error.response.data 里的 JSON Blob', async () => {
    const body = new Blob([JSON.stringify({ code: 500, message: '备份文件生成失败' })], { type: 'application/json' });
    const error = Object.assign(new Error('Request failed with status code 500'), { response: { status: 500, data: body } });
    await expect(getDownloadErrorMessage(error, '操作失败')).resolves.toBe('备份文件生成失败');
  });

  it('保留普通异常消息和业务错误消息，没有可用信息时回退', async () => {
    await expect(getDownloadErrorMessage(new Error('网络已断开'), '操作失败')).resolves.toBe('网络已断开');
    await expect(getDownloadErrorMessage({ response: { data: { description: '权限不足' } } }, '操作失败')).resolves.toBe('权限不足');
    const html = new Blob(['<html><body>Bad Gateway</body></html>'], { type: 'text/html' });
    await expect(getDownloadErrorMessage({ response: { data: html } }, '操作失败')).resolves.toBe('操作失败');
    await expect(getDownloadErrorMessage(null, '操作失败')).resolves.toBe('操作失败');
  });
});
