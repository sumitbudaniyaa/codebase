import { Response } from 'express';
import { body } from 'express-validator';
import { marked } from 'marked';
import puppeteer from 'puppeteer';
import Repository from '../models/Repository';
import User from '../models/User';
import asyncHandler from '../utils/asyncHandler';
import * as repoService from '../services/repoService';
import * as aiService from '../services/aiService';
import { AuthRequest } from '../types';

function buildPdfHtml(repoName: string, htmlContent: string): string {
  const escaped = repoName.replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c)
  );
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${escaped} — Technical Documentation</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;font-size:14px;line-height:1.75;color:#1e293b;background:#fff;padding:40px 56px;max-width:960px;margin:0 auto}
h1{font-size:2em;color:#0f172a;border-bottom:3px solid #3b82f6;padding-bottom:10px;margin:36px 0 18px;page-break-after:avoid}
h2{font-size:1.45em;color:#1e293b;border-bottom:1px solid #e2e8f0;padding-bottom:7px;margin:30px 0 14px;page-break-after:avoid}
h3{font-size:1.15em;color:#334155;margin:24px 0 10px;page-break-after:avoid}
h4{font-size:1em;color:#475569;margin:18px 0 8px;font-weight:600;page-break-after:avoid}
h5,h6{font-size:.9em;color:#64748b;margin:14px 0 6px}
p{margin:10px 0;color:#334155}
a{color:#3b82f6;text-decoration:none}
strong{color:#0f172a;font-weight:600}
ul,ol{margin:10px 0 10px 24px}
li{margin:4px 0;color:#334155}
code{background:#f1f5f9;color:#0f172a;padding:2px 5px;border-radius:4px;font-family:'JetBrains Mono','Fira Code',monospace;font-size:.83em;border:1px solid #e2e8f0}
pre{background:#0f172a;color:#e2e8f0;padding:18px 20px;border-radius:8px;overflow-x:auto;margin:14px 0;border-left:4px solid #3b82f6;page-break-inside:avoid}
pre code{background:transparent;color:inherit;padding:0;border:none;font-size:.84em;line-height:1.6}
table{width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;page-break-inside:avoid}
th{background:#1e293b;color:#f1f5f9;font-weight:600;padding:9px 13px;text-align:left;border:1px solid #334155}
td{padding:8px 13px;border:1px solid #e2e8f0;color:#334155}
tr:nth-child(even) td{background:#f8fafc}
blockquote{border-left:4px solid #3b82f6;padding:10px 18px;margin:14px 0;background:#eff6ff;border-radius:0 8px 8px 0;color:#1d4ed8}
hr{border:none;border-top:1px solid #e2e8f0;margin:28px 0}
pre.mermaid-block{background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #64748b;color:#334155;font-size:.8em}
@media print{body{padding:20px 36px}pre{white-space:pre-wrap;word-break:break-word}}
</style>
</head>
<body>
<div id="report-content">
${htmlContent}
</div>
</body>
</html>`;
}

export const githubValidation = [
  body('githubUrl')
    .trim()
    .notEmpty()
    .withMessage('GitHub URL is required')
    .matches(/^https?:\/\/(www\.)?github\.com\/[\w.-]+\/[\w.-]+/)
    .withMessage('Must be a valid GitHub repository URL'),
  body('name').optional().trim(),
  body('description').optional().trim(),
];

export const listRepos = asyncHandler(async (req: AuthRequest, res: Response) => {
  const repos = await Repository.find({ owner: req.user!._id })
    .sort({ createdAt: -1 })
    .select('-localPath -report');
  res.json({ repositories: repos });
});

export const addGithubRepo = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { githubUrl, name, description } = req.body;
  const repoName = name || githubUrl.split('/').slice(-1)[0].replace('.git', '');

  const repo = await Repository.create({
    name: repoName,
    description: description || '',
    githubUrl,
    uploadType: 'github',
    status: 'pending',
    owner: req.user!._id,
  });

  await User.findByIdAndUpdate(req.user!._id, { $push: { repositories: repo._id } });

  res.status(201).json({ repository: repo });

  (async () => {
    try {
      const localPath = await repoService.cloneRepo(githubUrl, repo._id.toString());
      await Repository.findByIdAndUpdate(repo._id, { localPath });
      repo.localPath = localPath;
      await repoService.triggerReport(repo);
    } catch (err: any) {
      await Repository.findByIdAndUpdate(repo._id, {
        status: 'failed',
        errorMessage: err.message,
      });
    }
  })();
});

export const uploadZipRepo = asyncHandler(async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ message: 'ZIP file is required' });
  }

  const name = req.body.name || req.file.originalname.replace('.zip', '');

  const repo = await Repository.create({
    name,
    description: req.body.description || '',
    uploadType: 'zip',
    status: 'pending',
    owner: req.user!._id,
    localPath: req.file.path,
  });

  await User.findByIdAndUpdate(req.user!._id, { $push: { repositories: repo._id } });

  res.status(201).json({ repository: repo });

  (async () => {
    await repoService.triggerReport(repo);
  })();
});

export const getRepo = asyncHandler(async (req: AuthRequest, res: Response) => {
  const repo = await Repository.findOne({ _id: req.params.id, owner: req.user!._id })
    .select('-localPath -report');
  if (!repo) return res.status(404).json({ message: 'Repository not found' });
  res.json({ repository: repo });
});

export const deleteRepo = asyncHandler(async (req: AuthRequest, res: Response) => {
  const repo = await Repository.findOne({ _id: req.params.id, owner: req.user!._id });
  if (!repo) return res.status(404).json({ message: 'Repository not found' });

  try { await aiService.deleteRepository(repo._id.toString()); } catch (_) {}

  repoService.deleteRepoFiles(repo.localPath);
  await User.findByIdAndUpdate(req.user!._id, { $pull: { repositories: repo._id } });
  await repo.deleteOne();

  res.json({ message: 'Repository deleted' });
});

export const getRepoStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  const repo = await Repository.findOne({ _id: req.params.id, owner: req.user!._id })
    .select('status fileCount errorMessage indexedAt statusMessage clonePercent');
  if (!repo) return res.status(404).json({ message: 'Repository not found' });
  res.json({
    status: repo.status,
    fileCount: repo.fileCount,
    errorMessage: repo.errorMessage,
    indexedAt: repo.indexedAt,
    statusMessage: repo.statusMessage ?? null,
    clonePercent: repo.clonePercent ?? null,
  });
});

export const getReport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const repo = await Repository.findOne({ _id: req.params.id, owner: req.user!._id })
    .select('status report name');
  if (!repo) return res.status(404).json({ message: 'Repository not found' });
  if (repo.status !== 'indexed') {
    return res.status(400).json({ message: 'Report not ready yet', status: repo.status });
  }
  res.json({ report: repo.report, name: repo.name });
});

export const chatWithRepo = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { message, history = [] } = req.body;
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ message: 'message is required' });
  }

  const repo = await Repository.findOne({ _id: req.params.id, owner: req.user!._id })
    .select('report status');
  if (!repo) return res.status(404).json({ message: 'Repository not found' });
  if (repo.status !== 'indexed' || !repo.report) {
    return res.status(400).json({ message: 'Report not available yet' });
  }

  try {
    const reply = await aiService.chat(repo._id.toString(), repo.report, message.trim(), history);
    res.json({ reply });
  } catch (err: any) {
    if (err?.response?.status === 429) {
      return res.status(429).json({ message: err.response.data?.detail || 'Rate limit reached. Please wait a minute and try again.' });
    }
    throw err;
  }
});

export const regenerateReport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const repo = await Repository.findOne({ _id: req.params.id, owner: req.user!._id });
  if (!repo) return res.status(404).json({ message: 'Repository not found' });
  if (!repo.localPath) return res.status(400).json({ message: 'No local files available' });

  res.json({ message: 'Report generation started' });
  (async () => { await repoService.triggerReport(repo); })();
});

export const getReportPdf = asyncHandler(async (req: AuthRequest, res: Response) => {
  const repo = await Repository.findOne({ _id: req.params.id, owner: req.user!._id })
    .select('status report name');
  if (!repo) return res.status(404).json({ message: 'Repository not found' });
  if (repo.status !== 'indexed' || !repo.report) {
    return res.status(400).json({ message: 'Report not ready yet' });
  }

  const htmlContent = await marked(repo.report);
  const fullHtml = buildPdfHtml(repo.name, htmlContent);

  const browser = await puppeteer.launch({
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    headless: true,
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 900 });
    await page.setContent(fullHtml, { waitUntil: 'domcontentloaded' });

    const safeName = repo.name.replace(/[^a-z0-9-_]/gi, '_');
    const escapedName = repo.name.replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c)
    );
    const pdfBytes = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '18mm', right: '14mm', bottom: '18mm', left: '14mm' },
      displayHeaderFooter: true,
      headerTemplate: `<div style="font-size:9px;color:#94a3b8;width:100%;text-align:center;padding-top:6px;font-family:system-ui">${escapedName} — Technical Documentation</div>`,
      footerTemplate: '<div style="font-size:9px;color:#94a3b8;width:100%;text-align:center;padding-bottom:6px;font-family:system-ui">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
    });

    // Puppeteer v21+ returns Uint8Array — convert to Buffer for Express
    const pdf = Buffer.from(pdfBytes);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}-documentation.pdf"`);
    res.setHeader('Content-Length', pdf.length);
    res.end(pdf);
  } finally {
    await browser.close();
  }
});
