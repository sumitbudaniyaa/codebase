import { Router } from 'express';
import {
  listRepos, addGithubRepo, uploadZipRepo, getRepo,
  deleteRepo, getRepoStatus, getReport, regenerateReport, getReportPdf,
  chatWithRepo, githubValidation,
} from '../controllers/repoController';
import { authenticate } from '../middleware/auth';
import { upload } from '../middleware/upload';
import { validate } from '../middleware/validate';

const router = Router();

router.use(authenticate);

router.get('/', listRepos);
router.post('/github', githubValidation, validate, addGithubRepo);
router.post('/upload', upload.single('file'), uploadZipRepo);
router.get('/:id', getRepo);
router.delete('/:id', deleteRepo);
router.get('/:id/status', getRepoStatus);
router.get('/:id/report', getReport);
router.get('/:id/report/pdf', getReportPdf);
router.post('/:id/regenerate', regenerateReport);
router.post('/:id/chat', chatWithRepo);

export default router;
