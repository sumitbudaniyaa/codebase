import axios from 'axios';
import { AI_SERVICE_URL } from '../config/env';
import { ReportResult } from '../types';

// Short timeout for quick control calls (POST /index, DELETE /index/:id)
const controlClient = axios.create({ baseURL: AI_SERVICE_URL, timeout: 30_000 });

// No timeout for status polls — the "done" response carries the full report (can be several MB)
const pollClient = axios.create({ baseURL: AI_SERVICE_URL, timeout: 0 });

// Generous timeout for chat — sends the full report body + waits for a Gemini response,
// which can easily exceed 30 s for large repos or complex questions.
const chatClient = axios.create({ baseURL: AI_SERVICE_URL, timeout: 120_000 });

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const generateReport = async (
  repositoryId: string,
  localPath: string,
  uploadType: string,
  repoName: string,
  githubUrl: string,
  onProgress?: (msg: string) => Promise<void>,
): Promise<ReportResult> => {
  // Fire: AI service starts report generation in background, returns 202 immediately
  await controlClient.post('/index', {
    repository_id: repositoryId,
    local_path: localPath,
    upload_type: uploadType,
    repo_name: repoName,
    github_url: githubUrl,
  });

  // Poll every 20s for up to 3 hours (multi-batch repos wait 65s between Gemini calls)
  const maxAttempts = 540;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(20000);

    const { data } = await pollClient.get<{
      status: string;
      file_count?: number;
      report?: string;
      error?: string;
      token_count?: number;
      generation_time_ms?: number;
      message?: string;
      metrics?: any;
    }>(`/index/${repositoryId}/status`);

    if (data.message && onProgress) {
      await onProgress(data.message);
    }

    if (data.status === 'done') {
      return {
        file_count: data.file_count ?? 0,
        report: data.report ?? '',
        token_count: data.token_count ?? 0,
        generation_time_ms: data.generation_time_ms ?? 0,
        metrics: data.metrics ?? null,
      };
    }
    if (data.status === 'failed') {
      throw new Error(data.error ?? 'Report generation failed');
    }
    // status === 'running' or 'not_found' → keep polling
  }

  throw new Error('Report generation timed out after 3 hours');
};

export const deleteRepository = async (repositoryId: string): Promise<void> => {
  await controlClient.delete(`/index/${repositoryId}`);
};

export const chat = async (
  repositoryId: string,
  report: string,
  message: string,
  history: Array<{ role: string; content: string }>,
): Promise<string> => {
  const { data } = await chatClient.post<{ reply: string }>('/chat', {
    repository_id: repositoryId,
    report,
    message,
    history,
  });
  return data.reply;
};

// Fast health probe — used only to check if Python is up. Short timeout so
// callers (e.g. recoverStuckRepos) fail quickly instead of waiting 30 s.
const probeClient = axios.create({ baseURL: AI_SERVICE_URL, timeout: 5_000 });

export const getHealth = async (): Promise<any> => {
  const response = await probeClient.get('/health');
  return response.data;
};
