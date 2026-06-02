import path from 'path';
import fs from 'fs';
import axios from 'axios';
import simpleGit from 'simple-git';
import Repository from '../models/Repository';
import * as aiService from './aiService';
import { UPLOAD_DIR } from '../config/env';
import { IRepository } from '../types';

// Throttle DB progress writes: at most one write per N ms or per N% change
const PROGRESS_DEBOUNCE_MS = 4000;
const PROGRESS_DEBOUNCE_PCT = 5;

const CLONE_DIR = path.join(UPLOAD_DIR, 'repos');

const ensureCloneDir = (): void => {
  if (!fs.existsSync(CLONE_DIR)) {
    fs.mkdirSync(CLONE_DIR, { recursive: true });
  }
};

const CLONE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes — bail out rather than hang forever

export const cloneRepo = async (githubUrl: string, repositoryId: string): Promise<string> => {
  ensureCloneDir();
  const repoPath = path.join(CLONE_DIR, repositoryId);

  let lastWrittenPct = -999;
  let lastWriteMs = 0;

  const git = simpleGit({
    progress({ method, stage, progress: pct }) {
      process.stdout.write(`\r[clone] git.${method} ${stage}: ${pct}%   `);

      const now = Date.now();
      if (Math.abs(pct - lastWrittenPct) >= PROGRESS_DEBOUNCE_PCT || now - lastWriteMs >= PROGRESS_DEBOUNCE_MS) {
        lastWrittenPct = pct;
        lastWriteMs = now;
        Repository.findByIdAndUpdate(repositoryId, {
          statusMessage: `${stage}: ${pct}%`,
          clonePercent: pct,
        }).catch(() => {});
      }
    },
  });

  const clonePromise = git.clone(githubUrl, repoPath, [
    '--depth', '1',         // shallow — only latest commit
    '--single-branch',      // skip all other branches
    '--no-tags',            // skip tag objects
  ]);

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error(`Clone timed out after 5 minutes. The repository may be too large or the network is slow.`)),
      CLONE_TIMEOUT_MS,
    )
  );

  try {
    await Promise.race([clonePromise, timeoutPromise]);
    process.stdout.write('\n'); // newline after the progress line
  } catch (err) {
    // Clean up any partial clone so disk doesn't fill up with half-downloaded repos
    fs.rmSync(repoPath, { recursive: true, force: true });
    throw err;
  }

  console.log(`[clone] Done → ${repoPath}`);
  return repoPath;
};

export const triggerReport = async (repository: IRepository): Promise<void> => {
  try {
    await Repository.findByIdAndUpdate(repository._id, {
      status: 'indexing',
      errorMessage: null,
      statusMessage: 'Starting AI analysis…',
      clonePercent: null,
    });

    const onProgress = async (msg: string) => {
      await Repository.findByIdAndUpdate(repository._id, { statusMessage: msg });
    };

    const result = await aiService.generateReport(
      repository._id.toString(),
      repository.localPath as string,
      repository.uploadType,
      repository.name,
      repository.githubUrl || '',
      onProgress,
    );

    await Repository.findByIdAndUpdate(repository._id, {
      status: 'indexed',
      fileCount: result.file_count || 0,
      report: result.report || '',
      indexedAt: new Date(),
      tokenCount: result.token_count || 0,
      generationTimeMs: result.generation_time_ms || 0,
      statusMessage: null,
      clonePercent: null,
      metrics: result.metrics || null,
    });
  } catch (err: any) {
    // A connection/timeout error means the AI service is unreachable — not a real
    // generation failure. Reset to 'pending' so the repo can be retried automatically
    // next time the backend starts with Python running, instead of showing a cryptic
    // "timeout of 30000ms exceeded" message as a permanent failure.
    const isConnectionError =
      axios.isAxiosError(err) &&
      (err.code === 'ECONNREFUSED' || err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' ||
        (err.message ?? '').includes('timeout'));

    if (isConnectionError) {
      console.warn(`[repo ${repository._id}] AI service unreachable — resetting to pending for retry`);
      await Repository.findByIdAndUpdate(repository._id, {
        status: 'pending',
        errorMessage: null,
      });
    } else {
      await Repository.findByIdAndUpdate(repository._id, {
        status: 'failed',
        errorMessage: err.message || 'Report generation failed',
      });
    }
  }
};

export const deleteRepoFiles = (localPath: string | null): void => {
  if (localPath && fs.existsSync(localPath)) {
    fs.rmSync(localPath, { recursive: true, force: true });
  }
};
