import api from './api';
import type { IRepository } from '../types';
import type { AxiosProgressEvent } from 'axios';

export const repoService = {
  list: async (): Promise<IRepository[]> => {
    const res = await api.get('/repos');
    return res.data.repositories;
  },

  addGithub: async (data: { githubUrl: string; name?: string; description?: string }): Promise<IRepository> => {
    const res = await api.post('/repos/github', data);
    return res.data.repository;
  },

  uploadZip: async (
    formData: FormData,
    onProgress?: (evt: AxiosProgressEvent) => void
  ): Promise<IRepository> => {
    const res = await api.post('/repos/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    });
    return res.data.repository;
  },

  get: async (id: string): Promise<IRepository> => {
    const res = await api.get(`/repos/${id}`);
    return res.data.repository;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/repos/${id}`);
  },

  getStatus: async (id: string): Promise<{
    status: string;
    fileCount?: number;
    errorMessage?: string;
    statusMessage?: string | null;
    clonePercent?: number | null;
  }> => {
    const res = await api.get(`/repos/${id}/status`);
    return res.data;
  },

  getReport: async (id: string): Promise<{ report: string; name: string }> => {
    const res = await api.get(`/repos/${id}/report`);
    return res.data;
  },

  regenerate: async (id: string): Promise<void> => {
    await api.post(`/repos/${id}/regenerate`);
  },

  chat: async (
    id: string,
    message: string,
    history: Array<{ role: string; content: string }>,
  ): Promise<string> => {
    const res = await api.post<{ reply: string }>(`/repos/${id}/chat`, { message, history });
    return res.data.reply;
  },
};
