import Repository from '../models/Repository';
import { triggerReport } from '../services/repoService';
import { getHealth } from '../services/aiService';

const recoverStuckRepos = async (): Promise<void> => {
  try {
    // Skip recovery entirely if the AI service isn't reachable — attempting
    // triggerReport when Python is down writes "timeout of 30000ms exceeded"
    // into repo.errorMessage and marks repos as failed unnecessarily.
    const healthy = await getHealth().then(() => true).catch(() => false);
    if (!healthy) {
      console.log('[recovery] AI service not reachable — skipping startup recovery (repos stay pending)');
      return;
    }

    const stuck = await Repository.find({
      status: { $in: ['pending', 'indexing'] },
      localPath: { $ne: null },
    });

    if (stuck.length === 0) return;

    console.log(`[recovery] Found ${stuck.length} stuck repo(s), retrying...`);

    for (const repo of stuck) {
      console.log(`[recovery] Retrying repo: ${repo.name} (${repo._id})`);
      triggerReport(repo).catch((err: Error) => {
        console.error(`[recovery] Failed to retry ${repo._id}: ${err.message}`);
      });
    }
  } catch (err: any) {
    console.error('[recovery] Error during startup recovery:', err.message);
  }
};

export default recoverStuckRepos;
